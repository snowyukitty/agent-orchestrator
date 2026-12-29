// ============================================================
// The drawing kit
//
// Every picture in the window is SVG drawn here, plus a few speckle textures
// painted once on a canvas. Nothing is loaded from a file or the network.
// Which animal stands for which kind of agent is decided in ../cast.mjs.
// ============================================================
import { animalFor } from '../cast.js';

const INK = '#143d3a';
const P = {
  ink: INK, cream: '#fff8e6', bus: '#ee5429', busDeep: '#c93a1c', leaf: '#7fc75f', leafDeep: '#2f8f6b',
  apricot: '#ffbf80', lilac: '#b9a5ee', plum: '#5a3a78', cinnamon: '#b8693c', cinnamonDeep: '#8a4526',
  lime: '#c9e88f', teal: '#5fb8a6', rose: '#f58a86',
};

// ── Speckle: printed shading, painted once and stretched over each shape ──
const cache = {};
function seeded(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
function speckle(name, color, w, h, dir, density, dot) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), r = seeded(name.length * 7919 + w);
  g.fillStyle = color;
  const n = w * h * density;
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h;
    const k = dir === 'down' ? y / h : dir === 'up' ? 1 - y / h : dir === 'right' ? x / w : 1 - x / w;
    if (r() > k ** 7) continue;
    const s = dot * (0.6 + r() * 0.9);
    g.fillRect(x, y, s, s);
  }
  return c.toDataURL();
}
// The dots stay at the edge that turns away from the light: a face, a hill or the
// sky keeps its flat colour, so it still reads when the whole scene is a thumbnail.
const SPECK = {
  ink: ['rgba(20,61,58,.34)', 192, 192, 'down', 0.4, 1.3],
  plum: ['rgba(90,42,96,.34)', 192, 192, 'down', 0.36, 1.3],
  plumL: ['rgba(120,30,40,.34)', 640, 200, 'down', 0.34, 1.4],
  creamUp: ['rgba(255,248,230,.6)', 160, 160, 'up', 0.3, 1.4],
  hill: ['rgba(20,90,80,.3)', 1400, 360, 'down', 0.12, 1.5],
  hillUp: ['rgba(255,250,215,.45)', 1400, 420, 'up', 0.1, 1.5],
  sky: ['rgba(255,252,238,.4)', 1400, 600, 'down', 0.06, 1.8],
  road: ['rgba(255,220,220,.2)', 1400, 90, 'up', 0.12, 1.5],
};
/** Pattern definitions; name only the ones a page draws with. */
function defs(names = Object.keys(SPECK)) {
  let out = '<defs>';
  for (const k of names) if (k !== 'hill') {
    cache[k] = cache[k] || speckle(k, ...SPECK[k]);
    out += `<pattern id="sp-${k}" width="1" height="1" patternContentUnits="objectBoundingBox"><image href="${cache[k]}" width="1" height="1" preserveAspectRatio="none"/></pattern>`;
  }
  if (!names.includes('hill')) return out + '</defs>';
  // Hills are wide, so their speckle tiles in real pixels and follows the road.
  cache.hill = cache.hill || speckle('hill', ...SPECK.hill);
  out += `<pattern id="sp-hill" class="hillsp" patternUnits="userSpaceOnUse" width="1400" height="360" patternTransform="translate(0 0)"><image href="${cache.hill}" width="1400" height="360" preserveAspectRatio="none"/></pattern>`;
  return out + '</defs>';
}
const sp = (k) => `url(#sp-${k})`;
// A flat shape and its printed shading in one call.
const pa = (d, fill, shade, extra = '') =>
  `<path d="${d}" fill="${fill}" ${extra}/>` + (shade ? `<path d="${d}" fill="${sp(shade)}" pointer-events="none"/>` : '');
const el = (cx, cy, rx, ry, fill, shade, rot = 0) => {
  const t = rot ? ` transform="rotate(${rot} ${cx} ${cy})"` : '';
  const e = (f) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${f}"${t}/>`;
  return e(fill) + (shade ? e(sp(shade)) : '');
};
const ln = (d, stroke, w, extra = '') =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const eye = (x, y, r = 4) => `<g class="eye" style="transform-origin:${x}px ${y}px"><circle cx="${x}" cy="${y}" r="${r}" fill="${INK}"/><circle cx="${x + r * 0.35}" cy="${y - r * 0.4}" r="${r * 0.36}" fill="#fff"/></g>`;

