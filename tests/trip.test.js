const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const load = () => import('../src/js/trip.mjs');
const PLAN = [
  { id: 'a', type: 'agentStart', params: { profileId: 'alpha' } },
  { id: 'b', type: 'agentStart', params: { profileId: 'beta' } },
  { id: 'ask', type: 'agentSend', params: {} },
  { id: 'join', type: 'agentJoin', params: { resultName: 'r' } },
  { id: 'hand', type: 'agentSend', params: { handoffFrom: 'join' } },
];
const play = ({ startTrip, reduceTrip }, events) => events.reduce(reduceTrip, startTrip(PLAN));
const block = (blockId, kind, extra) => ({ type: 'block-start', blockId, kind, ...extra });
const OUT = [
  block('a', 'agentStart'), { type: 'spawned', sessionId: 's1', at: 1 }, block('b', 'agentStart'), { type: 'spawned', sessionId: 's2', at: 1 },
  block('ask', 'agentSend'), { type: 'sent', sessionIds: ['s1'], at: 1000 }, { type: 'sent', sessionIds: ['s2'], at: 1000 }, block('join', 'agentJoin', { resultName: 'r' }),
];

test('nobody is out before a message was delivered, and nobody is back before the engine says so', async () => {
  const trip = await load();
  assert.deepEqual(play(trip, OUT.slice(0, 5)).lanes.map(l => l.state), ['aboard', 'aboard']);
  const out = play(trip, OUT);
  assert.deepEqual(trip.tally(out), { total: 2, ready: 0, late: 0, quiet: 0, open: 2 });
  const later = trip.reduceTrip(out, { type: 'output', sessionId: 's1', at: 999999 });
  assert.deepEqual(trip.tally(later), { total: 2, ready: 0, late: 0, quiet: 0, open: 2 }, 'output is not an answer');
});

test('a quiet lane is quiet: never finished, never failed', async () => {
  const trip = await load();
  const out = play(trip, OUT), [lane] = out.lanes;
  assert.deepEqual(trip.laneMood(lane, 2000), { mood: 'asked', seconds: 0 }, 'nothing was printed yet, so nobody writes');
  const [spoke] = trip.reduceTrip(out, { type: 'output', sessionId: 's1', at: 1900 }).lanes;
  assert.deepEqual(trip.laneMood(spoke, 2000), { mood: 'writing', seconds: 0 });
  assert.deepEqual(trip.laneMood(lane, 41000), { mood: 'quiet', seconds: 40 });
  assert.deepEqual(trip.laneMood(lane, 41000, false), { mood: 'unwatched', seconds: 0 }, 'after the run nobody is watching it');
  assert.equal(lane.state, 'out');
});

test('answers come home with a parcel, are handed to one writer, and then belong to nobody else', async () => {
  const trip = await load();
  const home = play(trip, [...OUT, { type: 'join', sessionId: 's1', reason: 'match', at: 2 }, { type: 'join', sessionId: 's2', reason: 'match', at: 3 }]);
  assert.deepEqual(home.lanes.map(l => [l.state, l.parcel]), [['back', true], ['back', true]]);
  const handed = [block('hand', 'agentSend'), { type: 'sent', sessionIds: ['s1'], handoff: true, at: 4 }].reduce(trip.reduceTrip, home);
  assert.equal(handed.writer, 'a');
  assert.deepEqual(handed.lanes.map(l => [l.state, l.parcel]), [['out', false], ['back', false]]);
  assert.equal(trip.reduceTrip(handed, { type: 'complete', status: 'completed' }).phase, 'done');
});

const WAITED = [...OUT.slice(0, -1), block('join', 'agentJoin', { resultName: '' })];

