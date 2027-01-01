// ============================================================
// Still pictures, drawn with the app's own kit
//
// Pure strings: the generator writes them into the page, so the story is told
// before any script runs, and also when none ever does. page.js brings the
// same drawings to life.
// ============================================================
import * as A from '../src/js/scene/art.js';
import { cap } from '../src/js/scene/bus.js';

const { P, INK } = A;
export const RIDERS = [{ id: 'sheep', kind: 'claude', tint: 2 }, { id: 'beaver', kind: 'codex', tint: 0 }, { id: 'frog', kind: 'grok', tint: 3 }];
const esc = text => String(text).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const wide = text => [...text].reduce((sum, c) => sum + (/[\u2e80-\uffef]/.test(c) ? 31 : c === ' ' ? 7 : 14), 0);
export const at = (kind, tint, x, y, s, extra = '') => `<g transform="translate(${x} ${y}) scale(${s})" ${extra}>${A.animal(kind, A.tint(tint))}</g>`;

let uid = typeof document === 'undefined' ? 0 : 1000; // drawings made in the page never share an id with the written ones
/** A bus that stands still. `riders`: [{ kind, tint, on, name, sub, box }]. */
export function bus(riders, { open = 0, sign = '', hot = false } = {}) {
  const n = riders.length, len = A.busLength(n), x = A.TAIL + n * A.WIN, id = ++uid;
  const seats = riders.map((r, i) => `<g transform="translate(${A.TAIL + i * A.WIN} 0)"><clipPath id="pb${id}-${i}"><rect x="5" y="-194" width="84" height="74" rx="12"/></clipPath><rect x="5" y="-194" width="84" height="74" rx="12" fill="${r.on === false ? 'var(--glass-off)' : 'var(--glass)'}"/>`
    + `<g clip-path="url(#pb${id}-${i})">${r.on === false ? '<path d="M 24 -116 V -152 Q 24 -168 40 -168 H 54 Q 70 -168 70 -152 V -116 Z" fill="var(--seat)"/>' : at(r.kind, r.tint, 47, -84, .92)}</g><rect x="5" y="-194" width="84" height="74" rx="12" fill="none" stroke="${INK}" stroke-width="4"/>`
    + (r.name ? `<text class="nm" x="47" y="-85" text-anchor="middle">${esc(r.name)}</text><text class="sb" x="47" y="-66" text-anchor="middle">${esc(r.sub || '')}</text>` : '')
    + (r.box ? `<g transform="translate(47 -232) scale(1.05)">${A.parcel(A.tint(r.tint), true)}</g>` : '') + '</g>').join('');
  const cab = 'M 82 -190 H 138 Q 150 -190 153 -180 L 164 -126 H 82 Z';
  const driver = `<g transform="translate(${x} 0)"><clipPath id="pc${id}"><path d="${cab}"/></clipPath><g clip-path="url(#pc${id})">${at('shell', 1, 114, -92, .8)}</g><path d="${cab}" fill="none" stroke="${INK}" stroke-width="4"/></g>`;
  const w = wide(sign) + 44;
  return A.busBody(len) + driver + seats + `<g transform="translate(${x} 0)">${A.door(open)}</g>${A.wheel(74)}${A.wheel(len - 66)}`
    + (sign ? `<g transform="translate(${Math.max(x + 30, w / 2 + 6)} 0)">${A.ln(`M ${-w * .3} -240 V -222 M ${w * .3} -240 V -222`, INK, 6)}<rect x="${-w / 2}" y="-290" width="${w}" height="54" rx="13" fill="${INK}"/><rect x="${-w / 2 + 5}" y="-285" width="${w - 10}" height="44" rx="9" fill="${hot ? P.apricot : '#0b2523'}"/><text class="roll" y="-252" text-anchor="middle" fill="${hot ? INK : '#ffd59a'}">${esc(sign)}</text></g>` : '');
}
const land = (w, h, road, k = 1) => A.pa(A.hill([[-20, road - 190 * k], [w * .28, road - 165 * k], [w * .66, road - 330 * k], [w * .86, road - 270 * k], [w + 20, road - 320 * k]], w, h), 'var(--far)', 'hill')
  + A.pa(A.hill([[-20, road - 150 * k], [w * .3, road - 108 * k], [w * .72, road - 205 * k], [w + 20, road - 160 * k]], w, h), 'var(--mid)', 'hill');
