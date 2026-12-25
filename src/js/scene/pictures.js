// ============================================================
// Small pictures: ready-made trips, and a bus for each row in a list
// ============================================================
import * as A from './art.js';
import { columnsFor, ONE_DECK, SEATS } from './bus.js';

const { P, INK } = A;
const frame = (body, bg) => `<svg viewBox="0 0 290 124" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="290" height="124" fill="${bg}"/>${body}</svg>`;
const at = (kind, color, x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">${A.animal(kind, color)}</g>`;
const ground = (pts, color) => A.pa(A.hill(pts, 0, 140), color, 'hill');

/** What each ready-made trip does, not what it is called. Keyed by template. */
const TRIPS = {
  'tpl-multi-account': () => frame(ground([[-20, 76], [90, 58], [200, 84], [310, 66]], '#8fd07a') + at('claude', P.bus, 50, 108, .62) + at('codex', P.apricot, 112, 112, .62) + at('grok', P.lilac, 170, 108, .62)
    + [0, 1, 2].map(i => `<g transform="translate(${238 + (i - 1) * 9} ${108 - i * 25})">${A.parcel([P.bus, P.apricot, P.lilac][i])}</g>`).join(''), '#ffe0a3'),
  'tpl-nightly-hibernate': () => frame(A.pa('M 214 16 A 30 30 0 1 0 246 58 A 25 25 0 0 1 214 16 Z', '#ffe9b0') + [[40, 28], [92, 18], [136, 40], [180, 22], [262, 90]].map(([x, y]) => A.el(x, y, 2.4, 2.4, '#ffe9b0')).join('')
    + ground([[-20, 92], [120, 74], [310, 98]], '#286159') + A.pa('M 62 112 C 58 40 176 40 172 112 Q 117 122 62 112 Z', '#8d6cc9', 'ink') + A.ln('M 74 86 L 92 80 M 92 60 L 104 70 M 160 86 L 142 80 M 142 60 L 130 70', '#d9c9ff', 3.4)
    + A.pa('M 90 114 C 88 88 146 88 144 114 Z', '#2b1f45') + A.el(117, 108, 19, 14, '#6fb79a', 'ink') + A.ln('M 106 107 Q 110 111 114 107 M 120 107 Q 124 111 128 107', INK, 2.4)
    // Drawn, not written: a letter in a picture would be read out.
    + A.ln('M 173 62 H 182 L 173 74 H 182 M 187 41 H 199 L 187 57 H 199', '#ffe9b0', 3), '#4b2f6d'),
  'tpl-loop-pings': () => { const ring = 'M 145 24 C 232 24 252 100 145 100 C 38 100 58 24 145 24'; return frame(A.ln(ring, '#fff8e6', 17) + A.ln(ring, P.busDeep, 2.6, 'stroke-dasharray="10 11"') + at('shell', P.apricot, 66, 82, .5) + at('shell', P.apricot, 145, 119, .62) + at('shell', P.apricot, 224, 82, .5), '#8fd3c2'); },
  'tpl-usage-window-prewarm-accounts': () => frame(ground([[-20, 88], [150, 74], [310, 92]], '#c46a86') + `<circle cx="206" cy="58" r="37" fill="${P.cream}" stroke="${INK}" stroke-width="5"/><path d="M 206 58 L 206 28 A 30 30 0 0 1 232 73 Z" fill="${P.bus}"/>${A.ln('M 206 58 L 232 73 M 206 58 V 36', INK, 5)}`
    + at('codex', P.apricot, 66, 114, .66) + at('codex', '#6fd0c0', 128, 114, .66), '#ffc3a0'),
};
export const START_TRIPS = Object.keys(TRIPS);
export const tripPicture = id => TRIPS[id]?.() || '';

let uid = 0;
/** A bus as long as a team. `riders`: [{ kind, tint, on }]. */
export function miniBus(riders, width = 92) {
  const shown = riders.slice(0, SEATS), cols = columnsFor(shown.length), two = shown.length > ONE_DECK, up = two ? A.DECK : 0, len = A.busLength(cols), id = ++uid;
  const seats = shown.map((r, i) => {
    const upper = two && i < cols, x = A.TAIL + (two && !upper ? i - cols : i) * A.WIN;
    return `<g transform="translate(${x} ${upper ? -up : 0})"><clipPath id="mb${id}-${i}"><rect x="5" y="-194" width="84" height="74" rx="12"/></clipPath><rect x="5" y="-194" width="84" height="74" rx="12" fill="${r.on === false ? 'var(--glass-off)' : 'var(--glass)'}" stroke="${INK}" stroke-width="5"/>`
      + (r.on === false || !r.kind ? '' : `<g clip-path="url(#mb${id}-${i})"><g transform="translate(47 -84) scale(.92)">${A.animal(r.kind, A.tint(r.tint))}</g></g>`) + '</g>';
  }).join('');
  const high = 240 + up;
  return `<svg class="mini" style="width:${width}px" viewBox="-6 ${-high} ${Math.max(len, 460) + 14} ${high + 6}" preserveAspectRatio="xMinYMax meet" aria-hidden="true">${A.busBody(len, up)}${seats}<g transform="translate(${A.TAIL + cols * A.WIN} 0)">${A.door(0)}</g>${A.wheel(74)}${A.wheel(len - 66)}</svg>`;
}
