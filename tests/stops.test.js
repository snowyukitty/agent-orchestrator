const test = require('node:test');
const assert = require('node:assert/strict');
const { WORKFLOWS } = require('../src/main/sample-data');

const load = async () => ({
  ...await import('../src/js/stops.mjs'),
  ...await import('../src/js/blocks.mjs'),
  ...await import('../src/js/workflow-document.mjs'),
  ...await import('../src/js/templates.js'),
});
const blocksOf = (types, extra = {}) => types.map((type, i) => ({
  id: `b${i}`, type: type.split(':')[0],
  params: { ...(type.includes(':team') ? { profileId: '@workflow-agents' } : {}), ...(type.includes(':from') ? { handoffFrom: 'j' } : {}), ...extra },
}));

test('the road is a view: joining the stops gives back the very same blocks', async () => {
  const { groupStops, flattenStops, stopIndexOf, TEMPLATES, BLOCK_TYPES } = await load();
  const lists = [
    ...TEMPLATES.map(item => item.blocks.map((block, i) => ({ id: `t${i}`, ...block }))),
    ...Object.values(WORKFLOWS).map(item => item.blocks), [],
  ];
  const types = [...Object.keys(BLOCK_TYPES), 'agentSend:team', 'agentSend:from', 'someFutureBlock'];
  let seed = 7;
  const random = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let i = 0; i < 400; i++) lists.push(blocksOf(Array.from({ length: random(16) }, () => types[random(types.length)])));
  for (const list of lists) {
    const before = JSON.stringify(list);
    const stops = groupStops(list);
    const back = flattenStops(stops);
    assert.equal(back.length, list.length);
    back.forEach((block, i) => assert.equal(block, list[i], 'the same object, in the same place'));
    assert.equal(JSON.stringify(list), before);
    for (const stop of stops) assert.equal(list[stop.first], stop.blocks[0]);
    list.forEach(block => assert.ok(stopIndexOf(stops, block.id) >= 0));
  }
});

test('neighbours that belong to one idea share a stop, and nothing else does', async () => {
  const { groupStops, repeatMarks } = await load();
  const kinds = types => groupStops(blocksOf(types)).map(stop => stop.kind);
  assert.deepEqual(kinds(['schedule', 'directory', 'agentStart', 'agentStart', 'agentSend:team', 'agentJoin', 'agentSend:from', 'agentWait']), ['start', 'ask', 'join', 'hand']);
  assert.deepEqual(kinds(['directory', 'directory', 'command', 'agentWait', 'input']), ['start', 'directory', 'command', 'agentWait', 'input']);
  assert.deepEqual(kinds(['agentStart', 'agentSend:from']), ['ask', 'hand'], 'a hand-over is never folded into the question');
  assert.deepEqual(kinds(['agentSend']), ['agentSend'], 'a message to one session is not “ask everyone”');
  assert.deepEqual(repeatMarks(groupStops(blocksOf(['log', 'loop', 'input', 'loop', 'wait', 'loopEnd', 'loopEnd', 'log', 'loopEnd']))), ['', 'open', 'inside', 'inside', 'inside', 'inside', 'close', '', '']);
});

test('new ready-made trips ask for the write-up explicitly, and the engine accepts them', async () => {
  const { loadWorkflowDocument, groupStops } = await load();
  const { TEMPLATES } = await import('../src/js/templates.js');
  const { assertValidResultReferences } = await import('../src/js/workflow-document.mjs');
  const { blocks } = loadWorkflowDocument({ id: 't', name: 't', defaultDirectory: '.', blocks: structuredClone(TEMPLATES.find(t => t.id === 'tpl-multi-account').blocks) }, {}).document;
  assertValidResultReferences(blocks);
  const stops = groupStops(blocks), last = stops.at(-1);
  assert.deepEqual(stops.map(stop => stop.kind), ['start', 'ask', 'join', 'hand'], 'the same road as before');
  assert.equal(last.send.params.expectResult, true);
  assert.deepEqual([last.blocks[1].type, last.blocks[1].params.idleMs, last.blocks[1].params.resultName], ['agentJoin', 0, 'write-up']);
});

