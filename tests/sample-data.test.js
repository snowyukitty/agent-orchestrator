const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const sample = require('../src/main/sample-data');
const { SessionRegistry } = require('../src/main/sessions');
const { loadLocalProfiles, ASSURANCE_LABEL, describeProfile } = require('../src/main/agents');

test('sample accounts use the real shapes and the real assurance wording', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-sample-'));
  try {
    const agentsFile = path.join(dir, 'agents.json');
    sample.seedSampleData({ userData: dir, agentsFile });
    const local = loadLocalProfiles(agentsFile).map(describeProfile);
    const routed = sample.ROUTED_SAMPLE_PROFILES.map(describeProfile);
    assert.deepEqual(local.map(p => p.assurance), ['L2-env', 'L2-env', 'L0-native']);
    assert.deepEqual(routed.map(p => p.assurance), ['L1-routed', 'L1-routed']);
    for (const profile of [...local, ...routed]) assert.equal(profile.assuranceLabel, ASSURANCE_LABEL[profile.assurance]);
    assert.equal(fs.readdirSync(path.join(dir, 'workflows')).length, sample.WORKFLOWS.length);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('sample workflows open in the real loader without repairs', async () => {
  const { loadWorkflowDocument } = await import('../src/js/workflow-document.mjs');
  for (const workflow of sample.WORKFLOWS) {
    const { document, diagnostics } = loadWorkflowDocument(workflow);
    assert.deepEqual(diagnostics, []);
    assert.deepEqual(document, workflow);
  }
});

test('sample data refuses to share a process with anything that acts for real', () => {
  const flags = ['--task-host-fixture', '--task-host-qualify', '--confirm-live', '--little-bus-fixture', '--smoke-test', '--self-test', '--visual-test', '--promo-capture'];
  for (const flag of flags) {
    assert.deepEqual(sample.sampleConflicts(['electron', '.', '--sample-data', flag]), [flag]);
    assert.deepEqual(sample.sampleConflicts(['electron', '.', flag]), [], 'each stays usable alone');
  }
  assert.deepEqual(sample.sampleConflicts(['electron', '.', '--sample-data', '--sample-bounds=1,2,3,4']), []);
  // Asked before the storage folder is prepared, or it would be too late.
  const main = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
  assert.ok(main.indexOf('sampleConflicts(process.argv)') < main.indexOf('prepareUserData({'));
  // The live flags the app knows are all on the list.
  for (const [, flag] of main.matchAll(/const \w*(?:LIVE|Fixture|Qualify|Test)\w* = (?:process\.argv\.includes\()?'(--[a-z-]+)'/g)) assert.ok(flags.includes(flag), flag);
});

test('the sample write-up speaks only for the agents that rode', () => {
  const answers = {
    claude: 'The images are far too large. Resize them on upload. Risk: old links keep the big files.',
    gemini: 'Photos are never cached. Set max-age. Risk: a replaced photo stays old for a day.',
  };
  const one = sample.writeUp(answers.claude), two = sample.writeUp(`${answers.gemini}\n${answers.claude}`);
  assert.match(one, /^## Resize photos on upload\n\nOne answer came in/);
  assert.match(two, /Two answers came in/);
  for (const text of [one, two]) assert.doesNotMatch(text, /map|three|everyone/i);
  assert.doesNotMatch(one, /max-age/);
  assert.match(sample.writeUp(''), /nothing to compare/);
});

test('a sample agent answers through the real capture, and nothing has a pid', async () => {
  const { createResultContract } = await import('../src/js/result-handoff.js');
  const killed = [];
  const registry = new SessionRegistry({ pty: sample.createSamplePty({ speed: 200 }), killTree: pid => killed.push(pid) });
  const profile = { id: 'claude-notes', kind: 'local', agent: 'claude', displayName: 'Notes', assurance: 'L2-env' };
  const { id, pid } = registry.create(sample.sampleLaunchSpec(profile, { cwd: sample.SAMPLE_DIRECTORY, workflowSession: true }));
  assert.equal(pid, null);
  const contract = createResultContract({ token: 'r1:l1:run:block', label: 'Notes' });
  const done = registry.waitForOutput(id, {
    afterSeq: 0, timeoutMs: 8000, idleMs: 0,
    capture: { startMarker: contract.startMarker, endMarker: contract.endMarker, maxBytes: 4096 },
  });
  await new Promise(resolve => setTimeout(resolve, 30));
  for (const chunk of ['\x1b[200~', `Look into it.\n${contract.instruction}`, '\x1b[201~', '\r', '\r']) registry.writeStructured(id, chunk);
  const result = await done;
  assert.equal(result.reason, 'match');
  assert.equal(result.capture.complete, true);
  assert.match(result.capture.text, /Resize them on upload/);
  await registry.killAllSequential();
  assert.equal(registry.list()[0].status, 'exited');
  assert.deepEqual(killed, []);
});