/** An empty speech bubble: it stopped printing, and that is all anyone knows. */
const noWord = () => `<path d="M -34 -24 H 34 Q 44 -24 44 -14 V 10 Q 44 20 34 20 H 2 L -12 34 L -13 20 H -34 Q -44 20 -44 10 V -14 Q -44 -24 -34 -24 Z" fill="${P.cream}" stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"/>${ln('M -17 -2 H 17', INK, 5)}`;

// ── The passengers. Feet at (0,0), about 112 tall, facing the reader. ──
function scarf(color, y = -53, w = 21) {
  return `<g class="scarf">${ln(`M ${-w} ${y} Q 0 ${y + 11} ${w} ${y}`, color, 11)}` +
    pa(`M 9 ${y + 5} L 21 ${y + 3} L 25 ${y + 29} L 13 ${y + 31} Z`, color, 'plum') + '</g>';
}
const legs = (color, x = 12, w = 11) =>
  `<g class="legL">${ln(`M ${-x} -18 V -9`, color, w)}${el(-x - 3, -4, 10, 5, color)}</g>` +
  `<g class="legR">${ln(`M ${x} -18 V -9`, color, w)}${el(x + 3, -4, 10, 5, color)}</g>`;
const arms = (color, w = 10) =>
  `<g class="armL" style="transform-origin:-20px -44px">${ln('M -20 -44 Q -31 -36 -30 -24', color, w)}</g>` +
  `<g class="armR" style="transform-origin:20px -44px">${ln('M 20 -44 Q 31 -36 30 -24', color, w)}</g>`;

