// ============================================================
// The stage: the picture in the main window
//
// It is told what is true (who is aboard, out, back or missing) and walks the
// animals there. A lane is only ever shown behind the facts, never ahead of
// them. The loop runs while something moves and stops when nothing does, when
// the window is hidden, and for people who asked for no motion.
// ============================================================
import * as A from './art.js';
import { Bus, SEATS, columnsFor } from './bus.js';

const { P, clamp, lerp } = A;
const PERIOD = 1700;         // the land repeats after this many px
const GROUND = 58;           // road below the bus, above the band
const NS = 'http://www.w3.org/2000/svg';
/** Typing arms do not need sixty frames a second. */
const WORK_FRAME_MS = 83;
const make = (cls, html) => { const g = document.createElementNS(NS, 'g'); g.setAttribute('class', cls); g.innerHTML = html; return g; };

export class Stage {
  /**
   * @param on { board, alight, trouble, openSeat, openDriver, everyone, dragging }
   * @param room where it hangs. The app's window needs none: it fills it. The
   *   public page gives { inside: true, grow, zoom(), clear() }: the size of the svg
   *   itself, how much bigger one passenger at the stop may stand, and a
   *   magnifier for wide screens, and how far down the headline and a
   *   balloon below it reach, which nobody may touch. Under 640 px it stacks: desks above the bus.
   */
  constructor(svg, on, room = {}) {
    this.svg = svg; this.on = on; this.room = room; this.lift = 0;
    svg.innerHTML = `${A.defs()}<rect class="sky" width="100%" height="100%"/><rect class="skyg" width="100%" height="100%" fill="${A.sp('sky')}"/>`
      + '<g class="clouds"></g><g class="far"></g><g class="hello"></g><g class="mid"></g><g class="work"></g><g class="board"></g><g class="road"></g><g class="pole"></g><g class="bus"></g><g class="front"></g><g class="air"></g>';
    this.$ = Object.fromEntries(['sky', 'skyg', 'clouds', 'far', 'hello', 'mid', 'work', 'board', 'road', 'pole', 'bus', 'front', 'air'].map(k => [k, svg.querySelector(`.${k}`)]));
    this.bus = new Bus(this.$.bus, { seats: true, driver: true });
    this.L = { W: 1280, H: 800, vw: A.spring(1280, 80, 16), road: A.spring(480, 70, 14), busX: A.spring(640, 60, 13), busS: A.spring(1, 70, 14), trip: A.spring(0, 7, 5.2), sky: A.spring(0, 20, 9) };
    this.actors = new Map(); this.desks = new Map(); this.shown = new Map(); this.busy = new Set();
    this.coming = new Map(); // seat → account: chosen already, and still walking to it
    this.flying = []; this.epoch = 0; this.raf = 0; this.timer = 0; this.awake = true; this.still = false; this.first = true; this.stopKey = null;
    this.s = { plan: true, run: 0, doc: 0, seats: [], queue: [], hidden: 0, writer: null, sign: { text: '' }, sky: 0, night: false, sheet: 0, band: 262, words: {} };
    this.listen();
  }

  get calm() { return this.still || !this.awake || this.reduced?.matches || (this.reduced = matchMedia('(prefers-reduced-motion: reduce)')).matches; }

  // ── What is true ───────────────────────────────────────────
  set(next) {
    const before = this.s, s = this.s = { ...before, ...next };
    // Each run gets an empty hill. Again, or a scheduled run right after another,
    // never passes through the plan, so the run itself has a number.
    // Another document is another stop: a walk or a drag begun in the last one ends here.
    if (s.plan !== before.plan || s.run !== before.run || s.doc !== before.doc) { this.clear(); if (!before.plan) this.stopKey = null; }
    // Handing the parcels on takes them off the roof at once, seen or not: remember whose they were.
    if (s.writer && !before.writer) this.brought = new Set(before.seats.filter(seat => seat.parcel).map(seat => seat.id));
    for (const [seat, account] of this.coming) if (!s.seats.some(item => item.id === seat)) { this.coming.delete(seat); this.dropActor(account); }
    // A seat dragged off is being carried; it is not on the bus.
    const seats = s.seats.filter(seat => seat.id !== this.drag?.seatId);
    const drawn = seats.length > SEATS
      ? [...seats.slice(0, SEATS - 1), { id: '+', more: seats.length - SEATS + 1, tint: 0, name: '', sub: '', label: s.words.more?.(seats.length - SEATS + 1) }]
      : seats;
    this.drawn = drawn;
    this.bus.set(drawn);
    for (const seat of this.bus.seats) this.light(seat);
    this.travel(); // first, so a desk knows which hill it stands on
    if (!s.plan) for (const seat of drawn) if (!seat.more) this.settle(seat.id);
    for (const [id, desk] of [...this.desks]) if (desk.writer && s.writer !== id) this.dropDesk(id);
    this.bus.sign(s.sign.text, s.sign.hot);
    this.bus.$driver.setAttribute('aria-label', s.words.driver || '');
    this.door();
    this.queue();
    this.L.sky.to = s.sky;
    this.hello(); this.board(); this.size();
    if (this.first) { this.first = false; this.snap(); }
    this.kick();
  }

  /** Lamps and roof parcels follow what has been shown, not what is planned. */
  light(seat) {
    if (seat.p.more) return;
    const shown = this.s.plan ? 'aboard' : this.shown.get(seat.p.id) || 'aboard';
    const inside = shown === 'aboard' || (shown === 'back' && !this.atDesk(seat.p.id));
    seat.inK.to = inside && seat.p.state !== 'left' && !this.coming.has(seat.p.id) ? 1 : 0;
    seat.box.to = shown === 'back' && seat.p.parcel ? 1 : 0;
  }
  atDesk(id) { return this.s.writer === id; }
  door() {
    const out = !this.s.plan && this.drawn.some(seat => seat.state === 'out') && !this.s.writer;
    if (!this.drag) this.bus.door.to = out || this.coming.size ? 1 : 0;
  }

