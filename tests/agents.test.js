// Unit tests for agent profiles: validation, the credential boundary,
// launch-spec construction, and the ai-agent-entrypoint integration.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const agents = require('../src/main/agents');

function tmpFile(name = 'agents.json') {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'agents-orch-')), name);
}

const CLAUDE_WORK = {
  id: 'claude-work',
  agent: 'claude',
  displayName: 'Claude · work',
  env: { CLAUDE_CONFIG_DIR: 'C:/state/claude-work' },
};

// ── The credential boundary ──────────────────────────────────

test('env rejects credential-shaped keys with actionable guidance', () => {
  const rejected = [
    'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'XAI_API_KEY', 'GEMINI_API_KEY',
    'CODEX_ACCESS_TOKEN', 'GITHUB_TOKEN', 'MY_SECRET', 'DB_PASSWORD',
    'AWS_SECRET_ACCESS_KEY', 'SOME_CREDENTIAL', 'apikey', 'private_key',
  ];
  for (const key of rejected) {
    assert.throws(
      () => agents.assertSafeEnv({ [key]: 'x' }),
      /looks like a credential/,
      `${key} should be rejected`
    );
  }
});

test('env accepts the state-home variables account switching actually needs', () => {
  const safe = {
    CLAUDE_CONFIG_DIR: 'C:/state/claude-work',
    GROK_HOME: 'C:/state/grok',
    GEMINI_CONFIG_DIR: 'C:/state/gemini',
    NO_COLOR: '1',
  };
  assert.deepEqual(agents.assertSafeEnv(safe), safe);
});

test('env rejects malformed variable names and non-objects', () => {
  assert.throws(() => agents.assertSafeEnv({ 'has space': 'x' }), /Invalid environment variable name/);
  assert.throws(() => agents.assertSafeEnv({ '1LEADING': 'x' }), /Invalid environment variable name/);
  assert.throws(() => agents.assertSafeEnv('nope'), /must be an object/);
  assert.throws(() => agents.assertSafeEnv([1, 2]), /must be an object/);
  assert.deepEqual(agents.assertSafeEnv(null), {});
  assert.deepEqual(agents.assertSafeEnv(undefined), {});
});

test('local env cannot construct Codex account routing', () => {
  for (const key of ['CODEX_HOME', 'CODEX_SQLITE_HOME', 'codex_home']) {
    assert.throws(
      () => agents.assertSafeEnv({ [key]: 'C:/state/codex-a' }),
      /owned by ai-agent-entrypoint/
    );
  }
});

test('env coerces values to strings', () => {
  assert.deepEqual(agents.assertSafeEnv({ NO_COLOR: 1, EMPTY: null }), { NO_COLOR: '1', EMPTY: '' });
});

// ── Profile normalization ────────────────────────────────────

test('normalizeProfile fills the agent default command', () => {
  const p = agents.normalizeProfile(CLAUDE_WORK);
  assert.equal(p.command, 'claude');
  assert.equal(p.kind, 'local');
  assert.equal(p.agent, 'claude');
});

test('normalizeProfile keeps an explicit command', () => {
  const p = agents.normalizeProfile({ ...CLAUDE_WORK, command: 'claude --permission-mode bypassPermissions' });
  assert.equal(p.command, 'claude --permission-mode bypassPermissions');
});

test('normalizeProfile rejects bad ids, unknown agents, and missing names', () => {
  assert.throws(() => agents.normalizeProfile({ ...CLAUDE_WORK, id: '' }), /Profile id/);
  assert.throws(() => agents.normalizeProfile({ ...CLAUDE_WORK, id: 'has space' }), /Profile id/);
  assert.throws(() => agents.normalizeProfile({ ...CLAUDE_WORK, id: '../escape' }), /Profile id/);
  assert.throws(() => agents.normalizeProfile({ ...CLAUDE_WORK, agent: 'skynet' }), /Unknown agent/);
  for (const inheritedName of ['constructor', 'toString', '__proto__']) {
    assert.throws(
      () => agents.normalizeProfile({ ...CLAUDE_WORK, agent: inheritedName }),
      /Unknown agent/
    );
  }
  assert.throws(() => agents.normalizeProfile({ ...CLAUDE_WORK, displayName: '  ' }), /display name/);
  assert.throws(() => agents.normalizeProfile(null), /must be an object/);
});