test('a wait without named answers: a matched text is an answer, silence is not', async () => {
  const trip = await load();
  const mixed = play(trip, [...WAITED, { type: 'join', sessionId: 's1', reason: 'match', came: true, at: 2000 }, { type: 'join', sessionId: 's2', reason: 'idle', came: true, at: 3000 }]);
  assert.deepEqual(mixed.lanes.map(l => [l.state, l.parcel]), [['back', false], ['quiet', false]]);
  assert.deepEqual(trip.tally(mixed), { total: 2, ready: 1, late: 0, quiet: 1, open: 1 });
  assert.equal(mixed.answers, null, 'nothing was captured, so there is nothing to read');
});

test('a run that only saw silence is over, but nowhere called done', async () => {
  const trip = await load();
  const { LANGS, signText, wordsFor } = await import('../src/js/words.mjs');
  const quiet = play(trip, [...WAITED, { type: 'join', sessionId: 's1', reason: 'idle', came: true, at: 2000 }, { type: 'join', sessionId: 's2', reason: 'idle', came: true, at: 3000 }, { type: 'complete', status: 'completed' }]);
  assert.equal(quiet.phase, 'done', 'the engine did finish its steps');
  assert.equal(trip.tally(quiet).ready, 0);
  for (const lang of LANGS) {
    const { signs, seat, desk, toast } = wordsFor(lang), said = signText(lang, { phase: 'done', ...trip.tally(quiet) });
    assert.notEqual(said, signs.done);
    assert.ok(said.includes('2'), said);
    assert.notEqual(seat.quiet, seat.back); assert.notEqual(seat.quiet, seat.wrote); assert.notEqual(desk.hushed, seat.wrote);
    assert.notEqual(toast.quiet('Notes'), toast.done('Notes'));
  }
  assert.equal(trip.laneMood(quiet.lanes[0], 9000, false).mood, 'hushed');
});

test('the writer who pauses longer than the idle time and then goes on never “wrote it up”', async () => {
  const trip = await load();
  const handed = play(trip, [...OUT, { type: 'join', sessionId: 's1', reason: 'match', at: 2 }, { type: 'join', sessionId: 's2', reason: 'match', at: 3 },
    block('hand', 'agentSend'), { type: 'sent', sessionIds: ['s1'], handoff: true, at: 10_000 }, block('wait', 'agentWait'),
    { type: 'output', sessionId: 's1', at: 11_000 }, { type: 'waited', sessionId: 's1', reason: 'idle', at: 13_000 }, { type: 'complete', status: 'completed' }]);
  const [writer] = handed.lanes;
  assert.equal(writer.state, 'quiet');
  assert.equal(trip.laneMood(writer, 13_100, false).mood, 'hushed');
  const on = trip.reduceTrip(handed, { type: 'output', sessionId: 's1', at: 20_000 });
  assert.equal(on.lanes[0].state, 'quiet', 'printing again is not an answer either');
  assert.equal(trip.laneMood(on.lanes[0], 20_500, false).mood, 'again');
  assert.equal(trip.tally(on, 20_500).quiet, 0, 'the sign may not call it quiet while it prints');
  assert.equal(trip.tally(on, 20_500).open, 1);
  assert.equal(trip.laneMood(on.lanes[0], 29_000, false).mood, 'hushed');
});

test('a pause inside a wait that is still running changes nothing', async () => {
  const trip = await load();
  const out = play(trip, OUT);
  assert.equal(trip.laneMood(out.lanes[0], 60_000).mood, 'quiet');
  assert.equal(trip.laneMood(trip.reduceTrip(out, { type: 'output', sessionId: 's1', at: 60_000 }).lanes[0], 60_100).mood, 'writing');
});

test('only an explicit result can be read afterwards, and the last one is the one to read', async () => {
  const trip = await load();
  const handed = play(trip, [...OUT, { type: 'join', sessionId: 's1', reason: 'match', came: true, at: 2 }, { type: 'join', sessionId: 's2', reason: 'match', came: true, at: 3 }]);
  assert.equal(handed.answers, 'join');
  const end = [block('hand', 'agentSend'), { type: 'sent', sessionIds: ['s1'], handoff: true, at: 4 }, block('write-up', 'agentJoin', { resultName: 'w' }),
    { type: 'join', sessionId: 's1', reason: 'match', came: true, at: 5 }, { type: 'complete', status: 'completed' }].reduce(trip.reduceTrip, handed);
  assert.equal(end.answers, 'write-up');
  assert.deepEqual([end.writer, end.lanes[0].state, end.lanes[0].parcel], ['a', 'back', true]);
  assert.equal(trip.tally(end).open, 0);
});