  /** The bus moves on when the run does, and only while nobody is out. */
  travel() {
    const { stop, plan, writer } = this.s, key = plan ? 'plan' : `${stop?.index}:${writer || ''}`;
    if (key === this.stopKey) return;
    const was = this.stopKey; this.stopKey = key;
    if (plan) { this.L.trip.to = Math.round(this.L.trip.v); this.L.trip.snap(); return; }
    if (was === null || was === 'plan') return;
    if (writer && !was.endsWith(`:${writer}`)) { this.L.trip.to = Math.floor(this.L.trip.to + 1.001); return; }
    if (!this.desks.size) this.L.trip.to += 0.16;
  }

  // ── Size: every window from 1000 × 600 up, with or without a sheet ──
  size() {
    const { L, s, bus } = this, sheet = s.sheet;
    const zoom = this.zoom = this.room.zoom?.() || 1;
    L.W = this.room.inside ? this.svg.clientWidth / zoom : innerWidth; L.H = this.room.inside ? this.svg.clientHeight / zoom : innerHeight; this.svg.setAttribute('viewBox', `0 0 ${L.W} ${L.H}`);
    L.vw.to = L.W - sheet; L.road.to = L.H - s.band - GROUND; this.narrow = L.vw.to < 640; this.tall = this.narrow && !!this.room.inside;
    const len = A.busLength(columnsFor(bus.count)), share = this.tall ? .92 : this.narrow ? 0.62 : s.plan ? 0.5 : 0.52;
    L.busS.to = Math.max(0.3, Math.min(bus.count ? 1.14 : 1.3, L.vw.to * share / len, (L.road.to - this.taken().head) / bus.height));
    bus.legible(L.busS.to);
    L.busX.to = this.tall ? (L.vw.to - len * L.busS.to) / 2 : L.vw.to - len * L.busS.to - (sheet ? 20 : 56);
    this.lift = this.tall ? Math.round(296 * L.busS.to) : 0; // the hill rises behind the bus
  }
  /** How much sky is spoken for: by a headline, and by a balloon under it. */
  taken() { const { head, talk } = this.room.clear?.() || { head: 82, talk: 78 }; return this.room.clear ? { head: head / this.zoom, talk: talk / this.zoom } : { head, talk }; }
  /** A pointer, in the picture's own measure. */
  hand(e) { if (!this.room.inside) return { x: e.clientX, y: e.clientY }; const r = this.svg.getBoundingClientRect(); return { x: (e.clientX - r.left) / this.zoom, y: (e.clientY - r.top) / this.zoom }; }
  snap() { for (const k of ['vw', 'road', 'busX', 'busS', 'trip', 'sky']) this.L[k].snap(); this.bus.snap(); this.standStill(); }
  /** Whoever waits at the stop is there already, not on the way from where it was guessed. */
  standStill() { this.q = this.queueLayout(); this.line?.forEach((id, i) => { const a = this.actors.get(id), at = this.queueAt(i, this.q); if (a?.state === 'queue') { a.x.v = a.x.to = at.x; a.y.v = a.y.to = at.y; a.s = at.s; } }); }
  low() { return Math.min(1, Math.max(0.2, (this.L.road.v - 90) / 380)); }
  land() {
    const { L, $ } = this, road = Math.round(L.road.v), key = `${road}|${L.H}|${L.W}|${this.s.night}|${this.lift}|${this.s.first || ''}`, { lift } = this;
    if (key === this.landKey) return; this.landKey = key;
    const w = PERIOD * 3, low = this.low(), pts = list => [0, 1, 2].flatMap(k => list.map(([x, y]) => [x + k * PERIOD, road - y * low - lift]));
    const mid = pts([[-300, 150], [60, 176], [420, 158], [820, 128], [1180, 196], [1400, 150]]), far = pts([[-300, 200], [120, 232], [430, 214], [760, 322], [1130, 238]]);
    $.far.innerHTML = `<g class="mv">${A.pa(A.hill(far, w, road + 20), 'var(--far)', 'hill')}</g>`;
    const trees = [[596, 1, 0], [640, .74, 0], [330, .62, 1], [905, .84, 0], [950, 1.04, 0], [1002, .72, 1], [1235, .95, 1], [1290, .7, 0]];
    $.mid.innerHTML = `<g class="mv">${A.pa(A.hill(mid, w, road + 20), 'var(--mid)', 'hill')}${[0, 1, 2].map(k => trees.map(([x, size, kind]) => A.tree(x + k * PERIOD, A.hillAt(mid, x + k * PERIOD) + 10, size * Math.max(.6, low), kind)).join('')).join('')}</g>`;
    $.road.innerHTML = `<rect x="-10" y="${road - 40}" width="${L.W + 20}" height="24" fill="var(--pave)"/><rect x="-10" y="${road - 18}" width="${L.W + 20}" height="90" fill="var(--road)"/><rect x="-10" y="${road - 18}" width="${L.W + 20}" height="90" fill="${A.sp('road')}"/>`
      + `<g class="mv">${Array.from({ length: Math.ceil(L.W / 85) + 2 }, (_, i) => `<rect x="${i * 85}" y="${road + 44}" width="42" height="6" rx="3" fill="var(--dash)"/>`).join('')}</g><rect x="-10" y="${road + GROUND}" width="${L.W + 20}" height="${L.H}" fill="var(--bg)"/>`;
    $.clouds.innerHTML = A.cloud(690, Math.max(118, road - 415), 1.05) + (this.s.first ? '' : A.cloud(410, Math.max(205, road - 316), .7)) + A.cloud(1190, Math.max(130, road - 390), .8)
      + (this.s.night ? A.pa(`M 566 ${Math.max(100, road - 400)} a 34 34 0 1 0 37 47 a 28 28 0 0 1 -37 -47 Z`, '#ffe9b0', 'plum')
        + [[60, -330], [236, -386], [330, -350], [420, -400], [860, -420], [930, -372], [1090, -430], [40, -420], [560, -430]].map(([x, y]) => A.el(x, Math.max(84, road + y), 2.6, 2.6, '#ffe9b0')).join('') : '');
    this.svg.querySelector('.hillsp').setAttribute('patternTransform', `translate(0 ${road - 330 - this.lift}) scale(1 ${(330 + this.lift) / 330})`);
    this.moved = null;
  }

