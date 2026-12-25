const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');

test('what is said out loud carries no pictures, and an empty bus asks for people', async () => {
  const { LANGS, wordsFor } = await import('../src/js/words.mjs');
  const sample = value => (typeof value === 'function' ? value(2, 3, 4) : value);
  const walk = node => (node && typeof node === 'object' ? Object.values(node).flatMap(walk) : [String(sample(node))]);
  for (const lang of LANGS) {
    const w = wordsFor(lang);
    for (const text of walk(w)) assert.doesNotMatch(text, /\p{Extended_Pictographic}|[◇◆⬡❯]/u, `${lang}: ${text}`);
    assert.ok(w.signs.fill(1) && w.signs.fill(12).includes('12'), lang);
  }
  assert.equal(wordsFor('en').signs.fill(2), 'Two seats to fill');
});

test('the live text is written by the trip, never by the engine, and pictures hold no letters', () => {
  const app = read('src/js/app.js');
  assert.doesNotMatch(app, /onStatusChange\s*=/);
  assert.doesNotMatch(app, /getElementById\('status-text'\)/);
  const html = read('src/index.html');
  assert.match(html, /id="sleep-countdown" role="timer" aria-live="off"><\/span>/);
  assert.doesNotMatch(read('src/js/scene/pictures.js'), /<text/);
});
