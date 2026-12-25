// ============================================================
// The window: what is true about the workflow and the run, as a picture
//
// App owns the workflow, the engine and the sessions. This class turns them
// into the stage, the road and the side sheets, and turns taps on the picture
// into the same App calls the forms use. It keeps no second copy of the
// workflow.
// ============================================================
import { createBlock } from './blocks.js';
import { castFor } from './cast.js';
import { WORKFLOW_AGENT_TARGET } from './agent-targets.js';
import { face, sign, tint } from './scene/art.js';
import { miniBus, START_TRIPS, tripPicture } from './scene/pictures.js';
import { Stage } from './scene/stage.js';
import { runSource } from './workflow-document.js';
import { addressTo, alightBlock, askedBy, boardAccount, crewOf, flattenStops, gapsIn, groupStops, putBack, repeatMarks, stopIndexOf } from './stops.js';
import { answered, busReport, emptyTrip, isLive, laneMood, laneOf, missingLanes, reduceTrip, resumed, sessionOf, startTrip, tally, WRITING_MS } from './trip.js';
import { duration, LANG_NAMES, LANGS, language, setLanguage, signText, words } from './words.js';

const $ = id => document.getElementById(id);
const esc = (text) => { const el = document.createElement('span'); el.textContent = String(text ?? ''); return el.innerHTML.replaceAll('"', '&quot;'); };
const ANSI = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[@-Z\\-_])/g;

