// ============================================================
// docs/404.html: the stop that isn't one
//
// A host shows this one file for any address it does not know, at any depth,
// so nothing in it may be found by a relative path: drawing, styles, icon and
// script are inside. Without a script all three languages stand on the notice,
// as at a real stop, and the links lead to the published page. With one, the
// language follows the address, then the reader's own choice, and the links
// stay on the host that was asked.
// ============================================================
import { createHash } from 'node:crypto';
import * as A from '../src/js/scene/art.js';
import { at, bus, road } from './pictures.mjs';

const { P, INK } = A;

/** The kit's printed shading needs a canvas; here it is a handful of drawn dots. */
function speckle(id, w, h, count, size, color, units = 'width="1" height="1" patternContentUnits="objectBoundingBox"') {
  let seed = id.length * 7919 + w, d = ''; const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < count;) { const x = next(), y = next(); if (next() > y ** 3) continue; i += 1; d += `M${Math.round(x * w)} ${Math.round(y * h)}h${size}v${size}h-${size}z`; }
  const dots = `<path d="${d}" fill="${color}"/>`;
  return `<pattern id="sp-${id}" ${units}>${units.includes('userSpace') ? dots : `<g transform="scale(${1 / w} ${1 / h})">${dots}</g>`}</pattern>`;
}
const defs = () => `<defs>${speckle('ink', 128, 128, 260, 2, 'rgba(20,61,58,.45)')}${speckle('plum', 160, 160, 260, 2, 'rgba(90,42,96,.5)')}${speckle('road', 700, 360, 620, 2, 'rgba(255,220,220,.3)', 'patternUnits="userSpaceOnUse" width="700" height="360" y="724"')}`
  + `${speckle('hill', 700, 360, 1500, 3, 'rgba(20,90,80,.42)', 'patternUnits="userSpaceOnUse" width="700" height="360" y="430"')}</defs>`;

/** Where the round sign should be: the same pole, the same size, and it is a sweet. */
function lollipop() {
  let swirl = 'M 0 0'; for (let a = 0; a <= 90; a++) { const r = a * .41, t = a * .22; swirl += ` L ${(Math.cos(t) * r).toFixed(1)} ${(Math.sin(t) * r).toFixed(1)}`; }
  return `${A.el(0, 0, 20, 5, INK)}${A.ln('M 0 0 V -110', INK, 11)}${A.ln('M 0 -2 V -110', P.cream, 5)}<g transform="translate(0 -146)"><circle r="42" fill="${P.cream}"/>${A.ln(swirl, P.bus, 10)}<circle r="42" fill="none" stroke="${INK}" stroke-width="5"/>${A.ln('M -27 -17 Q -20 -28 -8 -31', '#fff', 5)}</g>`;
}
// The picture keeps the frog and the sweet whole in whatever room the words leave; the land runs on past its edges.
const FROM = -1500, W = 4440, H = 1100, Y = 742;
const land = points => A.hill(points.map(([x, y]) => [x - FROM, y]), W, H);
const scene = () => `<svg class="scene" viewBox="470 270 500 630" preserveAspectRatio="xMidYMax meet" aria-hidden="true">${defs()}`
  + `<g class="extra">${A.cloud(290, 420, 1)}${A.cloud(1330, 380, .8)}</g>`
  + `<g transform="translate(${FROM} 0)">${A.pa(land([[-1520, 500], [-900, 560], [-300, 500], [330, 560], [720, 470], [1090, 520], [1560, 440], [2300, 540], [2960, 470]]), 'var(--far)', 'hill')}</g>`
  // The real bus is on its way, up there, past everything.
  + `<g transform="translate(1010 523) rotate(-2) scale(.3)">${bus([{ kind: 'claude', tint: 2 }, { kind: 'codex', tint: 0 }, { kind: 'grok', tint: 3, on: false }])}</g>`
  + `<g transform="translate(${FROM} 0)">${A.pa(land([[-1520, 620], [-700, 570], [-100, 610], [420, 630], [860, 560], [1460, 610], [2200, 560], [2960, 620]]), 'var(--mid)', 'hill')}</g>`
  + `<g class="extra">${A.tree(330, 640, 1.2, 0)}${A.tree(1160, 612, 1, 1)}${A.tree(-120, 622, 1.1, 1)}${A.tree(1720, 612, 1.2, 0)}</g>`
  + `<g transform="translate(${FROM} 0)">${road(W, Y, 360)}</g>`
  + `<g transform="translate(812 ${Y - 14}) scale(2.35)">${lollipop()}</g>`
  + `<ellipse cx="646" cy="${Y - 6}" rx="82" ry="17" fill="#2a1d4b" opacity=".3"/>${at('grok', 3, 646, Y - 8, 2.5)}`
  + `<path class="tongue" pathLength="100" d="M 655 ${Y - 180} C 690 ${Y - 160} 700 ${Y - 262} 724 ${Y - 318}" fill="none" stroke="#e8606b" stroke-width="17" stroke-linecap="round"/></svg>`;

