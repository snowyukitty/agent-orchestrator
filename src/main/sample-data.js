// ============================================================
// Sample data: the whole app, alive, with nothing real behind it
//
// `electron . --sample-data` runs the real window, engine, session registry and
// Run Journal on throwaway user data. The accounts are made up and every
// terminal is a small script in this file: no process is started, no account
// is looked up, nothing is typed into a real shell, and the Hibernate step
// only says that it would have. Use it to look at the app, to record it, or to
// try a change without touching your own agents.
// ============================================================
const path = require('node:path');
const agents = require('./agents');
const { ensureDir, writeJsonAtomic } = require('./store');

/** Never opened: only shown. A made-up path keeps pictures free of real ones. */
const SAMPLE_DIRECTORY = 'C:/Samples/photo-site';

const ROUTED = agents.parseDoctorOutput(JSON.stringify([
  { Alias: 'studio', DisplayName: 'Studio', Status: 'ok', AuthenticationStatePresent: true },
  { Alias: 'weekend', DisplayName: 'Weekend', Status: 'ok', AuthenticationStatePresent: true },
]));

const LOCAL = [
  { id: 'claude-notes', agent: 'claude', displayName: 'Notes', command: 'claude', env: { CLAUDE_CONFIG_DIR: 'C:/Samples/accounts/notes' } },
  { id: 'grok-field', agent: 'grok', displayName: 'Field', command: 'grok', env: { GROK_HOME: 'C:/Samples/accounts/field' } },
  { id: 'gemini-library', agent: 'gemini', displayName: 'Library', command: 'gemini' },
];

const ASK = 'The photo page takes four seconds to open. Find out why, on your own. '
  + 'Bring back evidence, risks and one recommendation.';
const HAND = 'Read all the answers. Say where they disagree, then write one plan we can act on.';

const start = profileId => ({ type: 'agentStart', params: { profileId, settleMs: 700 } });
/** The way a trip ends: an explicit write-up, or, as older files do, silence. */
const research = (id, name, profiles, { ask = ASK, timeoutMs = 120000, bySilence = false } = {}) => ({
  formatVersion: 2,
  id,
  name,
  defaultDirectory: SAMPLE_DIRECTORY,
  blocks: [
    { type: 'directory', params: { path: SAMPLE_DIRECTORY } },
    ...profiles.map(start),
    { type: 'agentSend', params: { profileId: '@workflow-agents', text: ask, pressEnter: true, expectResult: true, handoffFrom: '' } },
    { type: 'agentJoin', id: `${id}-answers`, params: { idleMs: 0, pattern: '', timeoutMs, onIncomplete: 'stop', resultName: 'research' } },
    { type: 'agentSend', params: { profileId: profiles[0], text: HAND, pressEnter: true, expectResult: !bySilence, handoffFrom: `${id}-answers` } },
    bySilence
      ? { type: 'agentWait', params: { profileId: profiles[0], idleMs: 2000, pattern: '', timeoutMs } }
      : { type: 'agentJoin', id: `${id}-write-up`, params: { idleMs: 0, pattern: '', timeoutMs, onIncomplete: 'stop', resultName: 'write-up' } },
  ].map((block, index) => ({ id: `${id}-${index}`, ...block })),
});

const WORKFLOWS = [
  research('sample-photo-page', 'Why is the photo page slow?', ['claude-notes', 'codex:studio', 'grok-field']),
  research('sample-pair', 'Two opinions on the map', ['claude-notes', 'codex:studio'], {
    ask: 'Should the photo page keep its map? Give one reason for and one against.', bySilence: true,
  }),
  research('sample-release', 'Release check', ['claude-notes', 'codex:studio', 'grok-field'], {
    ask: 'Release check: is the site ready to go out? Name anything that would stop you.', timeoutMs: 24000,
  }),
  research('sample-everyone', 'Everyone looks at the front page', [
    'claude-notes', 'codex:studio', 'grok-field', 'gemini-library', 'codex:weekend', 'claude-notes', 'codex:studio', 'grok-field',
  ]),
  {
    formatVersion: 2,
    id: 'sample-nightly',
    name: 'Nightly tidy-up',
    defaultDirectory: SAMPLE_DIRECTORY,
    blocks: [
      { id: 'n1', type: 'directory', params: { path: SAMPLE_DIRECTORY } },
      { id: 'n2', type: 'command', params: { command: 'claude --permission-mode bypassPermissions' } },
      { id: 'n3', type: 'agentWait', params: { profileId: '', idleMs: 1000, pattern: '', timeoutMs: 20000 } },
      { id: 'n4', type: 'loop', params: { count: 2 } },
      { id: 'n5', type: 'input', params: { text: 'Tidy one folder.', pressEnter: true } },
      { id: 'n6', type: 'agentWait', params: { profileId: '', idleMs: 2000, pattern: '', timeoutMs: 45000 } },
      { id: 'n7', type: 'loopEnd', params: {} },
      { id: 'n8', type: 'sleep', params: { delay: 2, unit: 'minutes' } },
    ],
  },
];