export const road = (w, y, h = 90) => `<rect y="${y - 40}" width="${w}" height="24" fill="var(--pave)"/><rect y="${y - 18}" width="${w}" height="${h}" fill="var(--road)"/><rect y="${y - 18}" width="${w}" height="${h}" fill="${A.sp('road')}"/>`
  + Array.from({ length: Math.ceil(w / 85) }, (_, i) => `<rect x="${i * 85 + 12}" y="${y + 40}" width="42" height="6" rx="3" fill="var(--dash)"/>`).join('');
const bubble = (text, x, y, s = 1) => { const w = wide(text) * .86 + 40; return `<g transform="translate(${x} ${y}) scale(${s})"><path d="M ${16 - w / 2} -60 H ${w / 2 - 16} Q ${w / 2} -60 ${w / 2} -44 V -28 Q ${w / 2} -12 ${w / 2 - 16} -12 H 10 L -2 8 L -8 -12 H ${16 - w / 2} Q ${-w / 2} -12 ${-w / 2} -28 V -44 Q ${-w / 2} -60 ${16 - w / 2} -60 Z" fill="${P.cream}" stroke="${INK}" stroke-width="3.5"/><text y="-26" text-anchor="middle" font-size="27" fill="${INK}">${esc(text)}</text></g>`; };

/** The little bus of the language menu, seen from the front and large: it comes to the reader, who looks out through its windscreen.
    The glass is a hole at 60 95 220 110 of 340 x 360; menu/crossing.css cuts the new page to the same place. */
export function coming(c) {
  const glass = 'M 76 95 H 264 Q 280 95 280 111 V 189 Q 280 205 264 205 H 76 Q 60 205 60 189 V 111 Q 60 95 76 95 Z', lamp = x => A.el(x, 263, 23, 23, INK) + A.el(x, 263, 17, 17, P.cream) + A.el(x, 263, 9, 9, P.apricot), size = Math.min(44, 210 / (wide(c.label) / 31));
  const rider = (body, x) => `<g transform="translate(${x} 240) scale(.8)">${body}</g>`;
  const riders = RIDERS.map((r, i) => `<g data-rider="${r.id}">${rider(A.animal(r.kind, A.tint(r.tint)), [148, 196, 243][i])}</g>`).reverse().join('');
  return `<svg viewBox="0 0 340 360"><path class="glow" d="${glass}" fill="var(--glass)"/><clipPath id="windscreen"><path d="${glass}"/></clipPath><g clip-path="url(#windscreen)"><g class="riders">${riders}${rider(A.animal('shell', P.apricot) + cap, 98)}</g></g>`
    + `<path d="M 66 286 H 124 V 340 Q 124 350 114 350 H 76 Q 66 350 66 340 Z M 216 286 H 274 V 340 Q 274 350 264 350 H 226 Q 216 350 216 340 Z" fill="#2c2140"/>${A.ln('M 82 292 V 340 M 95 292 V 342 M 108 292 V 340 M 232 292 V 340 M 245 292 V 342 M 258 292 V 340', '#4a3c74', 3)}`
    + `<path d="M 27 140 H 8 V 196 H 27 M 313 140 H 332 V 196 H 313" fill="${P.bus}" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>`
    + A.pa(`M 88 30 H 252 Q 312 30 312 90 V 282 Q 312 310 284 310 H 56 Q 28 310 28 282 V 90 Q 28 30 88 30 Z ${glass}`, P.bus, 'plumL', 'fill-rule="evenodd"').replace('pointer-events="none"', 'fill-rule="evenodd"') + `<path d="M 32 226 H 308 V 282 Q 308 306 284 306 H 56 Q 32 306 32 282 Z" fill="var(--skirt)"/>`
    + `<path d="M 32 226 H 308 M 88 30 H 252 Q 312 30 312 90 V 282 Q 312 310 284 310 H 56 Q 28 310 28 282 V 90 Q 28 30 88 30 Z ${glass}" fill="none" stroke="${INK}" stroke-width="6.5" stroke-linejoin="round"/>`
    + `<rect x="${170 - 125}" y="6" width="250" height="68" rx="15" fill="${INK}"/><rect x="53" y="14" width="234" height="52" rx="10" fill="#0b2523"/><text x="170" y="${40 + size * .36}" text-anchor="middle" font-size="${size.toFixed(1)}" fill="#ffd59a">${esc(c.label)}</text>`
    + `${lamp(74)}${lamp(266)}${A.ln('M 120 252 H 220 M 120 268 H 220', INK, 6)}<rect x="18" y="292" width="304" height="22" rx="11" fill="${INK}"/></svg>`;
}