const STYLE = `
:root { --bg: #bfeadd; --far: #b9a5ee; --mid: #8fd07a; --road: #5a3a78; --pave: #e9def9; --dash: #ffe0b0; --glass: #ffdf94; --glass-off: #4b3563; --seat: #8c74c4; --skirt: #fff8e6; --tree: #3f9d6c; --tree2: #5cb05a; --cloud: #fffaee; --cjk: "Noto TC", "Microsoft JhengHei UI", "PingFang TC"; }
:lang(ja) { --cjk: "Noto JP", "Yu Gothic UI", "Hiragino Sans"; }
* { box-sizing: border-box; } html { -webkit-text-size-adjust: 100%; } [hidden] { display: none !important; }
body { margin: 0; background: #bfeadd; color: ${INK}; font: 600 clamp(1.06rem, .98rem + .35vw, 1.25rem)/1.5 Barlow, var(--cjk), sans-serif; overflow: clip; }
.top { position: relative; z-index: 3; display: flex; justify-content: space-between; align-items: center; min-height: 76px; padding: 16px clamp(20px, 5vw, 72px); font: 800 1.35rem/1 "Barlow Condensed", sans-serif; }
main { position: relative; z-index: 2; padding: 0 clamp(20px, 5vw, 72px); } article { text-align: center; padding: 6px 0 34px; font-family: Barlow, var(--cjk), sans-serif; }
article small { font: 800 1.25rem/1 "Barlow Condensed", sans-serif; letter-spacing: .08em; } h1 { font: 800 clamp(2.3rem, 5.4vw, 4.6rem)/1.04 "Barlow Condensed", var(--cjk), sans-serif; margin: 6px 0 10px; text-wrap: balance; }
h1:is(:lang(ja), :lang(zh-Hant)) { font-weight: 900; font-size: clamp(min(1.75rem, 7.1vw), 4.2vw, 3.7rem); line-height: 1.25; } :is(h1, p):is(:lang(ja), :lang(zh-Hant)) { word-break: keep-all; overflow-wrap: anywhere; } p { margin: 0 auto; max-width: 34em; text-wrap: balance; }
.home { display: inline-block; margin-top: 16px; background: ${INK}; color: #fffaec; border-radius: 99px; padding: 13px 28px; font-weight: 700; line-height: 1.35; text-decoration: none; } .home:hover { background: #0b2523; }
:focus-visible { outline: 4px solid #c93a1c; outline-offset: 3px; border-radius: 6px; } .js .home:focus-visible { outline-color: #ffbf80; }
.scene { display: block; width: 100%; height: 460px; overflow: visible; pointer-events: none; }
.langs { display: none; position: relative; font: 700 1.1rem/1.3 Barlow, var(--cjk), sans-serif; } .js .langs { display: block; } .langs summary { list-style: none; cursor: pointer; background: ${INK}; color: #fffaec; border-radius: 99px; padding: 9px 20px; min-height: 44px; line-height: 26px; } .langs summary::-webkit-details-marker { display: none; }
.langs summary::after { content: ""; display: inline-block; width: 8px; height: 8px; margin: 0 0 3px 10px; border: solid; border-width: 0 3px 3px 0; rotate: 45deg; }
.langs ul { position: absolute; right: 0; top: calc(100% + 8px); margin: 0; padding: 8px; list-style: none; background: #fffaec; border-radius: 18px; min-width: 178px; } .langs a { display: flex; align-items: center; white-space: nowrap; min-height: 44px; padding: 9px 16px; border-radius: 12px; color: inherit; text-decoration: none; font-weight: 500; font-family: Barlow, var(--cjk), sans-serif; } .langs a:hover { background: #c6ea9f; } .langs b { min-width: 2em; }
.langs [aria-current] { font-weight: 700; } .langs [aria-current]::after { content: ""; width: 7px; height: 13px; margin: 0 4px 4px auto; border: solid; border-width: 0 3px 3px 0; rotate: 45deg; translate: 8px 0; }
.js body { height: 100svh; min-height: 600px; display: flex; flex-direction: column; position: relative; } .js article { padding-bottom: 14px; } .js .scene { flex: 1 1 0; min-height: 0; }
.js .home { position: absolute; z-index: 3; left: 50%; translate: -50%; bottom: max(22px, 3.4svh); margin: 0; white-space: nowrap; background: #fffaec; color: ${INK}; } .js .home:hover { background: #c6ea9f; } .js main { position: static; }
.tongue { stroke-dasharray: 100 200; animation: lick 5s ease-in-out infinite; } @keyframes lick { 0%, 62%, 100% { stroke-dashoffset: 0; } 70%, 76% { stroke-dashoffset: 100; opacity: 1; } 77%, 80% { stroke-dashoffset: 101; } 88% { stroke-dashoffset: 0; } }
@media (max-height: 520px) and (min-width: 600px) { .js body { min-height: 340px; } .extra { display: none; } .js article { width: 52%; text-align: left; padding: 0; } .js article p { margin-left: 0; font-size: 1rem; } .js h1 { font-size: 1.7rem; } .js .scene { position: absolute; left: 50%; bottom: 0; width: 50%; height: calc(100% - 62px); min-height: 0; } .js .home { left: clamp(20px, 5vw, 72px); translate: none; bottom: 16px; } }
@media (prefers-reduced-motion: reduce) { .tongue { animation: none; } }
@media (forced-colors: active) { .home, .langs summary { border: 2px solid ButtonBorder; } }
`;