function seedSampleData({ userData, agentsFile }) {
  for (const profile of LOCAL) agents.saveLocalProfile(agentsFile, profile);
  const dir = ensureDir(path.join(userData, 'workflows'));
  for (const workflow of WORKFLOWS) writeJsonAtomic(path.join(dir, `${workflow.id}.json`), workflow);
}

/** Two finished runs, so the Run Journal has something to show. */
async function seedSampleRuns(journal) {
  const lanes = [
    { laneId: 'lane-1', profileId: 'claude-notes', agent: 'claude', assurance: 'L2-env', label: 'Notes' },
    { laneId: 'lane-2', profileId: 'codex:studio', agent: 'codex', assurance: 'L1-routed', label: 'Studio' },
    { laneId: 'lane-3', profileId: 'grok-field', agent: 'grok', assurance: 'L2-env', label: 'Field' },
  ];
  for (const [workflow, status, came] of [[WORKFLOWS[2], 'failed', 2], [WORKFLOWS[0], 'completed', 3]]) {
    const op = `sample-${workflow.id}`;
    const run = await journal.startRun({ workflow, trigger: { kind: 'manual' }, opId: `${op}-start` });
    const join = workflow.blocks.findIndex(block => block.type === 'agentJoin');
    const store = (block, visitId, name, whole, from, textOf) => journal.storeResult({
      runId: run.id, opId: `${op}-${block.id}`, producerBlockId: block.id, visitId, name, status: whole ? 'complete' : 'partial', lanes: from,
      body: JSON.stringify({
        producerBlockId: block.id, name, status: whole ? 'complete' : 'partial',
        lanes: from.map((lane, position) => ({ ...lane, text: textOf(lane, position), complete: !!textOf(lane, position), truncated: false })),
      }),
    });
    for (const [index, block] of workflow.blocks.entries()) {
      if (status === 'failed' && index > join) break;
      const visit = await journal.startBlock({
        runId: run.id, opId: `${op}-b${index}`, block: { id: block.id, index, type: block.type, iterationPath: [] },
      });
      if (index === join) await store(block, visit.visitId, 'research', came === lanes.length, lanes, (lane, position) => (position < came ? answer(lane.agent) : ''));
      else if (block.type === 'agentJoin') await store(block, visit.visitId, 'write-up', true, lanes.slice(0, 1), () => writeUp(lanes.slice(0, came).map(lane => answer(lane.agent)).join('\n')));
      await journal.finishBlock({
        runId: run.id, visitId: visit.visitId, opId: `${op}-e${index}`,
        status: status === 'failed' && index === join ? 'failed' : 'completed',
        reasonCode: status === 'failed' && index === join ? 'block-error' : null,
      });
    }
    await journal.finishRun({ runId: run.id, opId: `${op}-finish`, status });
  }
}

/** What session:create needs, without looking for a program to start. */
function sampleLaunchSpec(profile, { cwd, workflowSession, sessionMode }) {
  return {
    file: 'sample',
    args: [],
    env: { SAMPLE_AGENT: profile.agent, SAMPLE_ROUTED: profile.kind === 'routed' ? '1' : '' },
    cwd,
    profileId: profile.id,
    agent: profile.agent,
    label: profile.displayName,
    assurance: agents.describeProfile(profile).assurance,
    resultInputCapable: workflowSession === true,
    sessionMode,
  };
}

// ── Simulated terminals ──────────────────────────────────────

