// ============================================================
// The page you can play
//
// The trip at the top is the app's own: the same stage, the same trip rules,
// the same words on the sign. Only the agents are made up; a few timers say
// what they would have reported. Nothing is fetched, stored or sent.
// ============================================================
import * as A from '../src/js/scene/art.js';
import { Stage } from '../src/js/scene/stage.js';
import { emptyTrip, isLive, laneMood, laneOf, reduceTrip, startTrip, tally } from '../src/js/trip.mjs';
import { signText, wordsFor } from '../src/js/words.mjs';
import { phrases } from './marks.mjs';
import { RIDERS, bus as drawBus } from './pictures.mjs';

const $ = id => document.getElementById(id), all = (sel, root = document) => [...root.querySelectorAll(sel)];
const copy = JSON.parse($('copy').textContent), lang = document.documentElement.lang, w = wordsFor(lang), h = copy.hero;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const wrap = text => { const out = document.createDocumentFragment(); phrases(text).forEach((part, i) => { if (i) out.append(document.createElement('wbr')); out.append(part); }); return out; };
const write = (el, text) => { if (el.dataset.now !== text) { el.dataset.now = text; el.replaceChildren(wrap(text)); } };

const paper = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
paper.setAttribute('class', 'paper-defs'); paper.setAttribute('aria-hidden', 'true'); paper.innerHTML = A.defs().replace('id="sp-hill"', 'id="sp-still"'); // the stage moves its own hill paper; the stills keep theirs
document.body.prepend(paper);

// Every headline of the trip gets the room of the longest, so nothing jumps
// when the words change, the line below stays put, and no head or balloon ever reaches them.
const sky = { head: 150, talk: 220 };
function measure() {
  const words = $('h1').parentElement; words.style.top = ''; const over = document.querySelector('.who').getBoundingClientRect().bottom + 8 - words.getBoundingClientRect().top; // large letters need more room up there
  const scene = $('stage').parentElement; scene.style.height = '';
  if (over > 0) words.style.top = `${words.offsetTop + over}px`;
  const el = $('h1'), was = el.dataset.now ?? el.textContent; let tall = 0; el.style.minHeight = '';
  for (const text of [h.short, h.full, h.out, h.late, h.home, h.write, h.done]) { write(el, text); tall = Math.max(tall, el.offsetHeight); }
  write(el, was); el.style.minHeight = `${tall}px`; const low = words.getBoundingClientRect().bottom, line = $('bubble').hidden ? 64 : $('bubble').offsetHeight + 22;
  sky.head = low - $('stage').getBoundingClientRect().top + 6;
  const need = sky.head + line + (innerWidth <= 640 ? 420 : 240); if (need > scene.offsetHeight) scene.style.height = `${need}px`; // the frog and the bus keep their size below the words
  sky.talk = sky.head + line;
}

// ── The trip ───────────────────────────────────────────────
const TO = 'sheep', FROG = 'frog';
const rider = id => RIDERS.find(r => r.id === id);
const plan = { aboard: ['sheep', 'beaver'], trip: null, timers: [], refused: 0, asked: 0, bubble: null, run: 0, called: false };
const seen = { hero: true, page: !document.hidden };
// Nobody is put out of the bus because the reader changed the language.
const KEPT = 'agent-orchestrator.aboard';
try { const kept = JSON.parse(sessionStorage.getItem(KEPT)); sessionStorage.removeItem(KEPT); if (Array.isArray(kept)) plan.aboard = RIDERS.map(r => r.id).filter(id => kept.includes(id)); } catch { /* the bus starts as always */ }
addEventListener('click', (event) => { if (event.target.closest?.('.lang-menu a[hreflang]')) try { sessionStorage.setItem(KEPT, JSON.stringify(plan.aboard)); } catch { /* the bus starts as always */ } }, true);

const stage = new Stage($('stage'), {
  board: id => board(id), alight: id => alight(id),
  openSeat: id => (id === FROG && waiting() ? call() : undefined),
  openDriver: () => (plan.trip ? drive() : driver()), everyone() {}, trouble() {},
}, { inside: true, grow: 1.75, zoom: () => Math.min(1.7, Math.max(1, $('stage').clientWidth / 1180)), clear: () => sky });
$('stage').removeAttribute('hidden');

const waiting = () => plan.trip?.phase === 'waiting' && laneOf(plan.trip, FROG)?.state === 'out';
const full = () => plan.aboard.length === RIDERS.length;
const later = (ms, act) => { const run = plan.run; plan.timers.push(setTimeout(() => { if (run === plan.run) act(); }, ms)); };
const say = text => write($('says'), text);
const headline = text => write($('h1'), text);

