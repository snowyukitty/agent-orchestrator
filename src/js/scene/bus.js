// ============================================================
// The bus
//
// One window per passenger, a tortoise at the wheel, and a rollsign that says
// where the team is. The main window and the little bus share this drawing.
// ============================================================
import * as A from './art.js';

const { P, INK, pa, el, ln } = A;
let uid = 0;
const cap = `<g>${pa('M -23 -100 C -22 -116 22 -116 23 -100 Q 0 -107 -23 -100 Z', INK)}${pa('M -25 -101 Q 0 -112 25 -101 Q 30 -96 24 -95 Q 0 -103 -24 -95 Q -30 -96 -25 -101 Z', '#0d2a28')}${el(0, -108, 4, 4, P.apricot)}</g>`;

export class Bus {
  constructor(g, o = {}) {
    this.g = g; this.o = o; this.id = ++uid; this.seats = []; this.ghost = false; this.wheelAngle = 0; this.signText = ''; this.lean = 0;
    this.len = A.spring(A.busLength(0), 70, 12); this.door = A.spring(0, 90, 16); this.kneel = A.spring(0, 80, 14); this.hop = 0;
    g.innerHTML = `<g class="b-body"></g><g class="b-driver" ${o.driver ? 'role="button" tabindex="0"' : ''}></g><g class="b-seats"></g><g class="b-door"></g><g class="b-w1"></g><g class="b-w2"></g><g class="b-parcels"></g><g class="b-sign"></g>`;
    for (const k of ['body', 'driver', 'seats', 'door', 'w1', 'w2', 'parcels', 'sign']) this[`$${k}`] = g.querySelector(`.b-${k}`);
    this.$w1.innerHTML = A.wheel(0); this.$w2.innerHTML = A.wheel(0);
    this.$driver.innerHTML = `<clipPath id="cab${this.id}"><path d="M 82 -190 H 138 Q 150 -190 153 -180 L 164 -126 H 82 Z"/></clipPath>` +
      `<g clip-path="url(#cab${this.id})"><g transform="translate(114 -92) scale(.8)">${A.animal('shell', P.apricot)}${cap}</g></g>` +
      '<ellipse cx="128" cy="-134" rx="17" ry="6" transform="rotate(-16 128 -134)" fill="none" stroke="#143d3a" stroke-width="4.5"/>' + ln('M 128 -134 L 134 -126', INK, 4.5) + `<path d="M 82 -190 H 138 Q 150 -190 153 -180 L 164 -126 H 82 Z" class="frame" fill="none" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`;
    this.sign('');
  }
  // list: [{id, kind, tint, name, sub, late}]; keeps seats that are still taken.
  // Names and ids are set as text or dataset, never as markup.
  set(list) {
    const old = new Map(this.seats.map((s) => [s.p.id, s]));
    this.seats = list.map((p) => { const s = old.get(p.id) || { inK: A.spring(0, 120, 13), box: A.spring(0, 80, 14) }; s.p = p; return s; });
    this.$seats.innerHTML = this.seats.map((s, i) => {
      const c = `s${this.id}-${i}`;
      return `<g class="seat${s.p.late ? ' late' : ''}" ${this.o.seats ? 'role="button" tabindex="0"' : ''}><clipPath id="${c}"><rect x="5" y="-194" width="84" height="74" rx="12"/></clipPath>` +
        `<rect class="hit" x="0" y="-198" width="94" height="150" fill="transparent"/><rect x="5" y="-194" width="84" height="74" rx="12" fill="var(--glass-off)"/>` +
        `<g clip-path="url(#${c})"><path d="M 24 -116 V -152 Q 24 -168 40 -168 H 54 Q 70 -168 70 -152 V -116 Z" fill="var(--seat)"/>` +
        `<rect class="lit" x="5" y="-194" width="84" height="74" fill="var(--glass)"/><g class="who"><g transform="translate(47 -84) scale(.92)">${A.animal(s.p.kind, A.tint(s.p.tint))}</g></g></g>` +
        `<rect class="frame" x="5" y="-194" width="84" height="74" rx="12" fill="none" stroke="${INK}" stroke-width="4"/>` +
        (this.o.names === false ? '' : `<text class="nm" x="47" y="-85" text-anchor="middle"></text><text class="sb" x="47" y="-66" text-anchor="middle"></text>`) + '</g>';
    }).join('') + `<g class="ghost"><rect x="5" y="-194" width="84" height="74" rx="12" fill="var(--glass-off)" stroke="${INK}" stroke-width="4" stroke-dasharray="8 7"/></g>`;
    this.$parcels.innerHTML = this.seats.map((s) => `<g>${A.parcel(A.tint(s.p.tint), true)}</g>`).join('');
    this.seats.forEach((s, i) => { s.el = this.$seats.children[i]; s.el.dataset.id = s.p.id; s.who = s.el.querySelector('.who'); s.lit = s.el.querySelector('.lit'); s.nm = s.el.querySelector('.nm'); s.sb = s.el.querySelector('.sb'); s.pc = this.$parcels.children[i]; });
    this.$ghost = this.$seats.querySelector('.ghost'); this.fit(); this.text();
  }
  fit() { this.len.to = A.busLength(this.seats.length + (this.ghost ? 1 : 0)); }
  text() { for (const s of this.seats) if (s.nm) { s.nm.textContent = s.p.name; s.sb.textContent = s.p.sub || ''; if (this.o.seats) s.el.setAttribute('aria-label', `${s.p.name}, ${s.p.sub || ''}`); } }
  sign(t, hot) {
    if (t === this.signText && hot === this.hot) return; this.signText = t; this.hot = hot;
    const ctx = (Bus.ctx ||= document.createElement('canvas').getContext('2d'));
    ctx.font = '700 31px "Barlow Condensed","Microsoft JhengHei UI","Yu Gothic UI",sans-serif';
    const w = Math.max(96, ctx.measureText(t).width + 44); this.signW = w;
    this.$sign.innerHTML = t ? ln(`M ${-w * 0.3} -240 V -222 M ${w * 0.3} -240 V -222`, INK, 6) +
      `<rect x="${-w / 2}" y="-290" width="${w}" height="54" rx="13" fill="${INK}"/><rect x="${-w / 2 + 5}" y="-285" width="${w - 10}" height="44" rx="9" fill="${hot ? P.apricot : '#0b2523'}"/>` +
      `<text class="roll" x="0" y="-252" text-anchor="middle" fill="${hot ? INK : '#ffd59a'}"></text>` : '';
    if (t) this.$sign.querySelector('.roll').textContent = t;
  }
  get doorX() { return this.len.v - A.DOOR - A.CAB; }
  step(d) {
    let on = this.len.step(d) | this.door.step(d) | this.kneel.step(d);
    for (const s of this.seats) on |= s.inK.step(d) | s.box.step(d);
    return !!on;
  }
  snap() { this.len.snap(); this.door.snap(); this.kneel.snap(); this.seats.forEach((s) => { s.inK.snap(); s.box.snap(); }); }
  draw() {
    const L = this.len.v, x = this.doorX;
    if (Math.abs(L - (this.lastL ?? -9)) > 0.05) { this.$body.innerHTML = A.busBody(L); this.lastL = L; }
    if (Math.abs(this.door.v - (this.lastD ?? -9)) > 0.004) { this.$door.innerHTML = A.door(A.clamp(this.door.v)); this.lastD = this.door.v; }
    this.$door.setAttribute('transform', `translate(${x} 0)`);
    this.$driver.setAttribute('transform', `translate(${x} 0)`);
    const wheels = (a, wx) => a.setAttribute('transform', `translate(${wx} ${-this.kneel.v * 0}) `);
    wheels(this.$w1, 74); wheels(this.$w2, L - 66);
    for (const w of [this.$w1, this.$w2]) w.querySelector('.wheel').setAttribute('transform', `rotate(${this.wheelAngle})`);
    const n = this.seats.length, room = (x - A.TAIL) / Math.max(1, n + (this.ghost ? 1 : 0)), k = A.clamp(room / A.WIN, 0.05, 1);
    this.seats.forEach((s, i) => {
      const sx = A.TAIL + i * room; s.x = sx + room / 2;
      s.el.setAttribute('transform', `translate(${sx} 0) scale(${k} 1)`);
      const v = s.inK.v;
      s.who.setAttribute('transform', `translate(0 ${(1 - v) * 86}) `); s.lit.setAttribute('opacity', A.clamp(v));
      const b = s.box.v; s.pc.setAttribute('transform', `translate(${s.x} ${-232 - (1 - b) * 60}) scale(${1.05 * A.clamp(b * 1.4, 0, 1.1)})`); s.pc.setAttribute('opacity', A.clamp(b * 3));
    });
    this.$ghost.setAttribute('visibility', this.ghost ? 'visible' : 'hidden');
    this.$ghost.setAttribute('transform', `translate(${A.TAIL + n * room} 0) scale(${k} 1)`);
    const sx = n > 1 ? x + 40 : Math.max((this.signW || 0) / 2 + 6, L * 0.46);
    this.$sign.setAttribute('transform', `translate(${Math.min(sx, L - (this.signW || 0) / 2 + 30)} 0)`);
  }
}