test('local profiles cannot use the routed Codex identity namespace', () => {
  assert.throws(
    () => agents.normalizeProfile({ ...CLAUDE_WORK, id: 'codex:a' }),
    /reserved "codex:" namespace/
  );
  assert.throws(
    () => agents.normalizeProfile({ ...CLAUDE_WORK, id: 'CoDeX:a' }),
    /reserved "codex:" namespace/
  );
  assert.throws(
    () => agents.normalizeProfile({ ...CLAUDE_WORK, agent: 'codex' }),
    /Local Codex profiles are not allowed/
  );
});

// ── Local profile store ──────────────────────────────────────

test('local profiles round-trip through disk', () => {
  const file = tmpFile();
  assert.deepEqual(agents.loadLocalProfiles(file), []);

  agents.saveLocalProfile(file, CLAUDE_WORK);
  agents.saveLocalProfile(file, { ...CLAUDE_WORK, id: 'claude-personal', displayName: 'Claude · personal', env: { CLAUDE_CONFIG_DIR: 'C:/state/claude-personal' } });

  const loaded = agents.loadLocalProfiles(file);
  assert.deepEqual(loaded.map(p => p.id), ['claude-work', 'claude-personal']);
  // Two accounts of the same agent must keep distinct state homes.
  assert.notEqual(loaded[0].env.CLAUDE_CONFIG_DIR, loaded[1].env.CLAUDE_CONFIG_DIR);
});

test('saving an existing id replaces rather than duplicates', () => {
  const file = tmpFile();
  agents.saveLocalProfile(file, CLAUDE_WORK);
  agents.saveLocalProfile(file, { ...CLAUDE_WORK, displayName: 'Claude · day job' });
  const loaded = agents.loadLocalProfiles(file);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].displayName, 'Claude · day job');
});

test('omitting env on an update keeps the stored value; {} clears it', () => {
  // Env values never reach the renderer, so the editor cannot echo them back
  // on a rename. Omission has to mean "unchanged".
  const file = tmpFile();
  agents.saveLocalProfile(file, CLAUDE_WORK);

  const renamed = agents.saveLocalProfile(file, { id: 'claude-work', agent: 'claude', displayName: 'Claude · day job' });
  assert.deepEqual(renamed.env, { CLAUDE_CONFIG_DIR: 'C:/state/claude-work' });

  const cleared = agents.saveLocalProfile(file, { id: 'claude-work', agent: 'claude', displayName: 'Claude · day job', env: {} });
  assert.deepEqual(cleared.env, {});
  // Clearing the account selection must show up honestly in the assurance level.
  assert.equal(agents.describeProfile(cleared).assurance, agents.ASSURANCE.NATIVE);
});

test('a brand-new profile with no env is native, not silently inherited', () => {
  const file = tmpFile();
  const created = agents.saveLocalProfile(file, { id: 'fresh', agent: 'claude', displayName: 'Fresh' });
  assert.deepEqual(created.env, {});
});

test('deleteLocalProfile removes only the named profile', () => {
  const file = tmpFile();
  agents.saveLocalProfile(file, CLAUDE_WORK);
  agents.saveLocalProfile(file, { ...CLAUDE_WORK, id: 'grok-main', agent: 'grok', displayName: 'Grok' });

  assert.equal(agents.deleteLocalProfile(file, 'claude-work'), true);
  assert.deepEqual(agents.loadLocalProfiles(file).map(p => p.id), ['grok-main']);
  assert.equal(agents.deleteLocalProfile(file, 'nonexistent'), false);
});

test('one malformed stored profile does not hide the others', () => {
  const file = tmpFile();
  fs.writeFileSync(file, JSON.stringify({
    schemaVersion: 1,
    profiles: [CLAUDE_WORK, { id: 'broken', agent: 'nope', displayName: 'x' }, { ...CLAUDE_WORK, id: 'grok-main', agent: 'grok' }],
  }));
  const errors = [];
  const loaded = agents.loadLocalProfiles(file, (id) => errors.push(id));
  assert.deepEqual(loaded.map(p => p.id), ['claude-work', 'grok-main']);
  assert.deepEqual(errors, ['broken']);
});

