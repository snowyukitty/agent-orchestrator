#!/usr/bin/env node
// Write the public page into docs/, in three languages, from site/.
//
//   npm run site          write it
//   node scripts/build-site.mjs --check   fail when docs/ is not what site/ says
//
// The simulation is the app: the stage, the bus, the trip rules and the words
// on the signs are copied from src/js as they are, so the page cannot drift
// from the window. Never edit the output; `npm run check` compares it.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CAST } from '../src/js/cast.mjs';
import { signText, wordsFor } from '../src/js/words.mjs';
import { COPY, REPO, SITE } from '../site/copy.mjs';
import { RELEASE } from '../site/release.mjs';
import { phrases, plain } from '../site/marks.mjs';
import * as pic from '../site/pictures.mjs';
import { lost } from '../site/lost.mjs';
import { lastStop } from '../site/foot.mjs';
import { languageMenu } from '../site/menu/menu.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), docs = path.join(root, 'docs');
const read = file => readFileSync(path.join(root, file));
const text = file => read(file).toString('utf8').replace(/\r\n/g, '\n');
const esc = value => String(value).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const LANGS = Object.values(COPY);
const WINDOW = JSON.parse(text('site/window/manifest.json')).pictures;
const CARD = lang => `site/card-${lang}.png`;

/** Modules the page runs, exactly as the app has them. */
const SHARED = { 'scene/stage.js': 'scene/stage.js', 'scene/bus.js': 'scene/bus.js', 'scene/art.js': 'scene/art.js', 'cast.mjs': 'cast.js', 'trip.mjs': 'trip.js', 'words.mjs': 'words.js', 'words-sheets.mjs': 'words-sheets.js' };
const ICONS = ['favicon.ico', 'favicon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-512-maskable.png']; // made and reviewed in site/icon/
const FONTS = ['barlow-500', 'barlow-600', 'barlow-700', 'barlow-condensed-700', 'barlow-condensed-800'];

const edge = n => `<svg class="edge" viewBox="0 0 1440 90" preserveAspectRatio="none" aria-hidden="true"><path d="${['M 0 90 V 52 C 260 0 420 74 760 40 S 1240 8 1440 46 V 90 Z', 'M 0 90 V 24 C 300 70 520 6 820 44 S 1230 72 1440 30 V 90 Z', 'M 0 90 V 60 C 180 34 380 10 640 36 S 1130 76 1440 18 V 90 Z'][n % 3]}"/></svg>`;
const flow = value => phrases(value).map(esc).join('<wbr>');

function head(c) {
  const url = SITE + (c.dir ? `${c.dir}/` : ''), up = c.dir ? '../' : '';
  return `<!doctype html>
<html lang="${c.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; manifest-src 'self'; connect-src ${c.dir ? "'none'" : "'self'"}; base-uri 'none'; form-action 'none'">
<title>${esc(c.title)}</title>
<meta name="description" content="${esc(c.description)}">
<meta name="theme-color" content="#bfeadd">
<link rel="canonical" href="${url}">
${LANGS.map(l => `<link rel="alternate" hreflang="${l.lang}" href="${SITE}${l.dir ? `${l.dir}/` : ''}">`).join('\n')}
<link rel="alternate" hreflang="x-default" href="${SITE}">
<link rel="icon" href="${up}site/icons/favicon.ico" sizes="32x32">
<link rel="icon" href="${up}site/icons/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${up}site/icons/apple-touch-icon.png">
<link rel="manifest" href="${up}site/app.webmanifest">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(c.title)}">
<meta property="og:description" content="${esc(c.description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}${CARD(c.lang)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(plain(c.hero.late))}">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="${up}site/page.css">
${c.dir ? '' : '<script src="site/entry.js"></script>\n'}<script src="${up}site/start.js"></script>
<script src="${up}site/crossing.js" data-ahead="no"></script>
<script src="${up}site/langswitch.js" defer></script>
<script type="module" src="${up}site/page.js"></script>
</head>`;
}

