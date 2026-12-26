#!/usr/bin/env node
// Package the Windows app into dist/. An allow-list: a file nobody named here
// is not shipped. verify-package.mjs then looks at the result by itself.
import { copyFileSync, lstatSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { packager } from '@electron/packager';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));

/** Under src/, but only for tests, for drawing the icon, or for the scripts. */
const SOURCE_ONLY = new Set([
  '/src/assets/icon-source.png', '/src/js/selftest.js', '/src/main/visual-fixtures.js', '/src/main/little-bus-fixture.js', '/src/main/codex-notify.ps1',
  ...['fixture-run', 'qualify-run', 'qualify-notify', 'remote-adapter', 'remote-relay'].map(name => `/src/main/task-host/${name}.js`),
]);
const WANTED = [
  /^\/(?:main|preload|preload-task|preload-bus)\.js$/, /^\/package\.json$/, /^\/LICENSE$/, /^\/src\//,
  /^\/node_modules\/@xterm\/(?:xterm|addon-fit)\/(?:package\.json|LICENSE|lib\/[\w-]+\.js|css\/xterm\.css)$/,
  /^\/node_modules\/sortablejs\/(?:package\.json|LICENSE|Sortable\.min\.js)$/,
  /^\/node_modules\/node-pty\/(?:package\.json|LICENSE|deps\/winpty\/LICENSE|lib\/(?!.*\.test\.js$).*\.js)$/,
  /^\/node_modules\/node-pty\/prebuilds\/win32-x64\/[\w-]+\.(?:node|dll|exe)$/,
];
const FOLDERS = [
  /^\/src(?:\/|$)/, /^\/node_modules(?:\/@xterm)?$/, /^\/node_modules\/@xterm\/(?:xterm|addon-fit)(?:\/lib|\/css)?$/, /^\/node_modules\/sortablejs$/,
  /^\/node_modules\/node-pty(?:\/lib(?:\/shared|\/worker)?|\/deps(?:\/winpty)?|\/prebuilds(?:\/win32-x64)?)?$/,
];
export const enters = folder => FOLDERS.some(pattern => pattern.test(folder));
export const ships = file => !SOURCE_ONLY.has(file) && WANTED.some(pattern => pattern.test(file));

const NOTICES = [
  ['Electron', 'electron', 'node_modules/electron/LICENSE'],
  ['node-pty', 'node-pty', 'node_modules/node-pty/LICENSE'],
  ['winpty (inside node-pty)', null, 'node_modules/node-pty/deps/winpty/LICENSE'],
  ['xterm.js', '@xterm/xterm', 'node_modules/@xterm/xterm/LICENSE'],
  ['xterm.js fit add-on', '@xterm/addon-fit', 'node_modules/@xterm/addon-fit/LICENSE'],
  ['SortableJS', 'sortablejs', 'node_modules/sortablejs/LICENSE'],
  ['Barlow and Barlow Condensed (fonts)', null, 'src/fonts/OFL-Barlow.txt'],
];
const windowsText = value => value.replace(/\r\n/g, '\n').replace(/\n/g, '\r\n');

export function notices() {
  const line = '='.repeat(72);
  return windowsText(`Agent Orchestrator contains work by others. Their licences follow.
Chromium, Node.js and what they contain are in LICENSES.chromium.html.
The drawings, characters, icon and name are original work by Snowy. Their
terms are in ARTWORK.txt; the MIT licence in LICENSE.txt is for the code.

${NOTICES.map(([name, pkg, file]) => `${line}\n${name}${pkg ? ` ${JSON.parse(readFileSync(path.join(root, 'node_modules', pkg, 'package.json'), 'utf8')).version}` : ''}\n${line}\n\n${readFileSync(path.join(root, file), 'utf8').trim()}\n`).join('\n')}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [out] = await packager({
    dir: root, name: 'AgentOrchestrator', platform: 'win32', arch: 'x64', overwrite: true, out: path.join(root, 'dist'),
    icon: path.join(root, 'src/assets/icon.ico'),
    ignore: file => !!file && !(lstatSync(path.join(root, file)).isDirectory() ? enters(file) : ships(file)),
    asar: { unpackDir: 'node_modules/node-pty' },
    extraResource: [path.join(root, 'src/main/codex-notify.ps1')],
    appVersion: version, appCopyright: 'Copyright (c) 2026 Snowy (snowyukitty)',
    win32metadata: { CompanyName: 'Snowy', FileDescription: 'Agent Orchestrator', ProductName: 'Agent Orchestrator', OriginalFilename: 'AgentOrchestrator.exe', InternalName: 'AgentOrchestrator' },
  });
  renameSync(path.join(out, 'LICENSE'), path.join(out, 'LICENSE.electron.txt'));
  copyFileSync(path.join(root, 'LICENSE'), path.join(out, 'LICENSE.txt'));
  writeFileSync(path.join(out, 'ARTWORK.txt'), `\ufeff${windowsText(readFileSync(path.join(root, 'ARTWORK.md'), 'utf8'))}`);
  writeFileSync(path.join(out, 'THIRD-PARTY-NOTICES.txt'), notices());
  // The mark at the front tells an old Notepad that this is UTF-8.
  writeFileSync(path.join(out, 'README.txt'), `\ufeff${windowsText(readFileSync(path.join(root, 'packaging/README.txt'), 'utf8').replace('{version}', version))}`);
  console.log(`Packaged ${version} into ${path.relative(root, out)}`);
}
