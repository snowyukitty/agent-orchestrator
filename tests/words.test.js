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

test('every sheet says the same things in all three languages', async () => {
  const { SHEET_WORDS } = await import('../src/js/words-sheets.mjs');
  const shape = (node, at = '') => (node && typeof node === 'object'
    ? Object.entries(node).flatMap(([key, value]) => shape(value, `${at}.${key}`))
    : [`${at}:${typeof node}${typeof node === 'function' ? node.length : ''}`]);
  const en = shape(SHEET_WORDS.en);
  for (const lang of ['ja', 'zh-Hant']) assert.deepEqual(shape(SHEET_WORDS[lang]), en, lang);
});

test('warnings keep their whole meaning in the sheets', async () => {
  const { SHEET_WORDS: w } = await import('../src/js/words-sheets.mjs');
  assert.equal(w.en.note.plain, 'Prompt text is stored locally in plaintext. Never include passwords, tokens, credentials, or other secrets.');
  assert.match(w.en.note.exact, /Delivers only to the original, lifecycle-confirmed direct-agent PTY\. It never launches or retargets work\. The app must remain running\./);
  assert.match(w.en.people.ownNote, /This is a weaker guarantee than a routed account\./);
  assert.match(w.en.people.closed, /stay hidden rather than falling back to the native login/);
  assert.match(w.en.profile.secrets, /Never put an API key or token here; the app rejects them/);
  for (const [lang, plaintext, never] of [['ja', '平文', '絶対に'], ['zh-Hant', '明文', '絕對不要']]) {
    assert.ok(w[lang].note.plain.includes(plaintext) && w[lang].note.plain.includes(never), lang);
    assert.ok(w[lang].note.exact.includes('direct-agent') && w[lang].note.exact.includes('PTY'), lang);
    assert.ok(w[lang].profile.secrets.includes(never) && w[lang].profile.secrets.includes('API'), lang);
  }
  // Every code the resume evidence can give has words in every language.
  const { RESUME_EVIDENCE_REASON, RESUME_EVIDENCE_STATE } = require('../src/main/resume-evidence');
  const { RESUME_PREFLIGHT_REASON, RESUME_PREFLIGHT_STATE } = require('../src/main/resume-preflight');
  const { evidence } = w.en;
  const codes = [...new Set([...Object.values(RESUME_EVIDENCE_REASON), ...Object.values(RESUME_PREFLIGHT_REASON)])];
  assert.deepEqual(codes.filter(code => code !== 'run-not-interrupted').sort(), Object.keys(evidence.reasons).sort());
  assert.deepEqual(Object.values(RESUME_EVIDENCE_STATE).filter(s => s !== 'not-applicable').sort(), Object.keys(evidence.states).sort());
  assert.deepEqual(Object.values(RESUME_PREFLIGHT_STATE).filter(s => s !== 'not-applicable').sort(), Object.keys(evidence.preflight).sort());
});