test('entries the current rules reject survive saves and are removable by id', () => {
  // A legacy local Codex profile written by an older version no longer
  // normalizes. It must be skipped at load but never destroyed by a rewrite.
  const file = tmpFile();
  const legacyCodex = {
    id: 'codex-old', agent: 'codex', displayName: 'Codex · legacy',
    env: { CODEX_HOME: 'C:/state/codex-old' },
  };
  fs.writeFileSync(file, JSON.stringify({
    schemaVersion: 1,
    profiles: [legacyCodex, CLAUDE_WORK],
  }));

  assert.deepEqual(agents.loadLocalProfiles(file).map(p => p.id), ['claude-work']);

  // Saving an unrelated profile rewrites the file but keeps the legacy entry.
  agents.saveLocalProfile(file, { ...CLAUDE_WORK, id: 'grok-main', agent: 'grok', displayName: 'Grok', env: {} });
  let stored = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(stored.profiles.some(p => p.id === 'codex-old'), 'legacy entry preserved on save');

  // Deleting an unrelated profile also keeps it.
  assert.equal(agents.deleteLocalProfile(file, 'grok-main'), true);
  stored = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(stored.profiles.some(p => p.id === 'codex-old'), 'legacy entry preserved on delete');

  // Deleting the legacy entry itself works, by id.
  assert.equal(agents.deleteLocalProfile(file, 'codex-old'), true);
  stored = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(!stored.profiles.some(p => p.id === 'codex-old'));
  assert.deepEqual(agents.loadLocalProfiles(file).map(p => p.id), ['claude-work']);
});

test('a saved profile file never contains a credential-shaped key', () => {
  const file = tmpFile();
  assert.throws(
    () => agents.saveLocalProfile(file, { ...CLAUDE_WORK, env: { ANTHROPIC_API_KEY: 'sk-live-123' } }),
    /looks like a credential/
  );
  assert.equal(fs.existsSync(file), false, 'nothing should have been written');
});

// ── Entrypoint discovery ─────────────────────────────────────

test('resolveEntrypointPath prefers the configured path, then a sibling', () => {
  const exists = (p) => p.replace(/\\/g, '/').includes('/workspace/ai-agent-entrypoint/bin/');
  assert.equal(
    agents.resolveEntrypointPath({ configured: 'C:/workspace/ai-agent-entrypoint', appRoot: 'C:/elsewhere/app', exists }),
    'C:/workspace/ai-agent-entrypoint'
  );
  assert.equal(
    agents.resolveEntrypointPath({ appRoot: 'C:/workspace/agent-orchestrator', exists }).replace(/\\/g, '/'),
    'C:/workspace/ai-agent-entrypoint'
  );
  assert.equal(agents.resolveEntrypointPath({ appRoot: 'C:/nowhere', exists: () => false }), null);
});

test('an invalid configured entrypoint fails closed instead of using a sibling', () => {
  const exists = (p) => p.replace(/\\/g, '/').includes('/workspace/ai-agent-entrypoint/bin/');
  assert.equal(
    agents.resolveEntrypointPath({
      configured: 'C:/wrong/ai-agent-entrypoint',
      appRoot: 'D:/workspace/agents-orchestrator',
      exists,
    }),
    null
  );
});

/** A doctor report as ai-agent-entrypoint actually emits it. */
const DOCTOR_REPORT = {
  Alias: 'a',
  DisplayName: 'Codex A',
  Assurance: 'L1 ready when invoked through run/login/status',
  Status: 'ok',
  Home: 'C:/private/vault/codex-accounts/a',
  ManifestPath: 'C:/Users/someone/AppData/Local/ai-agent-entrypoint/accounts.json',
  ConfigPresent: true,
  CredentialStore: 'file',
  AuthenticationStatePresent: true,
  Errors: [],
  Warnings: [],
};