function board(id) {
  if (!plan.aboard.includes(id)) plan.aboard = RIDERS.map(r => r.id).filter(one => one === id || plan.aboard.includes(one));
  plan.bubble = null; plan.asked = 0; headline(full() ? h.full : h.short); say(full() ? h.full : h.how); show(); return id;
}
function alight(id) { plan.aboard = plan.aboard.filter(one => one !== id); headline(h.short); say(h.how); show(); }
/** Go with an empty seat: the driver has something to say about that. */
function driver() { say(full() ? h.full : h.board[plan.asked++ % h.board.length]); if (!full()) { shake(); hop(); } }
function hop() { for (const el of all('.actor', $('stage'))) { el.classList.remove('here'); void el.getBoundingClientRect(); el.classList.add('here'); } }
function shake() { const el = $('go'); el.classList.remove('no'); void el.offsetWidth; el.classList.add('no'); }

const tell = (event) => { plan.trip = reduceTrip(plan.trip, { at: Date.now(), ...event }); show(); };
const typing = (id, from, to) => { for (let t = from; t < to; t += 700) later(t, () => { if (laneOf(plan.trip, id)?.state === 'out') tell({ type: 'output', sessionId: id }); }); };
const bubble = (text, id = FROG) => { plan.bubble = text ? { text, id } : null; place(); };

function drive() {
  if (plan.trip && isLive(plan.trip)) {
    if (waiting()) { say(h.refuse[Math.min(plan.refused++, h.refuse.length - 1)]); shake(); }
    return;
  }
  if (!plan.trip && !full()) { driver(); return; }
  reset(); plan.aboard = RIDERS.map(r => r.id);
  plan.trip = startTrip(RIDERS.map(r => ({ id: r.id, type: 'agentStart', params: { profileId: r.id } })));
  for (const r of RIDERS) { tell({ type: 'block-start', blockId: r.id, kind: 'agentStart' }); tell({ type: 'spawned', sessionId: r.id }); }
  tell({ type: 'block-start', blockId: 'ask', kind: 'agentSend' });
  tell({ type: 'sent', sessionIds: RIDERS.map(r => r.id) }); tell({ type: 'block-end', blockId: 'ask', ok: true });
  tell({ type: 'block-start', blockId: 'join', kind: 'agentJoin', resultName: 'answers' });
  headline(h.out); say(h.stay);
  typing('beaver', 1500, 5200); typing('sheep', 1800, 7400); typing(FROG, 2100, 60000);
  later(5200, () => tell({ type: 'join', sessionId: 'beaver', reason: 'match' }));
  later(7600, () => { tell({ type: 'join', sessionId: 'sheep', reason: 'match' }); });
  later(9600, () => { headline(h.late); say(h.nudge); bubble(h.frog[0]); });
  later(13800, () => bubble(h.frog[1]));
  later(19000, call);
}
/** Called, or simply done at last. */
function call() {
  if (!waiting() || plan.called) return;
  plan.called = true; headline(h.late); bubble(h.frog[2]); show();
  later(1500, () => { bubble(''); tell({ type: 'join', sessionId: FROG, reason: 'match' }); headline(h.home); say(h.home); });
  later(4600, () => {
    tell({ type: 'block-end', blockId: 'join', ok: true }); tell({ type: 'block-start', blockId: 'hand', kind: 'agentSend' });
    tell({ type: 'sent', sessionIds: [TO], handoff: true }); headline(h.write); say(h.write);
    typing(TO, 4200, 9000);
  });
  later(14200, () => { tell({ type: 'waited', sessionId: TO, reason: 'match' }); tell({ type: 'block-end', blockId: 'hand', ok: true }); tell({ type: 'complete', status: 'completed' }); headline(h.done); say(h.done); });
}
function reset() { plan.timers.forEach(clearTimeout); Object.assign(plan, { timers: [], refused: 0, asked: 0, bubble: null, called: false, trip: null, run: plan.run + 1 }); $('letter').hidden = true; bubble(''); }