  // ── The first question, written in the sky ──
  hello() {
    const { s, L } = this, g = this.$.hello, key = s.hello && !s.sheet ? `${s.hello.big}|${s.hello.small}|${L.H < 740}` : '';
    if (key === this.helloKey) return; this.helloKey = key; g.replaceChildren();
    if (!key) return;
    const short = innerHeight < 740;
    g.innerHTML = `<text class="big" x="34" y="${short ? 118 : 158}" style="font-size:${short ? 42 : 64}px"></text><text class="how" x="${short ? 36 : 38}" y="${short ? 146 : 196}"></text>`;
    g.querySelector('.big').textContent = s.hello.big; g.querySelector('.how').textContent = s.hello.small;
  }

  /** Point at the seats nobody sits in yet, and at who could. */
  point() {
    for (const node of [...this.bus.seats.filter(seat => !seat.p.kind && !seat.p.name && !seat.p.more).map(seat => seat.el), ...this.$.front.querySelectorAll('.actor')]) {
      node.classList.remove('here'); void node.getBoundingClientRect(); node.classList.add('here');
      setTimeout(() => node.classList.remove('here'), 1700);
    }
  }

  // ── A notice board for the stops where nobody is out ──
  board() {
    const { s } = this, g = this.$.board, show = !s.plan && s.stop && !this.drawn.some(seat => seat.state !== 'aboard') && !s.writer;
    const key = show ? JSON.stringify(s.stop) : '';
    if (key === this.boardKey) return; this.boardKey = key; g.replaceChildren();
    if (!key) return;
    const low = s.stop.line ? 0 : 50; // no strip, no hole where it would be
    g.innerHTML = `<g class="bd">${A.ln('M 60 0 V -60 M 330 0 V -60', A.INK, 7)}<rect x="0" y="${-196 + low}" width="390" height="${140 - low}" rx="16" fill="${P.cream}" stroke="${A.INK}" stroke-width="5"/><g transform="translate(0 ${low})">`
      + `<circle cx="46" cy="-150" r="27" fill="${P.bus}"/><g transform="translate(29 -167)" style="color:${P.cream}">${A.sign(s.stop.type, 34)}</g>`
      + '<text class="b1" x="86" y="-157"></text><text class="b2" x="86" y="-134"></text><g class="b4"><rect x="16" y="-114" width="358" height="42" rx="8" fill="#0b2725"/></g><text class="b3" x="30" y="-87"></text></g></g>';
    g.querySelector('.b1').textContent = A.fit(s.stop.title, 292, A.FONT.name(27));
    g.querySelector('.b2').textContent = s.stop.step;
    if (!s.stop.line) g.querySelector('.b4').remove();
    g.querySelector('.b3').textContent = A.fit(s.stop.line, 330, '500 15px "Cascadia Mono",Consolas,monospace');
  }

