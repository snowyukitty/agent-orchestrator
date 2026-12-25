#!/usr/bin/env node
// Turn a clean, committed tree into the files of one release. Uploads nothing.
//
//   npm run release     → artifacts/release-candidate/<version>/
//
// It builds and verifies the package, zips it under one folder, unpacks the
// archive again with Windows' own tar, compares every byte, and writes
// SHA256SUMS.txt.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RELEASE } from '../site/release.mjs';
import { zip } from './zip.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const filesIn = dir => readdirSync(dir, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile())
  .map(entry => path.relative(dir, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/')).sort();

if (git('status', '--porcelain')) throw new Error('Commit first: a release is made from a clean tree.');
if (RELEASE.version !== version) throw new Error(`site/release.mjs speaks of ${RELEASE.version}, package.json of ${version}.`);
for (const script of ['package-app.mjs', 'verify-package.mjs']) execFileSync(process.execPath, [path.join(root, 'scripts', script)], { cwd: root, stdio: 'inherit' });

const app = path.join(root, 'dist/AgentOrchestrator-win32-x64'), folder = RELEASE.file.replace(/\.zip$/, '');
const names = filesIn(app), archive = zip(names.map(name => ({ name: `${folder}/${name}`, data: readFileSync(path.join(app, name)) })), new Date(git('log', '-1', '--format=%cI')));
const out = path.join(root, 'artifacts/release-candidate', version);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, RELEASE.file), archive);
writeFileSync(path.join(out, 'SHA256SUMS.txt'), `${sha(archive)}  ${RELEASE.file}\n`);

const scratch = mkdtempSync(path.join(tmpdir(), 'ao-release-'));
try {
  execFileSync(path.join(process.env.SystemRoot, 'System32/tar.exe'), ['-xf', path.join(out, RELEASE.file), '-C', scratch]);
  if (readdirSync(scratch).join() !== folder) throw new Error('The archive must hold exactly one folder.');
  const back = filesIn(path.join(scratch, folder));
  if (back.join('\n') !== names.join('\n')) throw new Error('The archive holds other files than the package.');
  for (const name of names) if (sha(readFileSync(path.join(scratch, folder, name))) !== sha(readFileSync(path.join(app, name)))) throw new Error(`Changed on the way: ${name}`);
} finally { rmSync(scratch, { recursive: true, force: true }); }

const megabytes = Math.round(archive.length / 1024 / 1024);
console.log(`${RELEASE.file}: ${names.length} files, ${archive.length} bytes (${megabytes} MB), SHA-256 ${sha(archive)}, from ${git('rev-parse', 'HEAD')}`);
if (megabytes !== RELEASE.megabytes) { console.error(`✗ The page says ${RELEASE.megabytes} MB. Correct site/release.mjs, run npm run site, commit, and make it again.`); process.exit(1); }