test('sanitizeDoctorReport drops canonical account-home paths', () => {
  const clean = agents.sanitizeDoctorReport(DOCTOR_REPORT);
  const serialized = JSON.stringify(clean);

  assert.equal(clean.id, 'codex:a');
  assert.equal(clean.kind, 'routed');
  assert.equal(clean.alias, 'a');
  assert.equal(clean.displayName, 'Codex A');
  assert.equal(clean.assurance, agents.ASSURANCE.ROUTED);
  assert.equal(clean.authenticated, true);

  // These are secret-adjacent per ai-agent-entrypoint and must not escape.
  assert.equal(clean.Home, undefined);
  assert.equal(clean.ManifestPath, undefined);
  assert.ok(!serialized.includes('vault'));
  assert.ok(!serialized.includes('accounts.json'));
  assert.ok(!serialized.includes('AppData'));
});

test('sanitizeDoctorReport carries the health signal through', () => {
  const bad = agents.sanitizeDoctorReport({
    ...DOCTOR_REPORT, Alias: 'c', Status: 'error',
    AuthenticationStatePresent: false,
    Errors: ['Home C:/private/vault/codex-c is missing'],
    Warnings: ['ManifestPath=C:/private/vault/accounts.json'],
  });
  assert.equal(bad.status, 'error');
  assert.equal(bad.authenticated, false);
  assert.equal(bad.errors.length, 1);
  assert.equal(bad.warnings.length, 1);
  assert.ok(!JSON.stringify(bad).includes('private'));
  assert.ok(!JSON.stringify(bad).includes('AppData'));
  assert.equal(agents.sanitizeDoctorReport({
    ...DOCTOR_REPORT,
    Status: 'C:/private/status',
  }).status, 'unknown');
  assert.equal(agents.sanitizeDoctorReport({ Alias: '' }), null);
  assert.equal(agents.sanitizeDoctorReport({ Alias: '../escape' }), null);
  assert.equal(agents.sanitizeDoctorReport(null), null);
});

test('parseDoctorOutput handles the array doctor always returns', () => {
  const many = agents.parseDoctorOutput(JSON.stringify([
    DOCTOR_REPORT, { ...DOCTOR_REPORT, Alias: 'b', DisplayName: 'Codex B' },
  ]));
  assert.deepEqual(many.map(p => p.id), ['codex:a', 'codex:b']);
  // Tolerate a single object too.
  assert.deepEqual(agents.parseDoctorOutput(JSON.stringify(DOCTOR_REPORT)).map(p => p.id), ['codex:a']);
});

test('discovery reports a missing entrypoint instead of throwing', async () => {
  const r = await agents.discoverRoutedProfiles({ entrypointPath: null });
  assert.deepEqual(r.profiles, []);
  assert.match(r.error, /not found/);
  assert.match(r.error, /Agents → Where these accounts come from/);
});

test('discovery surfaces a failed doctor run as an error, not a crash', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agents-orch-ep-'));
  fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
  fs.writeFileSync(agents.entrypointScript(dir), '# fake');

  const run = (_file, _args, _opts, cb) => cb(
    new Error('AAE_MANIFEST_INVALID'),
    '',
    'manifest C:/private/vault/accounts.json is invalid'
  );
  const r = await agents.discoverRoutedProfiles({ entrypointPath: dir, run });
  assert.deepEqual(r.profiles, []);
  assert.match(r.error, /trusted terminal/);
  assert.ok(!r.error.includes('AppData'));
});

test('discovery parses a successful doctor run', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agents-orch-ep-'));
  fs.mkdirSync(path.join(dir, 'bin'), { recursive: true });
  fs.writeFileSync(agents.entrypointScript(dir), '# fake');

  const run = (file, args, _opts, cb) => {
    assert.equal(file, 'pwsh');
    assert.deepEqual(args.slice(-4), ['codex', 'doctor', '--all', '--json']);
    cb(null, JSON.stringify([DOCTOR_REPORT]), '');
  };
  const r = await agents.discoverRoutedProfiles({ entrypointPath: dir, run });
  assert.equal(r.error, null);
  assert.deepEqual(r.profiles.map(p => p.id), ['codex:a']);
});

