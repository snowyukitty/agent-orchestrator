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
  assert.deepEqual(trip.tally(out), { total: 2, ready: 0, late: 0 });
  const later = trip.reduceTrip(out, { type: 'output', sessionId: 's1', at: 999999 });
  assert.deepEqual(trip.tally(later), { total: 2, ready: 0, late: 0 }, 'output is not an answer');
});

test('a quiet lane is quiet: never finished, never failed', async () => {
  const trip = await load();
  const [lane] = play(trip, OUT).lanes;
  assert.deepEqual(trip.laneMood(lane, 2000), { mood: 'writing', seconds: 0 });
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

test('a wait without named answers brings people back without parcels', async () => {
  const trip = await load();
  const plain = [...OUT.slice(0, -1), block('join', 'agentJoin', { resultName: '' }), { type: 'join', sessionId: 's1', reason: 'idle', at: 2 }];
  assert.deepEqual(play(trip, plain).lanes.map(l => [l.state, l.parcel]), [['back', false], ['out', false]]);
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
