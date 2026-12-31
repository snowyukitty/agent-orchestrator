// Which language the public page opens in: the script as it is served, run against a made-up address, choice and country.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'docs', 'site', 'entry.js'), 'utf8');

async function visit(address, { saved = null, country = null, act = null, chosenMeanwhile = null, storage = true } = {}) {
  const url = new URL(address), went = [], asked = [], listeners = new Map(); let choice = saved;
  const box = {
    URLSearchParams, AbortSignal: { timeout: () => undefined },
    location: { search: url.search, hash: url.hash, pathname: url.pathname, protocol: url.protocol, hostname: url.hostname, replace: to => went.push(new URL(to, url).href) },
    localStorage: { getItem(key) { if (!storage) throw new Error('blocked'); assert.equal(key, 'agent-orchestrator.lang'); return choice; } },
    addEventListener: (kind, act_) => listeners.set(kind, act_),
    fetch: async (where) => { asked.push(where); listeners.get(act)?.(); if (chosenMeanwhile) choice = chosenMeanwhile; if (country === 'fails') throw new Error('offline'); return { ok: country !== null, text: async () => `ip=192.0.2.1\nloc=${country}\ntls=on\n` }; },
  };
  vm.runInNewContext(source, box); await new Promise(done => setImmediate(done));
  return { went: went[0] ?? null, asked: asked.length, times: went.length };
}
const MIRROR = 'https://pages.example/', GITHUB = 'https://someone.github.io/agent-orchestrator/';

test('a first visit goes by the country: Japan, Taiwan, and English for everyone else', async () => {
  assert.equal((await visit(`${MIRROR}?from=x#desk`, { country: 'JP' })).went, `${MIRROR}ja/?from=x#desk`);
  assert.equal((await visit(MIRROR, { country: 'TW' })).went, `${MIRROR}zh-Hant/`);
  for (const country of ['US', 'CN', 'HK', 'XX', null, 'fails']) assert.equal((await visit(MIRROR, { country })).went, null, String(country));
});

test('a saved choice comes first and nobody is asked', async () => {
  assert.deepEqual(await visit(MIRROR, { saved: 'en', country: 'JP' }), { went: null, asked: 0, times: 0 });
  assert.deepEqual(await visit(MIRROR, { saved: 'zh', country: 'JP' }), { went: `${MIRROR}zh-Hant/`, asked: 0, times: 1 });
  assert.equal((await visit(GITHUB, { saved: 'ja' })).went, `${GITHUB}ja/`);
  assert.equal((await visit(MIRROR, { saved: 'constructor', country: 'JP' })).went, `${MIRROR}ja/`);
});

test('English stays reachable from Japan, also where nothing can be saved', async () => {
  assert.deepEqual(await visit(`${MIRROR}?lang=en`, { country: 'JP', storage: false }), { went: null, asked: 0, times: 0 });
  assert.equal((await visit(MIRROR, { country: 'JP', storage: false })).went, `${MIRROR}ja/`);
});

test('GitHub Pages gives no country, so it is not asked and the page stays English', async () => {
  assert.deepEqual(await visit(GITHUB, { country: 'JP' }), { went: null, asked: 0, times: 0 });
});

test('whoever has begun to play, or has just chosen, is not carried off', async () => {
  for (const act of ['pointerdown', 'keydown', 'wheel', 'touchstart']) assert.equal((await visit(MIRROR, { country: 'JP', act })).went, null, act);
  assert.equal((await visit(MIRROR, { country: 'JP', chosenMeanwhile: 'en' })).went, null);
});

test('only the English page loads it, and both menus of every page lead to English as linked', () => {
  for (const dir of ['', 'ja/', 'zh-Hant/']) {
    const html = fs.readFileSync(path.join(__dirname, '..', 'docs', dir, 'index.html'), 'utf8');
    assert.equal(html.includes('site/entry.js'), dir === ''); assert.equal([...html.matchAll(/href="[^"]*\?lang=en" hreflang="en"/g)].length, 2);
    assert.equal([...html.matchAll(/<span class="lang-now" lang="([\w-]+)">(English|日本語|中文)<\/span>/g)].filter(([, lang, name]) => html.includes(`<html lang="${lang}">`) && html.includes(`lang="${lang}" aria-current="true">${name}</a>`)).length, 2); // the button says the page's own language, by name
  }
});