const ANIMALS = {
  frog(c) {
    const g = '#3fa34d';   // darker than any hill he stands in front of
    return legs('#2c8040') +
      pa('M -24 -13 C -30 -42 -19 -60 0 -60 C 19 -60 30 -42 24 -13 Q 0 -3 -24 -13 Z', g, 'ink') +
      el(0, -27, 14, 16, P.lime) + arms(g) + scarf(c) +
      `<g class="head">${el(-19, -101, 14, 14, g)}${el(19, -101, 14, 14, g)}` +
      pa('M -38 -77 C -38 -98 -20 -103 0 -103 C 20 -103 38 -98 38 -77 C 38 -60 20 -52 0 -52 C -20 -52 -38 -60 -38 -77 Z', g, 'ink') +
      el(-19, -102, 9.5, 9.5, P.cream) + el(19, -102, 9.5, 9.5, P.cream) + eye(-18, -101, 5.4) + eye(18, -101, 5.4) +
      `<g class="mouth">${ln('M -23 -76 Q 0 -59 23 -76', INK, 3.2)}</g>` +
      el(-27, -73, 5.5, 4, P.rose) + el(27, -73, 5.5, 4, P.rose) +
      `<circle cx="-4" cy="-84" r="1.5" fill="${INK}"/><circle cx="4" cy="-84" r="1.5" fill="${INK}"/></g>`;
  },
  sheep(c) {
    const w = P.cream, puff = (l) => l.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${w}"/>`).join('');
    return legs(P.plum, 11, 9) +
      puff([[-17, -20, 13], [0, -16, 14], [17, -20, 13], [-22, -36, 13], [22, -36, 13], [0, -38, 22], [-13, -51, 12], [13, -51, 12]]) +
      `<ellipse cx="0" cy="-32" rx="34" ry="28" fill="${sp('plum')}" opacity=".55"/>` + arms(P.plum, 8) + scarf(c) +
      `<g class="head">${el(-31, -80, 13, 7, P.apricot, 'plum', 18)}${el(31, -80, 13, 7, P.apricot, 'plum', -18)}` +
      puff([[-20, -92, 13], [20, -92, 13]]) +
      pa('M -21 -84 C -22 -98 22 -98 21 -84 C 21 -66 13 -53 0 -53 C -13 -53 -21 -66 -21 -84 Z', P.apricot, 'plum') +
      puff([[-13, -101, 13], [3, -106, 15], [16, -100, 12], [0, -94, 10]]) +
      eye(-10, -79, 4) + eye(10, -79, 4) + ln('M -4 -67 L 0 -64 L 4 -67 M 0 -64 V -61', P.plum, 2.6) +
      el(-15, -70, 4.5, 3.2, P.rose) + el(15, -70, 4.5, 3.2, P.rose) + '</g>';
  },
  beaver(c) {
    const b = P.cinnamon;
    return `<g class="tail">${pa('M 14 -14 C 34 -34 56 -40 60 -24 C 62 -8 36 -2 16 -8 Z', P.cinnamonDeep, 'ink')}${ln('M 30 -26 L 40 -10 M 42 -32 L 52 -14 M 28 -14 L 56 -26', '#6b3119', 2)}</g>` +
      legs(P.cinnamonDeep) +
      pa('M -25 -13 C -32 -44 -20 -60 0 -60 C 20 -60 32 -44 25 -13 Q 0 -3 -25 -13 Z', b, 'ink') +
      el(0, -26, 15, 16, '#e9a873') + arms(b) + scarf(c) +
      `<g class="head">${el(-26, -101, 9, 9, P.cinnamonDeep)}${el(26, -101, 9, 9, P.cinnamonDeep)}` +
      pa('M -33 -80 C -34 -104 -16 -109 0 -109 C 16 -109 34 -104 33 -80 C 33 -62 18 -53 0 -53 C -18 -53 -33 -62 -33 -80 Z', b, 'ink') +
      pa('M -5 -68 H 5 V -57 Q 5 -54 2 -54 H -2 Q -5 -54 -5 -57 Z', P.cream) + ln('M 0 -67 V -55', '#d9c9a4', 1.4) +
      el(-9, -73, 12, 9, '#e9a873') + el(9, -73, 12, 9, '#e9a873') +
      pa('M -8 -84 Q 0 -89 8 -84 Q 6 -76 0 -75 Q -6 -76 -8 -84 Z', INK) + eye(-16, -89, 4) + eye(16, -89, 4) + '</g>';
  },
  twins(c) {
    const chick = (x, h, col, cls) => `<g class="${cls}" transform="translate(${x} 0)">` +
      `<g class="${x < 0 ? 'legL' : 'legR'}">${ln('M -6 -12 V -3 M -11 -2 H -3 M 6 -12 V -3 M 3 -2 H 11', P.busDeep, 3.4)}</g>` +
      pa(`M -20 -26 C -22 ${-h + 16} -13 ${-h} 0 ${-h} C 13 ${-h} 22 ${-h + 16} 20 -26 C 19 -12 10 -9 0 -9 C -10 -9 -19 -12 -20 -26 Z`, col, 'plum') +
      ln(`M -2 ${-h + 1} Q -6 ${-h - 9} -1 ${-h - 11} M 2 ${-h + 1} Q 5 ${-h - 8} 10 ${-h - 7}`, col, 3.6) +
      `<g class="head">${el(0, -h + 33, 13, 10, P.cream)}${eye(-8, -h + 22, 3.7)}${eye(8, -h + 22, 3.7)}` +
      pa(`M -6 ${-h + 27} Q 0 ${-h + 22} 6 ${-h + 27} L 0 ${-h + 35} Z`, P.bus) + '</g></g>';
    return chick(-19, 92, P.lilac, 'tw1') + chick(20, 78, '#8fd3c2', 'tw2') +
      `<g class="scarf">${ln('M -37 -46 Q -19 -36 0 -42 Q 20 -30 38 -38', c, 10)}${pa('M -8 -42 L 5 -42 L 6 -16 L -8 -16 Z', c, 'plum')}</g>`;
  },
  tortoise(c) {
    const t = '#6fb79a';
    return pa('M -43 -26 C -46 -62 -24 -78 0 -78 C 24 -78 46 -62 43 -26 C 40 -10 20 -8 0 -8 C -20 -8 -40 -10 -43 -26 Z', P.plum, 'ink') +
      ln('M -43 -28 L -30 -34 M -38 -52 L -27 -48 M 43 -28 L 30 -34 M 38 -52 L 27 -48', P.lilac, 3) +
      legs(t, 13, 12) + pa('M -26 -14 C -31 -42 -20 -58 0 -58 C 20 -58 31 -42 26 -14 Q 0 -5 -26 -14 Z', '#f0d59a', 'plum') +
      ln('M -22 -36 H 22 M -24 -23 H 24', '#cfa765', 2.2) + arms(t) + scarf(c) +
      `<g class="head">${pa('M -25 -84 C -25 -102 -14 -108 0 -108 C 14 -108 25 -102 25 -84 C 25 -64 13 -53 0 -53 C -13 -53 -25 -64 -25 -84 Z', t, 'ink')}` +
      eye(-10, -85, 3.6) + eye(10, -85, 3.6) +
      `<g fill="none" stroke="${P.cream}" stroke-width="2.6"><circle cx="-10.5" cy="-85" r="8.6"/><circle cx="10.5" cy="-85" r="8.6"/><path d="M -2 -86 Q 0 -88 2 -86"/></g>` +
      ln('M -7 -67 Q 0 -62 7 -67', INK, 2.8) + '</g>';
  },
};
const animal = (kind, color) => {
  const name = animalFor(kind);
  return `<g class="an an-${name}">${ANIMALS[name](color)}</g>`;
};
// Eyes and mouth of someone who did not come back: awake, not smiling.
const setFace = (g, late) => {
  for (const eye of g.querySelectorAll('.eye')) eye.style.transform = late ? 'scaleY(.3)' : '';
  const mouth = g.querySelector('.mouth');
  if (mouth) mouth.innerHTML = late ? ln('M -17 -68 H 17', INK, 3.2) : ln('M -23 -76 Q 0 -59 23 -76', INK, 3.2);
};
// A portrait for buttons and lists.
const face = (kind, color, size = 40) =>
  `<svg class="face" width="${size}" height="${size}" viewBox="-42 -118 84 84" aria-hidden="true">${animal(kind, color)}</svg>`;

