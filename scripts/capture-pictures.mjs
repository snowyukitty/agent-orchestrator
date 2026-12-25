#!/usr/bin/env node
// Take the public pictures again: the README's, and the page's cards.
//
//   npm run pictures
//
// The README pictures are the real window during a real sample run: made-up
// accounts, simulated terminals, a throwaway folder. The cards are drawn with
// the same kit. Every file is written down with its size and SHA-256 in a
// manifest, which `npm run check` compares. Look at them before committing.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { signText } from '../src/js/words.mjs';
import { COPY } from '../site/copy.mjs';
import { plain } from '../site/marks.mjs';
import { poster } from '../site/pictures.mjs';
import { here, openSample, sleep, until } from './sample-window.mjs';

const README = 'docs/assets/readme', CARDS = 'site/cards', taken = { [README]: [], [CARDS]: [] };
const sample = await openSample({ limit: 170_000 }), { page, send } = sample;
async function shoot(folder, file, width, height, scale, says) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false }); await sleep(700);
  const bytes = Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'), size = { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  if (size.width !== width * scale || size.height !== height * scale) throw new Error(`${file} came out ${size.width}×${size.height}`);
  mkdirSync(path.join(here, folder), { recursive: true }); writeFileSync(path.join(here, folder, file), bytes);
  taken[folder].push({ file, ...size, sha256: createHash('sha256').update(bytes).digest('hex'), says }); console.log(`${folder}/${file}`);
}
const readme = (file, says) => shoot(README, file, 1280, 800, 1.5, says);
const wait = async (test, what, ms) => { if (!await until(() => page(test), ms)) throw new Error(`did not see: ${what}`); };

try {
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1.5, mobile: false });
  await page(() => { app.view.useSettings({ language: 'en', look: 'light' }); app.applyTemplateById('tpl-multi-account'); app.view.board('codex:studio'); app.view.board('grok-field'); });
  await sleep(3500);
  await readme('plan.png', 'Before Go: two passengers aboard, the rest at the stop, the trip as three stops');
  const run = () => page(() => { document.getElementById('btn-run').click(); });
  await run();
  await wait(() => { const { lanes } = app.view.trip; return lanes.filter(l => l.state === 'back').length === 1 && lanes.some(l => l.state === 'out') && app.view.stage.desks.size === 1 && !app.view.stage.actors.size; }, 'one back, one out', 60_000);
  await readme('waiting.png', 'One is back with a parcel, one is still working, and the bus stays');
  await wait(() => app.view.trip.phase === 'done', 'the end of the run', 90_000); await sleep(1500);
  await page(() => { document.querySelector('#toast .btn').click(); }); await sleep(1500);
  await readme('answer.png', 'The write-up opened, labelled as untrusted input');

  // The cards. The fonts are handed over as bytes, so nothing is loaded from anywhere.
  const fonts = Object.fromEntries(['tc', 'jp'].map(name => [name, readFileSync(path.join(here, `site/fonts/noto-${name}.woff2`)).toString('base64')]));
  await page(async (all) => {
    for (const [name, data] of Object.entries(all)) { const face = new FontFace(`Card ${name}`, Uint8Array.from(atob(data), c => c.charCodeAt(0)), { weight: '500 900' }); await face.load(); document.fonts.add(face); }
    app.view.stage.setAwake(false); window.kit = await import('./js/scene/art.js');
  }, fonts);
  const card = async (lang, folder, file, width, height, scale, { title = true, ...o }, says) => {
    const c = COPY[lang], art = poster(c, { w: width, h: height, back: signText(lang, { phase: 'waiting', ready: 2, total: 3 }), ...o });
    await page((picture, text, code, w, h, hills) => {
      const family = `"Barlow Condensed", ${code === 'ja' ? '"Card jp"' : '"Card tc"'}`;
      document.documentElement.lang = code; document.documentElement.dataset.theme = 'light';
      document.body.innerHTML = `<div style="position:fixed;inset:0;z-index:99"><svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="display:block">${kit.defs()}${picture}<text class="ttl" x="${w * .045}" y="${h * .165}" fill="#143d3a"></text></svg></div>`;
      document.querySelector('.hillsp').setAttribute('patternTransform', hills);
      const title = document.querySelector('.ttl'), limit = w * .91; title.textContent = text; title.setAttribute('style', `font-family:${family};font-weight:${code === 'en' ? 800 : 900};font-size:${h * .15}px`);
      const wide = title.getComputedTextLength(); if (wide > limit) title.style.fontSize = `${h * .15 * limit / wide}px`;
      for (const node of document.querySelectorAll('svg text')) if (node !== title) node.style.fontFamily = family;
    }, art, title ? plain(c.hero.late) : '', lang, width, height, `translate(0 ${o.road - 330 * (o.k || 1)}) scale(${o.k || 1})`);
    await shoot(folder, file, width, height, scale, says);
  };
  const wide = { road: 548, bus: 1.12, frog: 1.95, frogX: 232 };
  for (const lang of Object.keys(COPY)) await card(lang, CARDS, `card-${lang}.png`, 1200, 630, 1, wide, 'Link preview: two are back, the frog is not');
  await card('en', CARDS, 'scene.png', 1200, 630, 2, { ...wide, title: false }, 'The same scene without a headline');
  await card('en', CARDS, 'poster.png', 1920, 1080, 1, { road: 930, bus: 1.85, frog: 3.35, frogX: 390, k: 1.7 }, 'The poster frame');
  for (const [folder, pictures] of Object.entries(taken)) writeFileSync(path.join(here, folder, 'manifest.json'), `${JSON.stringify({ made: 'npm run pictures', disclosure: 'Sample data: made-up accounts and simulated terminals. No agent, account or file of anybody was used.', pictures }, null, 2)}\n`);
} catch (error) { console.error(`✗ ${error.message}`); process.exitCode = 1; } finally { await sample.stop(); }
process.exit();
