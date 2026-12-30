#!/usr/bin/env node
// Take the page's pictures of the real window, once in each language.
//
//   npm run pictures:window              # every language
//   npm run pictures:window -- ja        # one of them; the others keep their pictures
//
// The same sample run as the README's: made-up accounts, simulated terminals,
// a throwaway folder. Each picture is kept whole, and once more as the part to
// look at on a phone; the page links that part to the whole. Sizes and SHA-256
// go into a manifest, which `npm run check` compares. Look before committing.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { COPY } from '../site/copy.mjs';
import { here, openSample, sleep, until } from './sample-window.mjs';

const OUT = path.join(here, 'site/window'), SCALE = 1.5, pictures = [];
const VIEW = { width: 1280, height: 800, deviceScaleFactor: SCALE, mobile: false };
const CLOSE = { ...VIEW, deviceScaleFactor: 3 }; // for the parts: a phone shows them 350 wide, with three pixels to one
const SMALL = { width: 1000, height: 600, deviceScaleFactor: 3, mobile: false }; // the smallest window the app opens
let page, send;
const wait = async (test, what, ms) => { if (!await until(() => page(test), ms)) throw new Error(`did not see: ${what}`); };
async function shoot(file, [x, y, width, height], says, view = VIEW) {
  // A window behind others may draw no frame to photograph; sizing it again asks for one.
  const photo = () => send('Page.captureScreenshot', { format: 'webp', quality: 82, clip: { x, y, width, height, scale: 1 } });
  const { data } = await photo().catch(async () => { await send('Emulation.setDeviceMetricsOverride', { ...view, width: view.width + 1 }); await sleep(500); await send('Emulation.setDeviceMetricsOverride', view); await sleep(900); return photo(); }), bytes = Buffer.from(data, 'base64');
  writeFileSync(path.join(OUT, file), bytes); console.log(file, bytes.length);
  pictures.push({ file, width: width * view.deviceScaleFactor, height: height * view.deviceScaleFactor, sha256: createHash('sha256').update(bytes).digest('hex'), says });
}
async function picture(name, part, says) { await sleep(900); await shoot(`${name}.webp`, [0, 0, 1280, 800], says); await send('Emulation.setDeviceMetricsOverride', CLOSE); await sleep(900); await shoot(`${name}-part.webp`, part, `${says}; a part of it`, CLOSE); await send('Emulation.setDeviceMetricsOverride', VIEW); await sleep(600); }

try {
  mkdirSync(OUT, { recursive: true });
  const all = Object.keys(COPY), chosen = process.argv.slice(2), langs = chosen.length ? all.filter(lang => chosen.includes(lang)) : all;
  if (langs.length < chosen.length) throw new Error(`languages: ${all.join(', ')}`);
  const kept = chosen.length ? JSON.parse(readFileSync(path.join(OUT, 'manifest.json'), 'utf8')).pictures : [];
  for (const lang of langs) {
    const sample = await openSample({ limit: 170_000 }); ({ page, send } = sample);
    try {
      await send('Emulation.setDeviceMetricsOverride', VIEW);
      await page((language) => { app._dirty = false; app.view.useSettings({ language, look: 'light' }); app._newWorkflow(); }, lang); await sleep(3500);
      await picture(`${lang}-stop`, [0, 0, 736, 552], 'The stop: five accounts wait beside an empty bus');

      await page(() => { document.getElementById('btn-runs').click(); }); await wait(() => document.querySelectorAll('.run-row').length > 1, 'the runs', 10_000);
      await page(() => { [...document.querySelectorAll('.run-row')].find(row => row.textContent.includes('Release check')).click(); }); await sleep(1500);
      await picture(`${lang}-runs`, [760, 0, 520, 650], 'A trip that stopped halfway, opened in the records');
      await page(() => { document.getElementById('btn-close-runs').click(); }); await sleep(600);

      await page(() => { app.applyTemplateById('tpl-multi-account'); app.view.board('codex:studio'); app.view.board('grok-field'); }); await sleep(2500);
      await page(() => { document.getElementById('btn-run').click(); });
      await wait(() => { const { lanes } = app.view.trip; return lanes.filter(l => l.state === 'back').length === 1 && lanes.some(l => l.state === 'out') && app.view.stage.desks.size === 1 && !app.view.stage.actors.size; }, 'one back, one out', 60_000);
      const says = 'One is back with a parcel, one is still working, and the bus stays'; await sleep(900);
      await shoot(`${lang}-waiting.webp`, [0, 0, 1280, 800], says);
      // In the smallest window the bus stands right above its step, so a phone can read both.
      await send('Emulation.setDeviceMetricsOverride', SMALL); await sleep(1500);
      await shoot(`${lang}-waiting-part.webp`, [404, 70, 462, 444], `${says}; a part of the same moment in the smallest window`, SMALL);
      if (!await page(() => app.view.trip.lanes.some(l => l.state === 'out'))) throw new Error('the last one came back too early');
      await send('Emulation.setDeviceMetricsOverride', VIEW);
      await wait(() => app.view.trip.phase === 'done', 'the end of the run', 90_000); await sleep(1500);
      await page(() => { document.querySelector('#toast .btn').click(); }); await sleep(1500);
      await picture(`${lang}-answer`, [760, 0, 520, 700], 'The write-up opened, with the warning above it');
    } finally { await sample.stop(); }
  }
  pictures.push(...kept.filter(one => !pictures.some(now => now.file === one.file)));
  pictures.sort((a, b) => all.findIndex(l => a.file.startsWith(`${l}-`)) - all.findIndex(l => b.file.startsWith(`${l}-`)));
  writeFileSync(path.join(OUT, 'manifest.json'), `${JSON.stringify({ made: 'npm run pictures:window', disclosure: 'Sample data: made-up accounts and simulated terminals. No agent, account or file of anybody was used.', pictures }, null, 2)}\n`);
} catch (error) { console.error(`✗ ${error.message}`); process.exitCode = 1; }
process.exit();