function page(c) {
  const up = c.dir ? '../' : '', h = c.hero, names = Object.values(CAST).filter(x => !['Shell', 'Codex'].includes(x.name)).map(x => x.name).join(c.lang === 'en' ? ', ' : '、');
  const fill = value => value.replace('{agents}', names).replace('{unofficial}', wordsFor(c.lang).unaffiliated).replace('{version}', RELEASE.version).replace('{size}', RELEASE.megabytes);
  const langs = attributes => languageMenu(c, LANGS, l => up + (l.dir ? `${l.dir}/` : c.dir ? '?lang=en' : './?lang=en'), { attributes });
  const section = (id, n, body) => `<section class="${id}" id="${id}">${edge(n)}<div class="in">${body}</div></section>`;
  const said = (value, extra = '') => `<p class="said" ${extra}>${flow(value)}</p>`;
  const back = signText(c.lang, { phase: 'waiting', ready: 2, total: 3 });
  // What the app's own sign says when it stays, and when it went on without somebody.
  const missed = ['missing', 'done'].map(phase => signText(c.lang, { phase, ready: 2, late: 1, total: 3 }));
  const copy = { hero: h, miss: { ...c.miss, sign: missed }, five: c.five, little: c.little, corner: c.corner };
  // A picture of the real window. A phone gets the part to look at; the link opens the whole one.
  const shot = (name, [caption, alt], kind = '') => {
    const file = `${up}site/window/${c.lang}-${name}`, { width, height } = WINDOW.find(one => one.file === `${c.lang}-${name}-part.webp`);
    return `<figure class="shot ${kind}"><a href="${file}.webp"><picture><source media="(max-width: 640px)" srcset="${file}-part.webp" width="${width}" height="${height}"><img src="${file}.webp" width="1920" height="1200" loading="lazy" decoding="async" alt="${esc(plain(alt))}"></picture><span>${esc(c.real.whole)}</span></a><figcaption>${flow(caption)}</figcaption></figure>`;
  };
  return `${head(c)}
<body>
<!-- Written by scripts/build-site.mjs from site/. Change it there. -->
<a class="skip" href="#real">${esc(c.skip)}</a>
<header class="top"><div class="who"><a class="name" href="./">Agent Orchestrator</a><p class="tag">${flow(c.tag)} <a href="#get">${esc(c.get.short)}</a></p></div>${langs('')}</header>
<main>
<section class="hero" id="hero">
<div class="scene"><svg id="stage" role="group" aria-label="${esc(h.sim)}" hidden></svg><svg class="still" viewBox="0 0 1440 620" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${pic.poster(c, { back, frog: 1.85 })}</svg><svg class="still phone" viewBox="0 0 640 1060" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${pic.poster(c, { back, w: 640, h: 1060, road: 930, bus: 1, frog: 1.7, frogX: 150, frogY: 628, k: 2.5 })}</svg></div>
<div class="words"><h1 id="h1">${flow(h.late)}</h1><p class="job">${flow(h.job)}</p></div>
<div class="bubble" id="bubble" aria-hidden="true" hidden></div>
<div class="band" id="band">
<ol class="road">${[['ask', h.road[0], `“${h.question}”`], ['join', h.road[1], h.stay], ['hand', h.road[2], h.hand]].map(([id, title, line]) => `<li data-stop="${id}"><b>${flow(title)}</b><span>${flow(c.lang === 'en' ? line : line.replace(/[“”]/g, m => (m === '“' ? '「' : '」')))}</span></li>`).join('')}</ol>
<div class="driver-says"><p id="says" aria-live="polite">${flow(h.refuse[0])}</p><button class="btn" id="more" type="button" hidden>${esc(h.shout)}</button></div>
<button class="go" id="go" type="button" hidden>${esc(wordsFor(c.lang).go)}</button>
<p class="sim">${flow(h.sim)}</p>
</div>
<div class="letter" id="letter" role="region" aria-label="${esc(h.letter[0])}" tabindex="-1" hidden><b>${esc(h.letter[0])}</b><p>${flow(h.letter[1])}</p><p>${flow(h.letter[2])}</p></div>
</section>
<section class="real" id="real"><div class="in"><h2>${flow(c.real.h)}</h2><div class="lead"><p>${flow(h.lead)}</p><div class="get" id="get"><a class="btn" href="${RELEASE.url}">${esc(c.get.button)}</a><p>${flow(fill(c.get.note))}</p></div><p class="today">${flow(c.real.today[0])}<a href="${REPO}">${flow(c.real.today[1])}</a>${flow(c.real.today[2])} <a href="#now">${flow(c.real.stand)}</a></p></div>${shot('stop', [c.real.cap, c.real.alt], 'big')}</div></section>
${section('desk', 0, `<h2>${flow(c.desk.h)}</h2><p>${flow(c.desk.p)}</p><div class="ttys">${pic.RIDERS.map((r, i) => `<div class="tty"><button type="button" aria-expanded="true">${pic.peek(r.kind)}<span class="bar">${esc(c.desk.names[i])}</span><span class="lines">${c.desk.lines.map(line => `<span>${esc(line)}</span>`).join('')}<i></i></span></button>${said(c.desk.say[i])}</div>`).join('')}</div><p class="after">${flow(c.desk.after)}</p>`)}
${section('ask', 1, `<div class="say-it"><h2>${flow(c.ask.h)}</h2><p>${flow(c.ask.p)}</p></div><div class="front"><label for="question">${esc(c.ask.field)}</label><input id="question" maxlength="60" autocomplete="off" value="${esc(c.ask.start)}"><p class="note">${flow(c.ask.note)}</p></div><div class="ears">${pic.listeners().map(one => `<div><p class="heard" aria-hidden="true">${esc(c.ask.start)}</p>${one}</div>`).join('')}</div>`)}
${section('miss', 2, `<div class="text"><h2>${flow(c.miss.h)}</h2><p>${flow(c.miss.p)}</p><div class="pick" role="group" aria-label="${esc(c.miss.pick)}"><button type="button" data-miss="0" aria-pressed="true">${esc(c.miss.stay)}</button><button type="button" data-miss="1" aria-pressed="false">${esc(c.miss.go)}</button></div>${said(c.miss.say[0], 'id="miss-say" aria-live="polite"')}</div><div class="pic">${pic.miss(missed[0])}</div>${shot('waiting', c.miss.shot)}`)}
${section('parcel', 0, `<div class="pic">${pic.parcel(c)}</div><div class="text"><h2>${flow(c.parcel.h)}</h2><p>${flow(c.parcel.p)}</p><details class="open-it"><summary><span class="closed">${esc(c.parcel.open)}</span><span class="opened">${esc(c.parcel.close)}</span></summary><div class="paper"><b>${esc(c.parcel.from)}</b><p>${flow(c.parcel.body)}</p><p class="bad">${flow(c.parcel.bad)}</p></div><p class="after">${flow(c.parcel.after)}</p></details></div>${shot('answer', c.parcel.shot, 'turn')}`)}
<section class="five" id="five">${pic.five()}<div class="in"><h2>${flow(c.five.h)}</h2><p>${flow(c.five.p)}</p><div class="clock"><output id="hour" for="time">05:00</output><input id="time" type="range" min="3" max="10" step="0.25" value="5" aria-label="${esc(c.five.time)}"><button type="button" id="awake" aria-pressed="true">${esc(c.five.awake)}</button></div>${said(c.five.say.go, 'id="five-say" aria-live="polite"')}<p class="note">${flow(c.five.note)}</p></div></section>
${section('little', 1, `<div class="text"><h2>${flow(c.little.h)}</h2><p>${flow(c.little.p)}</p><button class="btn" type="button" id="put">${esc(c.little.put)}</button><p class="said" id="little-say" aria-live="polite"></p></div><div class="pic">${pic.little(c)}</div>`)}
${section('runs', 2, `<h2>${flow(c.runs.h)}</h2><p>${flow(c.runs.p)}</p><div class="days">${c.runs.days.map((day, i) => `<div class="day"><button type="button" aria-expanded="true"><b>${esc(day)}</b>${pic.dayBus(i === 1)}</button>${said(c.runs.say[i])}</div>`).join('')}</div>${shot('runs', c.runs.shot)}`)}
${section('driver', 0, `${pic.driver()}<div class="text"><h2>${flow(c.driver.h)}</h2><p>${flow(c.driver.p)}</p>${c.driver.qa.map(([q, a]) => `<details><summary>${flow(q)}</summary><p>${flow(fill(a))}</p></details>`).join('')}</div>`)}
${section('now', 1, `<h2>${flow(c.now.h)}</h2><p>${flow(fill(c.now.p))}</p><p>${flow(c.now.p2)}</p><p><a class="btn" href="#get">${esc(c.now.link)}</a></p><p><a href="${REPO}">${esc(c.now.project)}</a></p><details class="source"><summary>${flow(c.now.source)}</summary><p>${flow(c.now.needs)}</p><pre tabindex="0">git clone ${REPO}.git
cd agent-orchestrator
npm ci
npm run sample</pre><p><a href="${REPO}/blob/main/docs/getting-started.md">${esc(c.now.guide)}</a></p></details>`)}
<div class="leaving">${pic.leaving()}</div>
</main>
<footer><p>${flow(wordsFor(c.lang).unaffiliated)}</p><p>${flow(c.foot.fonts)}</p><p>${flow(c.foot.none)}</p><p>${flow(c.foot.entry)}</p>${langs(' data-align="start"')}${lastStop(c.foot, esc)}</footer>
<button class="corner" id="corner" type="button" aria-label="${esc(c.corner)}" hidden><svg aria-hidden="true"></svg></button>
<script type="application/json" id="copy">${JSON.stringify(copy).replace(/</g, '\\u003c')}</script>
<template id="coming">${pic.coming(c)}</template>
<i id="page-end" hidden></i>
</body>
</html>
`;
}