const parcel = (color, tag) =>
  `<g class="parcel">${pa('M -17 -26 H 17 V 0 H -17 Z', '#e3b27a', 'plum')}${ln('M 0 -26 V 0 M -17 -14 H 17', color, 4.5)}` +
  ln('M 0 -26 Q -9 -37 -10 -29 Q -8 -25 0 -26 Q 9 -37 10 -29 Q 8 -25 0 -26', color, 3) +
  (tag ? `<g transform="translate(13 -7) rotate(14)">${pa('M 0 -6 H 20 V 7 H 0 L -5 0 Z', P.cream)}<path d="M 9.5 -4 V 1 M 9.5 4 V 4.2" stroke="${P.busDeep}" stroke-width="2.6" stroke-linecap="round"/></g>` : '') + '</g>';

const desk = () =>
  `<g class="desk">${pa('M -34 -26 C -30 -14 -32 -6 -40 2 H 40 C 32 -6 30 -14 34 -26 Z', P.cinnamonDeep, 'ink')}` +
  el(0, -27, 37, 9, '#e9b981') + `<ellipse cx="0" cy="-27" rx="22" ry="5" fill="none" stroke="${P.cinnamon}" stroke-width="1.8"/>` +
  `<g class="paper">${pa('M -15 -33 L 13 -34 L 17 -24 L -13 -23 Z', P.cream)}${ln('M -9 -30 L 8 -31 M -8 -27 L 4 -27.6', P.plum, 1.6)}</g></g>`;

