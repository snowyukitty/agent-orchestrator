#!/usr/bin/env node
// Validate the public page and the guides without a DOM dependency.
//
// scripts/build-site.mjs --check compares docs/ with its sources. This file
// holds what must stay true whatever the page says: nothing is loaded from or
// sent to anywhere, three languages point at each other, the one download is
// the released file and its terms stand beside it, and every public picture has its receipt.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const DOCS = path.join(ROOT, 'docs');
const SITE = 'https://snowyukitty.github.io/agent-orchestrator/';
// Who made it: the same two links at the foot of every page, 404.html too. Nothing else may lead away from the project.
const SIGNED = ['https://github.com/snowyukitty', 'mailto:ethosnowy@gmail.com?subject=Agent%20Orchestrator'];
const PAGES = { en: '', ja: 'ja/', 'zh-Hant': 'zh-Hant/' };

const failures = [];
const fail = message => failures.push(message);
function read(file) {
  try { return fs.readFileSync(path.join(ROOT, file), 'utf8'); } catch { fail(`missing or unreadable: ${file}`); return ''; }
}
for (const file of ['docs/.nojekyll', 'docs/README.md']) read(file);

// ── Pictures and their receipts ──
const readme = read('README.md');
/** Width and height of a lossy WebP, plain or extended. */
function webpSize(b) {
  const kind = b.toString('latin1', 12, 16);
  return kind === 'VP8X' ? [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1] : kind === 'VP8 ' ? [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff] : [0, 0];
}
function receipts(folder, expected) {
  let manifest;
  try { manifest = JSON.parse(read(`${folder}/manifest.json`)); } catch { fail(`unreadable manifest: ${folder}`); return []; }
  if (!/made-up accounts and simulated terminals/i.test(manifest.disclosure || '')) fail(`${folder} must say that its pictures show sample data`);
  const files = (manifest.pictures || []).map(one => one.file);
  if (files.join() !== expected.join()) fail(`${folder} must hold exactly: ${expected.join(', ')}`);
  for (const one of manifest.pictures || []) {
    const at = path.join(ROOT, folder, one.file);
    if (!fs.existsSync(at)) { fail(`missing picture: ${folder}/${one.file}`); continue; }
    const bytes = fs.readFileSync(at);
    if (crypto.createHash('sha256').update(bytes).digest('hex') !== one.sha256) fail(`picture is not the one that was taken: ${folder}/${one.file}`);
    const [width, height] = one.file.endsWith('.webp') ? webpSize(bytes) : [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
    if (width !== one.width || height !== one.height) fail(`picture size does not match its receipt: ${folder}/${one.file}`);
  }
  return manifest.pictures || [];
}
for (const one of receipts('docs/assets/readme', ['plan.png', 'waiting.png', 'answer.png'])) {
  if (!readme.includes(`](docs/assets/readme/${one.file})`)) fail(`README does not show ${one.file}`);
  if (one.width < 1800) fail(`${one.file} is too small to read in a README column`);
}
for (const one of receipts('site/cards', ['card-en.png', 'card-ja.png', 'card-zh-Hant.png', 'scene.png', 'poster.png'])) {
  if (one.file.startsWith('card-') && (one.width !== 1200 || one.height !== 630)) fail(`${one.file} must be 1200×630`);
}

// The real window, whole and as the part a phone shows, in the reader's language.
const SHOTS = ['stop', 'runs', 'waiting', 'answer'];
receipts('site/window', Object.keys(PAGES).flatMap(lang => SHOTS.flatMap(name => [`${lang}-${name}.webp`, `${lang}-${name}-part.webp`])));

// ── The page, once per language ──
const styles = read('docs/site/page.css');
const scripts = fs.existsSync(path.join(DOCS, 'site')) ? fs.readdirSync(path.join(DOCS, 'site'), { recursive: true }).filter(file => String(file).endsWith('.js')).map(file => read(`docs/site/${String(file).replaceAll('\\', '/')}`)).join('\n') : '';
// Two things are allowed, and only these: the English page may ask its own host for the country (entry.js), and one
// key keeps the language somebody picked (entry.js reads it, start.js writes it). The foot of the page says both.
// Besides, a change of language hands two notes to the page that comes next, in this tab only, and that page throws them
// away: where the reader was (crossing.js) and who was on the bus (page.js; start.js looks at it too). Nothing stays.
const ENTRY = "fetch('/cdn-cgi/trace', { signal: AbortSignal.timeout(1000), credentials: 'omit' })", KEY = 'agent-orchestrator.lang';
const allowed = [[ENTRY, 1], [`localStorage.getItem('${KEY}')`, 1], [`localStorage.setItem('${KEY}', link.hreflang.split('-')[0])`, 1],
  ['sessionStorage.getItem(KEY)', 1], ['sessionStorage.setItem(KEY, JSON.stringify(v))', 1], ['sessionStorage.removeItem(KEY)', 1],
  ['sessionStorage.getItem(KEPT)', 1], ['sessionStorage.setItem(KEPT, JSON.stringify(plan.aboard))', 1], ['sessionStorage.removeItem(KEPT)', 1], ["sessionStorage.getItem('agent-orchestrator.aboard')", 1]];
let others = scripts;
for (const [part, times] of allowed) { if (scripts.split(part).length - 1 !== times) fail(`docs/site must hold “${part}” exactly ${times} time(s)`); others = others.replaceAll(part, ''); }
const networkPatterns = [
  [/\bfetch\s*\(/, 'fetch'], [/\bXMLHttpRequest\b/, 'XMLHttpRequest'], [/\bWebSocket\b/, 'WebSocket'], [/\bEventSource\b/, 'EventSource'],
  [/\bsendBeacon\s*\(/, 'sendBeacon'], [/<form\b/i, 'form submission'], [/\b(?:local|session)Storage\b|document\.cookie/, 'storage'],
];
const manifest = JSON.parse(read('package.json')), RELEASE_URL = `https://github.com/snowyukitty/agent-orchestrator/releases/download/v${manifest.version}/AgentOrchestrator-${manifest.version}-win-x64.zip`;
const RELEASE_MB = read('site/release.mjs').match(/megabytes: (\d+)/)?.[1];
const covered = read('site/fonts/coverage.txt');
let references = 0, anchors = 0;
for (const [lang, dir] of Object.entries(PAGES)) {
  const name = `docs/${dir}index.html`, html = read(name), must = (part, why) => { if (!html.includes(part)) fail(`${name} must ${why}`); };
  must(`<html lang="${lang}">`, 'declare its language');
  must("default-src 'none'", 'keep its strict content policy');
  must(lang === 'en' ? "connect-src 'self'" : "connect-src 'none'", lang === 'en' ? 'allow its own host and nothing else' : 'keep connections disabled');
  if (html.includes('site/entry.js') !== (lang === 'en')) fail(`${name}: only the English page chooses a language on a first visit`);
  if (html.split('<details class="lang-menu"').length !== 3) fail(`${name} must have the language menu at the top and at the foot`);
  must('class="skip"', 'keep its skip link');
  for (const name of SHOTS) must(`site/window/${lang}-${name}.webp" width="1920"`, `show the real window (${name})`);
  must('href="#now"', 'say near the top what a visitor can do today');
  must(`<link rel="canonical" href="${SITE}${dir}">`, 'keep its canonical address');
  for (const end of ['© Snowy', ...SIGNED.map(to => `href="${to}"`)]) must(end, 'say at its foot who made it');
  for (const [other, at] of Object.entries(PAGES)) must(`hreflang="${other}" href="${SITE}${at}"`, `point at its ${other} version`);
  must(`<meta property="og:image" content="${SITE}site/card-${lang}.png">`, 'use its own card');
  must('href="https://github.com/snowyukitty/agent-orchestrator"', 'link to the project');
  for (const [pattern, label] of networkPatterns) if (pattern.test(`${html}\n${others}`)) fail(`${name} must not use ${label}`);
  // One download, the released file, with what a stranger has to know beside it.
  const files = [...html.matchAll(/href="([^"]*(?:releases\/|\.zip|\.exe|\.msi)[^"]*)"/g)].map(match => match[1]);
  if (files.join() !== RELEASE_URL) fail(`${name} must offer exactly the released file, saw: ${files.join(', ') || 'nothing'}`);
  must('href="#get"', 'lead from the top to the download');
  const [, beside = ''] = html.match(/id="get">([\s\S]*?)<\/div>/) || [], plainly = beside.replace(/<[^>]+>/g, '');
  for (const part of [manifest.version, `${RELEASE_MB} MB`, 'Windows', { en: 'isn’t signed', ja: '署名のない', 'zh-Hant': '沒有簽章' }[lang], { en: 'Smart App Control', ja: 'スマート アプリ コントロール', 'zh-Hant': '智慧型應用程式控制' }[lang]]) if (!plainly.includes(part)) fail(`${name} must say beside the button: ${part}`);
  if (manifest.license !== 'MIT' || !html.includes('MIT')) fail(`${name} must name the licence the project has`);
  if (/no download|まだ配布前|ダウンロードはまだ|還不能下載|rights are reserved|権利を留保|保留所有權利/i.test(html)) fail(`${name} still says that there is no download or no licence`);
  const lost = [...new Set(html.match(/[\u3000-\u9fff\uff00-\uffef]/g) || [])].filter(char => !covered.includes(char));
  if (lost.length) fail(`${name} has characters the page fonts lack (${lost.join('')}); run site/fonts/subset.py`);

  const ids = new Set(Array.from(html.matchAll(/\sid="([^"]+)"/g), match => match[1]));
  anchors += ids.size;
  for (const [, reference] of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    references += 1;
    if (reference.startsWith('#')) { if (!ids.has(decodeURIComponent(reference.slice(1)))) fail(`${name}: missing anchor target: ${reference}`); continue; }
    if (/^https:\/\/github\.com\/snowyukitty\/agent-orchestrator/.test(reference) || reference.startsWith(SITE) || SIGNED.includes(reference)) continue;
    if (/^[a-z][a-z\d+.-]*:/i.test(reference)) { fail(`${name}: unsupported external reference: ${reference}`); continue; }
    const resolved = path.resolve(DOCS, dir, reference.split(/[?#]/, 1)[0]), relative = path.relative(DOCS, resolved);
    if (relative.startsWith('..') || path.isAbsolute(relative)) fail(`${name}: reference escapes docs/: ${reference}`);
    else if (!fs.existsSync(resolved)) fail(`${name}: missing local reference: ${reference}`);
  }
}
// ── The page for an address that does not exist ──
// A host shows it at any depth, so it may point at nothing by a relative path.
{
  const name = 'docs/404.html', html = read(name).replace(/\r\n?/g, '\n'), // a browser reads line endings this way before it hashes
    script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1] || '';
  if (!html.includes(`script-src 'sha256-${crypto.createHash('sha256').update(script).digest('base64')}'`)) fail(`${name}: its content policy must name exactly its own script`);
  for (const part of ["default-src 'none'", 'name="robots" content="noindex"', 'href="data:image/svg+xml;base64,', '© Snowy', ...SIGNED.map(to => `href="${to}"`)]) if (!html.includes(part)) fail(`${name} must keep ${part}`);
  for (const [, reference] of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) if (!reference.startsWith('data:') && !SIGNED.includes(reference) && !Object.values(PAGES).some(dir => reference === `${SITE}${dir || '?lang=en'}`)) fail(`${name}: works at one depth only, or leaves the site: ${reference.slice(0, 60)}`);
  for (const lang of Object.keys(PAGES)) if (!new RegExp(`<article lang="${lang}"(?![^>]*hidden)[^>]*>.*<h1>.*class="home" href="https://`).test(html)) fail(`${name} must say it in ${lang}, with a way home, without a script`);
  let rest = script; for (const part of [`localStorage.getItem('${KEY}')`, `localStorage.setItem('${KEY}', now)`]) { if (script.split(part).length !== 2) fail(`${name} must hold “${part}” once`); rest = rest.replace(part, ''); }
  for (const [pattern, label] of networkPatterns) if (pattern.test(rest)) fail(`${name} must not use ${label}`);
  const lost = [...new Set(html.match(/[\u3000-\u9fff\uff00-\uffef]/g) || [])].filter(char => !covered.includes(char)); if (lost.length) fail(`${name} has characters the page fonts lack (${lost.join('')})`);
}

// ── Icons: the reviewed files, and the sizes they claim ──
const receipt = JSON.parse(read('site/icon/master-review.json') || '{}');
if (crypto.createHash('sha256').update(read('site/icon/master.svg').replace(/\r\n/g, '\n').trim()).digest('hex') !== receipt.source_sha256) fail('site/icon/master.svg changed after its review');
const installed = JSON.parse(read('docs/site/app.webmanifest') || '{"icons":[]}');
for (const one of [...installed.icons, { src: 'icons/apple-touch-icon.png', sizes: '180x180' }]) {
  const at = path.join(DOCS, 'site', one.src); if (!fs.existsSync(at)) { fail(`missing icon: ${one.src}`); continue; }
  const bytes = fs.readFileSync(at); if (`${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}` !== one.sizes) fail(`icon has another size than it says: ${one.src}`);
}
if (/url\(\s*['"]?https?:/i.test(styles)) fail('docs/site/page.css must not load remote assets');

// The authoring guide teaches a document format, so its example has to be a
// document the app would actually accept. Checking it here keeps the guide
// honest when the schema moves, instead of leaving a plausible-looking JSON
// blob that fails only when someone tries to install it.
const AUTHORING_FILE = path.join(DOCS, 'authoring-workflows.md');
let authoringExamples = 0;
async function checkAuthoringExamples() {
  if (!fs.existsSync(AUTHORING_FILE)) return;
  const markdown = fs.readFileSync(AUTHORING_FILE, 'utf8');
  const fence = /```json\r?\n([\s\S]*?)```/g;
  const examples = [...markdown.matchAll(fence)].map(match => match[1]);
  if (examples.length === 0) {
    fail('authoring guide has no complete JSON workflow example to verify');
    return;
  }
  const { pathToFileURL } = require('url');
  const { loadWorkflowDocument } = await import(
    pathToFileURL(path.join(ROOT, 'src', 'js', 'workflow-document.mjs')).href
  );
  for (const [index, example] of examples.entries()) {
    let parsed;
    try {
      parsed = JSON.parse(example);
    } catch (error) {
      fail(`authoring guide example ${index + 1} is not valid JSON: ${error.message}`);
      continue;
    }
    try {
      const { diagnostics } = loadWorkflowDocument(parsed);
      const errors = diagnostics.filter(diagnostic => diagnostic.severity === 'error');
      if (errors.length) {
        fail(`authoring guide example ${index + 1} has ${errors.length} document error(s)`);
      }
    } catch (error) {
      fail(`authoring guide example ${index + 1} is rejected by the loader: ${error.message}`);
    }
    authoringExamples += 1;
  }
}

checkAuthoringExamples().then(() => {
  if (failures.length) {
    for (const failure of failures) console.error(`✗ ${failure}`);
    console.error(`${failures.length} public page check(s) failed.`);
    process.exit(1);
  }

  console.log(`✓ Public page: ${references} references, ${anchors} anchors, 3 languages, nothing remote.`);
  console.log(`✓ Authoring guide: ${authoringExamples} workflow example(s) accepted by the loader.`);
});