test('opening and writing a workflow keeps every value, however odd', async () => {
  const { loadWorkflowDocument, groupStops, flattenStops } = await load();
  const odd = {
    id: 'odd', name: 'Odd "quotes" & <tags> 長い名前', defaultDirectory: '.', blocks: [
      { id: 'a', type: 'agentStart', params: { profileId: 'account-not-on-this-pc', settleMs: 8001 } },
      { id: 'b', type: 'agentSend', params: { profileId: '@workflow-agents', text: 'line one\nline two "quoted"', pressEnter: true, expectResult: true, handoffFrom: '' } },
      { id: 'c', type: 'agentJoin', params: { idleMs: 0, pattern: 'a|b', timeoutMs: 1234567, onIncomplete: 'stop', resultName: 'answers' } },
      { id: 'd', type: 'command', params: { command: 'echo "a b"' } },
      { id: 'e', type: 'wait', params: { duration: 0.25, unit: 'hours' } },
    ],
  };
  for (const document of [odd, ...Object.values(WORKFLOWS)]) {
    const first = loadWorkflowDocument(structuredClone(document), {}).document;
    first.blocks = flattenStops(groupStops(first.blocks));
    for (const [i, block] of document.blocks.entries()) {
      assert.equal(first.blocks[i].type, block.type);
      for (const [key, value] of Object.entries(block.params)) assert.deepEqual(first.blocks[i].params[key], value, `${block.type}.${key}`);
    }
    const second = loadWorkflowDocument(structuredClone(first), {}).document;
    assert.deepEqual(second, first);
  }
});

test('getting on and off edits only the seat, and never who gets the answers', async () => {
  const { boardAccount, alightBlock, crewOf } = await load();
  let n = 0;
  const make = type => ({ id: `new${n++}`, type, params: { profileId: '', settleMs: 8000 } });
  const plan = [
    { id: 'dir', type: 'directory', params: { path: '.' } },
    { id: 'ask', type: 'agentSend', params: { profileId: '@workflow-agents', text: 'q' } },
    { id: 'j', type: 'agentJoin', params: { resultName: 'r' } },
    { id: 'hand', type: 'agentSend', params: { profileId: '', text: 'h', handoffFrom: 'j' } },
  ];
  const one = boardAccount(plan, 'alpha', make, new Set(['hand'])).blocks;
  assert.deepEqual(one.map(b => b.type), ['directory', 'agentStart', 'agentSend', 'agentJoin', 'agentSend']);
  assert.equal(one[4].params.profileId, 'alpha', 'in a new plan, the first passenger gets the answers until somebody chooses');
  const two = boardAccount(one, 'beta', make).blocks;
  assert.deepEqual(crewOf(two).map(b => b.params.profileId), ['alpha', 'beta']);
  assert.equal(two[5].params.profileId, 'alpha');
  const twice = boardAccount(two, 'alpha', make).blocks;
  assert.equal(crewOf(twice).length, 3, 'one account may take two seats');
  assert.equal(alightBlock(twice, twice[1].id).at(-1).params.profileId, 'alpha', 'still aboard in the other seat');
  assert.equal(alightBlock(two, two[1].id).at(-1).params.profileId, 'alpha', 'nobody else is given the answers');
  assert.equal(alightBlock(one, one[1].id).at(-1).params.profileId, 'alpha');
  assert.equal(plan[3].params.profileId, '', 'the original list is never written to');
  const open = [make('agentStart'), make('agentStart')];
  const filled = boardAccount(open, 'gamma', make);
  assert.equal(filled.seat, open[0].id);
  assert.equal(filled.blocks.length, 2, 'an open seat is taken before a new one is added');
});

const start = (id, profileId) => ({ id, type: 'agentStart', params: { profileId } });
const send = (id, profileId, extra = {}) => ({ id, type: 'agentSend', params: { profileId, text: 'q', handoffFrom: '', ...extra } });
const wait = (id, profileId) => ({ id, type: 'agentWait', params: { profileId } });

test('an empty address somebody saved means the open session, and boarding leaves it alone', async () => {
  const { boardAccount } = await load();
  const saved = [start('a', ''), start('b', ''), send('ask', '@workflow-agents'), { id: 'j', type: 'agentJoin', params: { resultName: 'r' } }, send('hand', '', { handoffFrom: 'j' }), wait('w', '')];
  const both = ['alpha', 'beta'].reduce((blocks, id) => boardAccount(blocks, id, () => assert.fail('both seats were open')).blocks, saved);
  assert.deepEqual(both.map(b => b.params.profileId), ['alpha', 'beta', '@workflow-agents', undefined, '', '']);
  // Of two hand-overs, only the one nobody has touched yet gets the default.
  const two = [...saved, send('hand2', '', { handoffFrom: 'j' })];
  assert.deepEqual(boardAccount(two, 'alpha', null, new Set(['hand2'])).blocks.filter(b => b.params.handoffFrom).map(b => b.params.profileId), ['', 'alpha']);
});