function show() {
  const { trip } = plan, done = trip?.phase === 'done', live = !!trip && isLive(trip);
  const writer = trip?.writer && !trip.lanes.some(lane => lane.key !== trip.writer && lane.state === 'out') ? trip.writer : null;
  const seats = RIDERS.filter(r => plan.aboard.includes(r.id)).map((r) => {
    const lane = trip?.lanes.find(one => one.key === r.id), state = lane?.state || 'aboard', sub = writer === r.id && state === 'back' ? w.seat.wrote : w.seat[state];
    return { ...r, profileId: r.id, name: h.riders[r.id], sub, state, parcel: lane?.parcel === true, label: `${h.riders[r.id]}, ${sub}${trip ? '' : `. ${w.alightHint}`}` };
  });
  const queue = trip ? [] : RIDERS.filter(r => !plan.aboard.includes(r.id)).map(r => ({ ...r, name: h.riders[r.id], make: '', label: `${h.riders[r.id]}. ${w.boardHint}` }));
  const counts = trip && tally(trip), text = !trip ? w.signs.aboard(plan.aboard.length) : writer && live && trip.lanes.find(l => l.key === writer).state === 'out' ? w.signs.next(h.riders[writer]) : signText(lang, { phase: trip.phase, ...counts });
  stage.set({
    plan: !trip, run: plan.run, seats, queue, writer, band: 0, night: false, stop: null, hello: null, words: { ...w, driver: h.driver, openTerminalOf: who => (who === h.riders[FROG] ? h.shout : who) },
    sign: { text, hot: done || (trip?.phase === 'waiting' && counts.ready === 2) }, sky: !trip ? 0 : done ? 1 : counts.ready / 3,
    moodOf(id, at) { const lane = trip?.lanes.find(one => one.key === id), { mood } = lane ? laneMood(lane, at) : {}; return mood === 'writing' ? { text: writer ? w.desk.reading : w.desk.writing, writing: true } : { text: w.desk[mood] || w.seat[mood] || '' }; },
  });
  const step = !trip ? 0 : { ask: 1, join: 2, hand: 3 }[trip.blockId] || 1;
  all('.road li').forEach((li, i) => { li.classList.toggle('now', live && i + 1 === step); li.classList.toggle('past', done || i + 1 < step); });
  $('go').textContent = done ? h.again : w.go; $('go').classList.toggle('ready', !trip && full()); $('go').classList.toggle('done', done);
  $('more').hidden = !(done || (waiting() && counts.ready === 2)); $('more').textContent = done ? h.read : h.shout; $('more').disabled = plan.called && !done;
  corner(); place(); requestAnimationFrame(() => requestAnimationFrame(place)); // once more where they really stand
}
/** The balloon stands over whoever is talking: at the stop, or at the desk. */
function place() {
  const el = $('bubble'), said = plan.bubble || (!plan.trip && !full() && !stage.drag ? { text: h.wait, id: RIDERS.find(r => !plan.aboard.includes(r.id)).id } : null);
  const who = said && all('.actor, .spot', $('stage')).find(node => node.dataset.id === said.id);
  el.hidden = !who; if (!who) return;
  if (el.textContent !== said.text) el.textContent = said.text;
  const box = (who.querySelector('.bod') || who).getBoundingClientRect(), hero = $('hero').getBoundingClientRect(), half = el.offsetWidth / 2, mid = box.left + box.width / 2 - hero.left;
  const y = Math.max(sky.head, box.top - hero.top - el.offsetHeight - 14); // never up into the headline
  const x = Math.max(half + 10, Math.min(hero.width - half - 10, mid)); el.style.setProperty('--tip', `${mid - x}px`); el.style.translate = `${x - half}px ${y}px`;
}