// ── The bus. Road contact at y = 0, tail at x = 0, facing right. ──
// It is exactly as long as the team: one window per passenger.
const WIN = 94, TAIL = 26, DOOR = 66, CAB = 176;
const busLength = (n) => TAIL + Math.max(n, 0) * WIN + DOOR + CAB;
const wheel = (x) => `<g transform="translate(${x} -29)"><g class="wheel">${el(0, 0, 29, 29, '#2c2140', 'creamUp')}${el(0, 0, 15, 15, P.cream, 'plum')}${el(0, -8, 2.4, 2.4, INK)}${el(7, 4, 2.4, 2.4, INK)}${el(-7, 4, 2.4, 2.4, INK)}</g></g>`;
// A long team gets an upper deck instead of a longer bus. `up` is how far the
// roof has risen: 0 for one deck, DECK for two.
const DECK = 146;
function busBody(len, up = 0) {
  const d = DOOR + CAB, x = len - d;                    // where the door begins
  const f = len;                                       // nose
  const shell = `M 18 -44 H ${f - 14} Q ${f} -44 ${f} -58 V -92 Q ${f - 2} -116 ${f - 26} -120 L ${f - 62} -124 L ${f - 78} -196 ${up > 1 ? `V ${-196 - up} ` : ''}Q ${f - 84} ${-222 - up} ${f - 112} ${-222 - up} H 44 Q 6 ${-222 - up} 4 ${-184 - up} L 0 -62 Q 0 -44 18 -44 Z`;
  const skirt = `M 2 -112 H ${x + 58} C ${x + 100} -112 ${x + 112} -84 ${f} -84 V -58 Q ${f} -44 ${f - 14} -44 H 18 Q 0 -44 0 -62 Z`;
  return pa(shell, P.bus, 'plumL') + pa(skirt, 'var(--skirt,#fff8e6)', null) +
    ln(`M 2 -112 H ${x + 58} C ${x + 100} -112 ${x + 112} -84 ${f} -84`, INK, 4) +
    // the upper deck's name board, front window and floor
    (up > 60 ? pa(`M 3 ${-108 - up} H ${f - 82} V -198 H 3 Z`, 'var(--skirt,#fff8e6)', null)
      + pa(`M ${x + 14} ${-190 - up} H ${f - 108} Q ${f - 92} ${-190 - up} ${f - 90} ${-176 - up} V ${-122 - up} H ${x + 14} Z`, 'var(--glass)', 'creamUp')
      + ln(`M 3 ${-108 - up} H ${f - 82} M 3 -198 H ${f - 80}`, INK, 3.5) : '') +
    // roof rack and hood
    ln(`M 30 ${-230 - up} H ${x + 18} M 40 ${-230 - up} V ${-222 - up} M ${x + 6} ${-230 - up} V ${-222 - up}`, INK, 4) +
    ln(`M ${f - 52} -110 L ${f - 14} -106`, P.busDeep, 4) +
    // cab window and the driver's cap waiting on the wheel
    `<g class="cab">${pa(`M ${x + 82} -190 H ${f - 104} Q ${f - 92} -190 ${f - 89} -180 L ${f - 78} -126 H ${x + 82} Z`, 'var(--glass)', 'creamUp')}` +
    '</g>' +
    // lamp and bumper
    `<g class="lamp">${el(f - 13, -98, 11, 12, P.cream, 'plum')}${el(f - 11, -98, 6, 7, P.apricot)}</g>` +
    ln(`M ${f - 30} -42 H ${f + 5}`, INK, 8) + ln('M -4 -42 H 22', INK, 8) +
    `<g class="hazard">${el(6, -78, 5, 9, P.busDeep)}</g>`;
}
function door(open) { // open 0..1; drawn in its own 66-wide box from x = 0
  const w = 54 * (1 - open * 0.78);
  return pa('M 4 -192 H 60 V -38 H 4 Z', '#33244d') +
    (open > 0.05 ? ln('M 10 -58 H 54 M 10 -44 H 54', P.lilac, 4) : '') +
    pa(`M 4 -192 H ${4 + w / 2 - 1} V -38 H 4 Z M ${60 - w / 2 + 1} -192 H 60 V -38 H ${60 - w / 2 + 1} Z`, P.apricot, 'plum') +
    (w > 30 ? pa(`M 9 -184 H ${w / 2 - 2} V -74 H 9 Z M ${66 - w / 2} -184 H 55 V -74 H ${66 - w / 2} Z`, 'var(--glass)', 'creamUp') : '') +
    ln('M 4 -192 H 60 V -38 H 4 Z', INK, 3.5);
}