export class WindowView {
  constructor(app) {
    this.app = app;
    this.trip = emptyTrip();
    this.run = null;             // { blocks, id, name, foreign, source } while a trip is shown
    this.runs = 0;               // counts runs, so the stage can tell two apart
    this.settings = { look: 'auto', language: '', stillPicture: false, littleBus: true };
    this.lastLine = new Map();   // session id → last printed line
    this.accountsKnown = false;
    this.sheet = null;
    setLanguage('', navigator.language);
    this.stage = new Stage($('stage'), {
      board: id => this.board(id), alight: id => this.alight(id),
      trouble: () => this.open('agents-modal'), everyone: () => (this.stage.s.plan ? this.open('agents-modal') : this.openTerminal()),
      openSeat: id => this.openSeat(id), openDriver: () => this.openDriver(),
    });
    this.dark = matchMedia('(prefers-color-scheme: dark)');
    this.dark.addEventListener('change', () => this.look());
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => this.stage.kick());
    addEventListener('resize', () => { this.measure(); if (this.stage.s.first) this.stage.s.first = innerHeight < 740 ? 206 : 272; this.stage.hello(); this.stage.queue(); this.stage.kick(); });
    window.api.onWindowSeen?.((seen) => { this.stage.setAwake(seen); this.clock(); });
    this.initSheets(); this.initRoad(); this.initMore();
    this.applyWords(); this.look(); this.refresh();
    // Letters are measured, so draw once more when the real ones are there.
    document.fonts.ready.then(() => { this.stage.bus.signText = null; this.stage.helloKey = null; for (const a of this.stage.actors.values()) a.tagKey = null; this.refresh(); });
  }

  // ── Words and look ─────────────────────────────────────────
  useSettings(stored) {
    Object.assign(this.settings, stored);
    setLanguage(this.settings.language, navigator.language);
    $('little-bus-on').checked = this.settings.littleBus !== false;
    $('still-picture').checked = this.settings.stillPicture === true;
    this.stage.still = this.settings.stillPicture === true;
    this.applyWords(); this.look(); this.app.renderBlocks();
  }
  save(patch) { Object.assign(this.settings, patch); window.api.updateSettings?.(patch).catch(() => {}); }
  look() {
    const { look } = this.settings;
    this.night = look === 'night' || (look !== 'day' && this.dark.matches);
    document.documentElement.dataset.theme = this.night ? 'night' : 'light';
    this.stage.set({ night: this.night }); this.report();
  }
  applyWords() {
    const w = words(), at = path => path.split('.').reduce((node, key) => node?.[key], w);
    document.documentElement.lang = language();
    for (const el of document.querySelectorAll('[data-w]')) el.textContent = at(el.dataset.w);
    for (const el of document.querySelectorAll('[data-w-label]')) { el.setAttribute('aria-label', at(el.dataset.wLabel)); el.title = at(el.dataset.wLabel); }
    for (const el of document.querySelectorAll('[data-w-ph]')) el.placeholder = at(el.dataset.wPh);
    const options = (id, list, value) => { const el = $(id), now = value ?? el.value; el.innerHTML = list.map(([v, text]) => `<option value="${esc(v)}">${esc(text)}</option>`).join(''); el.value = now; };
    options('look-select', Object.entries(w.more_.looks), this.settings.look);
    options('language-select', [['', w.more_.languageAuto], ...LANGS.map(lang => [lang, LANG_NAMES[lang]])], this.settings.language);
    options('theme-selector', Object.entries(w.more_.terminals), $('theme-selector').value || 'ps');
    $('start-cards').innerHTML = START_TRIPS.map(id => `<button type="button" data-start="${id}">${tripPicture(id)}<b>${esc(w.starts[id])}</b></button>`).join('');
    this.app.renderPalette?.(); this.app.sessions?.renderTabs(); this.app.runs?.applyWords(); this.app.agents?.applyWords(); this.app.sessionPromptSchedules?.render(); if (this.app._scheduledJobs) this.app._renderScheduleList();
  }

  // ── Who is who ─────────────────────────────────────────────
  accounts() { return this.app.agents?.allProfiles() || []; }
  who(profileId) {
    const w = words(), list = this.accounts(), index = list.findIndex(p => p.id === profileId), p = list[index];
    if (!profileId) return { kind: null, tint: 0, name: '', make: w.seat.pick };
    if (!p) return { kind: null, tint: 0, name: profileId, make: this.accountsKnown ? w.seat.unknown : '' };
    return { kind: p.agent, tint: index, name: p.displayName, make: castFor(p.agent).name, trouble: p.status === 'error', assurance: p.assurance, assuranceLabel: p.assuranceLabel };
  }
  faceOf(meta, size) { const i = this.accounts().findIndex(p => p.id === meta.profileId); return face(meta.agent, tint(Math.max(0, i)), size); }
  tintOf(profileId) { return Math.max(0, this.accounts().findIndex(p => p.id === profileId)); }

  // ── What is shown: the run while there is one, else the plan ──
  get blocks() { return this.run?.blocks || this.app.workflow.blocks; }
  get planning() { return !this.run; }
  /** The run on show belongs to a workflow other than the open one. */
  get foreign() { return !!this.run && (this.run.foreign || this.run.id !== this.app.workflow.id); }
  /** Structure or accounts changed. */
  refresh() { this.road(); this.scene(); this.filterBlocks(); }
  accountsLoaded() { this.accountsKnown = true; this.app.renderBlocks(); }

  scene() {
    const w = words(), { trip } = this, blocks = this.blocks, crew = crewOf(blocks), now = isLive(trip), at = Date.now();
    const seats = crew.map((block, i) => {
      const id = block.params.profileId, p = this.who(id), lane = trip.lanes[i], state = this.planning ? 'aboard' : lane?.state || 'aboard';
      const sub = this.planning ? (p.trouble ? w.seat.trouble : p.make) : this.isWriter(lane) && state === 'back' ? w.seat.wrote : lane && resumed(lane, at) ? w.seat.again : this.partly(lane) || w.seat[state];
      return { id: block.id, profileId: id, kind: p.kind, tint: p.tint, name: p.name, sub, state, parcel: lane?.parcel === true, late: state === 'late', quiet: state === 'quiet' && !(lane && resumed(lane, at)), label: `${p.name || w.seat.pick}, ${sub}. ${this.planning ? w.alightHint : w.openTerminalOf(p.name)}` };
    });
    const aboard = new Set(crew.map(block => block.params.profileId));
    const queue = this.planning ? this.accounts().filter(p => !aboard.has(p.id)).map((p) => { const a = this.who(p.id); return { id: p.id, kind: a.kind, tint: a.tint, name: a.name, make: a.trouble ? w.seat.trouble : a.make, trouble: a.trouble, label: `${a.name}, ${a.make}. ${a.trouble ? w.seat.trouble : w.boardHint}` }; }) : [];
    const empty = !blocks.length, counts = tally(trip, at), { ready, late, total, open } = counts, stops = groupStops(blocks), index = stopIndexOf(stops, trip.blockId);
    const everyone = this.accounts().length > 0, alone = this.accountsKnown && !everyone;
    const first = empty && this.planning && alone;
    $('first-steps').classList.toggle('hidden', !first);
    $('btn-more-sample').classList.toggle('hidden', !!this.app.agents?.sample);
    this.stage.set({
      plan: this.planning, run: this.runs, doc: this.app.opened, seats, queue, night: this.night, words: { ...w, more: w.more },
      // How far down the two buttons reach (see .first-steps). No cloud goes behind them.
      first: first ? (innerHeight < 740 ? 206 : 272) : 0,
      hello: empty && this.planning ? (everyone || !this.accountsKnown ? { big: everyone ? w.whos : '', small: everyone ? w.whosHow : w.looking } : { big: w.nobody, small: w.nobodyHow }) : null,
      writer: this.writerShown()?.key || null,
      sign: this.signNow(crew, counts),
      stop: this.planning || index < 0 || trip.phase === 'done' ? null : { index, type: trip.kind || stops[index].blocks[0].type, title: this.nowTitle(stops[index]), step: w.step(index + 1, stops.length), line: now ? this.boardLine() : '' },
      sky: this.planning ? 0 : trip.phase === 'done' && !open && !late ? 1 : total ? ready / total : .3,
      moodOf: (id, at) => this.mood(id, at),
    });
    const doing = this.planning || index < 0 || !now ? '' : this.nowTitle(stops[index]);
    this.tell([doing, this.stage.s.sign.text].filter(Boolean).join('. '));
    this.report();
  }
  /** What a screen reader hears: the stop and the sign, when they change. */
  tell(text) { const el = $('status-text'); if (el.textContent !== text) el.textContent = text; }
  /** Agents are opened one by one, and some take their time. Name the one. */
  nowTitle(stop) {
    const lane = this.trip.kind === 'agentStart' && this.trip.lanes.find(item => item.key === this.trip.blockId);
    return lane && isLive(this.trip) ? words().stop.opening(this.who(lane.profileId).name || lane.profileId) : this.stopTitle(stop);
  }
  /** The last thing printed by whatever this step is about, and nothing older. */
  boardLine() {
    const { trip } = this;
    if (trip.kind === 'agentSend') return '';
    const id = trip.kind === 'agentStart' ? trip.lanes.find(lane => lane.key === trip.blockId)?.sessions.at(-1)?.sessionId : this.app.engine.currentProcessId;
    return this.lastLine.get(id) || '';
  }
  signNow(crew, counts) {
    const w = words(), { trip } = this;
    const open = crew.filter(b => !b.params.profileId).length;
    if (this.planning && open) return { text: w.signs.fill(open) };
    if (this.planning) return { text: crew.some(b => b.params.profileId) ? w.signs.aboard(crew.filter(b => b.params.profileId).length) : this.app.workflow.blocks.length && !this.asksTeam() ? w.signs.ready : w.signs.empty };
    const { ready, late, total, quiet } = counts, writer = this.writerShown();
    if (writer?.state === 'out' && isLive(trip)) return { text: w.signs.next(this.who(writer.profileId).name) };
    return { text: signText(language(), { phase: trip.phase, ...counts }), hot: ['missing', 'failed'].includes(trip.phase) || (trip.phase === 'done' && !counts.open) || (trip.phase === 'waiting' && (late > 0 || ready >= total)) };
  }
  /** The open document is no longer the one that ran. */
  get stale() { return !!this.run && !this.foreign && this.run.source !== this.source(); }
  /** Taken from the plan itself: the document may have moved on by the time a run starts. */
  source(document = this.app.workflow) { return runSource(this.app._normalizeWorkflow(document)); }
  /** An edit after a run: show the plan it belongs to, not the run it was not in. */
  edited() { if (this.run && !isLive(this.trip) && this.stale) this.backToPlan(); }
  asksTeam() { return this.app.workflow.blocks.some(b => b.type === 'agentSend' && b.params.profileId === WORKFLOW_AGENT_TARGET); }
  isWriter(lane) { return !!lane && this.trip.writer === lane.key; }
  /** The one with the answers gets the hill alone, once nobody else is out. */
  /** A seat whose repeat opened several sessions, while some are still out. */
  partly(lane) { if (lane?.state !== 'out') return ''; const { back, total } = answered(lane); return total > 1 && !this.isWriter(lane) ? words().signs.back(back, total) : ''; }
  writerShown() { const { trip } = this, lane = trip.lanes.find(item => this.isWriter(item)); return lane && !trip.lanes.some(item => item !== lane && item.state === 'out') ? lane : null; }
  mood(id, at) {
    const w = words().desk, lane = this.trip.lanes.find(item => item.key === id); if (!lane) return { text: '' };
    const { mood, seconds } = laneMood(lane, at, isLive(this.trip));
    if (mood === 'asked') return { text: w.asked };
    if (mood === 'writing') return { text: w.writing, writing: true };
    if (mood === 'quiet') return { text: seconds < 120 ? w.quiet(seconds) : w.quietLong(Math.floor(seconds / 60)) };
    if (mood === 'hushed' || mood === 'again') return { text: w[mood], hushed: mood === 'hushed', writing: mood === 'again' };
    if (mood === 'back') return { text: this.isWriter(lane) ? words().seat.wrote : words().seat.back };
    return { text: w[mood] || words().seat[mood] || '' };
  }

  // ── A run ──────────────────────────────────────────────────
  startRun(plan, { foreign = false, runId = null } = {}) {
    this.toast(); this.lastLine.clear(); this.endNote = false; clearTimeout(this.stirTimer);
    this.runs += 1; this.run = { blocks: plan.blocks, id: plan.id, name: plan.name, foreign, runId, source: foreign ? null : this.source(plan) };
    this.trip = startTrip(plan.blocks);
    if (this.sheet === 'editor-panel' || this.sheet === 'palette-panel') this.close();
    this.clock(); this.refresh();
    if (foreign) this.toast(words().scheduledRun(this.app.workflow.name), null, null, 9000);
  }
  event(event) {
    if (!this.run) return;
    const before = this.trip; this.trip = reduceTrip(before, { at: Date.now(), ...event });
    if (this.trip === before) return;
    if (event.type === 'output') {
      const lane = laneOf(before, event.sessionId), heard = sessionOf(before, event.sessionId);
      if (heard?.state === 'out' && Date.now() - heard.seen >= WRITING_MS) this.stage.kick(); // also the first line after a question
      if (heard?.state === 'quiet') this.stirs(lane);
      return;
    }
    if (['block-start', 'block-end', 'complete'].includes(event.type) || event.type === 'join') this.road();
    this.scene();
    if (event.type === 'complete') this.finished();
  }
  /** Somebody we stopped waiting for is printing again. Say so while it lasts. */
  stirs(before) {
    const settle = () => { this.scene(); if (this.endNote) this.sayEnd(); };
    if (!resumed(before, Date.now())) settle();
    clearTimeout(this.stirTimer); this.stirTimer = setTimeout(settle, WRITING_MS + 60);
  }
  output(sessionId, data) {
    // A bare prompt or a drawn rule is not something anybody said.
    const lines = String(data).replace(ANSI, '').split(/[\r\n]+/).map(line => line.replace(/[\x00-\x1f\x7f]/g, '').trim()).filter(line => /[\p{L}\p{N}]/u.test(line));
    if (lines.length) this.lastLine.set(sessionId, lines[lines.length - 1].slice(0, 200));
    this.event({ type: 'output', sessionId });
  }
  /** Seconds are only counted while somebody can see them. */
  clock() {
    clearInterval(this.seconds); this.seconds = 0;
    if (this.run && isLive(this.trip) && this.stage.awake) this.seconds = setInterval(() => {
      if (this.trip.lanes.length) this.stage.tick();
      if (!this.trip.lanes.some(lane => lane.state !== 'aboard')) this.scene();
    }, 1000);
  }
  finished() { this.clock(); this.sayEnd(); }
  /**
   * The last word on a run. It says what the engine reported and no more: an
   * answer, a silence, somebody missing, or only that the steps are through.
   */
  sayEnd() {
    const w = words(), t = w.toast, { trip } = this, name = lane => this.who(lane.profileId).name || lane.profileId;
    const those = state => trip.lanes.filter(lane => lane.state === state), names = lanes => lanes.map(name).join(', ');
    const late = those('late'), quiet = those('quiet'), out = those('out'), writer = this.writerShown();
    const { runId } = this.run, { answers } = trip;
    const look = lane => [w.openTerminalOf(name(lane)), () => this.openSession(lane.sessionId)], read = answers ? [t.read, () => this.app.runs.read(runId, answers)] : null;
    this.endNote = trip.phase === 'done' && quiet.length > 0;
    if (trip.phase === 'done') {
      if (late.length) this.toast(t.goneOn(names(late)), ...(read || look(late[0])));
      else if (quiet.length) {
        const up = quiet.filter(lane => resumed(lane, Date.now()));
        this.toast(up.length ? t.again(names(up)) : quiet.length === 1 ? t.quiet(names(quiet)) : t.quietAll(names(quiet)), ...look(up[0] || quiet[0]));
      } else if (out.length) this.toast(t.unread(names(out)), ...look(out[0]));
      else if (writer?.state === 'back') this.toast(t.done(name(writer)), ...(writer.parcel && read ? read : look(writer)));
      else this.toast(t.doneAll, ...(read || [t.openLog, () => this.openTerminal('log')]));
    } else if (trip.phase === 'missing') {
      const join = this.blocks.find(block => block.id === trip.failedAt);
      // Only who this wait counted on. An earlier one may have gone on without somebody.
      const gone = missingLanes(trip);
      const text = gone.every(lane => lane.reason === 'timeout') ? t.missing(names(gone), duration(join?.params.timeoutMs)) : gone.some(lane => lane.reason === 'result-partial') ? t.missingPart(names(gone)) : t.missingGone(names(gone));
      this.toast(trip.carries ? `${text} ${t.kept}` : text, ...look(gone[0]));
    } else if (trip.phase === 'failed') {
      const stops = groupStops(this.blocks), stop = stops[stopIndexOf(stops, trip.failedAt)];
      const start = trip.lanes.find(lane => lane.key === trip.failedAt), account = start && this.accounts().find(p => p.id === start.profileId);
      const why = account?.programFound === false ? ` ${w.people.notFoundHow(account.command.trim().split(/\s+/)[0])}` : '';
      this.toast(t.failed(stop ? this.stopTitle(stop) : this.run.name) + why, t.openLog, () => this.openTerminal('log'));
    }
  }
  /** Put the last run away and show the plan again. */
  backToPlan() { if (this.run && isLive(this.trip)) return; this.run = null; this.endNote = false; clearTimeout(this.stirTimer); this.trip = emptyTrip(); this.toast(); this.clock(); this.refresh(); }
  report() {
    if (!window.api.reportRunProgress) return;
    const report = this.run ? busReport(this.trip, { lang: language(), night: !!this.night, kindOf: id => this.who(id).kind || 'shell', tintOf: id => this.who(id).tint, now: Date.now() }) : null;
    const key = JSON.stringify(report); if (key === (this.reported ?? 'null')) return; this.reported = key;
    window.api.reportRunProgress(report).catch(() => {});
  }

  // ── Getting on and off ─────────────────────────────────────
  isAboard(profileId) { return crewOf(this.app.workflow?.blocks || []).some(b => b.params.profileId === profileId); }
  /** Asked from a sheet, where the bus may be out or just back. */
  getOn(profileId) {
    if (isLive(this.trip)) { this.toast(words().toast.alreadyOut, null, null, 5000); return; }
    if (!this.planning) this.backToPlan();
    this.close(); this.board(profileId);
  }
  board(profileId) {
    if (!this.planning) return null;
    if (!this.app.workflow.blocks.length) this.app.replaceBlocks(this.blankPlan(), { quiet: true, fresh: true });
    const { blocks, seat } = boardAccount(this.app.workflow.blocks, profileId, (type) => {
      const block = createBlock(type);
      // As long to settle as the others; agents take a while to wake up.
      block.params.settleMs = crewOf(this.app.workflow.blocks)[0]?.params.settleMs ?? 8000;
      return block;
    }, this.app.unaddressed);
    this.app.replaceBlocks(blocks); return seat;
  }
  alight(blockId) {
    if (!this.planning) return;
    const w = words(), before = this.app.workflow.blocks, block = before.find(b => b.id === blockId); if (!block) return;
    const next = alightBlock(before, blockId), name = this.who(block.params.profileId).name;
    this.app.replaceBlocks(next);
    const lost = gapsIn(next).find(gap => gap.kind === 'address' && gap.block.params.profileId === block.params.profileId);
    this.toast([w.toast.left(name || w.blocks.agentStart[0]), lost && this.addressGone(lost)].filter(Boolean).join(' '), w.toast.undo, this.undoing(before, [blockId]), lost ? 12000 : 7000);
  }
  /** Take back one removal, and leave everything done since. Only in the document it was made in. */
  undoing(before, gone) { const { opened } = this.app; return () => { if (this.app.opened === opened) this.undo(before, gone); }; }
  undo(before, gone) { if (!this.planning) this.backToPlan(); this.app.replaceBlocks(putBack(this.app.workflow.blocks, before, gone)); }

  // ── What a run would trip over ─────────────────────────────
  addressGone({ block }) { const t = words().toast, name = this.who(block.params.profileId).name; return block.params.handoffFrom ? t.readerGone(name) : t.nobodyThere(name); }
  /**
   * Asked before every run started by hand, Again included, of the document
   * that would run. True when something has to be answered first.
   */
  askFirst() {
    if (this.stale) { this.backToPlan(); return true; } // it is not the trip on show; look at it first
    const [gap] = gapsIn(this.app.workflow.blocks); if (!gap) return false;
    if (!this.planning) this.backToPlan();
    this.gapShown = gap.kind;
    const show = (el) => { el?.focus(); el?.closest('.stop').scrollIntoView({ block: 'nearest', inline: 'center' }); };
    const control = name => $('route').querySelector(`[data-road-${name}="${CSS.escape(gap.block.id)}"]`);
    if (gap.kind === 'seats' && this.accountsKnown && !this.accounts().length) this.toast(words().toast.nobodyToBoard, words().addFirst, () => this.app.agents.add());
    else if (gap.kind === 'seats') { this.toast(words().toast.fill(gap.count), null, null, 7000); this.stage.point(); }
    else if (gap.kind === 'address') {
      this.toast(this.addressGone(gap), null, null, 9000);
      const pick = control('who'); if (pick) show(pick); else this.openStop(stopIndexOf(groupStops(this.app.workflow.blocks), gap.block.id));
    } else {
      const stop = groupStops(this.app.workflow.blocks).find(item => item.send?.id === gap.block.id);
      this.toast(this.asked(stop) === 1 ? words().stop.oneHint : words().stop.askHint, null, null, 5000); show(control('text'));
    }
    return true;
  }
  /** Ask everyone, wait for everyone, hand it on. The road's own shape. */
  blankPlan() {
    const make = (type, params) => { const block = createBlock(type); Object.assign(block.params, params); return block; };
    const join = make('agentJoin', { idleMs: 0, resultName: 'answers' });
    // The write-up is asked for as an explicit result too. Silence alone could
    // never tell a finished answer from a pause.
    return [make('directory', { path: this.app._defaultDirectory || '.' }), make('agentSend', { profileId: WORKFLOW_AGENT_TARGET, text: '', expectResult: true }), join,
      make('agentSend', { profileId: '', text: '', expectResult: true, handoffFrom: join.id }), make('agentJoin', { idleMs: 0, timeoutMs: 600000, resultName: 'write-up' })];
  }

  // ── The road ───────────────────────────────────────────────
  stopTitle(stop, plain = true) {
    const w = words(), s = w.stop;
    if (stop.kind === 'start') return s.start;
    if (stop.kind === 'ask') return stop.send ? s.ask(this.asked(stop)) : s.open(crewOf(stop.blocks).length);
    if (stop.kind === 'join') return s.join;
    if (stop.kind === 'hand') return plain ? s.handTitle : s.hand;
    if (stop.kind === 'loop') return s.repeat(stop.blocks[0].params.count);
    return w.blocks[stop.kind][0];
  }
  /** How many a question goes to. `all` is the list the stop was taken from. */
  asked(stop, all = this.blocks.includes(stop.send) ? this.blocks : this.app.workflow.blocks) { return stop.send.params.profileId === WORKFLOW_AGENT_TARGET ? askedBy(all, stop.send) : 1; }
  target(id) { const s = words().stop; return id === WORKFLOW_AGENT_TARGET ? s.everyone : id ? this.who(id).name : s.current; }
  stopBody(stop, live) {
    const w = words(), s = w.stop, [block] = stop.blocks, p = block.params, line = text => `<p>${esc(text)}</p>`;
    const time = value => { const [day, clock = ''] = String(value || '').split('T'); return { day, clock }; };
    const area = (target, hint, label) => (live ? line(target.params.text) : `<textarea data-road-text="${esc(target.id)}" placeholder="${esc(hint)}" aria-label="${esc(label)}" spellcheck="false">${esc(target.params.text)}</textarea>`);
    switch (stop.kind) {
      case 'start': {
        const at = stop.blocks.find(b => b.type === 'schedule'), dir = stop.blocks.find(b => b.type === 'directory'), t = time(at?.params.datetime);
        const folder = String(dir?.params.path || '').split(/[\\/]/).filter(Boolean).pop();
        return line(at ? (at.params.mode === 'cron' ? s.daily(t.clock) : s.once(`${t.day} ${t.clock}`)) : s.onGo) + line(folder && folder !== '.' ? s.inFolder(folder) : s.noFolder);
      }
      case 'ask': return stop.send ? area(stop.send, this.asked(stop) === 1 ? s.oneHint : s.askHint, this.stopTitle(stop)) : line(crewOf(stop.blocks).map(b => this.who(b.params.profileId).name || w.seat.pick).join(', '));
      case 'join': return live && this.trip.blockId === block.id ? line(signText(language(), { phase: 'waiting', ...tally(this.trip) })) : line(`${s.upTo(duration(p.timeoutMs))} ${p.onIncomplete === 'stop' ? s.stay : s.goOn}`);
      case 'hand': return area(stop.send, s.handHint, s.handTitle) + `<p class="untrusted">${WARN}${esc(s.untrusted)}</p>`;
      case 'schedule': { const t = time(p.datetime); return line(p.mode === 'cron' ? s.daily(t.clock) : s.once(`${t.day} ${t.clock}`)); }
      case 'directory': return line(p.path);
      case 'agentSend': return line(s.toWhom(this.target(p.profileId))) + line(p.text);
      case 'agentWait': return line(p.idleMs ? s.until(duration(p.idleMs)) : s.untilText);
      case 'command': return `<p><code>${esc(p.command)}</code></p>`;
      case 'input': return line(p.text);
      case 'log': return line(p.message);
      case 'keypress': return line({ enter: 'Enter', 'ctrl+c': 'Ctrl + C', 'ctrl+d': 'Ctrl + D', escape: 'Escape', tab: 'Tab' }[p.key] || p.key);
      case 'wait': return line(`${p.duration} ${w.units[p.unit] || p.unit}`);
      case 'sleep': return line(s.later(`${p.delay} ${w.units[p.unit] || p.unit}`));
      default: return '';
    }
  }
  road() {
    const w = words(), { blocks } = this, live = !this.planning, going = live && isLive(this.trip), empty = !blocks.length;
    document.body.classList.toggle('run', live); document.body.classList.toggle('foreign', this.foreign);
    $('starts').classList.toggle('hidden', !empty); $('road').classList.toggle('hidden', empty);
    const name = $('workflow-name'); name.readOnly = this.foreign; if (document.activeElement !== name) name.value = this.foreign ? this.run.name : this.app.workflow.name;
    this.saved(); this.hostSay();
    this.measure(); if (empty) return;
    const stops = groupStops(blocks), marks = repeatMarks(stops), here = stopIndexOf(stops, this.trip.blockId), problems = new Set(this.app.unmatchedLoops || []), gaps = live ? [] : gapsIn(blocks), lost = gaps.find(gap => gap.kind === 'address')?.block;
    const reached = new Set(this.trip.reached), over = live && !going, bad = this.trip.failedAt;
    const html = stops.map((stop, i) => {
      const done = live && stop.blocks.every(b => reached.has(b.id)) && i !== here, now = going && i === here, failed = over && bad && stop.blocks.some(b => b.id === bad);
      const title = this.stopTitle(stop), kind = stop.kind, icon = kind === 'start' ? (stop.blocks.some(b => b.type === 'schedule') ? 'schedule' : 'directory') : kind === 'ask' ? 'agentSend' : kind === 'join' ? 'agentJoin' : kind;
      const pick = kind === 'hand' ? `<select data-road-who="${esc(stop.send.id)}" aria-label="${esc(w.stop.hand)}" ${live ? 'disabled' : ''}>${this.handOptions(stop.send)}</select>` : '';
      return `<div class="stop ${kind} ${done || (over && this.trip.phase === 'done' && i === here) ? 'past' : ''} ${now ? 'now' : ''} ${failed || stop.blocks.includes(lost) ? 'broke' : ''} ${marks[i] ? `rep-${marks[i]}` : ''}" data-stop="${i}" ${now ? 'aria-current="step"' : ''}>`
        + `<button class="disc" type="button" data-open-stop="${i}" aria-label="${esc(w.stop.settings(title))}">${kind === 'hand' ? GIFT : sign(icon, 25)}</button>`
        + `<h3>${kind === 'hand' ? `<span data-open-stop="${i}">${esc(w.stop.hand)}</span> ${pick}` : `<span data-open-stop="${i}">${esc(title)}</span>`}</h3>${this.stopBody(stop, live)}`
        + `${problems.has(stop.first) ? `<p class="untrusted">${WARN}</p>` : ''}<button class="plus" type="button" data-plus="${stop.first + stop.blocks.length}" aria-label="${esc(w.stop.add)}">+</button></div>`;
    }).join('');
    if (html !== this.roadHtml) { // typing in a stop must not lose its place
      this.roadHtml = html; const route = $('route'), left = route.scrollLeft, active = document.activeElement?.dataset?.roadText, spot = active && [document.activeElement.selectionStart, document.activeElement.selectionEnd];
      route.innerHTML = html; route.scrollLeft = left;
      if (active) { const el = route.querySelector(`[data-road-text="${CSS.escape(active)}"]`); el?.focus({ preventScroll: true }); el?.setSelectionRange(...spot); }
      if (going && here !== this.shownStop) { this.shownStop = here; const el = route.querySelector('.now'); if (el) route.scrollTo({ left: Math.max(0, el.offsetLeft - route.clientWidth / 2 + el.offsetWidth / 2), behavior: this.stage.calm ? 'auto' : 'smooth' }); }
    }
    // The same markup can stand for another text: what was typed is not in it.
    for (const el of $('route').querySelectorAll('[data-road-text]')) { const text = String(blocks.find(b => b.id === el.dataset.roadText)?.params.text ?? '').replace(/\r\n?/g, '\n'); if (el.value !== text) el.value = text; }
    for (const el of $('route').querySelectorAll('[data-road-who]')) el.value = blocks.find(b => b.id === el.dataset.roadWho)?.params.profileId ?? '';
    const go = $('btn-run'); go.textContent = live ? w.again : w.go; go.classList.toggle('long', wide(go.textContent) > 4);
    // It stays pressable: pressing it shows what is missing.
    const [gap] = gaps.filter(item => item.kind !== 'question'); if (this.gapShown && gaps[0]?.kind !== this.gapShown) { this.gapShown = null; this.toast(); }
    go.classList.toggle('wait', !!gap); go.setAttribute('aria-label', gap ? `${go.textContent}. ${gap.kind === 'seats' ? words().signs.fill(gap.count) : this.addressGone(gap)}` : go.textContent);
    $('btn-stop').classList.toggle('long', wide(w.halt) > 4);
    $('btn-plan').classList.toggle('hidden', !over);
    // “Again” would start the open workflow, not the one on show: another one,
    // or this one as it was edited while it ran. The plan comes first.
    go.classList.toggle('elsewhere', over && (this.foreign || this.stale));
  }
  handOptions(send) {
    const w = words(), id = send.params.profileId, crew = [...new Set(crewOf(this.blocks).map(b => b.params.profileId).filter(Boolean))], list = [['', w.stop.current], ...crew.map(p => [p, this.who(p).name])];
    if (id === WORKFLOW_AGENT_TARGET) list.push([id, w.stop.everyone]); else if (id && !crew.includes(id)) list.push([id, w.stop.notAboard(this.who(id).name)]);
    return list.map(([v, text]) => `<option value="${esc(v)}" ${v === id ? 'selected' : ''}>${esc(text)}</option>`).join('');
  }
  saved() { const stored = !!this.app._workflowSourceFile; $('btn-save').classList.toggle('hidden', this.foreign || !this.app.workflow.blocks.length || (stored && !this.app._dirty)); }
  initRoad() {
    const route = $('route');
    // Where more road follows, it fades out. No word is cut in half at the edge.
    const edges = () => { const left = Math.ceil(route.scrollLeft), more = route.scrollWidth - route.clientWidth; route.classList.toggle('more-left', left > 2); route.classList.toggle('more-right', left < more - 2); };
    route.addEventListener('scroll', edges, { passive: true });
    new ResizeObserver(edges).observe(route); new MutationObserver(edges).observe(route, { childList: true });
    route.addEventListener('click', (e) => {
      const plus = e.target.closest('[data-plus]'), open = e.target.closest('[data-open-stop]');
      if (plus) return this.openPalette(Number(plus.dataset.plus)); if (open) this.openStop(Number(open.dataset.openStop)); return undefined;
    });
    route.addEventListener('input', (e) => { const id = e.target.dataset.roadText; if (id) this.app.setParam(id, 'text', singleLine(e.target)); });
    route.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset.roadText && !e.isComposing) e.preventDefault(); });
    route.addEventListener('change', (e) => { const id = e.target.dataset.roadWho; if (id) { this.app.unaddressed.delete(id); this.app.replaceBlocks(addressTo(this.app.workflow.blocks, id, e.target.value)); $('route').querySelector(`[data-road-who="${CSS.escape(id)}"]`)?.focus(); } });
    route.addEventListener('wheel', (e) => { if (!e.deltaX && !e.shiftKey && !e.target.closest('textarea:focus')) { route.scrollLeft += e.deltaY; } }, { passive: true });
    // A stop can be dragged from “Add a stop” straight onto the road.
    const over = e => e.dataTransfer.types.includes('application/x-block-type') && this.planning;
    route.addEventListener('dragover', (e) => { if (!over(e)) return; e.preventDefault(); route.querySelectorAll('.drop').forEach(el => el.classList.remove('drop')); e.target.closest('.stop')?.classList.add('drop'); });
    route.addEventListener('dragleave', () => route.querySelectorAll('.drop').forEach(el => el.classList.remove('drop')));
    route.addEventListener('drop', (e) => { if (!over(e)) return; e.preventDefault(); const plus = e.target.closest('.stop')?.querySelector('.plus'); this.addStop(e.dataTransfer.getData('application/x-block-type'), plus ? Number(plus.dataset.plus) : -1); });
    $('start-cards').addEventListener('click', (e) => { const card = e.target.closest('[data-start]'); if (card) this.app.applyTemplateById(card.dataset.start); });
    $('btn-blank').addEventListener('click', () => this.app.replaceBlocks(this.blankPlan(), { fresh: true }));
    $('btn-single').addEventListener('click', () => this.openPalette(0));
    $('btn-plan').addEventListener('click', () => this.backToPlan());
  }

  // ── Sheets: everything else, one step away ─────────────────
  isOpen(el) { return !el.classList.contains(el.id === 'terminal-panel' ? 'away' : 'hidden'); }
  hide(el) { el.classList.add(el.id === 'terminal-panel' ? 'away' : 'hidden'); }
  /** Any code may still open a sheet by removing `hidden`; this notices. */
  initSheets() {
    this.sheets = [...document.querySelectorAll('.sheet')];
    const watch = new MutationObserver((changes) => {
      const opened = changes.map(change => change.target).filter(el => el.id !== this.sheet && this.isOpen(el)).pop();
      if (opened) {
        this.under = opened.id === 'agent-edit-modal' && this.sheet === 'agents-modal' ? 'agents-modal' : null;
        if (!this.sheet) this.opener = document.activeElement;
        this.sheet = opened.id;
        for (const el of this.sheets) if (el !== opened && el.id !== this.under && this.isOpen(el)) this.hide(el);
        if (!opened.contains(document.activeElement)) opened.querySelector('h2')?.focus({ preventScroll: true });
      } else if (this.sheet && !this.isOpen($(this.sheet))) {
        this.sheet = this.under && this.isOpen($(this.under)) ? this.under : null; this.under = null;
        if (!this.sheet && this.opener?.isConnected) this.opener.focus?.({ preventScroll: true });
      } else return;
      this.sheetChanged();
    });
    for (const el of this.sheets) watch.observe(el, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('click', (e) => { if (e.target.closest('[data-close-sheet],#btn-close-terminals')) this.close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.sheet === 'terminal-panel' && !e.target.closest?.('.xterm')) this.close(); });
    // A second press on the same button puts its sheet away again.
    $('nav').addEventListener('click', (e) => { const id = e.target.closest('[data-sheet]')?.dataset.sheet; if (!id) return; if (this.sheet === id) { e.stopPropagation(); this.close(); } else if (id === 'terminal-panel') this.openTerminal(); else if (id === 'more-modal') this.open(id); }, true);
  }
  sheetChanged() {
    document.body.classList.toggle('sheet-open', !!this.sheet);
    for (const button of $('nav').querySelectorAll('[data-sheet]')) button.setAttribute('aria-expanded', String(button.dataset.sheet === this.sheet));
    this.measure(); this.stage.set({}); this.hostSay();
    if (this.sheet === 'terminal-panel') requestAnimationFrame(() => this.app.fitAddon?.fit());
    if (this.sheet !== 'editor-panel') this.stopAnchor = null;
  }
  open(id) { const el = $(id); el.classList.remove('hidden', 'away'); }
  close() { for (const el of this.sheets) if (this.isOpen(el)) this.hide(el); }
  measure() {
    const wide = innerWidth, own = this.sheet === 'terminal-panel' ? this.terminalWidth || 560 : 520;
    const sheet = this.sheet ? Math.round(Math.min(own, Math.max(440, wide * .46), wide - 380)) : 0;
    document.documentElement.style.setProperty('--sheet', `${sheet || Math.min(520, Math.max(440, wide * .46))}px`);
    const band = !this.blocks.length ? 262 : this.planning ? 270 : 226;
    document.documentElement.style.setProperty('--band', `${band}px`); $('band').style.right = `${sheet}px`;
    this.stage.s.sheet = sheet; this.stage.s.band = band; this.stage.size();
  }
  /** The message box lives under the road during a run, else with the terminals. */
  hostSay() { const box = $('quick-send'), host = !this.planning && this.sheet !== 'terminal-panel' ? $('say-host') : $('term-say-host'); if (box.parentNode !== host) host.append(box); }

  openTerminal(what) {
    if (what === 'log') $('tab-log').click(); else { $('tab-term').click(); if (what) this.app.sessions.activate(what); }
    this.open('terminal-panel');
  }
  openSeat(id) { this.openSession(this.trip.lanes.find(item => item.key === id)?.sessionId); }
  openSession(id) { this.openTerminal(id && this.app.sessions.has(id) ? id : 'log'); }
  openDriver() { const shell = this.app.sessions?.list?.().find(meta => meta.agent === 'shell' && meta.status !== 'exited'); this.openTerminal(shell?.id); }

  openStop(index) {
    if (this.foreign) return;
    if (!this.planning) { if (isLive(this.trip)) return; if (this.stale) this.backToPlan(); }
    const stop = groupStops(this.app.workflow.blocks)[index]; if (!stop) return;
    this.stopAnchor = stop.blocks[0].id; this.open('editor-panel'); this.filterBlocks(); $('editor-canvas').scrollTop = 0;
  }
  openSteps() { this.stopAnchor = null; this.open('editor-panel'); this.filterBlocks(); }
  openPalette(index) { this.insertAt = index; this.open('palette-panel'); }
  addStop(type, index = this.insertAt ?? -1) {
    if (this.run) { if (isLive(this.trip) || this.foreign) return; this.backToPlan(); }
    const block = this.app.addBlock(type, index); if (!block) return;
    this.openStop(stopIndexOf(groupStops(this.app.workflow.blocks), block.id));
  }
  /** When this trip leaves: its own stop at the front, made if there is none. */
  setTime() {
    if (isLive(this.trip)) { this.toast(words().toast.alreadyOut, null, null, 5000); return; }
    if (this.run) this.backToPlan();
    const at = this.app.workflow.blocks.find(b => b.type === 'schedule');
    if (at) this.openStop(stopIndexOf(groupStops(this.app.workflow.blocks), at.id));
    else this.addStop('schedule', 0);
  }
  get stop() { return groupStops(this.app.workflow.blocks).find(stop => stop.blocks.some(b => b.id === this.stopAnchor)); }
  /** One stop shows its own blocks; “every step” shows them all. */
  filterBlocks() {
    if (this.sheet !== 'editor-panel' && !this.isOpen($('editor-panel'))) return;
    const { stop } = this, w = words(), panel = $('editor-panel'), one = !!stop;
    if (this.stopAnchor && !stop) return this.close();
    panel.classList.toggle('one-stop', one); $('stop-heading').textContent = one ? this.stopTitle(stop) : w.sheet.steps;
    const mine = new Set(stop?.blocks.map(b => b.id));
    for (const el of document.querySelectorAll('#block-list .workflow-block')) {
      el.classList.toggle('elsewhere', one && !mine.has(el.dataset.blockId));
      el.classList.toggle('lead', one && el.dataset.blockId === stop.blocks[0].id);
      el.classList.toggle('solo', one && stop.blocks.length === 1);
      const block = this.app.workflow.blocks.find(b => b.id === el.dataset.blockId), icon = el.querySelector('.block-header .sign');
      if (block?.type === 'agentStart' && icon) { const p = this.who(block.params.profileId); if (p.kind) icon.outerHTML = face(p.kind, tint(p.tint), 44); }
    }
    $('stop-acts').classList.toggle('hidden', !one);
    return undefined;
  }
  moveStop(by) {
    const stops = groupStops(this.app.workflow.blocks), i = stopIndexOf(stops, this.stopAnchor), j = i + by; if (i < 0 || j < 0 || j >= stops.length) return;
    [stops[i], stops[j]] = [stops[j], stops[i]]; this.app.replaceBlocks(flattenStops(stops));
  }
  copyStop() {
    const { stop } = this; if (!stop) return; const blocks = this.app.workflow.blocks, at = stop.first + stop.blocks.length;
    this.app.replaceBlocks([...blocks.slice(0, at), ...stop.blocks.map((b) => { const copy = createBlock(b.type); copy.params = { ...b.params }; return copy; }), ...blocks.slice(at)]);
  }
  removeStop() {
    const { stop } = this; if (!stop) return; const w = words(), before = this.app.workflow.blocks, gone = new Set(stop.blocks.map(b => b.id)); this.stopAnchor = null; this.close();
    this.app.replaceBlocks(before.filter(b => !gone.has(b.id)).map(b => (gone.has(b.params?.handoffFrom) ? { ...b, params: { ...b.params, handoffFrom: '' } } : b)));
    this.toast(this.stopTitle(stop), w.toast.undo, this.undoing(before, gone), 7000);
  }

  /** The sample is a window of its own; this one keeps its accounts and files. */
  async trySample() {
    const t = words().toast, said = await window.api.openSample(language()).catch(() => null);
    this.toast({ opened: t.sampleOpens, 'already-open': t.sampleOpen }[said] || t.sampleFailed, null, null, 6000);
  }

  initMore() {
    $('btn-maker').addEventListener('click', () => window.api.openMakerPage().catch(() => {}));
    $('btn-first-agent').addEventListener('click', () => this.app.agents.add());
    for (const id of ['btn-try-sample', 'btn-more-sample']) $(id).addEventListener('click', () => { this.close(); this.trySample(); });
    $('look-select').addEventListener('change', (e) => { this.save({ look: e.target.value }); this.look(); });
    $('language-select').addEventListener('change', (e) => { this.save({ language: e.target.value }); this.useSettings({}); });
    $('little-bus-on').addEventListener('change', e => this.save({ littleBus: e.target.checked }));
    $('btn-bus-home').addEventListener('click', () => { this.save({ littleBusSpots: null }); this.toast(words().toast.busHome, null, null, 4000); });
    $('still-picture').addEventListener('change', (e) => { this.save({ stillPicture: e.target.checked }); this.stage.still = e.target.checked; this.stage.kick(); });
    $('btn-every-step').addEventListener('click', () => this.openSteps()); $('btn-steps').addEventListener('click', () => this.openSteps());
    $('btn-trips').addEventListener('click', () => $('btn-templates').click());
    $('btn-add-stop').addEventListener('click', () => { const { stop } = this; this.openPalette(stop ? stop.first + stop.blocks.length : this.app.workflow.blocks.length); });
    $('stop-acts').addEventListener('click', (e) => { const act = e.target.closest('[data-act]')?.dataset.act; if (act === 'earlier') this.moveStop(-1); if (act === 'later') this.moveStop(1); if (act === 'duplicate') this.copyStop(); if (act === 'remove') this.removeStop(); });
  }

  toast(text, action, run, ms = 0) {
    const el = $('toast'); clearTimeout(this.toastTimer); el.classList.toggle('hidden', !text); el.replaceChildren(); if (!text) return;
    const p = document.createElement('p'); p.textContent = text; el.append(p);
    if (action) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.textContent = action; b.onclick = () => { this.endNote = false; this.toast(); run(); }; el.append(b); }
    const x = document.createElement('button'); x.type = 'button'; x.className = 'x'; x.setAttribute('aria-label', words().close); x.onclick = () => { this.endNote = false; this.toast(); }; el.append(x);
    if (ms) this.toastTimer = setTimeout(() => this.toast(), ms);
  }
  /** A bus for a row in a list. */
  mini(blocks, lanes) { return miniBus(crewOf(blocks || []).map((b, i) => { const p = this.who(b.params.profileId); return { kind: p.kind, tint: p.tint, on: lanes ? lanes[i] : true }; })); }
}

/** Letters, counting a kanji as two. */
const wide = text => [...text].reduce((n, c) => n + (c > '⺀' ? 2 : 1), 0);
/** The old field was one line; pasted line breaks become spaces, as there. */
export function singleLine(field) {
  if (/[\r\n]/.test(field.value)) { const at = field.selectionStart; field.value = field.value.replace(/[\r\n]+/g, ' '); field.setSelectionRange(at, at); }
  return field.value;
}
const WARN = '<svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 L22 21 H2 Z M12 10 V15 M12 18 V18.2" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round"/></svg>';
const GIFT = '<svg class="sign" width="25" height="25" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9 H20 V20 H4 Z M12 9 V20 M12 9 C8 9 6 3.5 9 3.5 C11 3.5 12 7 12 9 C12 7 13 3.5 15 3.5 C18 3.5 16 9 12 9" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/></svg>';
