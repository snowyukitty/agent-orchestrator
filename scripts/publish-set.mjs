#!/usr/bin/env node
// What a host would publish, exactly. It lists and copies; it never uploads.
//
//   npm run publish-set                    list both hosts' files, and check them
//   npm run publish-set -- --out <folder>  also write the mirror's folder (new or empty)
//   npm run publish-set -- --names         the list, file by file
//
// GitHub Pages serves all of docs/ from `main`, the Markdown guides included.
// The Cloudflare mirror gets the page only: no guides, no README pictures and
// no Functions. Both pages name the GitHub address as the canonical one.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE } from '../site/copy.mjs';
import { build } from './build-site.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), docs = path.join(root, 'docs'), wrong = [];
const all = readdirSync(docs, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => path.relative(docs, path.join(f.parentPath, f.name)).replaceAll('\\', '/')).sort();
const page = [...build().keys()].map(file => file.replaceAll('\\', '/')).sort();
const GUIDES = ['README', 'architecture', 'authoring-workflows', 'features', 'five-hour-window', 'getting-started', 'limitations', 'resume-design', 'roadmap', 'session-continuation-backends', 'session-prompt-scheduling', 'task-host', 'w2b-unattended-policy'].map(name => `${name}.md`);
const README_PICTURES = ['manifest.json', 'plan.png', 'waiting.png', 'answer.png'].map(name => `assets/readme/${name}`);
const known = new Set([...page, ...GUIDES, ...README_PICTURES, '.nojekyll']);
for (const file of all) if (!known.has(file)) wrong.push(`${file}: nobody decided to publish this`);
for (const file of known) if (!all.includes(file)) wrong.push(`${file}: missing`);

// Generic shapes only: this file is public too, so it names nobody and no machine.
const SHAPES = [
  [/[A-Za-z]:(?:\\\\|\\|\/)(?!(?:\\\\|\\|\/)|Work\b|work\b|Samples\b|Users(?:\\\\|\\)<you>)[\w.<]/g, 'a path from somebody’s computer'],
  [/\/(?:Users|home)\/[a-z]/gi, 'a home folder'],
  [/\bsnowy-[a-z]+/gi, 'a private machine or project name'],
  // The one address its owner put at the foot of the page (site/foot.mjs) may be there; no other may.
  [/(?<![\w.+-])(?!ethosnowy@gmail\.com\b)[\w.+-]+@(?!(?:latest|types|electron)\b)[\w-]+\.(?:com|net|org|dev|io|jp|tw)\b/gi, 'an e-mail address'],
  [/\b(?:sk-[\w-]{16,}|gh[pousr]_\w{20,}|github_pat_\w+|AKIA[0-9A-Z]{16}|AIza[\w-]{30,}|xox[abprs]-[\w-]+)|-----BEGIN [A-Z ]*PRIVATE KEY|\beyJ[\w-]{10,}\.eyJ/g, 'a secret'],
  [/\b(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))(?:\.\d{1,3}){2,3}\b/g, 'a private network address'],
];
for (const file of all) {
  const bytes = readFileSync(path.join(docs, file)), text = bytes.toString(bytes.includes(0) ? 'latin1' : 'utf8');
  if (bytes.includes(0)) { if (/c2pa|jumbf|Exif\0|<x:xmpmeta|tEXt|iTXt/.test(text)) wrong.push(`${file}: carries metadata`); continue; }
  for (const [shape, what] of SHAPES) for (const [found] of text.matchAll(shape)) wrong.push(`${file}: ${what} (${found})`);
}
for (const file of page.filter(name => name.endsWith('index.html'))) if (!readFileSync(path.join(docs, file), 'utf8').includes(`<link rel="canonical" href="${SITE}`)) wrong.push(`${file}: another canonical address`);
for (const file of ['functions', '_worker.js', '_routes.json', 'wrangler.toml', 'wrangler.jsonc']) if (existsSync(path.join(docs, file))) wrong.push(`${file}: the mirror is static files only`);

const about = (name, files) => {
  const sum = createHash('sha256'); let size = 0; for (const file of files) { const bytes = readFileSync(path.join(docs, file)); size += bytes.length; sum.update(`${file}\0${createHash('sha256').update(bytes).digest('hex')}\n`); }
  console.log(`${name}: ${files.length} files, ${(size / 1024 / 1024).toFixed(2)} MB, set ${sum.digest('hex').slice(0, 16)}`);
  if (process.argv.includes('--names')) for (const file of files) console.log(`  ${file}`);
};
if (wrong.length) { for (const line of wrong) console.error(`✗ ${line}`); process.exit(1); }
about('✓ GitHub Pages', all); about('✓ Cloudflare mirror', page);
const at = process.argv.indexOf('--out');
if (at > 0) {
  const out = path.resolve(process.argv[at + 1] || ''); if (!process.argv[at + 1] || (existsSync(out) && readdirSync(out).length)) { console.error('✗ --out needs a new or empty folder'); process.exit(1); }
  for (const file of page) { mkdirSync(path.dirname(path.join(out, file)), { recursive: true }); cpSync(path.join(docs, file), path.join(out, file)); }
  console.log(`Wrote the mirror's ${page.length} files to ${out}. Nothing was uploaded.`);
}