// ── Launch specs ─────────────────────────────────────────────

test('a local profile launches PowerShell with its env overlaid', () => {
  const spec = agents.buildLaunchSpec(CLAUDE_WORK, {
    baseEnv: { PATH: '/bin', EXISTING: 'keep' },
    defaultCwd: 'C:/work',
  });
  assert.equal(spec.file, 'powershell.exe');
  assert.deepEqual(spec.args, ['-NoExit', '-Command', 'claude']);
  assert.equal(spec.env.CLAUDE_CONFIG_DIR, 'C:/state/claude-work');
  assert.equal(spec.env.EXISTING, 'keep', 'inherited variables survive');
  assert.equal(spec.cwd, 'C:/work');
  assert.equal(spec.assurance, agents.ASSURANCE.ENV);
  assert.equal(spec.agent, 'claude');
  assert.equal(spec.resultInputCapable, false, 'manual sessions cannot receive generated results');
});

test('a local workflow session exits with its direct agent and is result-input capable', () => {
  const spec = agents.buildLaunchSpec({
    ...CLAUDE_WORK,
    command: 'claude --model claude-sonnet-4-5 --add-dir C:/work',
  }, {
    baseEnv: {},
    workflowSession: true,
  });
  assert.deepEqual(spec.args, [
    '-Command',
    'claude --model claude-sonnet-4-5 --add-dir C:/work',
  ]);
  assert.ok(!spec.args.includes('-NoExit'));
  assert.equal(spec.resultInputCapable, true);
});

test('custom shell syntax cannot gain structured result input capability', () => {
  const unsafe = [
    'claude; powershell',
    'claude | Out-File result.txt',
    'claude && grok',
    'claude $(Get-Content prompt.txt)',
    'claude `whoami`',
    'claude > result.txt',
    'powershell -Command claude',
    'claude --model "spaced value"',
  ];
  for (const command of unsafe) {
    const spec = agents.buildLaunchSpec({ ...CLAUDE_WORK, command }, {
      baseEnv: {},
      workflowSession: true,
    });
    assert.equal(spec.resultInputCapable, false, command);
    assert.ok(!spec.args.includes('-NoExit'), command);
  }
  assert.equal(agents.isConservativeAgentInvocation('claude --model sonnet', 'claude'), true);
  assert.equal(agents.isConservativeAgentInvocation('grok --model grok-4', 'claude'), false);
});

test('a workflow shell profile is never result-input capable', () => {
  const spec = agents.buildLaunchSpec({
    id: 'plain-shell',
    agent: 'shell',
    displayName: 'Plain shell',
    command: '',
  }, {
    baseEnv: {},
    workflowSession: true,
  });
  assert.deepEqual(spec.args, []);
  assert.equal(spec.resultInputCapable, false);
});

test('two accounts of one agent produce different child environments', () => {
  const work = agents.buildLaunchSpec(CLAUDE_WORK, { baseEnv: {} });
  const personal = agents.buildLaunchSpec(
    { ...CLAUDE_WORK, id: 'claude-personal', displayName: 'Claude · personal', env: { CLAUDE_CONFIG_DIR: 'C:/state/claude-personal' } },
    { baseEnv: {} }
  );
  assert.notEqual(work.env.CLAUDE_CONFIG_DIR, personal.env.CLAUDE_CONFIG_DIR);
});

test('a profile with no env overrides is honestly labelled native, not L2', () => {
  const spec = agents.buildLaunchSpec({ id: 'plain', agent: 'claude', displayName: 'Claude (native)' }, { baseEnv: {} });
  assert.equal(spec.assurance, agents.ASSURANCE.NATIVE);
});

test('cosmetic or wrong-agent env flags do not claim L2 account selection', () => {
  const flagsOnly = agents.buildLaunchSpec(
    { id: 'flags', agent: 'claude', displayName: 'Flags', env: { NO_COLOR: '1' } },
    { baseEnv: {} }
  );
  const wrongHome = agents.buildLaunchSpec(
    { id: 'wrong-home', agent: 'claude', displayName: 'Wrong home', env: { GROK_HOME: 'C:/state/grok' } },
    { baseEnv: {} }
  );
  assert.equal(flagsOnly.assurance, agents.ASSURANCE.NATIVE);
  assert.equal(wrongHome.assurance, agents.ASSURANCE.NATIVE);
});

