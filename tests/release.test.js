const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

test('Windows can unpack the archive, and every byte and name comes back', async () => {
  const { zip } = await import('../scripts/zip.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ao-zip-'));
  try {
    const files = [
      { name: 'App-1/b/deep.txt', data: Buffer.from('hello '.repeat(5000)) },
      { name: 'App-1/a.bin', data: require('node:crypto').randomBytes(4000) },
      { name: 'App-1/empty', data: Buffer.alloc(0) },
      { name: 'App-1/日本語.txt', data: Buffer.from('蛙') },
    ];
    const date = new Date('2026-12-26T00:00:00Z'), bytes = zip(files, date);
    assert.deepEqual(zip([...files].reverse(), date), bytes, 'the same files give the same archive');
    fs.writeFileSync(path.join(dir, 'x.zip'), bytes);
    // Started from PowerShell 7, the older one would be handed the wrong modules.
    const env = { ...process.env, ZIP: path.join(dir, 'x.zip'), TO: path.join(dir, 'out') };
    delete env.PSModulePath;
    execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Expand-Archive -LiteralPath $env:ZIP -DestinationPath $env:TO'], { env });
    for (const { name, data } of files) assert.deepEqual(fs.readFileSync(path.join(dir, 'out', name)), data, name);
    for (const name of ['../up', '/root', 'C:/x', 'a\\b']) assert.throws(() => zip([{ name, data: Buffer.alloc(1) }], date), /not a safe name/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('only what runs is packaged', async () => {
  const { enters, notices, ships } = await import('../scripts/package-app.mjs');
  for (const file of ['/main.js', '/LICENSE', '/src/js/app.js', '/src/main/task-host/process-jobs.ps1', '/node_modules/node-pty/lib/index.js', '/node_modules/node-pty/prebuilds/win32-x64/conpty.node', '/node_modules/@xterm/xterm/lib/xterm.js']) assert.ok(ships(file), file);
  for (const file of ['/AGENTS.md', '/README.md', '/.gitignore', '/src/js/selftest.js', '/src/main/visual-fixtures.js', '/node_modules/node-pty/lib/index.js.map', '/node_modules/node-pty/lib/terminal.test.js', '/node_modules/node-pty/prebuilds/win32-x64/conpty.pdb', '/node_modules/electron/index.js']) assert.ok(!ships(file), file);
  for (const folder of ['/tests', '/docs', '/artifacts', '/.git', '/.coordination', '/node_modules/node-pty/src', '/node_modules/.bin']) assert.ok(!enters(folder), folder);
  for (const holder of ['Snowy', 'Christopher Jeffrey', 'Electron contributors', 'Ryan Prichard', 'The xterm.js authors', 'contributors to Sortable', 'Barlow Project Authors']) assert.ok(notices().includes(holder), holder);
});

test('one version everywhere', async () => {
  const { RELEASE } = await import('../site/release.mjs');
  const root = path.join(__dirname, '..'), read = file => fs.readFileSync(path.join(root, file), 'utf8');
  const { version, license } = JSON.parse(read('package.json'));
  assert.equal(license, 'MIT');
  assert.equal(JSON.parse(read('package-lock.json')).version, version);
  assert.equal(RELEASE.version, version);
  assert.ok(RELEASE.url.endsWith(`/v${version}/AgentOrchestrator-${version}-win-x64.zip`));
  for (const [file, text] of [['CITATION.cff', `version: ${version}`], ['README.md', RELEASE.url], ['README.md', `**Version**: ${version}`], ['CHANGELOG.md', `## v${version}`], ['docs/limitations.md', `v${version}`], ['docs/features.md', `v${version}`]]) assert.ok(read(file).includes(text), `${file}: ${text}`);
});