  // ── People waiting at the stop ─────────────────────────────
  queueLayout() {
    const all = this.s.queue, room = Math.max(60, this.tall ? this.L.vw.to - 48 : this.L.busX.to - (this.narrow ? 40 : 104)), high = (this.L.road.to - 20 - (this.s.hello && !this.s.sheet && innerHeight < 740 ? 152 : 84)) / 126;
    const slots = Math.max(1, Math.floor(room / 78)), many = all.length > slots, n = many ? slots : all.length;
    return { n: many ? slots - 1 : n, extra: many ? all.length - slots + 1 : 0, step: Math.min(126 * (this.room.grow || 1), room / Math.max(1, n)), high: this.room.inside ? Math.min(this.tall ? 1.08 : 9, (this.L.road.to - 20 - this.lift * 1.12 - this.taken().talk) / 126) : high };
  }
  queueAt(i, q) { return { x: (this.narrow ? 24 : 92) + q.step * (i + .5), y: this.L.road.v - 20 - this.lift * 1.12, s: Math.max(.3, Math.min(1.16 * (this.room.grow || 1), 1.16 * q.step / 112, q.high)) }; }
  queue() {
    const { s } = this; this.q = this.queueLayout();
    const here = s.plan ? s.queue.slice(0, this.q.n).filter(p => p.id !== this.drag?.id) : [];
    if (s.plan && this.q.extra) here.push({ id: '+', more: this.q.extra, name: `+${this.q.extra}`, make: s.words.more?.(this.q.extra) || '' });
    const want = new Set(here.map(p => p.id)); this.line = here.map(p => p.id);
    here.forEach((p, i) => {
      let a = this.actors.get(p.id);
      if (a && a.key !== this.actorKey(p)) { this.dropActor(p.id); a = null; }
      if (!a) {
        a = this.actor(p); const at = this.entering?.id === p.id ? this.entering : this.queueAt(i, this.q);
        a.x.v = a.x.to = at.x; a.y.v = a.y.to = at.y; a.s = at.s;
        if (this.entering?.id === p.id && !this.calm) {
          this.entering = null; const to = this.queueAt(i, this.q);
          this.walk(a, [{ x: to.x, y: this.L.road.v + 12, s: 1 }, to], 820).then(() => { a.state = 'queue'; this.kick(); });
        }
      }
    });
    this.entering = null;
    for (const [id, a] of [...this.actors]) if (a.state === 'queue' && !want.has(id) && this.drag?.a !== a) this.dropActor(id);
  }
  actorKey(p) { return `${p.kind}|${p.tint}|${p.name}|${p.make}|${p.more || ''}`; }
  actor(p) {
    const art = p.more ? `<circle cx="0" cy="-52" r="36" fill="${P.cream}" stroke="${A.INK}" stroke-width="5"/><path d="M 0 -16 V 0" stroke="${A.INK}" stroke-width="6"/><text class="q0" y="-41" text-anchor="middle"></text>` : A.animal(p.kind, A.tint(p.tint));
    const g = make('actor', `<rect class="ring" x="-52" y="-124" width="104" height="182" rx="14"/><rect x="-48" y="-120" width="96" height="172" fill="transparent"/><ellipse cx="0" cy="0" rx="30" ry="6" fill="#2a1d4b" opacity=".28"/><g class="bod">${art}</g><g class="tag"><text class="q1" y="33" text-anchor="middle"></text><text class="q2" y="51" text-anchor="middle"></text></g><g class="hold"></g>`);
    g.dataset.id = p.id; g.setAttribute('role', 'button'); g.setAttribute('tabindex', '0'); g.setAttribute('aria-label', p.label || `${p.name}, ${p.make}`);
    if (p.more) g.querySelector('.q0').textContent = p.name;
    this.$.front.append(g);
    const a = { p, g, key: this.actorKey(p), bod: g.querySelector('.bod'), tag: g.querySelector('.tag'), hold: g.querySelector('.hold'), x: A.spring(-80, 110, 17), y: A.spring(this.L.road.v - 20, 110, 17), s: 1, state: 'queue', dist: 0 };
    this.actors.set(p.id, a); return a;
  }
  tags(a, step) {
    const scale = a.s, key = `${Math.round(step)}|${Math.round(scale * 40)}`; if (a.tagKey === key) return; a.tagKey = key;
    // Small animals keep readable labels.
    const width = step / scale - 6, [t1, t2] = a.tag.children, f1 = scale > 1.2 ? 26 / scale : Math.max(20, 15.5 / scale), // a big one's name still fits above the road's line
      f2 = Math.max(14, 13 / scale);
    t1.setAttribute('style', `font-size:${f1}px`); t2.setAttribute('style', `font-size:${f2}px`); t1.setAttribute('y', scale > 1.2 ? 52 / scale : 13 + f1); t2.setAttribute('y', 17 + f1 + f2);
    t1.textContent = a.p.more ? '' : A.fit(a.p.name, width, A.FONT.name(f1)); t2.textContent = A.fit(a.p.make, width, A.FONT.small(f2));
  }
  dropActor(id) { this.actors.get(id)?.g.remove(); this.actors.delete(id); }
  walk(a, pts, speed) { // resolves when the last point is reached
    if (this.calm) { const p = pts[pts.length - 1]; a.path = null; a.x.v = a.x.to = p.x; a.y.v = a.y.to = p.y; if (p.s) a.s = p.s; return Promise.resolve(); }
    return new Promise(done => { a.state = 'walk'; a.path = { pts: [{ x: a.x.v, y: a.y.v, s: a.s }, ...pts], i: 0, k: 0, speed, done }; this.kick(); });
  }

  // ── Work places on the hill, one per agent who is out ──────
  deskAt(d) {
    const { L } = this, ground = L.road.v - 48 - this.lift * 1.12, top = this.taken().talk, wide = this.tall ? L.vw.to - 6 : L.busX.to;
    if (d.writer) { const s = Math.max(.5, Math.min(1.4, (ground - top) / 168, wide / 300)); return { x: Math.min(wide * (this.room.inside ? .36 : .44), 330), y: ground - 44 * s, s }; }
    const n = Math.min(this.drawn.length, SEATS), rows = n > 3 && L.road.to > 330 ? 2 : 1, cols = Math.ceil(n / rows), row = rows === 2 ? d.i % 2 : 0, c = rows === 2 ? d.i >> 1 : d.i;
    const x0 = n > 3 || this.s.sheet || this.tall ? this.tall ? 8 : 26 : 74, w = (wide - 6 - x0) / cols, up = rows === 2 ? row * 150 * this.low() : ((d.i + 1) % 2) * Math.min(22, w / 6);
    // Labels sit under the desk, so the desk stands clear of the pavement.
    const s = Math.max(.36, Math.min(rows === 2 ? .98 : 1.42, w / 126, (ground - up - top - 2) / 166)) * (row ? .86 : 1);
    return { x: x0 + (c + .5 + (rows === 2 ? (row ? .2 : -.06) : 0)) * w, y: ground - up - 46 * s, s, w };
  }
  desk(seat) {
    const i = this.drawn.findIndex(item => item.id === seat.id);
    const g = make('spot', `<g class="in"><rect class="ring" x="-58" y="-122" width="116" height="170" rx="14"/><rect x="-54" y="-118" width="108" height="164" fill="transparent"/><g class="bod">${A.animal(seat.kind || 'shell', A.tint(seat.tint))}</g>${A.desk()}<g class="papers"></g><g class="pile"></g><g class="hush" transform="translate(52 -132) scale(.8)" display="none">${A.noWord()}</g></g><text class="q1" text-anchor="middle"></text><text class="q2" text-anchor="middle"></text>`);
    g.dataset.id = seat.id; g.setAttribute('role', 'button'); g.setAttribute('tabindex', '0'); g.setAttribute('aria-label', this.s.words.openTerminalOf?.(seat.name) || seat.name);
    this.$.work.append(g);
    const d = { id: seat.id, i, g, name: seat.name, bod: g.querySelector('.bod'), t1: g.querySelector('.q1'), t2: g.querySelector('.q2'), papers: g.querySelector('.papers'), pile: g.querySelector('.pile'), hush: g.querySelector('.hush'), base: this.L.trip.to, act: 0, here: false, pop: A.spring(0, 120, 13), sheets: [], label: '' };
    this.desks.set(seat.id, d); return d;
  }
  dropDesk(id) { this.desks.get(id)?.g.remove(); this.desks.delete(id); }
  clear() {
    this.epoch++; this.busy.clear(); this.shown.clear(); this.coming.clear(); this.entering = null;
    this.press = null; if (this.drag) { this.drag = null; this.bus.ghost = false; this.bus.kneel.to = 0; } this.flying = []; this.$.air.replaceChildren();
    for (const id of [...this.desks.keys()]) this.dropDesk(id);
    for (const id of [...this.actors.keys()]) this.dropActor(id);
  }
  seat(id) { return this.s.seats.find(seat => seat.id === id); }