test('nobody waiting is not the same as everybody done', async () => {
  const trip = await load();
  const { signText, wordsFor } = await import('../src/js/words.mjs');
  const end = play(trip, [...OUT.slice(0, -1), { type: 'complete', status: 'completed' }]);
  assert.equal(signText('en', { phase: 'done', ...trip.tally(end) }), wordsFor('en').signs.last);
});

test('missing, failed and stopped are three different endings', async () => {
  const trip = await load();
  const late = play(trip, [...OUT, { type: 'join', sessionId: 's1', reason: 'match', at: 2 }, { type: 'join', sessionId: 's2', reason: 'timeout', at: 3 }]);
  const missing = trip.reduceTrip(late, { type: 'complete', status: 'failed' });
  assert.equal(missing.phase, 'missing');
  assert.equal(missing.failedAt, 'join');
  const later = trip.reduceTrip(trip.reduceTrip(late, block('hand', 'agentSend')), { type: 'complete', status: 'failed' });
  assert.equal(later.phase, 'failed', 'a later stop failed for its own reason');
  assert.equal(trip.reduceTrip(late, { type: 'complete', status: 'stopped' }).phase, 'stopped');
  assert.equal(play(trip, [...OUT.slice(0, 1), { type: 'complete', status: 'failed' }]).phase, 'failed');
});

test('a repeat that opens the same block again starts from nothing', async () => {
  const trip = await load();
  const home = play(trip, [...OUT, { type: 'join', sessionId: 's1', reason: 'match', came: true, at: 2 }, { type: 'join', sessionId: 's2', reason: 'match', came: true, at: 3 },
    block('hand', 'agentSend'), { type: 'sent', sessionIds: ['s1'], handoff: true, at: 4 }]);
  assert.equal(home.writer, 'a');
  const wrote = trip.reduceTrip(home, { type: 'waited', sessionId: 's1', reason: 'match', at: 5 });
  const again = [block('a', 'agentStart'), { type: 'spawned', sessionId: 's3', at: 5 }, block('b', 'agentStart'), { type: 'spawned', sessionId: 's4', at: 5 }].reduce(trip.reduceTrip, wrote);
  assert.deepEqual(again.lanes.map(l => [l.sessionId, l.state, l.parcel]), [['s3', 'aboard', false], ['s4', 'aboard', false]]);
  assert.equal(again.writer, null);
  assert.equal(trip.tally(again).ready, 0);
});

