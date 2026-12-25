// A computer without any agent, account or neighbouring project.
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const path = require('node:path');

const agents = require('../src/main/agents');
const { createSampleLauncher, sampleLanguage } = require('../src/main/sample-launch');
const { trayWords, TRAY_WORDS } = require('../src/main/tray-words');

const NPM = 'C:\\npm', BIN = 'C:\\bin';
const having = (...files) => { const all = new Set(files.map(file => path.normalize(file))); return file => all.has(path.normalize(file)); };
const env = { PATH: `${NPM};"${BIN}";`, SystemRoot: 'C:\\Windows' };

test('an npm agent is started by its program, because a new Windows refuses its script', () => {
  const exists = having(`${NPM}\\gemini.ps1`, `${NPM}\\gemini.cmd`, `${BIN}\\claude.exe`);
  assert.equal(agents.startableCommand('gemini --model x', { env, exists }), 'gemini.cmd --model x');
  assert.equal(agents.startableCommand('claude --continue', { env, exists }), 'claude --continue', 'a plain program stays as written');
  assert.equal(agents.startableCommand('npm test', { env, exists: having(`${NPM}\\npm.ps1`, `${NPM}\\npm.cmd`) }), 'npm test', 'only the agents this app knows');
  assert.equal(agents.startableCommand('& "C:\\my tools\\claude.exe"', { env, exists }), '& "C:\\my tools\\claude.exe"');
  assert.equal(agents.startableCommand('', { env, exists }), '');
  // The first folder on PATH wins, as it does in PowerShell.
  assert.equal(agents.startableCommand('claude', { env, exists: having(`${NPM}\\claude.exe`, `${BIN}\\claude.ps1`, `${BIN}\\claude.cmd`) }), 'claude');
  // The made exact name may still receive an explicit result request.
  assert.equal(agents.isConservativeAgentInvocation('gemini.cmd --model x', 'gemini'), true);
});

test('a missing agent is reported, and only when that is certain', () => {
  const exists = having(`${BIN}\\claude.exe`);
  assert.equal(agents.commandFound('claude --x', { env, exists }), true);
  assert.equal(agents.commandFound('grok', { env, exists }), false);
  assert.equal(agents.commandFound('C:\\tools\\grok.exe', { env, exists }), null, 'a path is not judged');
  assert.equal(agents.commandFound('', { env, exists }), null);
  const profile = 'D:\\Docs\\WindowsPowerShell\\Microsoft.PowerShell_profile.ps1';
  assert.equal(agents.commandFound('grok', { env, documents: 'D:\\Docs', exists: having(profile) }), null, 'a PowerShell profile may define it');
  assert.throws(() => agents.assertAgentPresent('claude --permission-mode x', { env, exists: () => false }), /not found on this computer/);
  assert.doesNotThrow(() => agents.assertAgentPresent('echo hello', { env, exists: () => false }));
  assert.doesNotThrow(() => agents.assertAgentPresent('', { env, exists: () => false }));
});

test('a launch uses the full path of Windows PowerShell and the startable command', () => {
  const shell = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  assert.equal(path.normalize(agents.resolveWindowsPowerShell({ env, exists: having(shell) })), shell);
  assert.equal(agents.resolveWindowsPowerShell({ env, exists: () => false }), 'powershell.exe');
  const spec = agents.buildLaunchSpec({ id: 'g', agent: 'gemini', displayName: 'G', command: 'gemini' }, { powershell: shell, workflowSession: true, commandLine: text => `${text}.cmd` });
  assert.equal(spec.file, shell);
  assert.deepEqual(spec.args, ['-Command', 'gemini.cmd']);
  assert.equal(spec.resultInputCapable, true);
});

test('the sample opens as its own copy, once, with nothing taken from the window but a language', () => {
  const calls = [];
  const spawn = (...args) => { const child = new EventEmitter(); child.unref = () => {}; calls.push({ args, child }); return child; };
  const packaged = createSampleLauncher({ spawn, execPath: 'app.exe', appPath: 'C:\\x', isPackaged: true, env: { A: '1', ELECTRON_RUN_AS_NODE: '1' } });
  assert.equal(packaged({ language: 'ja' }), 'opened');
  assert.deepEqual(calls[0].args.slice(0, 2), ['app.exe', ['--sample-data', '--sample-trip', '--sample-language=ja']]);
  assert.deepEqual(calls[0].args[2].env, { A: '1' });
  assert.equal(packaged({}), 'already-open');
  calls[0].child.emit('exit', 0);
  assert.equal(packaged({ language: '--self-test' }), 'opened');
  assert.deepEqual(calls[1].args[1], ['--sample-data', '--sample-trip']);
  createSampleLauncher({ spawn, execPath: 'electron', appPath: 'C:\\x', isPackaged: false, env: {} })({ language: 'en' });
  assert.equal(calls[2].args[1][0], 'C:\\x');
  assert.equal(sampleLanguage(['--sample-language=zh-Hant']), 'zh-Hant');
  assert.equal(sampleLanguage(['--sample-language=xx']), '');
});

test('the tray speaks the language of the window', async () => {
  const { setLanguage } = await import('../src/js/words.mjs');
  for (const system of ['en-US', 'ja', 'ja-JP', 'zh-TW', 'zh-HK', 'zh-CN', 'de', '']) for (const chosen of ['', 'en', 'ja', 'zh-Hant']) {
    assert.equal(trayWords(chosen, system), TRAY_WORDS[setLanguage(chosen, system)], `${chosen}/${system}`);
  }
});