  /** Walk one lane from what is shown to what is true, one step at a time. */
  async settle(id) {
    if (this.busy.has(id)) return;
    const epoch = this.epoch; this.busy.add(id);
    try {
      for (let guard = 0; guard < 12; guard++) {
        const seat = this.seat(id), from = this.shown.get(id) || 'aboard', to = seat?.state;
        if (!to || from === to) break;
        // Whoever went quiet is still at the desk, so a second message finds it there.
        if (to === 'out' && from === 'quiet' && this.desks.has(id) && this.s.writer !== id) { /* stays */ }
        else if (to === 'out') await (this.s.writer === id ? this.toWrite(seat, epoch) : this.leave(seat, epoch));
        else if ((to === 'quiet' || to === 'late') && !this.desks.has(id)) this.sitDown(seat);
        else if (to === 'back' && from !== 'aboard' && !this.atDesk(id)) await this.comeBack(seat, epoch);
        if (to === 'late') A.setFace(this.desks.get(id).bod, true);
        else if (to === 'left' || to === 'aboard') this.dropDesk(id);
        if (epoch !== this.epoch) return;
        this.shown.set(id, to); this.relight(id);
      }
    } finally { if (epoch === this.epoch) this.busy.delete(id); }
    if (epoch === this.epoch && this.seat(id) && this.seat(id).state !== (this.shown.get(id) || 'aboard')) this.settle(id);
  }
  relight(id) { const seat = this.bus.seats.find(item => item.p.id === id); if (seat) this.light(seat); this.board(); this.kick(); }
  doorAt() { const { L } = this; return { x: L.busX.v + (this.bus.doorX + 32) * L.busS.v, y: L.road.v - 6 }; }
  carrier(seat, at, s) { this.dropActor(seat.id); const a = this.actor({ ...seat, make: '' }); a.state = 'walk'; a.g.removeAttribute('tabindex'); a.g.setAttribute('aria-hidden', 'true'); a.x.v = a.x.to = at.x; a.y.v = a.y.to = at.y; a.s = s; return a; }

  /** Already out before anyone could watch it go. */
  sitDown(seat) { const d = this.desk(seat); d.pop.to = 1; d.here = true; if (this.atDesk(seat.id)) d.writer = true; }
  async leave(seat, epoch) {
    this.dropDesk(seat.id);
    // One after another through one door.
    const turn = this.drawn.filter(item => item.state === 'out').findIndex(item => item.id === seat.id);
    if (!this.calm) await new Promise(done => setTimeout(done, 160 + Math.max(0, turn) * 300));
    if (epoch !== this.epoch) return;
    const d = this.desk(seat), p = this.deskAt(d), out = this.doorAt(), road = this.L.road.v + 14;
    this.shown.set(seat.id, 'out'); this.relight(seat.id); d.pop.to = 1; d.walking = 'setting';
    const a = this.carrier(seat, out, .85);
    await this.walk(a, [{ x: out.x, y: road, s: 1 }, { x: p.x + 60 * p.s, y: road, s: 1 }, p], 560);
    if (epoch !== this.epoch) return;
    this.dropActor(seat.id); d.here = true; d.walking = null;
  }
  async comeBack(seat, epoch) {
    const d = this.desks.get(seat.id); if (!d) return;
    const p = this.deskAt(d), road = this.L.road.v + 14, a = this.carrier(seat, p, p.s);
    d.here = false; d.walking = 'coming';
    if (seat.parcel) a.hold.innerHTML = `<g transform="translate(26 -18) scale(.95)">${A.parcel(A.tint(seat.tint), true)}</g>`;
    this.kick(); const out = this.doorAt();
    await this.walk(a, [{ x: p.x + 50, y: road, s: 1 }, { x: out.x, y: road, s: 1 }, { x: out.x, y: out.y - 12, s: .85 }], 470);
    if (epoch !== this.epoch) return;
    this.dropActor(seat.id); this.dropDesk(seat.id);
  }
  async toWrite(seat, epoch) {
    const others = this.bus.seats.filter(item => item.box.v > .5 || this.brought?.has(item.p.id));
    for (const id of [...this.desks.keys()]) this.dropDesk(id);
    const d = this.desk(seat); d.writer = true; d.walking = 'setting'; d.base = this.L.trip.to; d.pop.v = d.pop.to = 1;
    if (!this.calm) await new Promise(done => setTimeout(done, 2300));
    if (epoch !== this.epoch) return;
    this.bus.door.to = 1; const p = this.deskAt(d);
    await Promise.all(others.map((item, i) => this.fly(item, { x: p.x + (92 + (i % 3) * 40) * p.s, y: p.y + 6 - Math.floor(i / 3) * 30 * p.s }, i * 160, epoch)));
    if (epoch !== this.epoch) return;
    d.pile.innerHTML = others.map((item, i) => `<g transform="translate(${92 + (i % 3) * 40} ${6 - Math.floor(i / 3) * 30})">${A.parcel(A.tint(item.p.tint), true)}</g>`).join('');
    this.$.air.replaceChildren(); this.shown.set(seat.id, 'out'); this.relight(seat.id);
    const out = this.doorAt(), road = this.L.road.v + 12, a = this.carrier(seat, out, .85); d.walking = 'setting';
    await this.walk(a, [{ x: out.x, y: road, s: 1 }, { x: p.x + 60, y: road, s: 1.05 }, p], 620);
    if (epoch !== this.epoch) return;
    this.dropActor(seat.id); d.here = true; d.walking = null; this.bus.door.to = 0;
  }
  async fly(seat, to, wait, epoch) {
    if (this.calm) return;
    await new Promise(done => setTimeout(done, wait)); if (epoch !== this.epoch) return;
    seat.box.to = 0; seat.box.snap();
    const g = make('fly', A.parcel(A.tint(seat.p.tint), true)); this.$.air.append(g);
    const { L } = this, a = { x: L.busX.v + seat.x * L.busS.v, y: L.road.v + seat.y * L.busS.v };
    await new Promise(done => { this.flying.push({ g, t: 0, a, b: to, done }); this.kick(); });
  }