const WORK = {
  claude: ['Reading src/pages/photos.html', '142 images load before first paint', 'Checking image sizes', 'Largest file: 6.2 MB, shown at 320 px', 'Writing the answer'],
  codex: ['npm run build', 'Bundle 1.9 MB, 71% unused on this page', 'Tracing requests', 'Gallery waits for the map library', 'Writing the answer'],
  grok: ['Opening the page on a slow connection', '4.1 s to the first photo', 'Trying again without the map', '1.3 s', 'Comparing both runs'],
  gemini: ['Looking at the cache headers', 'Photos are fetched again on every visit', 'Reading the server config', 'No max-age is set', 'Writing the answer'],
  shell: ['Looking around', 'Tidying', 'Done'],
};

function answer(kind) {
  return {
    claude: 'The images are far too large. Resize them on upload. Risk: old links keep the big files.',
    codex: 'The gallery waits for the map library. Load the map after the photos. Risk: the map jumps in late.',
    grok: 'Without the map the first photo is there in 1.3 s instead of 4.1 s. Load the map last.',
    gemini: 'Photos are never cached. Set max-age. Risk: a replaced photo stays old for a day.',
  }[kind] || 'Done.';
}

const POINTS = {
  grok: ['Load the map last', 'The first photo then came after 1.3 s instead of 4.1 s.', ''],
  codex: ['Let the gallery stop waiting for the map', 'The photos do not need the map library.', 'the map jumps in late'],
  claude: ['Resize photos on upload', 'The largest is 6.2 MB, shown at 320 px.', 'old links keep the big files'],
  gemini: ['Let browsers keep the photos', 'No max-age is set today.', 'a replaced photo stays old for a day'],
};

/** The write-up says only what the answers in front of it said. */
function writeUp(given) {
  const heard = Object.keys(POINTS).filter(kind => given.includes(answer(kind)));
  if (!heard.length) return 'No answers came with this, so there is nothing to compare.';
  const count = ['One answer came in, so nobody has checked it yet.', 'Two answers came in.', 'Three answers came in.', 'Four answers came in.'][heard.length - 1];
  const open = heard.map(kind => POINTS[kind][2]).filter(Boolean);
  return [`## ${POINTS[heard[0]][0]}`, '', count, '',
    ...heard.map((kind, index) => `${index + 1}. **${POINTS[kind][0]}.** ${POINTS[kind][1]}`),
    ...(open.length ? ['', `Still open: ${open.join(', and ')}.`] : [])].join('\n');
}

/** Seconds between lines. The third number is one long, honest silence. */
const PACE = { claude: [1.1, 0], codex: [1.6, 0], grok: [1.7, 14], gemini: [1.9, 0], shell: [0.5, 0] };

class SampleTerminal {
  constructor(env, { command = '', speed = 1 } = {}) {
    this.pid = null; // Nothing to kill: a made-up number could belong to someone.
    this.kind = env.SAMPLE_AGENT || 'shell';
    this.routed = env.SAMPLE_ROUTED === '1';
    this.speed = speed;
    this.data = new Set();
    this.exits = new Set();
    this.timers = new Set();
    this.buffer = '';
    this.pasting = false;
    this.turn = 0;
    this.open = true;
    this.agentRunning = !this.routed && this.kind !== 'shell';
    this.after(60, () => {
      this.line('\x1b[90mSample data. Nothing is really running here.\x1b[0m');
      if (this.routed) this.line('account shell ready');
      else if (this.agentRunning) this.greet();
      else if (command) this.submit(command);
      else this.say('photo-site> ');
    });
  }

  onData(listener) { this.data.add(listener); return { dispose: () => this.data.delete(listener) }; }
  onExit(listener) { this.exits.add(listener); return { dispose: () => this.exits.delete(listener) }; }
  resize() {}

  after(ms, run) {
    const timer = setTimeout(() => { this.timers.delete(timer); if (this.open) run(); }, ms / this.speed);
    this.timers.add(timer);
  }

  say(text) { for (const listener of [...this.data]) listener(text); }
  line(text) { this.say(`${text}\r\n`); }
  greet() { this.line(`${this.kind} is ready. \x1b[90m(sample)\x1b[0m`); this.say('\x1b[?2004h› '); }