// Runs before the first paint. It asks nobody anything; it loads the page's own letters and reads or keeps the one choice.
const SCRIPT = `
const $$ = (sel) => document.querySelectorAll(sel), root = document.documentElement; root.classList.add('js');
const base = location.pathname.startsWith('/agent-orchestrator/') ? '/agent-orchestrator/' : '/', first = location.pathname.slice(base.length).split('/')[0].toLowerCase();
const saved = () => { try { return localStorage.getItem('agent-orchestrator.lang'); } catch { return null; } };
let now = first === 'ja' ? 'ja' : /^zh(-|$)/.test(first) ? 'zh' : ['en', 'ja', 'zh'].includes(saved()) ? saved() : 'en';
for (const [name, weight, file] of [['Barlow', '600', 'barlow-600'], ['Barlow', '700', 'barlow-700'], ['Barlow Condensed', '800', 'barlow-condensed-800'], ['Noto TC', '500 900', 'noto-tc'], ['Noto JP', '500 900', 'noto-jp']]) document.fonts.add(new FontFace(name, 'url(' + base + 'site/fonts/' + file + '.woff2)', { weight, display: 'swap' }));
function show() {
  for (const a of $$('article')) { a.hidden = a.dataset.code !== now; if (!a.hidden) { root.lang = a.lang; document.title = a.dataset.title; } }
  for (const s of $$('.langs summary')) { s.textContent = now; s.setAttribute('aria-label', s.dataset[now]); }
  for (const a of $$('.langs a')) if (a.dataset.code === now) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
}
document.addEventListener('DOMContentLoaded', () => {
  for (const a of $$('a[data-to]')) a.href = base + a.dataset.to; show();
  const menu = document.querySelector('.langs'), shut = () => { menu.open = false; };
  document.addEventListener('click', (e) => {
    const a = e.target.closest('.langs a'); if (!menu.contains(e.target)) return shut(); if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault(); now = a.dataset.code; try { localStorage.setItem('agent-orchestrator.lang', now); } catch { /* only this page then */ } show(); shut(); menu.firstElementChild.focus();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.open) { shut(); menu.firstElementChild.focus(); } });
});
`;

export function lost({ langs, site, icon, esc, flow, plain }) {
  const to = l => (l.dir ? `${l.dir}/` : '?lang=en'), title = l => `${plain(l.lost.h)} · Agent Orchestrator`, label = l => `${l.code} ${l.label}${l.lang === 'en' ? ', ' : '、'}${l.langs}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${createHash('sha256').update(SCRIPT).digest('base64')}'; style-src 'unsafe-inline'; img-src data:; font-src 'self'; base-uri 'none'; form-action 'none'">
<title>${esc(title(langs[0]))}</title>
<meta name="robots" content="noindex">
<meta name="theme-color" content="#bfeadd">
<link rel="icon" href="data:image/svg+xml;base64,${Buffer.from(icon).toString('base64')}" type="image/svg+xml">
<style>${STYLE}</style>
<script>${SCRIPT}</script>
</head>
<body>
<!-- Written by scripts/build-site.mjs from site/lost.mjs and site/copy.mjs. Change it there. -->
<header class="top"><span>Agent Orchestrator</span><details class="langs"><summary aria-label="${esc(label(langs[0]))}" ${langs.map(l => `data-${l.code}="${esc(label(l))}"`).join(' ')}>en</summary><ul>${langs.map(l => `<li><a href="${site}${to(l)}" data-to="${to(l)}" data-code="${l.code}" hreflang="${l.lang}" lang="${l.lang}"><b>${l.code}</b> ${esc(l.label)}</a></li>`).join('')}</ul></details></header>
<main>${langs.map(l => `
<article lang="${l.lang}" data-code="${l.code}" data-title="${esc(title(l))}"><small>404</small><h1>${flow(l.lost.h)}</h1><p>${flow(l.lost.p)}</p><a class="home" href="${site}${to(l)}" data-to="${to(l)}">${esc(l.lost.home)}</a></article>`).join('')}
</main>
${scene()}
</body>
</html>
`;
}