  // ── Frames ─────────────────────────────────────────────────
  setAwake(awake) { this.awake = awake; if (!awake) { cancelAnimationFrame(this.raf); clearTimeout(this.timer); this.raf = this.timer = 0; this.finishWalks(); } this.kick(); }
  /** Hidden: nobody is watching, so everyone arrives at once. */
  finishWalks() {
    for (const a of this.actors.values()) if (a.path) { const { pts, done } = a.path, p = pts[pts.length - 1]; a.path = null; a.x.v = a.x.to = p.x; a.y.v = a.y.to = p.y; if (p.s) a.s = p.s; done(); }
    for (const f of this.flying) { f.g.remove(); f.done?.(); } this.flying = [];
  }
  kick() { if (!this.raf && this.awake) { clearTimeout(this.timer); this.timer = 0; this.last = performance.now(); this.raf = requestAnimationFrame(now => this.frame(now)); } }
  /** Once a second, from the app: labels that count seconds. */
  tick() { if (this.desks.size && !this.raf && !this.timer) this.kick(); }

  frame(now) {
    this.raf = 0; const d = Math.min(.05, Math.max(0, (now - this.last) / 1000)), calm = this.calm, { L, bus, $, s } = this; this.last = now;
    let fast = false, slow = false;
    if (calm) this.snap();
    for (const k of ['vw', 'road', 'busX', 'busS', 'sky']) fast = L[k].step(d) || fast;
    const was = L.trip.v; fast = L.trip.step(d) || fast; const roll = (L.trip.v - was) * PERIOD; if (Math.abs(roll) > .02) bus.wheelAngle += roll / .5;
    fast = bus.step(d) || fast;
    this.land(); this.landMoves(now, roll);
    bus.draw();
    this.q = this.queueLayout();
    for (const desk of this.desks.values()) { const r = this.drawDesk(desk, d, now, calm); fast ||= r === 2; slow ||= r === 1; }
    for (const a of this.actors.values()) fast = this.drawActor(a, d, calm) || fast;
    this.flying = this.flying.filter((f) => {
      f.t += d / .8; const k = clamp(f.t), x = lerp(f.a.x, f.b.x, k), y = lerp(f.a.y, f.b.y, k) - Math.sin(k * Math.PI) * 120;
      f.g.setAttribute('transform', `translate(${x} ${y}) rotate(${(1 - k) * -40})`); if (k >= 1) f.done(); fast = true; return k < 1;
    });
    if (!this.awake) return;
    if (fast || this.drag) this.kick();
    else if (slow) this.timer = setTimeout(() => { this.timer = 0; const last = now; this.raf = requestAnimationFrame((t) => { this.last = last; this.frame(t); }); }, WORK_FRAME_MS);
  }
  landMoves(now, roll) {
    const { L, bus, $, s } = this, k = clamp(L.sky.v), sky = `${k.toFixed(3)}${s.night}`;
    if (sky !== this.skyKey) { this.skyKey = sky; $.sky.setAttribute('fill', A.ramp(A.SKY[s.night ? 'night' : 'light'], k)); $.skyg.setAttribute('opacity', s.night ? .16 : .75); }
    const x = (L.trip.v % 1) * PERIOD, key = `${L.trip.v.toFixed(4)}|${Math.round(L.road.v)}|${s.plan}`;
    if (key !== this.moved) {
      this.moved = key;
      $.far.firstChild.setAttribute('transform', `translate(${-((L.trip.v * .5) % 1) * PERIOD} 0)`); $.mid.firstChild.setAttribute('transform', `translate(${-x} 0)`); $.road.querySelector('.mv').setAttribute('transform', `translate(${-(x % 85)} 0)`);
      // Under a headline the round sign keeps below the words.
      // Under buttons it does too, or it is not there: half a sign behind a button is a mistake.
      const foot = L.road.v - 22 - this.lift * 1.12, room = this.room.clear ? (foot - this.taken().head - 6) / 174 : s.first ? (foot - s.first - 6) / 174 : 1;
      $.pole.innerHTML = s.first && room < .42 ? '' : s.plan || L.trip.v < .3 ? `<g transform="translate(${-L.trip.v * PERIOD} 0)"><g transform="translate(${this.narrow ? 24 : 52} ${foot}) scale(${clamp(Math.min((L.road.v - 150) / 230, room), .42, 1)})">${A.busStop(0, 0)}</g></g>` : '';
    }
    const jig = Math.abs(roll) > .4 ? Math.sin(now / 45) * 1.6 : 0;
    $.bus.setAttribute('transform', `translate(${L.busX.v} ${L.road.v + 4 + jig}) scale(${L.busS.v}) rotate(${bus.kneel.v * 1.1} ${bus.doorX} 0)`);
    if (this.boardKey) { const size = Math.max(.5, Math.min(1.3, (L.busX.v - 70) / 410, (L.road.v - 110) / 200)); $.board.setAttribute('transform', `translate(${Math.max(24, (L.busX.v - 390 * size) / 2)} ${L.road.v - 28}) scale(${size})`); }
  }
  /** 0 nothing moves, 1 typing, 2 something is on its way */
  drawDesk(d, dt, now, calm) {
    const p = this.deskAt(d), away = d.writer ? (d.base - this.L.trip.v) * this.L.W * 1.2 : -(this.L.trip.v - d.base) * PERIOD;
    let moving = calm ? (d.pop.snap(), false) : d.pop.step(dt);
    // A walk may trail the facts. Its label may not: once the lane is settled,
    // the desk says the same as the seat and the sign.
    const walking = d.walking && this.seat(d.id)?.state === (d.walking === 'setting' ? 'out' : 'back') && !(d.writer && this.seat(d.id).state === 'back');
    const mood = walking ? { text: this.s.words.desk?.[d.walking] || '' } : this.s.moodOf?.(d.id, Date.now()) || { text: '' };
    const size = p.s * clamp(d.pop.v, .001, 1.2), place = `translate(${(p.x + away).toFixed(1)} ${p.y.toFixed(1)}) scale(${size.toFixed(4)})`;
    if (place !== d.place) { d.place = place; d.g.setAttribute('transform', place); }
    const said = `${mood.text}|${p.s.toFixed(2)}|${p.w | 0}`;
    if (said !== d.label) {
      d.label = said;
      // Small desks keep a readable label; the status gives way before the name.
      const f1 = Math.max(20, 14.5 / p.s), f2 = Math.max(14.5, 13 / p.s), room = p.w ? p.w / p.s - 4 : 260;
      d.t1.setAttribute('style', `font-size:${f1}px`); d.t1.setAttribute('y', 4 + f1); d.t1.textContent = A.fit(d.name, room, A.FONT.name(f1));
      d.t2.setAttribute('style', `font-size:${f2}px`); d.t2.setAttribute('y', 5 + f1 + f2);
      d.t2.textContent = p.s < .52 ? '' : A.fit(mood.text, Math.max(room, 90), A.FONT.small(f2));
      d.g.setAttribute('aria-description', mood.text);
    }
    // Nobody walks over their own name: it is there when they are.
    d.bod.style.display = d.t1.style.display = d.t2.style.display = d.here ? '' : 'none';
    if (d.hushed !== !!(mood.hushed && d.here)) { d.hushed = !!(mood.hushed && d.here); d.hush.setAttribute('display', d.hushed ? 'inline' : 'none'); }
    if (!d.here) return moving ? 2 : 0;
    if (mood.writing) {
      d.act = calm ? 0 : Math.min(1, d.act + dt * 2);
      if (!calm && now - (d.sheetAt || 0) > 900) { d.sheetAt = now; d.sheets.push({ t: 0, x: -8 + Math.random() * 18, v: (Math.random() - .5) * 70, r: (Math.random() - .5) * 200 }); }
    } else d.act = Math.max(0, d.act - dt * 1.5);
    const live = !calm && (d.act > 0 || d.sheets.length > 0), wave = live ? Math.sin(now / 62) * 9 * d.act : 0;
    if (live || !d.posed) {
      const right = d.bod.querySelector('.armR'), left = d.bod.querySelector('.armL');
      if (right) right.style.transform = `rotate(${(-24 + wave).toFixed(1)}deg)`; if (left) left.style.transform = 'rotate(20deg)';
      d.bod.setAttribute('transform', `translate(0 ${(-4 + (live ? Math.sin(now / 420 + d.i) * 1.3 * d.act : 0)).toFixed(2)}) rotate(${(wave * .12).toFixed(2)})`);
      d.sheets = calm ? [] : d.sheets.filter(h => (h.t += dt) < 1.25);
      d.papers.innerHTML = d.sheets.map(h => `<g transform="translate(${(h.x + h.t * h.v).toFixed(1)} ${(-46 - h.t * 62 + h.t * h.t * 18).toFixed(1)}) rotate(${(h.t * h.r).toFixed(1)})" opacity="${clamp(2.2 - h.t * 1.9).toFixed(2)}">${A.pa('M -9 -12 H 9 V 12 H -9 Z', P.cream)}${A.ln('M -4 -5 H 4 M -4 0 H 4 M -4 5 H 1', P.plum, 1.6)}</g>`).join('');
      d.posed = !live;
    }
    return moving ? 2 : live ? 1 : 0;
  }
  drawActor(a, d, calm) {
    let on = false; const held = this.drag?.a === a;
    if (a.path) {
      // Hurry when the facts are already further along than the walk.
      const truth = this.s.plan ? null : this.seat(a.p.id)?.state, pace = a.path.speed * (truth && truth !== this.shown.get(a.p.id) && truth !== (this.desks.get(a.p.id)?.walking === 'coming' ? 'back' : 'out') ? 2.4 : 1);
      on = true; const p = a.path, from = p.pts[p.i], to = p.pts[p.i + 1], len = Math.hypot(to.x - from.x, to.y - from.y) || 1; p.k += pace * d / len; a.dist += pace * d; const k = Math.min(1, p.k);
      a.x.v = a.x.to = lerp(from.x, to.x, k); a.y.v = a.y.to = lerp(from.y, to.y, k); a.s = lerp(from.s ?? a.s, to.s ?? from.s ?? a.s, k);
      if (p.k >= 1) { p.i++; p.k = 0; if (p.i >= p.pts.length - 1) { a.path = null; a.state = 'still'; p.done(); } }
    } else {
      if (a.state === 'queue' && !held) { const i = this.line?.indexOf(a.p.id) ?? -1; if (i >= 0) { const p = this.queueAt(i, this.q); a.x.to = p.x; a.y.to = p.y; a.s = p.s; } }
      if (calm && !held) { a.x.snap(); a.y.snap(); } else { on = a.x.step(d) || on; on = a.y.step(d) || on; }
    }
    const hop = a.path ? Math.abs(Math.sin(a.dist / 24)) * 11 : 0, rot = a.path ? Math.sin(a.dist / 24) * 5 : held ? clamp((a.x.to - a.x.v) / 6, -16, 16) : 0;
    a.g.setAttribute('transform', `translate(${a.x.v.toFixed(1)} ${a.y.v.toFixed(1)}) scale(${a.s.toFixed(3)})`); a.bod.setAttribute('transform', `translate(0 ${(-hop).toFixed(1)}) rotate(${rot.toFixed(1)} 0 -60)`);
    const tagged = a.state === 'queue' && !held && this.q.step > 40; a.tag.setAttribute('visibility', tagged ? 'visible' : 'hidden'); if (tagged) this.tags(a, this.q.step);
    return on;
  }