export function build() {
  const out = new Map();
  for (const c of LANGS) out.set(path.join(c.dir, 'index.html'), Buffer.from(page(c).replaceAll('url(#sp-hill)', 'url(#sp-still)')));
  for (const [from, to] of Object.entries(SHARED)) out.set(`site/${to}`, Buffer.from(text(`src/js/${from}`).replace(/(from '\.[^']*)\.mjs'/g, "$1.js'")));
  for (const [from, to] of [['page.js', 'page.js'], ['pictures.mjs', 'pictures.js'], ['marks.mjs', 'marks.js'], ['start.js', 'start.js'], ['entry.js', 'entry.js'], ['menu/langswitch.js', 'langswitch.js'], ['menu/crossing.js', 'crossing.js']]) out.set(`site/${to}`, Buffer.from(text(`site/${from}`).replaceAll('../src/js/', './').replace(/(from '\.[^']*)\.mjs'/g, "$1.js'")));
  // The colours and letters of the window come first; the page adds to them.
  out.set('site/page.css', Buffer.from(text('src/styles/tokens.css').replaceAll('../fonts/', 'fonts/').replaceAll('format("woff2");', 'format("woff2"); font-display: swap;') + text('site/menu/langswitch.css') + text('site/menu/route.css') + text('site/menu/crossing.css') + text('site/page.css') + text('site/foot.css')));
  for (const font of FONTS) out.set(`site/fonts/${font}.woff2`, read(`src/fonts/${font}.woff2`));
  out.set('site/fonts/OFL-Barlow.txt', Buffer.from(text('src/fonts/OFL-Barlow.txt')));
  for (const file of ['noto-tc.woff2', 'noto-jp.woff2', 'names-ja.woff2', 'names-zh.woff2', 'OFL-Noto.txt']) out.set(`site/fonts/${file}`, file.endsWith('.txt') ? Buffer.from(text(`site/fonts/${file}`)) : read(`site/fonts/${file}`));
  for (const file of ICONS) out.set(`site/icons/${file}`, file.endsWith('.svg') ? Buffer.from(text(`site/icon/out/${file}`)) : read(`site/icon/out/${file}`));
  const [en] = LANGS, icon = (file, size, extra = {}) => ({ src: `icons/${file}`, sizes: `${size}x${size}`, type: 'image/png', ...extra });
  out.set('site/app.webmanifest', Buffer.from(`${JSON.stringify({ name: 'Agent Orchestrator', short_name: 'Orchestrator', description: en.description, lang: 'en', start_url: '../', scope: '../', display: 'browser', theme_color: '#bfeadd', background_color: '#fff8ec', icons: [icon('icon-192.png', 192), icon('icon-512.png', 512), icon('icon-512-maskable.png', 512, { purpose: 'maskable' })] }, null, 2)}\n`));
  out.set('404.html', Buffer.from(lost({ langs: LANGS, site: SITE, icon: text('site/icon/out/favicon.svg'), menuCss: text('site/menu/langswitch.css') + text('site/menu/route.css'), menuScript: text('site/menu/langswitch.js'), esc, flow, plain })));
  for (const { file } of WINDOW) out.set(`site/window/${file}`, read(`site/window/${file}`));
  for (const c of LANGS) out.set(CARD(c.lang), read(`site/cards/card-${c.lang}.png`));
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = build(), same = (a, b) => a.equals(b) || (!a.includes(0) && a.toString().replace(/\r\n/g, '\n') === b.toString().replace(/\r\n/g, '\n'));
  const files = existsSync(path.join(docs, 'site')) ? readdirSync(path.join(docs, 'site'), { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => path.relative(docs, path.join(f.parentPath, f.name)).replaceAll('\\', '/')) : [];
  const extra = files.filter(file => !out.has(file));
  if (process.argv.includes('--check')) {
    const wrong = [...out].filter(([file, bytes]) => { const at = path.join(docs, file); return !existsSync(at) || !same(readFileSync(at), bytes); }).map(([file]) => file).concat(extra);
    if (wrong.length) { console.error(`✗ docs/ is not what site/ and src/ say. Run npm run site. Differs: ${wrong.join(', ')}`); process.exit(1); }
    console.log(`✓ Public page: ${out.size} files match their sources.`);
  } else {
    for (const file of extra) rmSync(path.join(docs, file));
    for (const [file, bytes] of out) { mkdirSync(path.dirname(path.join(docs, file)), { recursive: true }); writeFileSync(path.join(docs, file), bytes); }
    console.log(`Wrote ${out.size} files into docs/.`);
  }
}
