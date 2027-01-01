// Play the public page the way people do, at six widths in three languages.
//
//   npm run verify:site            (or: electron scripts/verify-site.cjs --docs=<folder>)
//
// Every page rides one whole trip, twice as fast, and is looked at all the way:
// nobody and nothing that is said may touch the headline, a name may not sit on
// the road's line, the current step may not cover its label. Then headings,
// contrast, overflow and requests. Windows are drawn off screen, use a
// throwaway data folder and only talk to a server inside this process.
const { app, BrowserWindow, session } = require('electron');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const docs = path.resolve(process.argv.find(arg => arg.startsWith('--docs='))?.slice(7) || path.join(__dirname, '..', 'docs'));
const SIZES = [[320, 640], [360, 740], [390, 844], [768, 1024], [1024, 768], [1440, 900]], LANGS = { en: '', ja: 'ja/', 'zh-Hant': 'zh-Hant/' };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const LIMIT_MS = 240_000;
const home = path.join(os.tmpdir(), 'ao-site-check'); // its own and always the same one, so none pile up
fs.mkdirSync(home, { recursive: true });
app.setPath('userData', home); app.on('window-all-closed', () => {});
const guard = setTimeout(() => { console.error('✗ took too long'); app.exit(1); }, LIMIT_MS);

/** Runs in the page: one whole trip, and everything that was ever wrong. */
async function ride() {
  const wrong = new Map(), seen = new Set(), say = (what, detail = '') => { if (!wrong.has(what)) wrong.set(what, detail); };
  const $ = id => document.getElementById(id), all = (sel, root = document) => [...root.querySelectorAll(sel)];
  const hit = (a, b, room = 0) => a.width && b.width && a.left < b.right + room && b.left < a.right + room && a.top < b.bottom + room && b.top < a.bottom + room;
  const lines = (el) => { const range = document.createRange(); range.selectNodeContents(el); return [...range.getClientRects()]; };
  // A line box is taller than its letters. Trim the air above and below.
  const letters = (el) => { const size = parseFloat(getComputedStyle(el).fontSize); return lines(el).map((r) => { const mid = r.top + r.height / 2; return { left: r.left, right: r.right, width: r.width, top: mid - size * .46, bottom: mid + size * .46 }; }); };
  const look = () => {
    const head = [...letters($('h1')), ...letters(document.querySelector('.job'))], text = $('h1').textContent, stage = $('stage'); seen.add(text);
    const figures = [...all('.actor .bod, .spot .bod, .pole circle, .b-sign rect, .b-parcels g', stage).filter(n => n.getClientRects().length && getComputedStyle(n).display !== 'none' && !(n.closest('.b-parcels') && Number(n.closest('.b-parcels > g')?.getAttribute('opacity') ?? 1) < .1)), $('bubble')];
    for (const figure of figures) { const box = figure.getBoundingClientRect(); if (head.some(line => hit(line, box))) say(`something touches the headline “${text}”`, `${figure.closest('[data-id]')?.dataset.id || figure.id || figure.parentNode.getAttribute('class')} by ${Math.round(Math.max(...head.map(l => l.bottom)) - box.top)} px`); }
    for (const actor of all('.actor', stage)) {
      const name = actor.querySelector('.q1'); if (actor.querySelector('.tag').getAttribute('visibility') !== 'visible' || !name.textContent) continue;
      if (all('.road .mv rect', stage).some(dash => hit(dash.getBoundingClientRect(), name.getBoundingClientRect()))) say('a name sits on the line of the road', name.textContent);
    }
    for (const spot of all('.spot', stage)) for (const label of all('.q1, .q2', spot)) if (label.textContent && label.getClientRects().length) {
      const walker = all('.actor', stage).find(a => a.dataset.id === spot.dataset.id); if (walker && hit(walker.querySelector('.bod').getBoundingClientRect(), label.getBoundingClientRect())) say('somebody walks over their own name', label.textContent);
    }
    const now = document.querySelector('.road li.now');
    if (now) { const s = getComputedStyle(now, '::before'), size = parseFloat(s.width) + 2 * parseFloat(s.borderTopWidth) * (s.boxSizing === 'border-box' ? 0 : 1), low = now.getBoundingClientRect().top + parseFloat(s.top) + size / 2 + size / 2 * Number(s.scale === 'none' ? 1 : s.scale), label = letters(now.querySelector('b')); if (label.some(line => line.top < low)) say('the current step covers its label', now.dataset.stop); }
  };
  let watching = true; const watch = () => { look(); if (watching) requestAnimationFrame(watch); }; await document.fonts.ready;
  const rest = ms => new Promise(done => realTimeout(done, ms)), until = async (test, what) => { for (let i = 0; i < 300; i++) { if (test()) return; await rest(100); } throw new Error(`did not see: ${what}`); };
  await until(() => document.querySelector('#stage .actor'), 'the frog at the stop'); await rest(700); await until(() => document.fonts.status === 'loaded', 'the letters'); await rest(300);
  // Letters or a new size may arrive while somebody reads further down: the scene has to be the same on return.
  const frog = () => document.querySelector('#stage .actor .bod').getBoundingClientRect().height, tall = frog(); if (tall < 56) say('the frog is too small to see', Math.round(tall));
  scrollTo(0, document.documentElement.scrollHeight); await rest(250); document.fonts.dispatchEvent(new Event('loadingdone')); await rest(250); scrollTo(0, 0); await rest(400);
  if (Math.abs(frog() - tall) > tall * .15 || $('bubble').getBoundingClientRect().top > $('stage').getBoundingClientRect().bottom) say('the scene falls apart when letters arrive further down', `${Math.round(tall)} to ${Math.round(frog())}`);
  // Letters twice as large push the scene down; they do not run over it.
  const root = document.documentElement.style; root.fontSize = '200%'; await rest(700); look(); if (frog() < 56) say('large letters leave no room for the frog', Math.round(frog())); root.fontSize = ''; await rest(700);
  if (Math.abs(frog() - tall) > tall * .15) say('the scene does not come back from large letters', Math.round(frog()));
  watch();
  const tap = node => { const at = node.getBoundingClientRect(), o = { bubbles: true, pointerId: 1, button: 0, clientX: at.x + at.width / 2, clientY: at.y + at.height / 2 }; $('stage').setPointerCapture = () => {}; node.dispatchEvent(new PointerEvent('pointerdown', o)); $('stage').dispatchEvent(new PointerEvent('pointerup', o)); };
  const start = $('h1').textContent; tap(document.querySelector('#stage .actor')); await rest(1500); $('go').click();
  await until(() => !$('more').hidden, 'the call'); const late = $('h1').textContent, sign = document.querySelector('#stage .b-sign .roll').textContent; await rest(2600); $('go').click(); await rest(200); $('more').click();
  await until(() => $('go').classList.contains('done'), 'the end'); await rest(700); watching = false; look();
  $('more').click(); if ($('letter').hidden) say('the parcel does not open');

  // What it is stands above the headline without touching it, names on the grass can be read, and the real window is as wide as the drawings.
  if (hit(document.querySelector('.who').getBoundingClientRect(), $('h1').getBoundingClientRect())) say('the headline touches the line above it');
  const onGrass = $('stage').clientWidth < 640, name = document.querySelector('.actor .q1'); if (onGrass && name && getComputedStyle(name).fill !== 'rgb(20, 61, 58)') say('a pale name on the grass', getComputedStyle(name).fill);
  if (!document.querySelector('#stage .far path[fill="url(#sp-hill)"], #stage [fill="url(#sp-hill)"]') || document.querySelectorAll('#sp-hill').length !== 1) say('the hills of the stage take somebody else’s paper');
  const shots = all('.shot img'); if (shots.length !== 4) say('not four pictures of the real window', shots.length);
  for (const shot of shots) { shot.scrollIntoView(); await until(() => shot.complete && shot.naturalWidth, 'a picture of the real window'); }
  if (shots[0].getBoundingClientRect().width < Math.min(innerWidth, 1440) * .82) say('the real window is smaller than the drawings', Math.round(shots[0].getBoundingClientRect().width));

  // Both language menus: open, on the screen, shut by Escape, and English is where the link says.
  const menus = all('.lang-menu'); if (menus.length !== 2) say('the language menu is not at the top and at the foot', menus.length);
  for (const menu of menus) {
    menu.scrollIntoView({ block: 'center' }); menu.open = true; await rest(60); const list = menu.querySelector('ul').getBoundingClientRect();
    if (list.left < 0 || list.right > innerWidth || list.top < 0 || list.bottom > innerHeight) say('a language menu opens off the screen', `${Math.round(list.top)} to ${Math.round(list.bottom)}`);
    for (const a of menu.querySelectorAll('a')) if (a.getBoundingClientRect().height > 50) say('a language takes two lines', a.textContent);
    menu.querySelector('a').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); if (menu.open) say('Escape does not shut a language menu');
  }
  for (const d of all('details')) d.open = true; for (const b of all('.tty button, .day button')) if (b.getAttribute('aria-expanded') === 'false') b.click();
  for (const h of all('h1, h2')) { const walk = document.createTreeWalker(h, NodeFilter.SHOW_TEXT); while (walk.nextNode()) { const range = document.createRange(); range.selectNodeContents(walk.currentNode); if (document.documentElement.lang !== 'en' && new Set([...range.getClientRects()].map(r => Math.round(r.top))).size > 1) say('a heading breaks inside a phrase', walk.currentNode.data); } }
  if (document.documentElement.scrollWidth > innerWidth) say('the page scrolls sideways', document.documentElement.scrollWidth - innerWidth);
  const light = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
  for (const el of all('h2, p, b, a, button, summary, label, li span, pre, output, .bar, .lines span')) {
    if (!el.textContent.trim() || !el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') continue;
    let on = el; while (on && /rgba\(0, 0, 0, 0\)/.test(getComputedStyle(on).backgroundColor)) on = on.parentElement;
    const a = light(getComputedStyle(el).color), b = light(on ? getComputedStyle(on).backgroundColor : 'rgb(255,255,255)'), ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    if (ratio < 4.5) say('text is hard to read', `${el.textContent.slice(0, 24)} ${ratio.toFixed(2)}`);
  }
  for (const el of all('button, summary, .lang-list a, input')) if (el.getClientRects().length && el.getBoundingClientRect().height < 40) say('a target is too small', el.textContent.slice(0, 20));
  for (const el of all('button, .bar, .heard, h1, h2')) if (el.getClientRects().length && el.scrollWidth > el.clientWidth + 1) say('text is cut off', el.textContent.slice(0, 20));
  return { wrong: [...wrong], heads: seen.size, start, late, sign };
}
/** Runs in the page: put the frog on the bus, read on, and choose another language. */
async function leave([to, section]) {
  const rest = ms => new Promise(done => realTimeout(done, ms)), $ = sel => document.querySelector(sel);
  for (let i = 0; i < 100 && !$('#stage .actor'); i++) await rest(100); await document.fonts.ready; await rest(500);
  const actor = $('#stage .actor'), at = actor.getBoundingClientRect(), o = { bubbles: true, pointerId: 1, button: 0, clientX: at.x + at.width / 2, clientY: at.y + at.height / 2 };
  $('#stage').setPointerCapture = () => {}; actor.dispatchEvent(new PointerEvent('pointerdown', o)); $('#stage').dispatchEvent(new PointerEvent('pointerup', o)); await rest(1200);
  const head = $(`${section} h2`); scrollTo({ top: scrollY + head.getBoundingClientRect().top - innerHeight * .4 + 4, behavior: 'instant' }); await rest(200);
  const top = head.getBoundingClientRect().top; realTimeout(() => $(`header .lang-menu a[hreflang="${to}"]`).click(), 50); return top;
}
/** Runs in the page that arrives. */
async function arrive([section]) {
  const rest = ms => new Promise(done => realTimeout(done, ms)); await document.fonts.ready; await rest(1500);
  const seats = [...document.getElementById('passing').content.querySelectorAll('[data-rider]')].map(seat => seat.dataset.rider).join();
  return { lang: document.documentElement.lang, top: document.querySelector(`${section} h2`).getBoundingClientRect().top, left: document.querySelectorAll('#stage .actor').length, seats, name: document.getElementById('passing').content.querySelector('text').textContent, now: document.querySelector('.lang-now').textContent, over: document.querySelectorAll('.lang-light').length };
}
/** Runs in the page for an address that does not exist. */
async function astray() {
  const wrong = [], say = (what, detail = '') => wrong.push([what, detail]), box = el => el.getBoundingClientRect(); await document.fonts.ready;
  const shown = [...document.querySelectorAll('article')].filter(a => a.getClientRects().length), [a] = shown, seen = { lang: document.documentElement.lang, home: a.querySelector('.home').getAttribute('href') };
  if (shown.length !== 1) say('not one language', shown.length); if (!document.title.includes(a.querySelector('h1').textContent)) say('the title is another language', document.title);
  const sweet = box(document.querySelector('.tongue').previousElementSibling.previousElementSibling.previousElementSibling), words = box(a.querySelector('p')), home = box(a.querySelector('.home'));
  if (words.bottom > sweet.top && words.right > sweet.left) say('the lollipop stands in the words', Math.round(words.bottom - sweet.top)); if (home.top < words.bottom || home.height < 44) say('the way home is hidden or too small');
  if (home.bottom > document.documentElement.scrollHeight || document.documentElement.scrollWidth > innerWidth) say('the page is cut off');
  const menu = document.querySelector('.lang-menu'), other = seen.lang === 'ja' ? 'zh' : 'ja'; menu.open = true; menu.querySelector(`[data-code="${other}"]`).click();
  if (!document.documentElement.lang.startsWith(other) || menu.open || localStorage.getItem('agent-orchestrator.lang') !== other) say('the menu does not change the language in place'); localStorage.clear();
  const back = await fetch(seen.home).catch(() => null); if (back && !back.ok) say('the way home leads nowhere', seen.home);
  return { wrong, ...seen };
}
// Twice as fast; the check itself keeps real time.
const HURRY = 'window.realTimeout = window.setTimeout.bind(window); window.setTimeout = (act, ms, ...more) => realTimeout(act, (ms || 0) / 2, ...more);';

