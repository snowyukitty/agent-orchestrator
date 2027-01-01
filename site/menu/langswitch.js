// The behaviour every language menu shares. It draws nothing: the look belongs to the site.
// Load it with <script src defer>, with langswitch.css for the layout.
// Without this script the menu still opens and its links still work, because it is <details> and real links.
//
// What it adds: Escape closes and returns to the button; a press outside or tabbing away closes; Up, Down, Home and End move
// in the list; the list stays inside the window; the link keeps the reader's place (#fragment and ?query).
// A site that changes language without loading a page listens for "langswitch" and calls preventDefault():
//   menu.addEventListener('langswitch', e => { e.preventDefault(); translateTo(e.detail.lang); });
// It then updates <html lang> and <title> itself. This script moves the mark and the name on the button.
// Remembering the choice is not done here: the site does that.
(() => {
  const EDGE = 8; // the least room between the list and the edge of the window
  const button = m => m.querySelector('summary');
  const list = m => m.querySelector('.lang-list');
  const links = m => [...m.querySelectorAll('.lang-list a[hreflang]')];
  const menus = () => document.querySelectorAll('.lang-menu[open]');

  // Move the focus without moving the page. A browser counts anything under scroll-padding as covered, a button in a sticky bar too,
  // and would scroll the page to uncover it. So the list scrolls by itself, and the page only when the target is out of the window.
  function focus(e) {
    const l = e.closest('.lang-list'), r = e.getBoundingClientRect(), b = l?.getBoundingClientRect();
    if (l) l.scrollTop += Math.min(0, r.top - b.top) + Math.max(0, r.bottom - b.bottom);
    e.focus({ preventScroll: true });
    const { top, bottom } = e.getBoundingClientRect();
    if (top < 0 || bottom > innerHeight) e.scrollIntoView({ block: 'nearest' });
  }

  function close(m, back) {
    if (!m.open) return;
    m.open = false;
    if (back) focus(button(m));
  }

  // Slide sideways, open upwards, or scroll, whichever keeps every language in reach.
  function place(m) {
    const l = list(m);
    delete m.dataset.side; l.style.translate = l.style.maxHeight = l.style.overflowY = '';
    let r = l.getBoundingClientRect();
    const wide = document.documentElement.clientWidth, b = button(m).getBoundingClientRect();
    const slide = r.left < EDGE ? EDGE - r.left : Math.min(0, wide - EDGE - r.right);
    if (slide) l.style.translate = `${Math.round(slide)}px`;
    if (r.bottom <= innerHeight - EDGE || b.bottom < 0 || b.top > innerHeight) return;
    if (b.top > innerHeight - b.bottom) { m.dataset.side = 'up'; r = l.getBoundingClientRect(); }
    const room = m.dataset.side ? r.bottom - EDGE : innerHeight - EDGE - r.top;
    if (r.height <= room) return;
    l.style.maxHeight = `${Math.max(132, Math.floor(room))}px`; // never less than three rows
    l.style.overflowY = 'auto'; // also where the site lets a drawing stick out of its list
  }

  // Say which language is on: in the list, and on the button.
  function mark(m, lang) {
    const now = links(m).find(a => a.hreflang === lang);
    if (!now) return;
    for (const a of links(m)) a === now ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');
    const name = m.querySelector('.lang-now');
    if (name) { name.textContent = now.textContent.trim(); name.lang = now.lang; }
  }

  document.addEventListener('toggle', e => { if (e.target.matches?.('.lang-menu') && e.target.open) place(e.target); }, true);
  addEventListener('resize', () => menus().forEach(place));
  addEventListener('pageshow', e => { if (e.persisted) menus().forEach(m => close(m)); });
  document.addEventListener('pointerdown', e => menus().forEach(m => { if (!m.contains(e.target)) close(m); }));
  document.addEventListener('focusout', e => {
    const m = e.target.closest?.('.lang-menu');
    if (m && e.relatedTarget && !m.contains(e.relatedTarget)) close(m);
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') return menus().forEach(m => close(m, m.contains(document.activeElement)));
    const m = e.target.closest?.('.lang-menu');
    if (!m || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
    const all = links(m), at = all.indexOf(document.activeElement);
    if (at < 0 && !e.key.startsWith('Arrow')) return;
    e.preventDefault();
    if (at < 0) { m.open = true; return focus(all.find(a => a.hasAttribute('aria-current')) || all[0]); }
    focus(all[{ Home: 0, End: all.length - 1, ArrowDown: (at + 1) % all.length, ArrowUp: (at + all.length - 1) % all.length }[e.key]]);
  });

  document.addEventListener('click', e => {
    const a = e.target.closest?.('.lang-menu .lang-list a[hreflang]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const m = a.closest('.lang-menu');
    if (a.hasAttribute('aria-current')) { e.preventDefault(); return close(m, true); } // already here
    const free = m.dispatchEvent(new CustomEvent('langswitch', { bubbles: true, cancelable: true, detail: { lang: a.hreflang, href: a.href } }));
    if (!free) { e.preventDefault(); mark(m, a.hreflang); return close(m, true); }
    const to = new URL(a.href);
    if (to.origin !== location.origin) return;
    if (!to.hash) to.hash = location.hash;
    for (const [k, v] of new URLSearchParams(location.search)) if (k !== 'lang' && !to.searchParams.has(k)) to.searchParams.append(k, v);
    a.href = to.href;
  });

  window.langswitch = { mark, close };
})();
