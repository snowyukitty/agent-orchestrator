// The language menu's markup, for the page and for 404.html. Real links in a <details>, one globe, the name of the language in use, and a line only a screen reader says.
const GLOBE = '<svg class="lang-sign" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" aria-hidden="true"><circle cx="12" cy="12" r="9.7"/><path d="M2.5 12h19M12 2.5c-5.3 5.5-5.3 13.5 0 19M12 2.5c5.3 5.5 5.3 13.5 0 19"/></svg>';

/** `now` and `langs` come from copy.mjs; `href` gives a language's address; `more` adds attributes to a link. */
export const languageMenu = (now, langs, href, { more = () => '', attributes = '' } = {}) => `<details class="lang-menu"${attributes}><summary>${GLOBE}<span class="lang-now" lang="${now.lang}">${now.label}</span><span class="lang-hint">${now.langs}${now.lang === 'en' ? '' : ' <span lang="en">Language</span>'}</span></summary>`
  + `<ul class="lang-list">${langs.map(l => `<li><a href="${href(l)}" hreflang="${l.lang}" lang="${l.lang}"${more(l)}${l === now ? ' aria-current="true"' : ''}>${l.label}</a></li>`).join('')}</ul></details>`;
