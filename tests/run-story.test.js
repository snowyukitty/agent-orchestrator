'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/js/run-story.mjs');
const visit = (visitId, blockType, status = 'completed') => ({ visitId, blockType, blockId: `b-${visitId}`, status });
const lane = (laneId, name) => ({ laneId, profileId: `p-${name}`, agent: 'claude', displayName: name, assurance: 'L2-env' });
const result = (id, visitId, lanes, status = 'complete') => ({ id, visitId, name: id, status, lanes });
const run = (patch = {}) => ({ id: 'r', status: 'completed', startedAt: '2026-01-01T00:00:00Z', finishedAt: '2026-01-01T00:01:00Z', blocks: [], results: [], ...patch });

test('the last answer comes first, and people are counted once', async () => {
  const { storyOf } = await load();
  const story = storyOf(run({
    blocks: [visit('1', 'agentStart'), visit('2', 'agentStart'), visit('3', 'agentSend'), visit('4', 'agentJoin'), visit('5', 'agentSend'), visit('6', 'agentJoin')],
    results: [result('research', '4', [lane('a', 'Notes'), lane('b', 'Studio')]), result('write-up', '6', [lane('a', 'Notes')])],
  }));
  assert.deepEqual(story.answers.map(a => a.id), ['write-up', 'research']);
  assert.deepEqual(story.riders.map(r => r.name), ['Notes', 'Studio']);
  assert.equal(story.opened, 2);
  assert.equal(story.unheard, false);
  assert.equal(story.tookMs, 60_000);
});

test('a last question without a stored answer is said to be unheard', async () => {
  const { storyOf } = await load();
  const blocks = [visit('1', 'agentSend'), visit('2', 'agentJoin'), visit('3', 'agentSend'), visit('4', 'agentWait')];
  const results = [result('research', '2', [lane('a', 'Notes')])];
  assert.equal(storyOf(run({ blocks, results })).unheard, true);
  assert.equal(storyOf(run({ blocks: blocks.slice(0, 2), results: [] })).unheard, true);
  // It may still answer while the run is open, and a question never sent was never asked.
  assert.equal(storyOf(run({ blocks, results, status: 'running' })).unheard, false);
  assert.equal(storyOf(run({ blocks: [visit('1', 'agentSend', 'failed')] })).unheard, false);
});

test('it names the stop a run broke off at, and invents no length for a cut-off run', async () => {
  const { storyOf } = await load();
  const story = storyOf(run({ status: 'interrupted', blocks: [visit('1', 'agentStart'), visit('2', 'agentJoin', 'interrupted')] }));
  assert.equal(story.brokeAt.blockType, 'agentJoin');
  assert.equal(story.tookMs, null);
  assert.deepEqual(storyOf(null).answers, []);
});