test('letting an account off keeps every address, and the gap is asked about before a run', async () => {
  const { alightBlock, addressTo, gapsIn } = await load();
  const plan = [start('a', 'alpha'), start('b', 'beta'), send('ask', '@workflow-agents'), { id: 'j', type: 'agentJoin', params: { resultName: 'r' } },
    send('hand', 'alpha', { handoffFrom: 'j' }), wait('w', 'alpha')];
  assert.deepEqual(gapsIn(plan), []);
  const off = alightBlock(plan, 'a');
  assert.deepEqual(off, plan.slice(1), 'only the seat is gone');
  assert.deepEqual(gapsIn(off).map(gap => [gap.kind, gap.block?.id]), [['address', 'hand']]);
  // Once somebody has chosen, the wait that belongs to the hand-over follows.
  const chosen = addressTo(off, 'hand', 'beta');
  assert.deepEqual(chosen.slice(-2).map(b => b.params.profileId), ['beta', 'beta']);
  assert.deepEqual(gapsIn(chosen), []);
  assert.deepEqual(gapsIn([start('b', 'beta'), send('one', 'beta'), wait('w', 'alpha')]).map(gap => gap.block.id), ['w'], 'a wait for nobody is a gap too');
  assert.deepEqual(gapsIn([start('b', ''), start('c', ''), send('ask', '@workflow-agents', { text: ' ' })]).map(gap => gap.kind), ['seats', 'question']);
  assert.deepEqual(gapsIn([send('ask', '@workflow-agents')]).map(gap => [gap.kind, gap.count]), [['seats', 1]]);
});

test('a question for one of several is not drawn as asked of everyone', async () => {
  const { groupStops, askedBy } = await load();
  const kinds = blocks => groupStops(blocks).map(stop => stop.kind);
  const two = [start('a', 'alpha'), start('b', 'beta')];
  assert.deepEqual(kinds([...two, send('s', 'alpha')]), ['ask', 'agentSend']);
  assert.equal(groupStops([...two, send('s', 'alpha')])[0].send, undefined);
  assert.deepEqual(kinds([...two, send('s', '')]), ['ask', 'agentSend'], 'the open session is one of them');
  assert.deepEqual(kinds([...two, send('s', '@workflow-agents')]), ['ask']);
  assert.deepEqual(kinds([two[0], send('s', 'alpha')]), ['ask']);
  assert.deepEqual(kinds([two[0], send('s', '')]), ['ask']);
  assert.deepEqual(kinds([two[0], send('s', 'beta')]), ['ask', 'agentSend']);
  const later = [two[0], send('s1', 'alpha'), two[1], send('s2', '@workflow-agents')];
  assert.equal(askedBy(later, later[3]), 2, 'a team message also reaches who was opened earlier');
  assert.deepEqual(kinds([send('h', 'alpha', { handoffFrom: 'j' }), wait('w', 'beta')]), ['hand', 'agentWait'], 'waiting for somebody else is not part of the hand-over');
});

test('undo puts back what was removed and keeps everything done since', async () => {
  const { alightBlock, boardAccount, putBack } = await load();
  const plan = [start('a', 'alpha'), start('b', 'beta'), send('ask', '@workflow-agents'), { id: 'j', type: 'agentJoin', params: { resultName: 'r' } }, send('hand', 'alpha', { handoffFrom: 'j' })];
  const off = alightBlock(plan, 'a');
  assert.deepEqual(putBack(off, plan, ['a']), plan);
  const more = boardAccount(off, 'gamma', () => start('c', '')).blocks.map(b => (b.id === 'ask' ? send('ask', '@workflow-agents', { text: 'written since' }) : b));
  const undone = putBack(more, plan, ['a']);
  assert.deepEqual(undone.map(b => b.id), ['a', 'b', 'c', 'ask', 'j', 'hand']);
  assert.equal(undone[3].params.text, 'written since');
  // A removed stop comes back in its place, with the hand-over that fed on it.
  const cut = plan.filter(b => b.id !== 'j').map(b => (b.id === 'hand' ? send('hand', 'alpha') : b));
  const moved = [cut[1], cut[0], ...cut.slice(2)];
  const again = putBack(moved, plan, ['j']);
  assert.deepEqual(again.map(b => b.id), ['b', 'a', 'ask', 'j', 'hand']);
  assert.equal(again[4].params.handoffFrom, 'j');
  assert.deepEqual(putBack(again, plan, ['j']), again, 'nothing is ever put back twice');
});

test('time reads as people say it and saves as the exact milliseconds', async () => {
  const { unitFor, msToUnit, unitToMs } = await load();
  for (const ms of [0, 1, 999, 1000, 1500, 8001, 59999, 60000, 90000, 120000, 1234567, 3600000]) {
    assert.equal(unitToMs(msToUnit(ms, unitFor(ms)), unitFor(ms)), ms);
  }
  assert.equal(unitFor(120000), 'minutes');
  assert.equal(unitFor(90000), 'seconds');
});
