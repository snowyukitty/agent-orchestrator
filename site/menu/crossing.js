// The moment after a language is chosen. Optional; needs langswitch.js for the menu itself.
// It goes in <head>, inline or as a plain <script src>, not deferred: it has to run before the new page is first drawn.
//
// It keeps the paragraph being read at the same height in the window, whatever the length of the other language, and it lets
// the site draw how one language becomes the other: a view transition between two real pages. This file draws nothing.
// The site's CSS finds html.lang-crossing, html.lang-leaving (just before the old page's picture is taken), --lang-x and --lang-y (where the choice was pressed, in the window), and the parts:
//   ::view-transition-old(root)  the page that is leaving      ::view-transition-old(lang-list)   the menu, still open
//   ::view-transition-new(root)  the page that arrives         ::view-transition-group(lang-light)  an empty layer over both
// A site that wants more than a light in that layer listens for "langcrossing" on document and fills e.detail.light; it may also resize it.
// A site whose own script changes the height of the page sends "langsettled" to document when it has: the place is found once more.
// Where the page's security policy forbids fetching ahead, load this with data-ahead="no".
// A browser that cannot do it, or a reader who asked for less motion, gets the new page at once, at the same paragraph.
(() => {
  const ahead = document.currentScript?.dataset.ahead !== 'no';
  const KEY = 'lang-crossing', FRESH = 15000, html = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const store = { get: () => { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch { return null; } },
    set: v => { try { v ? sessionStorage.setItem(KEY, JSON.stringify(v)) : sessionStorage.removeItem(KEY); } catch { /* private window */ } } };
  // A host may send /ja/index.html on to /ja/, and /ja/sales.html to /ja/sales (Cloudflare Pages does): the same page.
  const page = path => path.replace(/(\/index)?\.html$/, '').replace(/\/$/, '');
  let rule;
  const allow = on => { // only for this one step: every other link stays an ordinary link
    if (on && !rule) { rule = document.createElement('style'); rule.textContent = '@view-transition { navigation: auto }'; document.head.append(rule); }
    if (!on && rule) { rule.remove(); rule = null; }
    html.classList.toggle('lang-crossing', on);
  };
  const from = ({ x, y }) => { html.style.setProperty('--lang-x', `${x}px`); html.style.setProperty('--lang-y', `${y}px`); };

  // Where the reader is: the smallest part of <main> on a line two fifths down the window, and how far down that part the line is.
  // A piece of a line does not count: another language breaks its lines elsewhere.
  // Both pages come from one template, so the way there is the same, counted from the nearest id.
  const line = () => innerHeight * .4;
  function where() {
    let e = document.querySelector('main');
    if (!e || scrollY < 1) return null;
    for (let next; e.tagName !== 'svg' && (next = [...e.children].find(c => { const r = c.getBoundingClientRect(); return r.height && r.top <= line() && r.bottom > line() && !/^(inline|contents)$/.test(getComputedStyle(c).display) && getComputedStyle(c).position !== 'fixed'; }));) e = next;
    const r = e.getBoundingClientRect(), steps = [];
    let root = e;
    while (root.tagName !== 'MAIN' && !root.id) { steps.unshift([[...root.parentElement.children].filter(c => c.tagName === root.tagName).indexOf(root), root.tagName]); root = root.parentElement; }
    return { id: root.id, steps, down: (line() - r.top) / r.height, y: scrollY };
  }
  function there({ id, steps, down, y }) {
    let e = id ? document.getElementById(id) : document.querySelector('main');
    let whole = !!e;
    for (const [n, tag] of steps) { const c = e && [...e.children].filter(k => k.tagName === tag)[n]; if (!c) { whole = false; break; } e = c; }
    const r = whole && e.getBoundingClientRect();
    scrollTo({ top: r && r.height ? scrollY + r.top + r.height * down - line() : y, behavior: 'instant' });
  }

  // Without a graphics card Chrome often loses both pictures of a transition between two pages (6 times of 8, Chrome 156, with nothing
  // of ours drawn), and the reader looks at an empty page until it ends. So ask first, once.
  let card;
  const canDraw = () => {
    if (card !== undefined) return card;
    if (!('onpagereveal' in window)) return card = false; // this browser changes the page and draws nothing
    const gl = document.createElement('canvas').getContext('webgl', { failIfMajorPerformanceCaveat: true });
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    card = !!gl && !(info && /swiftshader|llvmpipe|basic render/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)));
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return card;
  };

  // Leaving. On window, so that langswitch.js, which listens on document, has already completed or stopped the link.
  addEventListener('click', e => {
    const a = e.target.closest?.('.lang-menu .lang-list a[hreflang]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || new URL(a.href).origin !== location.origin) return;
    const m = a.closest('.lang-menu'), b = a.getBoundingClientRect(), was = html.lang;
    const at = { x: Math.round(b.left), y: Math.round(b.top + b.height / 2) };
    store.set({ to: new URL(a.href).pathname, place: where(), at, key: !e.detail || e.pointerType === '', foot: !!a.closest('footer'), draw: !calm.matches && canDraw(), time: Date.now() });
    from(at); allow(!calm.matches && canDraw());
    m.querySelector('.lang-list').style.viewTransitionName = 'lang-list';
    window.langswitch?.mark(m, a.hreflang); // the answer to the press comes at once, before the page does
    undo = () => { allow(false); html.classList.remove('lang-leaving'); m.querySelector('.lang-list').style.viewTransitionName = ''; window.langswitch?.mark(m, was); undo = null; };
    setTimeout(() => undo?.(), FRESH);
  });
  let undo = null;
  addEventListener('pageswap', () => undo && html.classList.add('lang-leaving')); // the last moment before the picture of this page is taken
  addEventListener('pageshow', e => { if (e.persisted) undo?.(); }); // back to this page: it is still in its own language

  // Fetch the page while the reader is still aiming at its name.
  const asked = new Set();
  const aim = e => {
    const a = e.target.closest?.('.lang-menu .lang-list a[hreflang]:not([aria-current])');
    if (!a) return;
    canDraw();
    if (!ahead || asked.has(a.href) || navigator.connection?.saveData) return;
    asked.add(a.href);
    document.head.append(Object.assign(document.createElement('link'), { rel: 'prefetch', href: a.href }));
  };
  for (const kind of ['pointerover', 'focusin']) document.addEventListener(kind, aim);

  // Arriving.
  const trip = store.get();
  store.set(null);
  if (!trip || page(trip.to) !== page(location.pathname) || Date.now() - trip.time > FRESH) return;
  from(trip.at); allow(trip.draw && !calm.matches);
  // Do not draw before the page is whole, or the paragraph may not be there yet. The page ends with an element that has this id.
  document.head.append(Object.assign(document.createElement('link'), { rel: 'expect', href: '#page-end', blocking: 'render' }));
  let done = false;
  const arrive = () => {
    if (done) return;
    done = true;
    if (trip.place) {
      there(trip.place);
      const again = () => there(trip.place), stop = () => document.removeEventListener('langsettled', again); // not once the reader has moved
      document.addEventListener('langsettled', again, { once: true });
      for (const kind of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(kind, stop, { once: true, passive: true });
    }
    if (trip.key) document.querySelector(`${trip.foot ? 'footer' : 'header'} .lang-menu summary`)?.focus({ preventScroll: true });
  };
  addEventListener('pagereveal', e => {
    if (document.getElementById('page-end')) arrive();
    const crossing = e.viewTransition;
    // A site may fade between all its pages by itself; that loses its pictures in the same way.
    crossing?.ready.catch(() => {}); // skipping is not an error
    if (crossing && !trip.draw) crossing.skipTransition();
    if (!crossing || !trip.draw) return allow(false);
    const light = document.createElement('div');
    light.style.cssText = 'position:fixed;inset:0;pointer-events:none;view-transition-name:lang-light';
    light.setAttribute('aria-hidden', 'true'); light.className = 'lang-light';
    document.dispatchEvent(new CustomEvent('langcrossing', { detail: { light } }));
    document.body.append(light);
    const skip = () => crossing.skipTransition(); // nobody has to wait for it
    for (const kind of ['pointerdown', 'keydown', 'wheel']) addEventListener(kind, skip, { once: true, passive: true });
    crossing.finished.finally(() => { light.remove(); allow(false); for (const kind of ['pointerdown', 'keydown', 'wheel']) removeEventListener(kind, skip); });
  }, { once: true });
  addEventListener('DOMContentLoaded', arrive);
  if (!('onpagereveal' in window)) addEventListener('DOMContentLoaded', () => allow(false));
})();