$('go').hidden = false; $('go').addEventListener('click', drive);
$('more').addEventListener('click', () => { if (waiting()) { call(); $('go').focus({ preventScroll: true }); return; } $('letter').hidden = false; $('letter').focus({ preventScroll: true }); $('letter').scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }); });
/** Out of sight it stops drawing. The trip goes on, and the little bus shows it. */
const watch = () => { stage.setAwake(seen.hero && seen.page); corner(); };
new IntersectionObserver(([entry]) => { seen.hero = entry.isIntersecting; watch(); }, { threshold: .08 }).observe($('stage'));
document.addEventListener('visibilitychange', () => { seen.page = !document.hidden; watch(); });
const settle = () => { measure(); stage.size(); stage.snap(); stage.set({}); place(); };
const sizes = new ResizeObserver(() => requestAnimationFrame(settle)); for (const el of [$('stage'), $('h1').parentElement, document.querySelector('.who')]) sizes.observe(el); // a window, or letters made larger
document.fonts?.addEventListener('loadingdone', settle); // a font that comes late makes other lines
const clock = () => { if (seen.hero && seen.page) { place(); stage.tick(); } setTimeout(clock, plan.bubble || !plan.trip ? 120 : 600); };
function corner() {
  const el = $('corner'), { trip } = plan; el.hidden = !trip || seen.hero; if (el.hidden) return;
  const key = JSON.stringify(trip.lanes.map(l => [l.state, l.parcel])) + trip.phase; if (el.dataset.key === key) return; el.dataset.key = key;
  el.firstElementChild.setAttribute('viewBox', '0 -310 566 320');
  el.firstElementChild.innerHTML = drawBus(RIDERS.map((r, i) => ({ ...r, on: trip.lanes[i].state !== 'out', box: trip.lanes[i].parcel })), { open: trip.phase === 'waiting' ? 1 : 0, sign: signText(lang, { phase: trip.phase, ...tally(trip) }), hot: trip.phase === 'done' });
}
$('corner').addEventListener('click', () => { scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' }); $('go').focus({ preventScroll: true }); });

// ── Three terminals, and past runs: look behind one ────────
for (const button of all('.tty button, .day button')) {
  button.setAttribute('aria-expanded', 'false');
  button.addEventListener('click', () => button.setAttribute('aria-expanded', String(button.getAttribute('aria-expanded') !== 'true')));
}

// ── Say it once ────────────────────────────────────────────
$('question').addEventListener('input', () => { for (const el of all('.heard')) { el.textContent = $('question').value || '…'; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); } });

// ── Somebody never comes back ──────────────────────────────
const missing = (go) => {
  all('[data-miss]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.miss) === go))); write($('miss-say'), copy.miss.say[go]);
  const pic = $('miss-pic'); pic.classList.toggle('gone', !!go);
  pic.querySelector('.m-bus').innerHTML = drawBus(RIDERS.map((r, i) => ({ ...r, on: i < 2, box: i < 2 })), { open: go ? 0 : 1, sign: copy.miss.sign[go], hot: true });
};
for (const button of all('[data-miss]')) button.addEventListener('click', () => missing(Number(button.dataset.miss)));

// ── It leaves at five ──────────────────────────────────────
const five = $('five'), f = sel => five.querySelector(sel), mix = (a, b, k) => A.lerp(a, b, A.clamp(k));
function hour() {
  const t = Number($('time').value), awake = $('awake').getAttribute('aria-pressed') === 'true', c = copy.five.say;
  $('hour').value = `${String(Math.floor(t)).padStart(2, '0')}:${String(Math.round(t % 1 * 60)).padStart(2, '0')}`; $('time').setAttribute('aria-valuetext', $('hour').value);
  const day = A.clamp((t - 4.5) / 3), away = awake && t >= 5 ? Math.min(1, (t - 5) / .5) : 0, back = awake && t >= 6.25;
  f('.f-sky').setAttribute('fill', A.ramp(['#4a3478', '#8d5a97', '#f2a07c', '#bfe3dd'], day)); f('.f-stars').setAttribute('opacity', 1 - day * 1.6 < 0 ? 0 : 1 - day * 1.6);
  f('.f-moon').setAttribute('transform', `translate(260 ${mix(90, 360, day * 1.4)})`); f('.f-sun').setAttribute('transform', `translate(860 ${mix(520, 110, (t - 5.5) / 3)})`);
  f('.f-bus').setAttribute('transform', `translate(${back ? 330 : 70 + away * 1300} 408) scale(.92)`);
  f('.f-lamp').setAttribute('opacity', t >= 7.5 ? 1 : 0); f('.f-zzz').setAttribute('opacity', t >= 7.5 ? 0 : 1); f('.f-parcel').setAttribute('opacity', back ? 1 : 0);
  $('awake').textContent = awake ? copy.five.awake : copy.five.asleep;
  write($('five-say'), !awake ? (t < 5 ? c.zzz : c.gone) : t < 5 ? c.early : t < 6.25 ? c.go : t < 7.5 ? c.back : c.up);
}
$('time').addEventListener('input', hour);
$('awake').addEventListener('click', () => { $('awake').setAttribute('aria-pressed', String($('awake').getAttribute('aria-pressed') !== 'true')); hour(); });

// ── Put the window away ────────────────────────────────────
const small = { away: false, timers: [] };
function park() {
  small.timers.forEach(clearTimeout); small.timers = []; small.away = !small.away;
  const pic = $('little-pic'), sayIt = n => write($('little-say'), copy.little.say[n]);
  const bus = (n) => { pic.querySelector('.l-bus').innerHTML = drawBus(RIDERS.map((r, i) => ({ ...r, on: i < n })), { open: n < 3 ? 1 : 0 }); };
  pic.classList.toggle('away', small.away); pic.classList.remove('left'); $('put').textContent = small.away ? copy.little.back : copy.little.put; bus(0); sayIt(small.away ? 1 : 0);
  if (!small.away) return;
  [1, 2, 3].forEach(n => small.timers.push(setTimeout(() => { bus(n); if (n < 3) sayIt(n + 1); }, 1700 * n + 500)));
  small.timers.push(setTimeout(() => { pic.classList.add('left'); sayIt(4); }, 7200));
}
$('put').addEventListener('click', park);

// Paper cannot be tapped: what is folded is printed open, and folded again.
let unfolded = [];
addEventListener('beforeprint', () => { unfolded = all('main details:not([open])'); for (const one of unfolded) one.open = true; });
addEventListener('afterprint', () => { for (const one of unfolded) one.open = false; unfolded = []; });

// Letters first: the stage measures names, and the wrong font would cut them.
await document.fonts?.ready; headline(full() ? h.full : h.short); measure(); say(full() ? h.full : h.how); hour(); missing(0); show(); document.dispatchEvent(new Event('langsettled')); clock();