  write(text) {
    if (!this.open) return;
    // Bracketed paste: a line break inside it belongs to the text.
    for (const part of String(text).split(/(\x1b\[20[01]~)/)) {
      if (part === '\x1b[200~' || part === '\x1b[201~') {
        this.pasting = part === '\x1b[200~';
        if (this.pasting) this.say('[pasted text] ');
        continue;
      }
      if (this.pasting) { this.buffer += part.replaceAll('\r', '\n'); continue; }
      for (const char of part) {
        if (char === '\x03') { this.buffer = ''; this.turn++; this.line('^C'); } else if (char === '\x7f') {
          if (this.buffer) { this.buffer = this.buffer.slice(0, -1); this.say('\b \b'); }
        } else if (char === '\r') {
          const typed = this.buffer.trim();
          this.buffer = '';
          if (typed) { this.line(''); this.submit(typed); }
        } else if (char >= ' ') { this.buffer += char; this.say(char); }
      }
    }
  }

  submit(typed) {
    if (/^(?:\/exit|exit)$/.test(typed)) { this.kill(); return; }
    if (!this.agentRunning) {
      if (this.routed && typed.startsWith('codex')) { this.agentRunning = true; this.greet(); return; }
      if (/^(?:claude|codex|grok|gemini)\b/.test(typed)) {
        this.kind = typed.match(/^\w+/)[0];
        this.agentRunning = true;
        this.greet();
        return;
      }
      this.line(typed.replace(/^echo\s+/, ''));
      this.say('photo-site> ');
      return;
    }
    this.work(typed);
  }

  work(prompt) {
    const turn = ++this.turn;
    const token = prompt.match(/"@@AO-RESULT-V1:START:" \+ "([A-Za-z0-9._:-]+)" \+ "@@"/)?.[1];
    this.line(`\x1b[33m› ${prompt.split('\n')[0].slice(0, 220)}\x1b[0m`);
    if (/^ping\b/.test(prompt)) { this.after(500, () => this.line('ok')); return; }
    const [pace, silence] = PACE[this.kind] || PACE.shell;
    // In the release check one agent never comes back, so the wait runs out.
    const never = this.kind === 'grok' && /^Release check/.test(prompt);
    const lines = WORK[this.kind] || WORK.shell;
    let at = 700;
    lines.forEach((text, index) => {
      at += pace * 1000 * (0.7 + ((index * 7 + this.kind.length) % 5) / 6);
      // A write-up nobody asked an explicit result for pauses in the middle,
      // which is what makes silence such poor evidence.
      if (index === 3) at += (!token && /AO-HANDOFF-V1/.test(prompt) ? 5 : silence) * 1000;
      if (never && index > 1) return;
      this.after(at, () => { if (turn === this.turn) this.line(text); });
    });
    if (never) return;
    this.after(at + pace * 900, () => {
      if (turn !== this.turn) return;
      if (token) {
        this.line(`@@AO-RESULT-V1:START:${token}@@`);
        for (const text of (/AO-HANDOFF-V1/.test(prompt) ? writeUp(prompt) : answer(this.kind)).split('\n')) this.line(text);
        this.line(`@@AO-RESULT-V1:END:${token}@@`);
      } else this.line(answer(this.kind));
      this.say('› ');
    });
  }

  kill() {
    if (!this.open) return;
    this.open = false;
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    setImmediate(() => { for (const listener of [...this.exits]) listener({ exitCode: 0 }); });
  }
}

/** Same shape as node-pty's `spawn`, with a script behind it. */
function createSamplePty({ speed = 1 } = {}) {
  return {
    spawn: (_file, args = [], options = {}) => new SampleTerminal(options.env || {}, {
      command: args[args.length - 1] || '', speed,
    }),
  };
}

/** Modes that act on this computer, or make a folder of their own. */
const NOT_WITH_SAMPLE = [
  '--task-host-fixture', '--task-host-qualify', '--confirm-live', '--little-bus-fixture',
  '--smoke-test', '--self-test', '--visual-test', '--promo-capture',
];
const sampleConflicts = argv => (argv.includes('--sample-data') ? NOT_WITH_SAMPLE.filter(flag => argv.includes(flag)) : []);
/** The window looks for this code and says it in the person's language. */
const SAMPLE_FILES_REFUSED = 'sample-files-refused: the sample window does not open or write files of yours';

module.exports = {
  SAMPLE_FILES_REFUSED, sampleConflicts,
  writeUp,
  ROUTED_SAMPLE_PROFILES: ROUTED, SAMPLE_DIRECTORY, SampleTerminal, WORKFLOWS,
  createSamplePty, sampleLaunchSpec, seedSampleData, seedSampleRuns,
};