/** Two are back, the frog is not. The page without a script, the card, the poster. */
export function poster(c, { w = 1440, h = 620, road: y = h - 110, bus: s = 1.28, frog = 2.3, frogX = 250, frogY = y + 8, back, k = 1, air = '#fbe2a6' } = {}) {
  const seats = RIDERS.map((r, i) => ({ ...r, on: i < 2, box: i < 2, name: c.hero.riders[r.id], sub: '' })), len = A.busLength(3) * s;
  return `<rect width="${w}" height="${h}" fill="${air}"/>` + A.cloud(w * .4, h * .36, .9 * k) + A.cloud(w * .95, h * .32, .75 * k) + land(w, h, y, k)
    + (h > w ? '' : A.tree(w * .39, y - 106 * k, 1.1 * k, 0) + A.tree(w * .355, y - 96 * k, .75 * k, 1) + A.tree(w * .975, y - 160 * k, 1.1 * k, 1)) + road(w, y, h - y + 30)
    + `<g transform="translate(${w - len - 40} ${y + 4}) scale(${s})">${bus(seats, { open: 1, sign: back })}</g>`
    + `<ellipse cx="${frogX}" cy="${frogY + 2}" rx="${32 * frog}" ry="${7 * frog}" fill="#2a1d4b" opacity=".3"/>${at('grok', 3, frogX, frogY, frog)}<g transform="translate(${frogX + 34 * frog} ${frogY - 8 - 8 * frog}) scale(${frog * .95})">${A.parcel(A.tint(3), true)}</g>`
    + bubble(c.hero.frog[0], frogX + 40, frogY - 8 - 122 * frog, 1.25);
}
const svg = (box, body, extra = '') => `<svg viewBox="${box}" ${extra} aria-hidden="true">${body}</svg>`;

export const peek = kind => svg('-60 -122 120 92', A.animal(kind, A.tint(RIDERS.find(r => r.kind === kind).tint)), 'class="peek"');
export const listeners = () => RIDERS.map(r => svg('-62 -126 124 136', A.animal(r.kind, A.tint(r.tint)), `class="ear ear-${r.id}"`));
export const miss = (sign, w = 760) => svg(`0 0 ${w} 400`, `<g class="land">${A.pa(A.hill([[-20, 210], [200, 180], [470, 240], [w + 20, 170]], w, 400), '#8d74d4', 'hill')}${A.tree(700, 196, 1.1, 0)}${A.tree(38, 208, .9, 1)}</g>${road(w, 336, 90)}<g class="m-bus" transform="translate(150 340) scale(.98)">${bus(RIDERS.map((r, i) => ({ ...r, on: i < 2, box: i < 2 })), { open: 1, sign, hot: true })}</g><g class="m-frog"></g>`, 'id="miss-pic"');
export const parcel = c => svg('0 0 620 470', `<ellipse cx="236" cy="428" rx="206" ry="22" fill="#a8671f" opacity=".35"/><g transform="translate(236 430) scale(10.4)">${A.parcel(P.bus)}</g>${A.ln('M 236 160 Q 330 120 372 226', INK, 5)}`
  + `<g class="tag"><g transform="translate(392 276) rotate(8)"><path d="M 0 -62 H 206 Q 214 -62 214 -54 V 54 Q 214 62 206 62 H 0 L -40 0 Z" fill="${P.cream}" stroke="${INK}" stroke-width="4"/><circle cx="-12" cy="0" r="8" fill="#ffdf94" stroke="${INK}" stroke-width="4"/><text x="104" y="-6" font-size="${c.lang === 'ja' ? 23 : 38}" text-anchor="middle" fill="${INK}">${esc(c.parcel.tag[0])}</text><text x="104" y="30" font-size="22" text-anchor="middle" fill="#9c2f14">${esc(c.parcel.tag[1])}</text></g></g>`);