// ── The land ──
const hill = (pts, w, h) => { // smooth line through points, closed to the floor
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], m = (x0 + x1) / 2;
    d += ` C ${m} ${y0} ${m} ${y1} ${x1} ${y1}`;
  }
  return `${d} V ${h} H ${pts[0][0]} Z`;
};
const hillAt = (pts, x) => {
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    // invert the horizontal cubic (control points at the midpoint)
    let lo = 0, hi = 1; const m = (x0 + x1) / 2;
    for (let k = 0; k < 18; k++) { const t = (lo + hi) / 2, u = 1 - t; const X = u * u * u * x0 + 3 * u * u * t * m + 3 * u * t * t * m + t * t * t * x1; if (X < x) lo = t; else hi = t; }
    const t = lo, u = 1 - t; return (u * u * u + 3 * u * u * t) * y0 + (3 * u * t * t + t * t * t) * y1;
  }
  return pts[pts.length - 1][1];
};
const tree = (x, y, s = 1, kind = 0) => `<g transform="translate(${x} ${y}) scale(${s})">` + (kind === 0
  ? ln('M 0 0 V -30', P.cinnamonDeep, 7) + pa('M 0 -104 C 26 -96 30 -50 20 -30 C 12 -18 -12 -18 -20 -30 C -30 -50 -26 -96 0 -104 Z', 'var(--tree)', 'ink')
  : ln('M 0 0 V -34 M 0 -22 L 11 -34', P.cinnamonDeep, 7) + pa('M -30 -44 C -42 -66 -20 -82 -8 -78 C 0 -96 30 -90 28 -70 C 44 -62 36 -36 18 -38 C 6 -28 -20 -28 -30 -44 Z', 'var(--tree2)', 'ink')) + '</g>';
const cloud = (x, y, s = 1) => `<g class="cloud" transform="translate(${x} ${y}) scale(${s})">` +
  pa('M -70 12 C -92 10 -88 -20 -62 -16 C -56 -44 -14 -46 -6 -24 C 10 -40 44 -32 42 -10 C 66 -16 78 12 54 14 Z', 'var(--cloud)', null) + '</g>';
const busStop = (x, y) => `<g transform="translate(${x} ${y})">${ln('M 0 0 V -128', INK, 6)}${el(0, 0, 20, 5, INK)}` +
  `<circle cx="0" cy="-146" r="25" fill="${P.cream}" stroke="${INK}" stroke-width="5"/>` +
  pa('M -14 -154 H 10 Q 15 -154 15 -148 V -138 H -14 Z', P.bus) + `<circle cx="-7" cy="-137" r="3.6" fill="${INK}"/><circle cx="8" cy="-137" r="3.6" fill="${INK}"/>` +
  '</g>';