test('a profile cwd wins over the workflow default', () => {
  const spec = agents.buildLaunchSpec({ ...CLAUDE_WORK, cwd: 'C:/repo' }, { baseEnv: {}, defaultCwd: 'C:/work' });
  assert.equal(spec.cwd, 'C:/repo');
});

const ROUTED = { id: 'codex:a', kind: 'routed', agent: 'codex', alias: 'a', displayName: 'Codex A' };

test('a routed profile launches through agent-entrypoint codex shell', () => {
  const spec = agents.buildLaunchSpec(ROUTED, {
    baseEnv: { PATH: '/bin' },
    entrypointPath: 'C:/AI_Projects/ai-agent-entrypoint',
    exists: () => true,
  });
  assert.equal(spec.file, 'pwsh.exe');
  assert.deepEqual(spec.args.slice(-3), ['codex', 'shell', 'a']);
  assert.ok(spec.args.includes('-NoProfile'));
  assert.equal(spec.assurance, agents.ASSURANCE.ROUTED);
  assert.equal(spec.resultInputCapable, false, 'manual routed tabs remain account shells');
  // We must not construct the account environment ourselves; the entrypoint owns it.
  assert.equal(spec.env.CODEX_HOME, undefined);
  assert.equal(spec.env.CODEX_SQLITE_HOME, undefined);
  assert.deepEqual(spec.env, { PATH: '/bin' });
});

test('routed sessions prefer the MSI PowerShell 7 over the Store build on PATH', () => {
  const msi = path.join('C:/Program Files', 'PowerShell', '7', 'pwsh.exe');
  assert.equal(agents.resolvePwsh({ env: { ProgramFiles: 'C:/Program Files' }, exists: p => p === msi }), msi);
  assert.equal(agents.resolvePwsh({ env: { ProgramFiles: 'C:/Program Files' }, exists: () => false }), 'pwsh.exe');
  assert.equal(agents.resolvePwsh({ env: {}, exists: () => true }), 'pwsh.exe');

  const notifyScriptPath = path.resolve('C:/app/codex-notify.ps1');
  const direct = agents.buildLaunchSpec(ROUTED, {
    baseEnv: {}, entrypointPath: 'C:/ep', notifyScriptPath, exists: () => true,
    sessionMode: 'direct-agent', pwsh: msi,
  });
  assert.equal(direct.file, msi);
  assert.ok(direct.args.some(arg => arg.startsWith('notify=') && arg.includes('PowerShell')),
    'the notify hook runs under the same PowerShell');
  const shell = agents.buildLaunchSpec(ROUTED, { baseEnv: {}, entrypointPath: 'C:/ep', exists: () => true, pwsh: msi });
  assert.equal(shell.file, msi);
});

test('a routed Codex workflow session is result-input capable', () => {
  const spec = agents.buildLaunchSpec(ROUTED, {
    baseEnv: {},
    entrypointPath: 'C:/AI_Projects/ai-agent-entrypoint',
    exists: () => true,
    workflowSession: true,
  });
  assert.equal(spec.resultInputCapable, true);
  assert.deepEqual(spec.args.slice(-3), ['codex', 'shell', 'a']);
});