  // ── Getting on and off: drag, tap, or the keyboard ─────────
  /** Somebody who already has the seat walks to it. Only a picture: nothing waits for it. */
  async walkTo(seat, id, a) {
    const lit = this.bus.seats.find(item => item.p.id === seat); if (!lit) return;
    this.coming.set(seat, id); lit.inK.v = lit.inK.to = 0;
    this.bus.door.to = this.bus.kneel.to = 1; this.kick();
    const { L, bus } = this, p = { x: L.busX.to + (bus.len.to - A.DOOR - A.CAB + 32) * L.busS.to, y: L.road.to - 6 };
    await this.walk(a, [{ x: p.x, y: L.road.to + 14 }, { x: p.x, y: p.y - 20, s: .8 }], 780);
    if (this.coming.get(seat) !== id || this.actors.get(id) !== a) return;
    this.coming.delete(seat); this.dropActor(id); this.relight(seat); this.boarded();
  }
  boarded() { this.bus.ghost = false; this.bus.fit(); setTimeout(() => { if (!this.drag) { this.bus.kneel.to = 0; this.door(); this.kick(); } }, 260); }
  focus(id) { [...this.svg.querySelectorAll('[data-id]')].find(node => node.dataset.id === id)?.focus({ preventScroll: true }); }
  tapQueue(id) {
    const p = this.s.queue.find(item => item.id === id), byKey = document.activeElement?.dataset?.id === id;
    if (id === '+') return this.on.everyone();
    if (!p) return undefined;
    if (p.trouble) return this.on.trouble(p);
    // The choice counts from the tap, in the document it was made in.
    const a = this.calm ? null : this.actors.get(id); if (a) a.state = 'walk';
    const seat = this.on.board(id);
    if (a && this.actors.get(id) === a) { if (seat) this.walkTo(seat, id, a); else a.state = 'queue'; }
    if (byKey && seat) this.focus(seat); return undefined;
  }
  tapSeat(id) { if (id === '+') return this.on.everyone(); const seat = this.seat(id), at = this.doorAt(); this.entering = { id: seat?.profileId, x: at.x, y: at.y, s: .9 };
    const byKey = document.activeElement?.dataset?.id === id; this.on.alight(id); if (byKey && seat) this.focus(seat.profileId); return undefined; }
  listen() {
    const { svg } = this;
    const target = event => event.target.closest?.('.actor,.seat,.spot,.b-driver');
    svg.addEventListener('pointerdown', (e) => {
      const g = target(e); if (!g || e.button) return;
      if (g.matches('.b-driver')) return this.on.openDriver();
      const { id } = g.dataset;
      if (g.matches('.spot') || !this.s.plan) return id === '+' ? this.on.everyone() : this.on.openSeat(id);
      const seat = g.matches('.seat'), p = seat ? this.seat(id) : this.s.queue.find(item => item.id === id);
      this.press = { id, seat, p, x: e.clientX, y: e.clientY, pointer: e.pointerId };
      if (p) svg.setPointerCapture(e.pointerId);
    });
    svg.addEventListener('pointermove', (e) => {
      const D = this.press; if (!D?.p) return;
      if (!this.drag) {
        if (Math.hypot(e.clientX - D.x, e.clientY - D.y) < 6 || D.p.trouble) return;
        const id = D.seat ? D.p.profileId : D.id;
        this.drag = { id, seatId: D.seat ? D.id : null };
        if (D.seat) { this.coming.delete(D.id); this.set({}); }
        let a = this.actors.get(id);
        if (!a) { a = this.actor({ ...D.p, id, kind: D.p.kind || 'shell', make: '' }); const from = this.hand(e); a.x.v = from.x; a.y.v = from.y + 60; }
        const walk = a.path; a.path = null; walk?.done(); // picked up on the way: that walk is over
        a.state = 'queue'; a.s = 1.16; a.g.classList.add('drag'); this.$.front.append(a.g); this.drag.a = a; this.queue();
      }
      const { a } = this.drag, { L, bus } = this, { x, y } = this.hand(e); a.x.to = x; a.y.to = y + 58;
      const near = x > L.busX.to - 60 && x < L.vw.to && y > L.road.v - (this.tall ? 300 * L.busS.to : 330) && y < L.road.v + 80;
      if (near !== this.drag.near) { this.drag.near = near; bus.ghost = near; bus.door.to = bus.kneel.to = near ? 1 : 0; bus.fit(); this.size(); const n = bus.count; bus.sign(n ? this.s.words.signs.aboard(n) : this.s.sign.text); }
      this.kick();
    });
    const drop = (e) => {
      const D = this.press, held = this.drag; this.press = null; this.drag = null; if (!D) return;
      if (!held) { if (e.type === 'pointerup') { if (D.seat) this.tapSeat(D.id); else this.tapQueue(D.id); } return; }
      held.a.g.classList.remove('drag'); const at = { x: held.a.x.v, y: held.a.y.v, s: held.a.s }; this.dropActor(held.id); this.boarded();
      if (e.type === 'pointercancel') { this.set({}); return; }
      if (held.near) { if (held.seatId) this.set({}); else this.on.board(held.id); } else {
        this.entering = { id: held.id, ...at };
        if (held.seatId) this.on.alight(held.seatId); else this.set({});
      }
    };
    svg.addEventListener('pointerup', drop); svg.addEventListener('pointercancel', drop);
    svg.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return; const g = target(e); if (!g) return; e.preventDefault();
      if (g.matches('.b-driver')) return this.on.openDriver(); const { id } = g.dataset;
      if (g.matches('.spot') || !this.s.plan) return id === '+' ? this.on.everyone() : this.on.openSeat(id);
      return g.matches('.seat') ? this.tapSeat(id) : this.tapQueue(id);
    });
  }
}