export const five = () => svg('0 0 1200 460', `<rect class="f-sky" width="1200" height="460" fill="#6b4a97"/><g class="f-stars">${[[90, 60], [210, 120], [330, 50], [470, 100], [620, 40], [760, 110], [900, 60], [1050, 120], [1140, 40], [150, 180], [560, 170], [990, 190]].map(([x, y]) => A.el(x, y, 3, 3, '#ffe9b0')).join('')}</g>`
  + `<g class="f-moon" transform="translate(260 90)">${A.pa('M 0 -44 A 46 46 0 1 0 46 24 A 38 38 0 0 1 0 -44 Z', '#ffe9b0')}</g><g class="f-sun" transform="translate(860 520)">${A.el(0, 0, 58, 58, '#ffcf5c')}</g>`
  + A.pa(A.hill([[-20, 300], [260, 262], [620, 316], [940, 250], [1220, 290]], 1200, 460), '#4d6fa0') + A.pa(A.hill([[-20, 350], [300, 322], [700, 350], [1220, 318]], 1200, 460), '#2f8068') + road(1200, 404, 80)
  // The house: one window, somebody in bed behind it.
  + `<g transform="translate(930 372)">${A.pa('M -10 0 V -150 L 95 -226 L 200 -150 V 0 Z', '#f58a86', 'plum')}${A.pa('M -34 -140 L 95 -238 L 224 -140 L 210 -122 L 95 -208 L -20 -122 Z', P.busDeep, 'ink')}<rect x="22" y="-120" width="92" height="66" rx="8" fill="#2b1f45"/><rect class="f-lamp" x="22" y="-120" width="92" height="66" rx="8" fill="#ffdf94" opacity="0"/><path d="M 22 -72 Q 50 -92 114 -72 V -54 H 22 Z" fill="${P.lilac}"/><rect x="22" y="-120" width="92" height="66" rx="8" fill="none" stroke="${INK}" stroke-width="5"/><rect x="140" y="-86" width="46" height="86" rx="6" fill="${P.plum}" stroke="${INK}" stroke-width="4"/><g class="f-zzz">${A.ln('M 128 -176 H 148 L 128 -150 H 148 M 158 -214 H 184 L 158 -182 H 184', '#ffe9b0', 5)}</g><g class="f-parcel" transform="translate(164 16) scale(1.7)" opacity="0">${A.parcel(P.bus, true)}</g></g>`
  + `<g class="f-bus" transform="translate(70 408) scale(.92)">${bus([{ kind: 'codex', tint: 1 }, { kind: 'claude', tint: 2 }], { sign: '05:00' })}</g>`, 'id="five-pic" preserveAspectRatio="xMidYMax slice"');
