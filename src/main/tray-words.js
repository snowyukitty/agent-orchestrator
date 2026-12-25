// The tray menu, in the window's language. The interface words live in
// src/js/words.mjs; these few are needed by main before any window exists.
const TRAY_WORDS = Object.freeze({
  en: { show: 'Show window', restart: 'Restart', quit: 'Quit' },
  ja: { show: 'ウィンドウを表示', restart: '再起動', quit: '終了' },
  'zh-Hant': { show: '顯示視窗', restart: '重新啟動', quit: '結束' },
});

/** The chosen language, else the system's, by the same rule as setLanguage in words.mjs. */
function trayWords(chosen, system = '') {
  if (Object.hasOwn(TRAY_WORDS, chosen)) return TRAY_WORDS[chosen];
  if (/^ja\b/i.test(system)) return TRAY_WORDS.ja;
  return TRAY_WORDS[/^zh-(?:Hant|TW|HK|MO)\b/i.test(system) ? 'zh-Hant' : 'en'];
}

module.exports = { TRAY_WORDS, trayWords };