// ── Small signs for the thirteen kinds of stop ──
const G = (d, w = 2.6) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const SIGN = {
  schedule: G('M 12 4.5 A 7.5 7.5 0 1 0 12 19.5 A 7.5 7.5 0 1 0 12 4.5 M 12 8 V 12.4 L 15 14'),
  directory: G('M 3.5 18.5 V 6 H 9.5 L 11.5 8.5 H 20.5 V 18.5 Z'),
  agentStart: G('M 5 20 V 5 Q 5 3.5 6.5 3.5 H 17.5 Q 19 3.5 19 5 V 20 M 3 20 H 21 M 15 12 V 12.2', 2.6),
  agentSend: G('M 4 5 H 20 V 15.5 H 12 L 7.5 20 V 15.5 H 4 Z'),
  agentWait: G('M 12 11 A 3.8 3.8 0 1 0 12 3.4 A 3.8 3.8 0 1 0 12 11 M 5 20.5 Q 5 14 12 14 Q 19 14 19 20.5'),
  agentJoin: G('M 3 17 V 7.5 Q 3 5.5 5 5.5 H 17 Q 21 5.5 21 11 V 17 Z M 3 11.5 H 20.5 M 9 5.5 V 11 M 15 5.5 V 11 M 7.5 17 V 19.5 M 16.5 17 V 19.5'),
  command: G('M 5 6.5 L 10.5 12 L 5 17.5 M 12.5 18 H 19.5'),
  wait: G('M 6.5 4 H 17.5 M 6.5 20 H 17.5 M 7.5 4 C 7.5 10 16.5 14 16.5 20 M 16.5 4 C 16.5 10 7.5 14 7.5 20'),
  input: G('M 4 20 L 5.5 15 L 16 4.5 L 19.5 8 L 9 18.5 Z'),
  keypress: G('M 5 5 H 19 V 19 H 5 Z M 15 9 V 13 H 9 M 11 11 L 9 13 L 11 15', 2.4),
  loop: G('M 18.5 9 A 7.3 7.3 0 0 0 5.2 9.5 M 5.5 15 A 7.3 7.3 0 0 0 18.8 14.5 M 19.5 4.5 V 9.3 H 14.8 M 4.5 19.5 V 14.7 H 9.2'),
  loopEnd: G('M 7 4 V 20 M 18 6 L 11.5 12 L 18 18'),
  log: G('M 6 3.5 H 18 V 20.5 H 6 Z M 9.5 8.5 H 14.5 M 9.5 12 H 14.5 M 9.5 15.5 H 12.5'),
  sleep: G('M 19.5 14.5 A 8 8 0 1 1 10.5 4 A 6.5 6.5 0 0 0 19.5 14.5 Z'),
};
const sign = (type, size = 24) => `<svg class="sign" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${SIGN[type]}</svg>`;

// ── Scarves ──
// The animal is the kind of agent; the scarf tells two accounts of one kind
// apart. A tint is an index, so nothing about the account reaches the drawing.
const TINTS = [P.bus, P.apricot, P.lilac, '#ffd25e', '#6fd0c0', P.rose, P.leaf, '#f3a6cf'];
const tint = (index) => TINTS[(Number.isInteger(index) && index >= 0 ? index : 0) % TINTS.length];

// ── Letters ──
const measure = {};
/** Shorten a name to what fits, measured, with an ellipsis. */
const fit = (text, width, font) => {
  const ctx = (measure.ctx ||= document.createElement('canvas').getContext('2d'));
  ctx.font = font;
  const whole = String(text ?? '');
  if (ctx.measureText(whole).width <= width) return whole;
  const letters = [...whole];
  while (letters.length > 1 && ctx.measureText(`${letters.join('').trimEnd()}…`).width > width) letters.pop();
  return `${letters.join('').trimEnd()}…`;
};
const CJK = '"Microsoft JhengHei UI","Yu Gothic UI"';
const FONT = { name: s => `700 ${s}px "Barlow Condensed",${CJK},sans-serif`, small: s => `600 ${s}px Barlow,${CJK},sans-serif` };

// ── Numbers ──
const lerp = (a, b, k) => a + (b - a) * k, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const ramp = (stops, k) => {
  k = clamp(k) * (stops.length - 1); const i = Math.min(stops.length - 2, k | 0), a = hex(stops[i]), b = hex(stops[i + 1]);
  return `rgb(${a.map((v, j) => Math.round(lerp(v, b[j], k - i))).join(' ')})`;
};
const spring = (v, k = 90, c = 14) => ({ v, to: v, s: 0, step(d) { this.s += ((this.to - this.v) * k - this.s * c) * d; this.v += this.s * d; if (Math.abs(this.to - this.v) < 0.002 && Math.abs(this.s) < 0.002) { this.v = this.to; this.s = 0; return false; } return true; }, snap() { this.v = this.to; this.s = 0; } });
const SKY = { light: ['#bfeadd', '#e3efc0', '#ffe0a3', '#ffc68f'], night: ['#3f2a63', '#582c66', '#75335f', '#93404f'] };

export {
  noWord,
  P, INK, defs, sp, pa, el, ln, animal, face, setFace, parcel, desk, busBody, busLength, door, wheel,
  WIN, TAIL, DOOR, CAB, DECK, hill, hillAt, tree, cloud, busStop, sign, lerp, clamp, ramp, spring, SKY, tint, TINTS, fit, FONT,
};
