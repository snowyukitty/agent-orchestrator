// ============================================================
// The bus
//
// One window per passenger, a tortoise at the wheel, and a rollsign that says
// where the team is. More than six passengers ride a double-decker, more than
// twelve share the last window. The main window and the little bus share this
// drawing.
// ============================================================
import * as A from './art.js';

const { P, INK, pa, el, ln } = A;
export const ONE_DECK = 6;
export const SEATS = 12;
/** Windows along one side for so many passengers. */
export const columnsFor = (n, one = ONE_DECK) => (n > one ? Math.ceil(Math.min(n, SEATS) / 2) : Math.max(n, 0));

let uid = 0;
export const cap = `<g>${pa('M -23 -100 C -22 -116 22 -116 23 -100 Q 0 -107 -23 -100 Z', INK)}${pa('M -25 -101 Q 0 -112 25 -101 Q 30 -96 24 -95 Q 0 -103 -24 -95 Q -30 -96 -25 -101 Z', '#0d2a28')}${el(0, -108, 4, 4, P.apricot)}</g>`;
const GLASS = 'x="5" y="-194" width="84" height="74" rx="12"';

export class Bus {
  constructor(g, o = {}) {
    this.g = g; this.o = o; this.one = o.oneDeck || ONE_DECK; this.id = ++uid; this.seats = []; this.ghost = false; this.wheelAngle = 0; this.signText = null; this.key = null;
    this.len = A.spring(A.busLength(0), 70, 12); this.up = A.spring(0, 70, 13); this.door = A.spring(0, 90, 16); this.kneel = A.spring(0, 80, 14);
    g.innerHTML = '<g class="b-body"></g>' + `<g class="b-driver" ${o.driver ? 'role="button" tabindex="0"' : ''}></g>` + '<g class="b-seats"></g><g class="b-door"></g><g class="b-w1"></g><g class="b-w2"></g><g class="b-parcels"></g><g class="b-sign"></g>';
    for (const k of ['body', 'driver', 'seats', 'door', 'w1', 'w2', 'parcels', 'sign']) this[`$${k}`] = g.querySelector(`.b-${k}`);
    this.$w1.innerHTML = A.wheel(0); this.$w2.innerHTML = A.wheel(0);
    const cab = 'M 82 -190 H 138 Q 150 -190 153 -180 L 164 -126 H 82 Z';
    this.$driver.innerHTML = `<clipPath id="cab${this.id}"><path d="${cab}"/></clipPath>` +
      `<g clip-path="url(#cab${this.id})"><g transform="translate(114 -92) scale(.8)">${A.animal('shell', P.apricot)}${cap}</g></g>` +
      '<ellipse cx="128" cy="-134" rx="17" ry="6" transform="rotate(-16 128 -134)" fill="none" stroke="#143d3a" stroke-width="4.5"/>' + ln('M 128 -134 L 134 -126', INK, 4.5) +
      `<path d="${cab}" class="frame" fill="none" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`;
    this.sign('');
  }
  // list: [{id, kind, tint, name, sub, late, quiet, more}]; keeps seats still taken.
  // kind null is an account this computer does not have. `more` is a count.
  // Names and ids are set as text or dataset, never as markup.
  set(list) {
    const old = new Map(this.seats.map((s) => [s.p.id, s]));
    this.seats = list.map((p) => { const s = old.get(p.id) || { inK: A.spring(1, 120, 13), box: A.spring(0, 80, 14) }; s.p = p; return s; });
    const key = JSON.stringify(list.map((p) => [p.id, p.kind, p.tint, p.more, !!p.late, !!p.quiet]));
    if (key !== this.key) { this.key = key; this.build(); }
    this.fit(); this.text();
  }
  build() {
    const focused = this.$seats.contains(document.activeElement) ? document.activeElement.dataset.id : null;
    this.$seats.innerHTML = this.seats.map((s, i) => {
      const c = `s${this.id}-${i}`, blank = s.p.more || !s.p.kind;
      return `<g class="seat${s.p.late ? ' late' : ''}" ${this.o.seats ? 'role="button" tabindex="0"' : ''}><clipPath id="${c}"><rect ${GLASS}/></clipPath>` +
        `<rect class="hit" x="0" y="-198" width="94" height="150" fill="transparent"/><rect ${GLASS} fill="var(--glass-off)"/>` +
        `<g clip-path="url(#${c})"><path d="M 24 -116 V -152 Q 24 -168 40 -168 H 54 Q 70 -168 70 -152 V -116 Z" fill="var(--seat)"/>` +
        `<rect class="lit" x="5" y="-194" width="84" height="74" fill="var(--glass)"/><g class="who">${blank ? '' : `<g transform="translate(47 -84) scale(.92)">${A.animal(s.p.kind, A.tint(s.p.tint))}</g>`}</g></g>` +
        `<rect class="frame" ${GLASS} fill="none" stroke="${INK}" stroke-width="4" ${blank && !s.p.more ? 'stroke-dasharray="8 7"' : ''}/>` +
        (blank ? `<text class="roll" x="47" y="-146" text-anchor="middle" fill="${INK}">${s.p.more ? `+${Number(s.p.more)}` : '?'}</text>` : '') +
        (s.p.quiet ? `<g transform="translate(47 -148) scale(.78)">${A.noWord()}</g>` : '') +
        (this.o.names === false ? '' : '<text class="nm" x="47" y="-85" text-anchor="middle"></text><text class="sb" x="47" y="-66" text-anchor="middle"></text>') + '</g>';
    }).join('') + `<g class="ghost"><rect ${GLASS} fill="var(--glass-off)" stroke="${INK}" stroke-width="4" stroke-dasharray="8 7"/></g>`;
    this.$parcels.innerHTML = this.seats.map((s) => `<g>${A.parcel(A.tint(s.p.tint), true)}</g>`).join('');
    this.seats.forEach((s, i) => {
      s.el = this.$seats.children[i]; s.el.dataset.id = s.p.id; s.who = s.el.querySelector('.who'); s.lit = s.el.querySelector('.lit');
      s.nm = s.el.querySelector('.nm'); s.sb = s.el.querySelector('.sb'); s.pc = this.$parcels.children[i];
      if (s.p.late) A.setFace(s.who, true);
      if (focused !== null && s.p.id === focused) s.el.focus({ preventScroll: true });
    });
    this.$ghost = this.$seats.querySelector('.ghost');
  }
  get count() { return this.seats.length + (this.ghost ? 1 : 0); }
  fit() { this.len.to = A.busLength(columnsFor(this.count, this.one)); this.up.to = this.count > this.one ? A.DECK : 0; }
  /** How tall it stands with its sign, once it has settled. */
  get height() { return 294 + this.up.to; }
  /** A small bus keeps readable names; the second line gives way first. */
  legible(scale) {
    const name = Math.round(Math.min(30, Math.max(19, 13.5 / scale)));
    if (name === this.nameSize) return; this.nameSize = name; this.text();
  }
  text() {
    const size = this.nameSize || 19, two = size < 21;
    for (const s of this.seats) if (s.nm) {
      s.nm.setAttribute('style', `font-size:${size}px`); s.nm.setAttribute('y', two ? -85 : -74);
      s.nm.textContent = A.fit(s.p.name, 90, A.FONT.name(size)); s.sb.textContent = two ? A.fit(s.p.sub, 90, A.FONT.small(14)) : '';
      if (this.o.seats) s.el.setAttribute('aria-label', s.p.label || `${s.p.name}, ${s.p.sub || ''}`);
    }
  }
  sign(t, hot) {
    if (t === this.signText && hot === this.hot) return; this.signText = t; this.hot = hot;
    const ctx = (Bus.ctx ||= document.createElement('canvas').getContext('2d'));
    ctx.font = A.FONT.name(31);
    const w = Math.max(96, ctx.measureText(t).width + 44); this.signW = w;
    this.$sign.innerHTML = t ? ln(`M ${-w * 0.3} -240 V -222 M ${w * 0.3} -240 V -222`, INK, 6) +
      `<rect x="${-w / 2}" y="-290" width="${w}" height="54" rx="13" fill="${INK}"/><rect x="${-w / 2 + 5}" y="-285" width="${w - 10}" height="44" rx="9" fill="${hot ? P.apricot : '#0b2523'}"/>` +
      `<text class="roll" x="0" y="-252" text-anchor="middle" fill="${hot ? INK : '#ffd59a'}"></text>` : '';
    if (t) this.$sign.querySelector('.roll').textContent = t;
  }
  get doorX() { return this.len.v - A.DOOR - A.CAB; }
  step(d) {
    let on = this.len.step(d) | this.up.step(d) | this.door.step(d) | this.kneel.step(d);
    for (const s of this.seats) on |= s.inK.step(d) | s.box.step(d);
    return !!on;
  }
  snap() { this.len.snap(); this.up.snap(); this.door.snap(); this.kneel.snap(); this.seats.forEach((s) => { s.inK.snap(); s.box.snap(); }); }
  /** Which window a passenger has: the upper deck fills first. */
  place(i, n) {
    const cols = Math.max(1, columnsFor(n, this.one)), two = n > this.one;
    return { col: two && i >= cols ? i - cols : i, upper: two && i < cols, cols };
  }
  draw() {
    const L = this.len.v, x = this.doorX, up = this.up.v;
    if (Math.abs(L - (this.lastL ?? -9)) > 0.05 || Math.abs(up - (this.lastU ?? -9)) > 0.05) { this.$body.innerHTML = A.busBody(L, up); this.lastL = L; this.lastU = up; }
    if (Math.abs(this.door.v - (this.lastD ?? -9)) > 0.004) { this.$door.innerHTML = A.door(A.clamp(this.door.v)); this.lastD = this.door.v; }
    this.$door.setAttribute('transform', `translate(${x} 0)`);
    this.$driver.setAttribute('transform', `translate(${x} 0)`);
    this.$w1.setAttribute('transform', 'translate(74 0)'); this.$w2.setAttribute('transform', `translate(${L - 66} 0)`);
    if (this.wheelAngle !== this.lastW) { for (const w of [this.$w1, this.$w2]) w.querySelector('.wheel').setAttribute('transform', `rotate(${this.wheelAngle})`); this.lastW = this.wheelAngle; }
    const n = this.count, room = (x - A.TAIL) / Math.max(1, columnsFor(n, this.one)), k = A.clamp(room / A.WIN, 0.05, 1), deck = A.clamp(up / A.DECK);
    this.seats.forEach((s, i) => {
      const at = this.place(i, n), sx = A.TAIL + at.col * room, y = at.upper ? -up : 0; s.x = sx + room / 2; s.y = -232 - up;
      s.el.setAttribute('transform', `translate(${sx} ${y}) scale(${k} ${at.upper ? Math.max(0.05, deck) : 1})`);
      const v = s.inK.v;
      s.who.setAttribute('transform', `translate(0 ${(1 - v) * 86})`); s.lit.setAttribute('opacity', A.clamp(v));
      const b = s.box.v, dx = this.up.to ? (at.upper ? -room / 4 : room / 4) : 0;
      s.pc.setAttribute('transform', `translate(${s.x + dx} ${s.y - (1 - b) * 60}) scale(${(this.up.to ? 0.86 : 1.05) * A.clamp(b * 1.4, 0, 1.1)})`); s.pc.setAttribute('opacity', A.clamp(b * 3));
    });
    this.$ghost.setAttribute('visibility', this.ghost ? 'visible' : 'hidden');
    if (this.ghost) { const at = this.place(this.seats.length, n); this.$ghost.setAttribute('transform', `translate(${A.TAIL + at.col * room} ${at.upper ? -up : 0}) scale(${k} 1)`); }
    const sx = columnsFor(n, this.one) > 1 ? x + 40 : Math.max((this.signW || 0) / 2 + 6, L * 0.46);
    this.$sign.setAttribute('transform', `translate(${Math.min(sx, L - (this.signW || 0) / 2 + 30)} ${-up})`);
  }
}
