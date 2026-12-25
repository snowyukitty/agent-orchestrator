// Which language a first visit to the root address opens in. Only the English page loads this: a link to the
// Japanese or Chinese page opens as linked, and so does `?lang=en`, which the menus use for English.
// First the reader's own choice, then the country (Japan ja, Taiwan zh), then English. Cloudflare answers
// /cdn-cgi/trace itself; GitHub Pages knows no country, so there it is not asked and the page stays English.
// Of the answer only the country is read, and nothing is stored here: start.js keeps a choice from the menu.
(() => {
  const folder = { ja: 'ja/', zh: 'zh-Hant/' }, country = { JP: 'ja', TW: 'zh' }, known = v => v === 'en' || Object.hasOwn(folder, v);
  const saved = () => { try { return localStorage.getItem('agent-orchestrator.lang'); } catch { return null; } };
  const go = (lang) => { if (Object.hasOwn(folder, lang)) location.replace(folder[lang] + (location.pathname.endsWith('.html') ? 'index.html' : '') + location.search + location.hash); };
  if (new URLSearchParams(location.search).get('lang') === 'en') return;
  if (known(saved())) return go(saved());
  if (location.protocol !== 'https:' || location.hostname.endsWith('.github.io')) return;
  // Whoever has already begun to play, scroll or read on is not carried off.
  let begun = false; for (const kind of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(kind, () => { begun = true; }, { capture: true, passive: true, once: true });
  fetch('/cdn-cgi/trace', { signal: AbortSignal.timeout(1000), credentials: 'omit' }).then(r => (r.ok ? r.text() : ''))
    .then((text) => { if (!begun && !known(saved())) go(country[/^loc=(\w\w)$/m.exec(text)?.[1]]); }).catch(() => {});
})();
