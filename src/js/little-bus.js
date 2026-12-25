// ============================================================
// The little bus page
//
// Draws whatever main sends and nothing else. The animation loop runs only
// while something moves, so a waiting bus costs nothing.
// ============================================================
import * as A from './scene/art.js';
import { Bus } from './scene/bus.js';
import { signText } from './words.js';

const SCALE = 0.5;
const DRAWN_SEATS = 8;

const stage = document.getElementById('stage');
const busAt = document.getElementById('bus');
const parcelAt = document.getElementById('parcel');
stage.insertAdjacentHTML('afterbegin', A.defs(['ink', 'plum', 'plumL', 'creamUp']));

const grip = document.getElementById('grip');
document.getElementById('dots').innerHTML = [-16, 0, 16].map(x => `<circle cx="${x}" cy="-8" r="4"/><circle cx="${x}" cy="8" r="4"/>`).join('');
let gripX = 0;

const bus = new Bus(busAt, { names: false, oneDeck: DRAWN_SEATS });
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const slide = A.spring(0, 60, 13);
let progress = null;
let leaving = 0;
let raf = 0;
let last = 0;

function show(next) {
  const first = !progress;
  progress = next;
  if (!next) return;
  document.documentElement.lang = next.lang;
  document.documentElement.dataset.theme = next.night ? 'night' : 'light';

  const parcelOnly = next.phase === 'done-parcel';
  busAt.style.display = parcelOnly ? 'none' : '';
  grip.style.display = parcelOnly || next.leaving ? 'none' : '';
  // Under the passengers' windows, above the wheel.
  gripX = A.TAIL + Math.min(next.seats.length, DRAWN_SEATS) * A.WIN / 2;
  parcelAt.innerHTML = parcelOnly
    ? `<g transform="translate(42 ${innerHeight - 2}) scale(1.7)">${A.parcel(A.P.bus)}</g>` : '';

  const ready = next.seats.filter(seat => seat.state === 'back').length;
  const late = next.seats.filter(seat => seat.state === 'late').length;
  const quiet = next.seats.filter(seat => seat.state === 'quiet').length;
  const open = quiet + next.seats.filter(seat => seat.state === 'out').length;
  const total = next.seats.length;
  const words = signText(next.lang, { phase: next.phase, ready, late, total, quiet, open });
  stage.setAttribute('aria-label', words);
  if (parcelOnly) return;

  // The returned ones come first when there are more passengers than windows.
  const seats = next.seats.map((seat, id) => ({ ...seat, id: String(id) }));
  const drawn = seats.length > DRAWN_SEATS
    ? [...seats].sort((a, b) => (b.state === 'back') - (a.state === 'back')).slice(0, DRAWN_SEATS)
    : seats;
  bus.set(drawn.map(seat => ({ id: seat.id, kind: seat.kind, tint: seat.tint, late: seat.state === 'late', quiet: seat.state === 'quiet' })));
  bus.seats.forEach((seat, index) => {
    const { state } = drawn[index];
    seat.inK.to = state === 'back' || state === 'aboard' ? 1 : 0;
    seat.box.to = state === 'back' && drawn[index].parcel ? 1 : 0;
  });
  bus.door.to = next.phase === 'waiting' || next.phase === 'missing' ? 1 : 0;
  bus.sign(words, next.leaving || (next.phase === 'waiting' && ready >= total));
  leaving = next.leaving ? leaving || 1 : 0;

  if (first) {
    bus.snap();
    // It rolls in from the edge once, then parks.
    slide.v = calm.matches ? 0 : innerWidth;
    slide.to = 0;
  }
  if (!leaving) slide.to = 0;
  run();
}

function run() {
  if (raf) return;
  last = performance.now();
  raf = requestAnimationFrame(frame);
}

function frame(now) {
  raf = 0;
  const dt = Math.min(0.034, (now - last) / 1000);
  last = now;
  let moving = false;
  if (calm.matches) {
    bus.snap();
    slide.snap();
    if (leaving) slide.v = innerWidth;
  } else if (leaving) {
    leaving += dt;
    if (leaving > 1.7) {
      slide.v += Math.min(620, (leaving - 1.7) * 640) * dt;
      bus.wheelAngle += 620 * dt;
    }
    moving = slide.v < innerWidth + 10;
    bus.step(dt);
  } else {
    const before = slide.v;
    moving = slide.step(dt);
    bus.wheelAngle += (slide.v - before) * 4;
    moving = bus.step(dt) || moving;
  }
  bus.draw();
  busAt.setAttribute('transform', `translate(${(slide.v + 2).toFixed(2)} ${innerHeight - 1}) scale(${SCALE})`);
  grip.setAttribute('transform', `translate(${(slide.v + 2 + gripX * SCALE).toFixed(2)} ${innerHeight - 1 - 83 * SCALE}) scale(${SCALE})`);
  if (moving) raf = requestAnimationFrame(frame);
}

// Main moves the window; this page only says when the handle is held.
const letGo = () => { if (!grip.classList.contains('held')) return; grip.classList.remove('held'); window.littleBus.drop(); };
grip.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return;
  grip.setPointerCapture(event.pointerId); grip.classList.add('held'); window.littleBus.grab();
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) grip.addEventListener(name, letGo);
grip.addEventListener('click', event => event.stopPropagation());
stage.addEventListener('click', () => window.littleBus.open());
stage.addEventListener('contextmenu', (event) => { event.preventDefault(); window.littleBus.dismiss(); });
addEventListener('resize', () => { if (progress) show(progress); });
window.littleBus.onProgress(show);
window.littleBus.current().then(next => { if (next && !progress) show(next); }).catch(() => {});
document.fonts.ready.then(() => { if (progress) { bus.signText = null; show(progress); } });