app.whenReady().then(async () => {
  const server = http.createServer((request, response) => {
    // The same files as on GitHub Pages, under the project's name, and as on a host of their own.
    const asked = decodeURIComponent(request.url.split('?')[0]).replace(/^\/agent-orchestrator\//, '/'); let file = path.join(docs, asked); if (asked.endsWith('/')) file = path.join(file, 'index.html');
    const inside = !path.relative(docs, file).startsWith('..');
    const send = () => fs.readFile(inside ? file : '', (error, bytes) => { response.writeHead(error ? 404 : 200, { 'content-type': error ? 'text/html' : TYPES[path.extname(file)] || 'text/plain' }); response.end(error ? fs.readFileSync(path.join(docs, '404.html')) : bytes); });
    if (file.endsWith('.woff2')) setTimeout(send, 900); else send(); // letters arrive late in real life
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done)); const base = `http://127.0.0.1:${server.address().port}/`, remote = new Set();
  session.defaultSession.webRequest.onBeforeRequest((details, answer) => { const ok = details.url.startsWith(base) || details.url.startsWith('data:'); if (!ok && /^(https?|wss?):/.test(details.url)) remote.add(details.url); answer({ cancel: !ok && /^(https?|wss?):/.test(details.url) }); });
  let bad = 0; const jobs = SIZES.flatMap(size => Object.entries(LANGS).map(([lang, dir]) => ({ size, lang, dir })));
  const one = async ({ size: [width, height], lang, dir }) => {
    const window = new BrowserWindow({ width, height, show: false, frame: false, webPreferences: { offscreen: true, sandbox: true } }), { webContents: page } = window, problems = [];
    page.on('console-message', (event) => { if (['error', 3].includes(event.level)) problems.push(['error in the page', event.message]); });
    let seen = {};
    try {
      await window.loadURL('about:blank'); // DevTools cannot size a window that never had a page
      page.debugger.attach('1.3'); await page.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await page.debugger.sendCommand('Page.enable'); await page.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: HURRY });
      await window.loadURL(base + dir); seen = await page.executeJavaScript(`(${ride})()`, true); problems.push(...seen.wrong);
    } catch (error) { problems.push(['the ride did not finish', error.message]); }
    window.destroy(); if (problems.length) bad += 1;
    console.log(`${problems.length ? '✗' : '✓'} ${lang} ${width}×${height}${seen.heads ? `: ${seen.heads} headlines` : ''}`); for (const [what, detail] of problems) console.log(`    ${what}${detail === '' ? '' : ` (${detail})`}`);
  };
  await Promise.all(Array.from({ length: 4 }, async () => { while (jobs.length) await one(jobs.shift()); }));
  // Another language: the same paragraph at the same height, and nobody put out of the bus.
  for (const [width, height, from, to, section] of [[1280, 900, '', 'ja', '#parcel'], [390, 844, 'ja/', 'zh-Hant', '#desk'], [390, 844, 'zh-Hant/', 'en', '#runs']]) {
    const window = new BrowserWindow({ width, height, show: false, frame: false, webPreferences: { offscreen: true, sandbox: true } }), { webContents: page } = window, problems = [];
    try {
      await window.loadURL('about:blank'); page.debugger.attach('1.3'); await page.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      await page.debugger.sendCommand('Page.enable'); await page.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: HURRY });
      await window.loadURL(base + from); const gone = new Promise(done => page.once('did-finish-load', done)), top = await page.executeJavaScript(`(${leave})(${JSON.stringify([to, section])})`, true);
      await gone; const seen = await page.executeJavaScript(`(${arrive})(${JSON.stringify([section])})`, true);
      if (seen.lang !== to) problems.push(['another language than chosen', seen.lang]); if (Math.abs(seen.top - top) > 24) problems.push(['the reader lost their place', `${Math.round(top)} to ${Math.round(seen.top)}`]);
      if (seen.left) problems.push(['the frog was put out of the bus', seen.left]); if (seen.seats !== 'sheep,beaver,frog' || seen.name !== seen.now) problems.push(['the bus that drives past is not this one', `${seen.seats} ${seen.name}`]); if (seen.over) problems.push(['the bus did not drive on']);
    } catch (error) { problems.push(['the change did not finish', error.message]); }
    window.destroy(); if (problems.length) bad += 1;
    console.log(`${problems.length ? '✗' : '✓'} ${width}×${height} to ${to}, at ${section}`); for (const [what, detail = ''] of problems) console.log(`    ${what} (${detail})`);
  }
  for (const [size, at, lang, home] of [[[1280, 720], 'agent-orchestrator/a/b/c', 'en', '/agent-orchestrator/?lang=en'], [[360, 740], 'agent-orchestrator/ja/deep/er/', 'ja', '/agent-orchestrator/ja/'], [[390, 844], 'zh-Hant/nothing', 'zh-Hant', '/zh-Hant/'], [[740, 360], 'ja/nothing', 'ja', '/ja/'], [[320, 640], 'nothing.html', 'en', '/?lang=en']]) {
    const window = new BrowserWindow({ width: size[0], height: size[1], show: false, frame: false, webPreferences: { offscreen: true, sandbox: true } }), problems = [];
    try {
      await window.loadURL('about:blank'); window.webContents.debugger.attach('1.3'); await window.webContents.debugger.sendCommand('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false });
      await window.loadURL(base + at); const seen = await window.webContents.executeJavaScript(`(${astray})()`, true); problems.push(...seen.wrong);
      if (seen.lang !== lang || seen.home !== home) problems.push(['another language or way home than expected', `${seen.lang} ${seen.home}`]);
    } catch (error) { problems.push(['the page for a wrong address did not open', error.message]); }
    window.destroy(); if (problems.length) bad += 1; console.log(`${problems.length ? '✗' : '✓'} nobody lives at /${at}`); for (const [what, detail] of problems) console.log(`    ${what} (${detail})`);
  }
  if (remote.size) { bad += 1; console.log(`✗ asked for something elsewhere: ${[...remote].join(', ')}`); }
  console.log(bad ? `${bad} page check(s) failed` : `${SIZES.length * 3} rides, nothing in the way, nothing remote`);
  clearTimeout(guard); server.close(); app.exit(bad ? 1 : 0);
});