test('a wait after a repeat still counts on every session the repeat opened', async () => {
  const trip = await load();
  const round = (id, at) => [block('a', 'agentStart'), { type: 'spawned', sessionId: id, at }, block('ask', 'agentSend'), { type: 'sent', sessionIds: [id], at }];
  const wait = block('join', 'agentJoin');
  const out = [...round('s1', 1), ...round('s2', 2), wait].reduce(trip.reduceTrip, trip.startTrip([{ id: 'a', type: 'agentStart', params: { profileId: 'alpha' } }]));
  const ends = [['s1', 'idle'], ['s2', 'match']];
  for (const order of [ends, [...ends].reverse()]) {
    const half = trip.reduceTrip(out, { type: 'join', sessionId: order[0][0], reason: order[0][1], at: 10 });
    assert.equal(half.lanes[0].state, 'out', 'one of them is still out');
    const both = trip.reduceTrip(half, { type: 'join', sessionId: order[1][0], reason: order[1][1], at: 11 });
    const end = trip.reduceTrip(both, { type: 'complete', status: 'completed' });
    assert.deepEqual([end.lanes[0].state, end.lanes[0].sessionId], ['quiet', 's1'], 'the seat shows the one that never answered');
    assert.deepEqual([trip.tally(end).ready, trip.tally(end).quiet], [0, 1]);
    assert.equal(trip.busReport(end, { kindOf: () => 'codex', tintOf: () => 0 }).seats[0].state, 'quiet');
    // Printing again is about the one that prints, not about the seat.
    const other = trip.reduceTrip(end, { type: 'output', sessionId: 's2', at: 5000 });
    assert.equal(trip.resumed(other.lanes[0], 5001), false);
    assert.equal(trip.resumed(trip.reduceTrip(end, { type: 'output', sessionId: 's1', at: 5000 }).lanes[0], 5001), true);
  }
  const all = ['s1', 's2'].reduce((t, sessionId) => trip.reduceTrip(t, { type: 'join', sessionId, reason: 'match', at: 12 }), out);
  assert.equal(all.lanes[0].state, 'back');
  // A terminal that closed on its question is still owed; one that closed after answering is not.
  const shut = [...round('s1', 1), { type: 'exit', sessionId: 's1', at: 2 }, ...round('s2', 3), wait, { type: 'join', sessionId: 's2', reason: 'match', at: 4 }].reduce(trip.reduceTrip, trip.startTrip([{ id: 'a', type: 'agentStart', params: { profileId: 'alpha' } }]));
  assert.equal(shut.lanes[0].state, 'left');
  const late = trip.reduceTrip(shut, { type: 'join', sessionId: 's1', reason: 'exit', came: false, at: 5 });
  assert.deepEqual(trip.missingLanes(late).map(l => [l.key, l.sessionId]), [['a', 's1']]);
});

test('a session that closed before it was asked anything owes no answer, whenever it closed', async () => {
  const trip = await load();
  const opened = id => [block('a', 'agentStart'), { type: 'spawned', sessionId: id, at: 1 }], shut = { type: 'exit', sessionId: 's1', at: 2 };
  const answer = [block('ask', 'agentSend'), { type: 'sent', sessionIds: ['s2'], at: 3 }, block('join', 'agentJoin'), { type: 'join', sessionId: 's2', reason: 'match', at: 4 }, { type: 'complete', status: 'completed' }];
  const run = events => events.reduce(trip.reduceTrip, trip.startTrip([{ id: 'a', type: 'agentStart', params: { profileId: 'alpha' } }]));
  for (const events of [[...opened('s1'), shut, ...opened('s2')], [...opened('s1'), ...opened('s2'), shut]]) {
    const end = run([...events, ...answer]);
    assert.equal(end.lanes[0].state, 'back');
    assert.deepEqual(trip.answered(end.lanes[0]), { back: 1, total: 1 });
    assert.deepEqual([trip.tally(end).ready, trip.tally(end).open], [1, 0]);
  }
  // Closed after the question, it does owe one; and a seat with nobody else left in it is still an empty seat.
  const asked = [...opened('s1'), ...opened('s2'), block('ask', 'agentSend'), { type: 'sent', sessionIds: ['s1'], at: 2 }, shut, ...answer];
  assert.deepEqual(trip.answered(run(asked).lanes[0]), { back: 1, total: 2 });
  assert.equal(run(asked).lanes[0].state, 'left');
  assert.equal(run([...opened('s1'), shut]).lanes[0].state, 'left');
});

test('somebody one wait went on without is not blamed when a later wait fails', async () => {
  const trip = await load();
  const on = play(trip, [...OUT, { type: 'join', sessionId: 's1', reason: 'timeout', came: false, at: 2 }, { type: 'join', sessionId: 's2', reason: 'match', came: true, at: 3 }]);
  assert.deepEqual(trip.missingLanes(on).map(l => l.key), ['a']);
  const second = [block('ask2', 'agentSend'), { type: 'sent', sessionIds: ['s2'], at: 10 }, block('join2', 'agentJoin', { resultName: 'x' })].reduce(trip.reduceTrip, on);
  assert.equal(trip.reduceTrip(second, { type: 'complete', status: 'failed' }).phase, 'failed');
  // The same wait inside a repeat is another wait.
  const round = trip.reduceTrip(on, block('join', 'agentJoin', { resultName: 'r' }));
  assert.equal(trip.reduceTrip(round, { type: 'complete', status: 'failed' }).phase, 'failed');
});