export const little = (c) => svg('0 0 900 540', `<rect width="900" height="540" rx="26" fill="#3f2a63"/>${A.pa(A.hill([[0, 330], [240, 280], [560, 360], [900, 270]], 900, 540), '#5b3c86')}`
  + `<g transform="translate(66 52)"><rect width="430" height="372" rx="12" fill="#fffdf7"/><rect width="430" height="34" rx="12" fill="#e9def9"/><text x="34" y="92" font-size="34" fill="${INK}">${esc(c.little.list[0])}</text>${c.little.list.slice(1).map((line, i) => `<g transform="translate(34 ${140 + i * 50})"><rect y="-20" width="22" height="22" rx="4" fill="none" stroke="${INK}" stroke-width="3"/>${i < 2 ? A.ln('M 4 -10 L 10 -3 L 20 -18', P.busDeep, 4) : ''}<text x="38" y="0" font-size="27" fill="${INK}">${esc(line)}</text></g>`).join('')}</g>`
  + `<g class="l-win"><rect x="330" y="96" width="500" height="330" rx="12" fill="#bfeadd" stroke="${INK}" stroke-width="4"/>${A.pa('M 332 330 C 460 270 560 330 660 296 S 780 280 828 300 V 414 Q 828 424 818 424 H 342 Q 332 424 332 414 Z', '#8fd07a')}<rect x="332" y="372" width="496" height="28" fill="var(--road)"/><g transform="translate(556 378) scale(.44)">${bus(RIDERS.map(r => ({ ...r, on: false })), { open: 1 })}</g><path d="M 770 122 H 790" stroke="${INK}" stroke-width="5" stroke-linecap="round"/></g>`
  + `<rect y="488" width="900" height="52" fill="#241539"/><rect y="514" width="900" height="26" rx="26" fill="#241539"/>${[330, 380, 430, 480, 530].map((x, i) => `<rect x="${x}" y="500" width="28" height="28" rx="8" fill="${['#b9a5ee', '#ffbf80', '#5fb8a6', '#ee5429', '#8fd07a'][i]}"/>`).join('')}<g class="l-bus" opacity="0" transform="translate(560 488) scale(.56)">${bus(RIDERS.map(r => ({ ...r, on: false })), { open: 1 })}</g><g class="l-parcel" transform="translate(812 488) scale(1.9)" opacity="0">${A.parcel(P.bus, true)}</g>`, 'id="little-pic"');
export const dayBus = missing => svg('-6 -240 556 248', bus(RIDERS.map((r, i) => ({ ...r, on: !(missing && i === 2) }))), 'class="day-bus"');
export const driver = () => svg('0 0 420 420', `<rect x="14" y="14" width="392" height="392" rx="64" fill="#ffdf94" stroke="#0b2523" stroke-width="12"/><clipPath id="cabin"><rect x="20" y="20" width="380" height="380" rx="58"/></clipPath><g clip-path="url(#cabin)">${at('shell', 1, 210, 470, 3.5)}<g transform="translate(210 470) scale(3.5)">${A.pa('M -23 -100 C -22 -116 22 -116 23 -100 Q 0 -107 -23 -100 Z', INK)}${A.pa('M -25 -101 Q 0 -112 25 -101 Q 30 -96 24 -95 Q 0 -103 -24 -95 Q -30 -96 -25 -101 Z', '#0d2a28')}${A.el(0, -108, 4, 4, P.apricot)}</g><ellipse cx="210" cy="410" rx="150" ry="62" fill="none" stroke="#0b2523" stroke-width="20"/></g>`, 'class="cabin"');
export const leaving = () => svg('0 0 1440 420', A.pa(A.hill([[-20, 210], [340, 150], [800, 230], [1160, 120], [1460, 190]], 1440, 420), '#e07a7d') + A.pa(A.hill([[-20, 268], [420, 226], [900, 276], [1460, 214]], 1440, 420), '#8d4f86')
  + A.tree(180, 262, 1.2, 0) + A.tree(240, 252, .8, 0) + A.tree(1330, 236, 1.2, 1) + road(1440, 350, 100) + `<g transform="translate(120 332)">${A.busStop(0, 0)}</g>${at('gemini', 4, 236, 330, 1.2)}<g class="going"><g transform="translate(780 354) scale(.98)">${bus(RIDERS.map(r => ({ ...r })))}</g></g>`, 'preserveAspectRatio="xMaxYMax slice"');
