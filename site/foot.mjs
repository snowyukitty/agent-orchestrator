// ============================================================
// The foot of the page: the last stop, where the driver lives
//
// It says who made this. The name has no year, which would be wrong every
// January, and the address is written out, for readers without a mail program.
// 404.html ends with the same three in one line.
// ============================================================
import * as A from '../src/js/scene/art.js';
import { cap } from '../src/js/scene/bus.js';

const NAME = '© Snowy', MAKER = 'https://github.com/snowyukitty', MAIL = 'ethosnowy@gmail.com';
const { P, INK } = A;

const plate = `<svg class="last-plate" viewBox="0 0 60 60" aria-hidden="true" focusable="false"><circle cx="30" cy="30" r="26.5" fill="${P.cream}" stroke="${INK}" stroke-width="6"/><path fill="${P.bus}" d="M14 20h26q6 0 6 7v11H14z"/><path fill="${P.cream}" d="M18 24h6v6h-6zM27 24h6v6h-6zM36 24h4q3 0 3 6h-7z"/><circle cx="22" cy="39" r="4.2" fill="${INK}"/><circle cx="38" cy="39" r="4.2" fill="${INK}"/></svg>`;
// Off the bus and off the road: no printed shading, and a shell that can be seen on the plum ground.
const driver = () => (A.animal('shell', P.busDeep) + cap).replace(/<path d="[^"]*" fill="url\(#sp-[a-z]+\)" pointer-events="none"\/>/g, '').replaceAll(P.plum, P.leafDeep).replaceAll(P.lilac, P.lime);
const github = inner => `<a href="${MAKER}" rel="me noopener">${inner}</a>`, mail = inner => `<a href="mailto:${MAIL}?subject=Agent%20Orchestrator">${inner}</a>`;
const written = MAIL.replace('@', '<wbr>@');

export const lastStop = (t, esc) => `<div class="last"><div class="last-stop">${plate}<div class="last-board"><p class="last-name">${esc(t.stop)}</p><p class="last-say">${esc(t.lives)}</p>`
  + `<ul><li>${github(`<b>GitHub</b><span>${esc(t.open)}</span>`)}</li><li>${mail(`<b>${written}</b><span>${esc(t.read)}</span>`)}</li></ul><p class="last-mark">${NAME}</p></div><i class="last-pole"></i>`
  + `<svg class="last-driver" viewBox="-52 -118 104 120" aria-hidden="true" focusable="false">${driver()}</svg></div><i class="last-kerb"></i></div>`;
export const signed = () => `<footer><span>${NAME}</span>${github('GitHub')}${mail(written)}</footer>`;
