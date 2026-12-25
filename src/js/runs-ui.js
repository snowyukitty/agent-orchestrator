// ============================================================
// Runs: past trips
//
// Two pages in one sheet. The list says when a trip was and how it ended; a
// trip opens on what it brought back. Everything the journal can prove (every
// visit, ids, storage, resume evidence) is on the same page, further down.
//
// Reading an answer is always somebody's own press: only then does main
// decrypt it, and what comes back is labelled as untrusted.
// ============================================================
import { answerHtml, lettersOf } from './answer-view.js';
import { RunJournalViewState } from './run-journal-view-state.js';
import { describeResumeEvidence, describeResumePreflight } from './resume-evidence-view.js';
import { isOpenRun, storyOf } from './run-story.js';
import { sign } from './scene/art.js';
import { miniBus } from './scene/pictures.js';
import { duration, language, words } from './words.js';

const BUS = 108; // px
const $ = id => document.getElementById(id);
const esc = (text) => { const el = document.createElement('span'); el.textContent = String(text ?? ''); return el.innerHTML.replaceAll('"', '&quot;'); };

/** "Today, 11:44", else the date and time as this language writes them. */
export function tripTime(value, now = new Date()) {
  const date = new Date(value), w = words().trips;
  if (Number.isNaN(date.getTime())) return '';
  const time = date.toLocaleTimeString(language(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const day = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const gap = Math.round((day(now) - day(date)) / 86_400_000);
  if (gap === 0) return w.today(time);
  if (gap === 1) return w.yesterday(time);
  return date.toLocaleString(language(), { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
}

function size(value) {
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KiB`;
}

/** Rows whose riders are remembered. More are read again when they are shown. */
const KEEP = 200;

export class RunsUI {
  /** @param o { log, operationId, faceOf(meta, size), tintOf(profileId) } */
  constructor({ api = window.api, log, operationId, faceOf, tintOf }) {
    this.api = api; this.log = log; this.operationId = operationId; this.faceOf = faceOf; this.tintOf = tintOf;
    this.items = []; this.next = null; this.total = 0;
    this.view = new RunJournalViewState();
    this.known = new Map(); // run id → { revision, story }, metadata only, newest last
    this.swept = 0;         // counts deletions, so a late reply cannot bring one back
  }

  get isOpen() { return !$('runs-modal').classList.contains('hidden'); }
  get page() { return $('runs-body').dataset.page; }
  show(page) {
    $('runs-body').dataset.page = page; $('runs-body').scrollTop = 0;
    $('runs-foot').classList.toggle('hidden', page !== 'list');
  }

  init() {
    const modal = $('runs-modal');
    $('btn-runs').addEventListener('click', () => { modal.classList.remove('hidden'); this.show('list'); this.refresh(); });
    $('btn-close-runs').addEventListener('click', () => modal.classList.add('hidden'));
    $('btn-refresh-runs').addEventListener('click', () => this.refresh());
    $('btn-prune-runs').addEventListener('click', () => this.prune());
    this.applyWords();
    $('runs-list').addEventListener('click', (event) => {
      if (event.target.closest('[data-load-more-runs]')) { this.refresh({ append: true }); return; }
      const row = event.target.closest('[data-run-id]');
      if (row) this.open(row.dataset.runId, { focus: true });
    });
    $('run-detail').addEventListener('click', (event) => {
      const hit = name => event.target.closest(`[data-${name}]`);
      if (hit('trips-back')) this.back();
      else if (hit('result-id')) this.toggleAnswer(hit('result-id'));
      else if (hit('resume-preflight')) this.inspect(hit('resume-preflight'));
      else if (hit('delete-run')) this.remove(hit('delete-run').dataset.deleteRun);
    });
    // Who was aboard is in each record, so it is only looked up for rows on show.
    this.eyes = new IntersectionObserver((seen) => {
      for (const { isIntersecting, target } of seen) if (isIntersecting) { this.eyes.unobserve(target); this.fillRow(target); }
    }, { root: $('runs-body') });
  }

  applyWords() {
    const w = words().trips, fill = (id, list, value) => { const el = $(id), now = el.value || value; el.innerHTML = list.map(([v, text]) => `<option value="${v}">${esc(text)}</option>`).join(''); el.value = now; };
    const n = value => Number(value).toLocaleString(language());
    fill('runs-retain-count', [['', w.noCount], ['100', n(100)], ['500', n(500)], ['1000', n(1000)], ['5000', n(5000)]], '500');
    fill('runs-retain-age', [['', w.noAge], ['30', w.days(30)], ['90', w.days(90)], ['365', w.year]], '90');
    $('runs-retention-status').textContent = '';
    if (this.isOpen) this.refresh();
  }

  back() {
    const id = this.view.selectedRunId;
    this.view.clearSelection(); this.view.invalidateAll(); this.show('list'); this.refresh();
    this.returnTo = id;
  }

  // ── The list ───────────────────────────────────────────────
  async refresh({ append = false } = {}) {
    const list = $('runs-list'), w = words().trips;
    if (append && !this.next) return;
    const request = this.view.beginListRequest({ preserveDetail: true });
    if (!append && !this.items.length) list.innerHTML = `<p class="quiet-line">${esc(w.loading)}</p>`;
    const more = append && list.querySelector('[data-load-more-runs]');
    if (more) { more.disabled = true; more.textContent = w.loading; }
    try {
      const response = await this.api.listRunJournal({ limit: 50, ...(append ? { cursor: this.next } : {}) });
      if (!this.view.isCurrentListRequest(request)) return;
      const runs = Array.isArray(response) ? response : (response?.runs || []);
      this.items = append ? [...new Map([...this.items, ...runs].map(run => [run.id, run])).values()] : runs;
      this.next = Array.isArray(response) ? null : (response?.nextCursor || null);
      this.total = Number.isSafeInteger(response?.total) ? response.total : this.items.length;
      this.renderList();
    } catch (error) {
      if (!this.view.isCurrentListRequest(request)) return;
      if (append && this.items.length) { this.renderList(); this.log(`❌ Could not load more runs: ${error.message}`, 'stderr'); return; }
      this.items = []; this.next = null;
      list.innerHTML = `<p class="quiet-line warn">${esc(w.unavailable(error.message))}</p>`;
    }
  }

  renderList() {
    const w = words().trips, list = $('runs-list');
    if (!this.items.length) {
      this.next = null; this.total = 0;
      list.innerHTML = `<div class="sheet-empty">${miniBus([], 150)}<b>${esc(w.none)}</b><p>${esc(w.noneHow)}</p></div>`;
      return;
    }
    list.innerHTML = this.items.map((run) => {
      const notes = [run.snapshot?.storage === 'memory' && w.memoryShort, run.resultCount > 0 && w.results(run.resultCount)].filter(Boolean);
      return `<button class="run-row" type="button" data-run-id="${esc(run.id)}"><span class="run-bus" aria-hidden="true">${this.bus(run.id)}</span>`
        + `<span class="run-row-main"><b>${esc(run.workflow?.name || w.untitled)}</b><small>${esc(tripTime(run.startedAt))}</small></span>`
        + `<span class="run-row-end"><span class="run-status status-${esc(run.status)}">${esc(w.ended[run.status] || run.status)}</span>${notes.length ? `<small>${esc(notes.join(' · '))}</small>` : ''}</span></button>`;
    }).join('') + `<p class="run-list-page"><span>${esc(w.count(this.items.length, Math.max(this.items.length, this.total)))}</span>${this.next ? `<button class="btn quiet btn-sm" type="button" data-load-more-runs>${esc(w.more)}</button>` : ''}</p>`;
    this.eyes.disconnect();
    for (const row of list.querySelectorAll('.run-row')) this.eyes.observe(row);
    if (this.returnTo) { [...list.querySelectorAll('.run-row')].find(row => row.dataset.runId === this.returnTo)?.focus(); this.returnTo = null; }
  }

  bus(id) {
    const story = this.known.get(id)?.story;
    if (!story) return miniBus([], BUS);
    return miniBus(story.riders.length ? story.riders.map(r => ({ kind: r.agent, tint: this.tintOf(r.profileId), on: true })) : Array.from({ length: story.opened }, () => ({ on: false })), BUS);
  }
  async fillRow(row) {
    const id = row.dataset.runId, item = this.items.find(run => run.id === id), { swept } = this;
    if (!item) return;
    if (this.known.get(id)?.revision !== item.revision) {
      try { const response = await this.api.getRunJournal({ runId: id }); if (swept !== this.swept) return; this.learn(response?.run || response); } catch (_error) { return; }
    }
    if (row.isConnected) row.querySelector('.run-bus').innerHTML = this.bus(id);
  }
  learn(run) {
    const story = storyOf(run);
    this.known.delete(run.id); this.known.set(run.id, { revision: run.revision, story });
    if (this.known.size > KEEP) this.known.delete(this.known.keys().next().value);
    return story;
  }

  // ── One trip ───────────────────────────────────────────────
  /** Open the sheet at one run, with one answer unfolded. */
  async read(runId, producerBlockId) {
    $('runs-modal').classList.remove('hidden');
    if (!runId) { this.show('list'); await this.refresh(); return; }
    this.refresh();
    await this.open(runId, { focus: true });
    if (this.view.selectedRunId !== runId) return;
    const all = [...$('run-detail').querySelectorAll('[data-result-id]')];
    const button = all.find(item => item.dataset.producer === producerBlockId) || all[0];
    if (button) await this.toggleAnswer(button);
  }

  async open(runId, { focus = false } = {}) {
    const detail = $('run-detail'), w = words().trips;
    const request = this.view.beginDetailRequest(runId);
    this.show('trip');
    const back = `<button class="link trips-back" type="button" data-trips-back>${esc(w.back)}</button>`;
    detail.innerHTML = `${back}<p class="quiet-line">${esc(w.loading)}</p>`;
    try {
      const response = await this.api.getRunJournal({ runId });
      if (!this.view.isCurrentDetailRequest(request, runId)) return;
      const run = response?.run || response;
      if (!run) throw new Error('Run not found');
      detail.innerHTML = back + this.tripHtml(run, this.learn(run));
      if (focus) detail.querySelector('h3').focus({ preventScroll: true });
    } catch (error) {
      if (!this.view.isCurrentDetailRequest(request, runId)) return;
      detail.innerHTML = `${back}<p class="quiet-line warn">${esc(w.unloaded(error.message))}</p>`;
    }
  }

  tripHtml(run, story) {
    const all = words(), w = all.trips, blockName = type => all.blocks[type]?.[0] || type || 'block';
    const line = [tripTime(run.startedAt), story.tookMs !== null && w.took(duration(story.tookMs)), run.trigger?.kind === 'scheduled' ? w.byClock : w.byHand].filter(Boolean).join(' · ');
    const told = w.story[run.status], said = typeof told === 'function' ? told(story.brokeAt && blockName(story.brokeAt.blockType)) : told || run.status;
    const evidence = run.status === 'interrupted' ? describeResumeEvidence(run.resumeEvidence) : null;
    return `<header class="trip-head"><h3 tabindex="-1">${esc(run.workflow?.name || w.untitled)}</h3><p>${esc(line)}</p></header>`
      + `<p class="trip-story status-${esc(run.status)}">${esc(said)}</p>`
      + (run.truncated ? `<p class="warn">${esc(w.truncated(run.truncated.reason || 'capacity'))}</p>` : '')
      + `<section><h4>${esc(w.brought)}</h4>${story.unheard ? `<p class="trip-unheard">${esc(w.unheard)}</p>` : ''}${this.answersHtml(run, story)}</section>`
      + (evidence ? this.evidenceHtml(run, evidence) : '')
      + `<section><h4>${esc(w.riders)}</h4>${story.riders.length
        ? `<ul class="riders">${story.riders.map(r => `<li>${this.faceOf(r, 56)}<b>${esc(r.name)}</b></li>`).join('')}</ul>`
        : `<p>${esc(story.opened ? w.opened(story.opened) : w.noAgents)}</p>`}</section>`
      + `<details class="deeper"><summary>${esc(w.steps)} <small>${esc(w.visits(run.blocks?.length || 0))}</small></summary>${this.stepsHtml(run, blockName)}</details>`
      + `<details class="deeper"><summary>${esc(w.record)}</summary>${this.recordHtml(run)}</details>`
      + (isOpenRun(run) ? '' : `<p class="trip-end"><button class="btn danger btn-sm" type="button" data-delete-run="${esc(run.id)}">${esc(w.remove)}</button></p>`);
  }

  answersHtml(run, { answers }) {
    const w = words().trips;
    if (!answers.length) return `<p>${esc(w.nothing)} ${esc(w.nothingHow)}</p>`;
    return answers.map((result, i) => (i === 1 ? `<h5 class="based">${esc(w.based)}</h5>` : '')
      + `<article class="answer"><div class="answer-head"><span class="answer-faces">${(result.lanes || []).slice(0, 6).map(lane => this.faceOf(lane, 46)).join('')}</span>`
      + `<span class="answer-name"><b>${esc((result.lanes || []).map(lane => lane.displayName || lane.label || lane.profileId).filter(Boolean).join(', ') || result.name)}</b><small>${esc(result.name)} · ${esc(result.status === 'complete' ? w.whole : w.partial)}${result.storage === 'memory' ? ` · ${esc(w.memoryShort)}` : ''}</small></span>`
      + `<button class="btn btn-sm ${i ? 'quiet' : ''}" type="button" aria-expanded="false" data-producer="${esc(result.producerBlockId)}" data-run-id="${esc(run.id)}" data-result-id="${esc(result.id)}">${esc(w.read)}</button></div>`
      + `<div class="letters hidden" id="result-body-${esc(result.id)}"></div></article>`).join('');
  }

  stepsHtml(run, blockName) {
    const w = words().trips, visits = run.blocks || [];
    if (!visits.length) return `<p>${esc(w.noVisits)}</p>`;
    return `<ol class="visits">${visits.map((visit) => {
      const loop = (visit.iterationPath || []).map(frame => `${frame.iteration}/${frame.total}`).join(' › ');
      return `<li>${sign(visit.blockType, 22)}<span><b>${esc(blockName(visit.blockType))}</b>${loop ? ` <small>${esc(loop)}</small>` : ''}<code>${esc([visit.blockType || 'block', visit.blockId, visit.reasonCode].filter(Boolean).join(' · '))}</code></span><code class="status-${esc(visit.status)}">${esc(visit.status)}</code></li>`;
    }).join('')}</ol>`;
  }

  recordHtml(run) {
    const w = words().trips, f = w.fields, at = value => (value ? new Date(value).toLocaleString(language(), { dateStyle: 'medium', timeStyle: 'medium' }) : '');
    const rows = [[f.status, run.status], [f.id, run.id], [f.workflow, run.workflow?.id], [f.trigger, [run.trigger?.kind || 'manual', run.trigger?.scheduledFor].filter(Boolean).join(' · ')], [f.revision, run.revision], [f.started, at(run.startedAt)], [f.finished, at(run.finishedAt)]];
    return `<dl class="record">${rows.filter(([, value]) => value !== undefined && value !== null && value !== '').map(([key, value]) => `<dt>${esc(key)}</dt><dd><code>${esc(value)}</code></dd>`).join('')}`
      + `<dt>${esc(f.snapshot)}</dt><dd>${esc(run.snapshot?.storage === 'memory' ? w.memory : w.protected)} <code>${esc(size(run.snapshot?.byteLength))}</code></dd></dl><p>${esc(w.never)}</p>`;
  }

  // ── Answers ────────────────────────────────────────────────
  async toggleAnswer(button) {
    const { runId, resultId } = button.dataset, w = words().trips, body = $(`result-body-${resultId}`);
    if (!body) return;
    const fold = open => { body.classList.toggle('hidden', !open); button.textContent = open ? w.fold : w.read; button.setAttribute('aria-expanded', String(open)); };
    if (body.dataset.loaded === 'true') { fold(body.classList.contains('hidden')); return; }
    fold(true); body.innerHTML = `<p class="quiet-line">${esc(w.opening)}</p>`;
    try {
      const response = await this.api.getRunResult({ runId, resultId }), result = response?.result || response;
      if (!result) throw new Error('Result not found');
      if (!body.isConnected) return;
      body.innerHTML = this.lettersHtml(result.body); body.dataset.loaded = 'true';
    } catch (error) { body.innerHTML = `<p class="quiet-line warn">${esc(w.unreadable(error.message))}</p>`; }
  }

  /** What the agents wrote, readable, with who wrote it and what it is worth. */
  lettersHtml(stored) {
    const w = words().letters;
    const letters = lettersOf(stored).map((letter) => {
      const who = letter.label ? `<header>${this.faceOf({ profileId: letter.profileId, agent: letter.agent }, 44)}<b>${esc(letter.label)}</b></header>` : '';
      const state = letter.truncated ? w.cut : letter.complete ? '' : w.none;
      return `<article class="letter">${who}${letter.text.trim() ? answerHtml(letter.text) : ''}${state ? `<p class="letter-note">${esc(state)}</p>` : ''}</article>`;
    }).join('');
    const raw = typeof stored === 'string' ? stored : JSON.stringify(stored, null, 2);
    return `<p class="letter-note untrusted-note">${esc(w.untrusted)}</p>${letters}<details class="deeper"><summary>${esc(w.raw)}</summary><pre class="run-result-body">${esc(raw)}</pre></details>`;
  }

  // ── Evidence for an interrupted run ────────────────────────
  evidenceHtml(run, evidence) {
    const w = words().evidence;
    return `<section class="run-resume-evidence resume-evidence-${evidence.tone}"><div class="run-resume-head"><span>${esc(w.title)}</span><strong>${esc(evidence.label)}</strong></div><p>${esc(evidence.summary)}</p>`
      + (evidence.reasons.length ? `<ul>${evidence.reasons.map(reason => `<li>${esc(reason)}</li>`).join('')}</ul>` : '')
      + `<small>${esc(w.counts(evidence.completedVisitCount, evidence.uncertainVisitCount, evidence.durableResultCount, evidence.unavailableResultCount))}</small>`
      + (evidence.tone !== 'blocked' ? `<div class="run-resume-preflight-slot" data-preflight-slot="${esc(run.id)}"><button class="btn btn-sm" type="button" data-resume-preflight="${esc(run.id)}" data-source-revision="${esc(run.revision)}">${esc(w.inspect)}</button><small>${esc(w.inspectHow)}</small></div>` : '')
      + `<b>${esc(w.never)}</b></section>`;
  }

  async inspect(button) {
    const runId = button.dataset.resumePreflight, sourceRevision = Number(button.dataset.sourceRevision), slot = button.closest('[data-preflight-slot]'), w = words().evidence;
    if (!runId || !Number.isSafeInteger(sourceRevision) || !slot) return;
    button.disabled = true; button.textContent = w.inspecting;
    const current = () => slot.isConnected && this.view.selectedRunId === runId;
    try {
      const report = await this.api.preflightRunResume({ runId, sourceRevision });
      if (current()) slot.innerHTML = this.preflightHtml(report);
    } catch (error) { if (current()) slot.innerHTML = `<p class="run-preflight-error">${esc(w.unavailable(error.message))}</p>`; }
  }

  preflightHtml(report) {
    const p = describeResumePreflight(report), w = words().evidence;
    if (!p) return `<p class="run-preflight-error">${esc(w.notApplicable)}</p>`;
    return `<section class="run-resume-preflight resume-preflight-${esc(p.tone)}"><div class="run-resume-head"><span>${esc(w.deep(p.sourceRevision))}</span><strong>${esc(p.label)}</strong></div><p>${esc(p.summary)}</p>`
      + `<div class="run-preflight-stages">${p.stages.map(item => `<div class="run-preflight-stage stage-${esc(item.state)}"><span><strong>${esc(item.label)}</strong><small>${esc(item.detail)}</small></span><b>${esc(item.stateLabel)}</b></div>`).join('')}</div>`
      + (p.boundary ? `<p><strong>${esc(w.boundary)}</strong> ${esc(p.boundary)}</p>` : '') + (p.next ? `<p><strong>${esc(w.next)}</strong> ${esc(p.next)}</p>` : '')
      + (p.reasons.length ? `<ul>${p.reasons.map(reason => `<li>${esc(reason)}</li>`).join('')}</ul>` : '') + `<b>${esc(w.noEffect)}</b></section>`;
  }

  // ── Letting go of records ──────────────────────────────────
  async remove(runId) {
    const w = words().trips;
    if (!confirm(w.removeAsk)) return;
    // No earlier list or detail response may bring a run back after somebody
    // has committed to deleting the exact id this button carries.
    this.view.invalidateAll();
    try {
      await this.api.deleteRunJournal({ runId, opId: this.operationId('journal-delete') });
      this.view.clearSelectionIf(runId); this.known.delete(runId); this.swept += 1;
      this.items = this.items.filter(run => run.id !== runId);
      this.show('list'); await this.refresh();
    } catch (error) {
      this.log(`❌ Could not delete run: ${error.message}`, 'stderr');
      const end = $('run-detail').querySelector('.trip-end');
      if (end) { const note = document.createElement('span'); note.className = 'warn'; note.setAttribute('role', 'alert'); note.textContent = w.notRemoved(error.message); end.querySelector('.warn')?.remove(); end.append(note); }
    }
  }

  async prune() {
    const w = words().trips, button = $('btn-prune-runs'), say = (text) => { $('runs-retention-status').textContent = text; };
    const count = $('runs-retain-count').value, age = $('runs-retain-age').value;
    const policy = { ...(count ? { maxRuns: Number(count) } : {}), ...(age ? { maxAgeDays: Number(age) } : {}) };
    if (!Object.keys(policy).length) { say(w.pickLimit); return; }
    button.disabled = true; say(w.checking);
    try {
      const preview = await this.api.pruneRunJournal({ ...policy, preview: true });
      if (!preview?.candidateCount) { say(w.nothingMatches); return; }
      if (!confirm(w.pruneAsk(preview.candidateCount))) { say(w.pruneNo); return; }
      const result = await this.api.pruneRunJournal({ ...policy, preview: false, cutoff: preview.cutoff, previewToken: preview.previewToken, opId: this.operationId('journal-prune') });
      this.view.invalidateAll(); this.view.clearSelection(); this.known.clear(); this.swept += 1;
      say(w.pruned(result.deletedCount));
      this.log(`🧹 Pruned ${result.deletedCount} terminal Run Journal ${result.deletedCount === 1 ? 'run' : 'runs'}.`, 'system');
      await this.refresh();
    } catch (error) {
      say(w.pruneFailed(error.message));
      this.log(`❌ Could not prune run history: ${error.message}`, 'stderr');
    } finally { button.disabled = false; }
  }

  /** A run just ended. The trip somebody is reading stays as it is. */
  runEnded(runId) {
    if (!this.isOpen) return;
    this.refresh();
    if (this.page === 'trip' && this.view.selectedRunId === runId) this.open(runId);
  }
}