test('a routed Codex direct-agent session uses the public target run contract and lifecycle helper', () => {
  const notifyScriptPath = 'C:/AgentOrchestrator/codex-notify.ps1';
  const spec = agents.buildLaunchSpec(ROUTED, {
    baseEnv: { PATH: '/bin' },
    entrypointPath: 'C:/AI_Projects/ai-agent-entrypoint',
    notifyScriptPath,
    exists: () => true,
    sessionMode: 'direct-agent',
  });
  assert.equal(spec.file, 'pwsh.exe');
  assert.deepEqual(spec.args.slice(4, 9), [
    'target', 'run', 'codex:a', '--', '-c',
  ]);
  assert.match(spec.args[9], /^notify=\[/);
  assert.ok(spec.args[9].includes('codex-notify.ps1'));
  assert.deepEqual(spec.args.slice(10), [
    '-c',
    'shell_environment_policy.ignore_default_excludes=false',
  ]);
  assert.equal(spec.sessionMode, 'direct-agent');
  assert.equal(spec.resultInputCapable, false, 'scheduled delivery uses its own guarded capability');
  assert.deepEqual(spec.env, { PATH: '/bin' });
});

test('direct-agent mode rejects a routed id and alias mismatch', () => {
  assert.throws(
    () => agents.buildLaunchSpec(
      { ...ROUTED, id: 'codex:b', alias: 'a' },
      {
        baseEnv: {},
        entrypointPath: 'C:/entrypoint',
        notifyScriptPath: 'C:/app/codex-notify.ps1',
        sessionMode: 'direct-agent',
        exists: () => true,
      }
    ),
    /identity does not match/
  );
});

test('direct-agent mode fails closed for local profiles, workflows, and missing helpers', () => {
  assert.throws(
    () => agents.buildLaunchSpec(CLAUDE_WORK, { baseEnv: {}, sessionMode: 'direct-agent' }),
    /requires a routed Codex account/
  );
  assert.throws(
    () => agents.buildLaunchSpec(ROUTED, {
      baseEnv: {}, entrypointPath: 'C:/entrypoint', notifyScriptPath: 'C:/notify.ps1',
      exists: () => true, sessionMode: 'direct-agent', workflowSession: true,
    }),
    /separate from workflow/
  );
  assert.throws(
    () => agents.buildLaunchSpec(ROUTED, {
      baseEnv: {}, entrypointPath: 'C:/entrypoint', notifyScriptPath: 'relative.ps1',
      exists: () => true, sessionMode: 'direct-agent',
    }),
    /helper is unavailable/
  );
});

test('a routed profile fails closed rather than falling back to the native login', () => {
  assert.throws(
    () => agents.buildLaunchSpec(ROUTED, { baseEnv: {}, entrypointPath: null }),
    /never fall back to the native login/
  );
  assert.throws(
    () => agents.buildLaunchSpec(ROUTED, { baseEnv: {}, entrypointPath: 'C:/gone', exists: () => false }),
    /routed account source is unavailable/
  );
  assert.throws(
    () => agents.buildLaunchSpec({ ...ROUTED, alias: '' }, { baseEnv: {}, entrypointPath: 'C:/ep', exists: () => true }),
    /alias is missing/
  );
});

test('buildLaunchSpec re-validates env, so a hand-edited file cannot smuggle a key', () => {
  assert.throws(
    () => agents.buildLaunchSpec({ ...CLAUDE_WORK, env: { ANTHROPIC_API_KEY: 'sk-1' } }, { baseEnv: {} }),
    /looks like a credential/
  );
});

// ── Renderer-facing description ──────────────────────────────

test('describeProfile exposes env keys but never env values', () => {
  const d = agents.describeProfile(agents.normalizeProfile(CLAUDE_WORK));
  assert.deepEqual(d.envKeys, ['CLAUDE_CONFIG_DIR']);
  assert.ok(!JSON.stringify(d).includes('C:/state/claude-work'));
  assert.equal(d.assurance, agents.ASSURANCE.ENV);
  assert.match(d.assuranceLabel, /env-only/);
});

test('assurance wording never claims isolation for an env-only profile', () => {
  assert.ok(!/isolat/i.test(agents.ASSURANCE_LABEL[agents.ASSURANCE.ENV]));
  assert.match(agents.ASSURANCE_LABEL[agents.ASSURANCE.ROUTED], /ai-agent-entrypoint/);
});

test('describeProfile passes routed health through for the UI', () => {
  const d = agents.describeProfile(agents.sanitizeDoctorReport(DOCTOR_REPORT));
  assert.equal(d.kind, 'routed');
  assert.equal(d.alias, 'a');
  assert.equal(d.status, 'ok');
  assert.equal(d.assurance, agents.ASSURANCE.ROUTED);
});