test('pressing Stop does not turn working agents into missing ones', async () => {
  const trip = await load();
  const end = play(trip, [...OUT, { type: 'join', sessionId: 's1', reason: 'cancelled', came: false, at: 2 }, { type: 'complete', status: 'stopped' }]);
  assert.deepEqual(end.lanes.map(l => l.state), ['out', 'out']);
  assert.equal(trip.laneMood(end.lanes[0], 5, trip.isLive(end)).mood, 'unwatched');
});

test('an answer that broke off is not a parcel, whatever ended the wait', async () => {
  const trip = await load();
  assert.equal(play(trip, [...OUT, { type: 'join', sessionId: 's1', reason: 'idle', came: false, at: 2 }]).lanes[0].state, 'late');
});

test('a terminal that closes early has left; one that closes after answering has not', async () => {
  const trip = await load();
  const end = play(trip, [...OUT, { type: 'join', sessionId: 's1', reason: 'match', at: 2 }, { type: 'exit', sessionId: 's1', at: 3 }, { type: 'exit', sessionId: 's2', at: 3 }]);
  assert.deepEqual(end.lanes.map(l => l.state), ['back', 'left']);
  assert.equal(trip.tally(end).ready, 1);
});

test('the little bus is told counts, kinds and states, and nothing that names anybody', async () => {
  const trip = await load();
  const report = trip.busReport(play(trip, OUT), { lang: 'en', night: false, kindOf: () => 'codex', tintOf: () => 1 });
  assert.deepEqual(Object.keys(report).sort(), ['lang', 'night', 'phase', 'seats']);
  assert.deepEqual(Object.keys(report.seats[0]).sort(), ['kind', 'parcel', 'state', 'tint']);
  assert.doesNotMatch(JSON.stringify(report), /alpha|beta|s1|s2/);
  assert.equal(trip.busReport(trip.emptyTrip(), {}), null);
});

test('the window speaks three languages with the same keys, and L0/L1/L2 wording has one source', async () => {
  const { wordsFor, LANGS, signText } = await import('../src/js/words.mjs');
  const { TEMPLATES } = await import('../src/js/templates.js');
  const { ASSURANCE_LABEL } = require('../src/main/agents');
  const shape = (node, at = '') => (node && typeof node === 'object' && !Array.isArray(node)
    ? Object.entries(node).flatMap(([key, value]) => shape(value, `${at}.${key}`)) : [`${at}:${typeof node}`]);
  const english = shape(wordsFor('en')).sort();
  for (const lang of LANGS) assert.deepEqual(shape(wordsFor(lang)).sort(), english, lang);
  for (const id of Object.keys(wordsFor('en').starts)) assert.ok(TEMPLATES.some(item => item.id === id), id);
  for (const lang of LANGS) assert.ok(signText(lang, { phase: 'waiting', ready: 0, late: 1, total: 3 }).includes('1'));
  const app = fs.readFileSync(require.resolve('../src/js/app.js'), 'utf8');
  for (const [level, label] of Object.entries(ASSURANCE_LABEL)) assert.ok(app.includes(`'${level}': '${label}'`), level);
});

test('counts that nobody dates speak of the record, not of the moment', async () => {
  const trip = await load();
  const hushed = play(trip, [...WAITED, { type: 'join', sessionId: 's1', reason: 'idle', came: true, at: 2000 }, { type: 'output', sessionId: 's1', at: 2100 }]);
  assert.equal(trip.tally(hushed).quiet, 1);
  assert.equal(trip.tally(hushed, 2200).quiet, 0);
});
