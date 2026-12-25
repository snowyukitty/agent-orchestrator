// ============================================================
// Agent Orchestrator — Main Application
// Wires together blocks, editor, engine, and UI
// ============================================================

import {
  BLOCK_TYPES, createBlock, generateBlockId,
  currentDateTimeLocalValue, renderPaletteBlock, renderWorkflowBlock
} from './blocks.js';

import { ExecutionEngine, analyzeLoops, analyzeHandoffPolicies } from './engine.js';
import { TEMPLATES } from './templates.js';
import {
  computeJobTarget,
  isDue,
  formatCountdown,
  mergeScheduledWorkflowSources,
  DEFAULT_GRACE_MS,
} from './schedule.js';
import { runSelfTest } from './selftest.js';
import { SessionManager, TARGET_ACTIVE } from './sessions.js';
import { SessionPromptSchedulesUI } from './session-prompt-schedules.js';
import { AgentsUI } from './agents-ui.js';
import { singleLine, WindowView } from './window-view.js';
import { unitToMs } from './stops.js';
import { words } from './words.js';
import { answerHtml, lettersOf } from './answer-view.js';
import {
  assertValidResultReferences,
  createRunSnapshot,
  loadWorkflowDocument,
} from './workflow-document.js';
import { RunJournalViewState } from './run-journal-view-state.js';
import {
  describeResumeEvidence,
  describeResumePreflight,
} from './resume-evidence-view.js';

// Same words as ASSURANCE_LABEL in src/main/agents.js, for sessions without a
// profile. tests/trip.test.js fails if they drift apart.
const ASSURANCE_WORDS = {
  'L1-routed': 'routed by ai-agent-entrypoint',
  'L2-env': 'env-only — a weaker guarantee than routed',
  'L0-native': 'native login, no account selected',
};

class App {
  constructor() {
    const query = new URLSearchParams(location.search);
    this._isSelfTest = query.get('selftest') === '1';
    this._isPromoCapture = query.get('promoCapture') === '1';
    this._defaultDirectory = '.';
    /** @type {{ id: string, name: string, defaultDirectory: string, blocks: Array }} */
    this.workflow = this._normalizeWorkflow({
      id: `wf-${Date.now()}`,
      name: 'New Workflow',
      defaultDirectory: this._defaultDirectory,
      blocks: [],
    });

    this.engine = new ExecutionEngine();
    this.sortable = null;
    this._dirty = false;                // unsaved-changes flag
    this._savedWorkflowsRaw = [];       // last-fetched saved workflows (for the picker)
    this._workflowSourceFile = null;     // basename when the editor owns a stored workflow
    this._runStartPending = false;       // closes the journal-start TOCTOU window
    this._runJournalItems = [];
    this._runJournalNextCursor = null;
    this._runJournalTotal = 0;
    this._runJournalView = new RunJournalViewState();

    // Renderer regressions are pure module tests. Do not initialize timers,
    // discovery, settings, or a real PTY in this mode.
    if (this._isSelfTest) {
      this._runSelfTest();
      return;
    }

    this._init();
    if (!this._isPromoCapture) this._loadDefaultDirectory();
  }

  // ── Self-Test (headless regression) ────────────────────────
  // The cases live in selftest.js; the app only reports the result to main,
  // which turns it into the `npm test` exit code.

  async _runSelfTest() {
    let result;
    try {
      result = await runSelfTest();
    } catch (err) {
      result = { passed: false, details: `self-test harness threw: ${err?.message || err}` };
    }
    try {
      await window.api.selfTestResult?.({ passed: result.passed, details: result.details });
    } catch (_e) { /* main will time out and exit non-zero */ }
  }

  // ── Templates ──────────────────────────────────────────────
  // Pre-built starting points, offered on the empty road and in the picker.
  // Definitions live in templates.js.

  applyTemplateById(id) { this._applyTemplate(TEMPLATES.find(tpl => tpl.id === id)); }

  /** Instantiate a template into the editor, filling in dir/time placeholders. */
  _applyTemplate(tpl, { silent = false } = {}) {
    if (!tpl) return;
    if (!silent && !this._confirmDiscardIfDirty()) return;
    const dir = this._defaultDirectory || '.';
    const now = currentDateTimeLocalValue();

    const blocks = tpl.blocks.map(b => {
      const params = { ...b.params };
      if (b.type === 'directory' && !params.path) params.path = dir;
      if (b.type === 'schedule' && !params.datetime) params.datetime = now;
      // Template-local ids make internal references (such as a result
      // handoff from a named Join block) stable. Each template becomes a new
      // workflow document, so those ids remain scoped to that document.
      return { ...(b.id ? { id: b.id } : {}), type: b.type, params };
    });

    this.workflow = this._normalizeWorkflow({
      id: `wf-${Date.now()}`,
      name: tpl.name,
      defaultDirectory: dir,
      blocks,
    });
    this._workflowSourceFile = null;

    const nameInput = document.getElementById('workflow-name');
    if (nameInput) nameInput.value = this.workflow.name;
    this.renderBlocks();
    this._onWorkflowChanged();

    // Loading a template should never auto-fire: treat its default schedule
    // time as already handled for the current occurrence.
    this._markScheduleBlockTargetHandled(this._scheduleOf(this.workflow));
    this._setDirty(false);
    this.view?.backToPlan();

    if (!silent) {
      this._termLog(`🧩 Loaded template: ${tpl.name}`, 'system');
      this._flashStatus('Template loaded');
    }
  }

  _initTemplates() {
    const modal = document.getElementById('template-modal');
    const list = document.getElementById('template-list');
    const open = () => { this._renderTemplateList(); modal?.classList.remove('hidden'); };
    const close = () => modal?.classList.add('hidden');

    document.getElementById('btn-templates')?.addEventListener('click', open);
    document.getElementById('btn-close-templates')?.addEventListener('click', close);
    modal?.addEventListener('click', (e) => { if (e.target === modal) close(); });

    if (list) {
      list.addEventListener('click', (e) => {
        const row = e.target.closest('[data-template-id]');
        if (!row) return;
        const tpl = TEMPLATES.find(t => t.id === row.dataset.templateId);
        if (tpl) { this._applyTemplate(tpl); close(); }
      });
    }
  }

  _renderTemplateList() {
    const list = document.getElementById('template-list');
    if (!list) return;
    list.innerHTML = TEMPLATES.map(t => {
      const count = t.blocks.length;
      return `
        <button type="button" class="tpl-row" data-template-id="${this._esc(t.id)}">
          <span class="tpl-main">
            <b class="tpl-name">${this._esc(t.name)}</b>
            <span class="tpl-desc">${this._esc(t.description)}</span>
          </span>
          <span class="tpl-meta">${this._esc(words().library.steps(count))}</span>
        </button>`;
    }).join('');
  }

  // ── My Workflows (saved-workflow manager) ──────────────────

  _initWorkflows() {
    const modal = document.getElementById('workflows-modal');
    const close = () => modal?.classList.add('hidden');
    this._openWorkflowsModal = () => { this._refreshWorkflowsList(); modal?.classList.remove('hidden'); };

    document.getElementById('btn-close-workflows')?.addEventListener('click', close);
    modal?.addEventListener('click', (e) => { if (e.target === modal) close(); });

    document.getElementById('btn-new-workflow')?.addEventListener('click', () => {
      if (this._newWorkflow()) close();
    });
    document.getElementById('btn-import-workflow')?.addEventListener('click', async () => {
      close();
      await this.loadWorkflow();
    });

    const list = document.getElementById('workflows-list');
    list?.addEventListener('click', async (e) => {
      const delBtn = e.target.closest('[data-delete]');
      if (delBtn) {
        e.stopPropagation();
        await this._deleteSavedWorkflow(delBtn.dataset.delete, delBtn.dataset.name);
        return;
      }
      const row = e.target.closest('[data-file]');
      if (row && this._openSavedWorkflow(row.dataset.file)) close();
    });
  }

  // ── Run Journal ────────────────────────────────────────────

  _initRunJournal() {
    const modal = document.getElementById('runs-modal');
    const close = () => modal?.classList.add('hidden');
    const open = async () => {
      modal?.classList.remove('hidden');
      await this._refreshRunJournal();
    };

    document.getElementById('btn-runs')?.addEventListener('click', open);
    document.getElementById('btn-close-runs')?.addEventListener('click', close);
    document.getElementById('btn-refresh-runs')?.addEventListener('click', () => {
      this._refreshRunJournal();
    });
    document.getElementById('btn-prune-runs')?.addEventListener('click', () => {
      this._pruneRunJournal();
    });
    modal?.addEventListener('click', (event) => {
      if (event.target === modal) close();
    });

    document.getElementById('runs-list')?.addEventListener('click', (event) => {
      const loadMore = event.target.closest('[data-load-more-runs]');
      if (loadMore) {
        this._refreshRunJournal({ append: true });
        return;
      }
      const row = event.target.closest('[data-run-id]');
      if (row) this._openRunJournalEntry(row.dataset.runId);
    });

    document.getElementById('run-detail')?.addEventListener('click', async (event) => {
      const resultButton = event.target.closest('[data-result-id]');
      if (resultButton) {
        await this._revealRunResult(resultButton.dataset.runId, resultButton.dataset.resultId);
        return;
      }
      const preflightButton = event.target.closest('[data-resume-preflight]');
      if (preflightButton) {
        await this._inspectRunResume(preflightButton);
        return;
      }
      const deleteButton = event.target.closest('[data-delete-run]');
      if (!deleteButton) return;
      const runId = deleteButton.dataset.deleteRun;
      if (!confirm('Delete this run journal entry and its explicit results?')) return;
      // No earlier list/detail response may repopulate a run after the user
      // has committed to deleting the exact id carried by this button.
      this._runJournalView.invalidateAll();
      try {
        await window.api.deleteRunJournal({
          runId,
          opId: this._operationId('journal-delete'),
        });
        this._runJournalView.clearSelectionIf(runId);
        await this._refreshRunJournal();
      } catch (error) {
        this._termLog(`❌ Could not delete run: ${error.message}`, 'stderr');
      }
    });
  }

  async _refreshRunJournal({ append = false } = {}) {
    const list = document.getElementById('runs-list');
    const detail = document.getElementById('run-detail');
    if (!list) return;
    if (append && !this._runJournalNextCursor) return;
    const request = this._runJournalView.beginListRequest({ preserveDetail: append });
    // A refresh establishes a new list snapshot. Detail responses belonging
    // to the prior snapshot must not mutate the pane after this point.
    if (!append) {
      list.innerHTML = '<div class="sched-empty">Loading run history…</div>';
    } else {
      const loadMore = list.querySelector('[data-load-more-runs]');
      if (loadMore) {
        loadMore.disabled = true;
        loadMore.textContent = 'Loading…';
      }
    }

    try {
      const response = await window.api.listRunJournal({
        limit: 50,
        ...(append ? { cursor: this._runJournalNextCursor } : {}),
      });
      if (!this._runJournalView.isCurrentListRequest(request)) return;
      const runs = Array.isArray(response) ? response : (response?.runs || []);
      if (append) {
        const merged = new Map(this._runJournalItems.map(run => [run.id, run]));
        for (const run of runs) merged.set(run.id, run);
        this._runJournalItems = [...merged.values()];
      } else {
        this._runJournalItems = runs;
      }
      this._runJournalNextCursor = Array.isArray(response)
        ? null
        : (response?.nextCursor || null);
      this._runJournalTotal = Number.isSafeInteger(response?.total)
        ? response.total
        : this._runJournalItems.length;

      if (this._runJournalItems.length === 0) {
        this._runJournalView.clearSelection();
        this._runJournalNextCursor = null;
        this._runJournalTotal = 0;
        list.innerHTML = '<div class="sched-empty">No recorded runs yet.</div>';
        if (detail) {
          detail.innerHTML = '<div class="sched-empty">A run appears here as soon as its immutable snapshot is accepted.</div>';
        }
        return;
      }

      this._renderRunJournalList();
      if (append) return;

      const selectedStillExists = this._runJournalItems.some(
        run => run.id === this._runJournalView.selectedRunId
      );
      await this._openRunJournalEntry(
        selectedStillExists
          ? this._runJournalView.selectedRunId
          : this._runJournalItems[0].id
      );
    } catch (error) {
      if (!this._runJournalView.isCurrentListRequest(request)) return;
      if (append && this._runJournalItems.length > 0) {
        this._renderRunJournalList();
        this._termLog(`❌ Could not load more runs: ${error.message}`, 'stderr');
        return;
      }
      list.innerHTML = `<div class="sched-empty">Run Journal unavailable.<br>${this._esc(error.message)}</div>`;
      if (detail) detail.innerHTML = '<div class="sched-empty">No run detail is available.</div>';
    }
  }

  _renderRunJournalList() {
    const list = document.getElementById('runs-list');
    if (!list) return;
    const rows = this._runJournalItems.map(run => {
        const selected = run.id === this._runJournalView.selectedRunId ? ' selected' : '';
        const name = run.workflow?.name || 'Untitled workflow';
        const when = this._formatJournalTime(run.startedAt);
        const durability = run.snapshot?.storage === 'memory'
          ? ' · memory only'
          : '';
        const truncated = run.truncated ? ' · journal truncated' : '';
        return `
          <button class="run-row${selected}" type="button" data-run-id="${this._esc(run.id)}">
            <span class="run-row-main">
              <strong>${this._esc(name)}</strong>
              <small>${this._esc(when)}${this._esc(durability)}${this._esc(truncated)}</small>
            </span>
            <span class="run-status status-${this._esc(run.status)}">${this._esc(run.status)}</span>
          </button>`;
      }).join('');
    const loaded = this._runJournalItems.length;
    const total = Math.max(loaded, this._runJournalTotal);
    const pager = `
      <div class="run-list-page">
        <span>${this._esc(String(loaded))} of ${this._esc(String(total))}</span>
        ${this._runJournalNextCursor ? `
          <button class="btn quiet btn-sm" type="button" data-load-more-runs>
            Load more
          </button>` : ''}
      </div>`;
    list.innerHTML = `${rows}${pager}`;
  }

  async _pruneRunJournal() {
    const button = document.getElementById('btn-prune-runs');
    const status = document.getElementById('runs-retention-status');
    const countValue = document.getElementById('runs-retain-count')?.value || '';
    const ageValue = document.getElementById('runs-retain-age')?.value || '';
    const policy = {
      ...(countValue ? { maxRuns: Number(countValue) } : {}),
      ...(ageValue ? { maxAgeDays: Number(ageValue) } : {}),
    };
    if (!Object.keys(policy).length) {
      if (status) status.textContent = 'Choose at least one retention limit.';
      return;
    }
    if (button) button.disabled = true;
    if (status) status.textContent = 'Checking terminal runs…';
    try {
      const preview = await window.api.pruneRunJournal({ ...policy, preview: true });
      if (!preview?.candidateCount) {
        if (status) status.textContent = 'Nothing matches this policy.';
        return;
      }
      const noun = preview.candidateCount === 1 ? 'run' : 'runs';
      if (!confirm(
        `Delete ${preview.candidateCount} terminal ${noun}? Active runs are always kept. This cannot be undone.`
      )) {
        if (status) status.textContent = 'Pruning cancelled.';
        return;
      }
      const result = await window.api.pruneRunJournal({
        ...policy,
        preview: false,
        cutoff: preview.cutoff,
        previewToken: preview.previewToken,
        opId: this._operationId('journal-prune'),
      });
      this._runJournalView.invalidateAll();
      this._runJournalView.clearSelection();
      if (status) status.textContent = `Deleted ${result.deletedCount} terminal ${noun}.`;
      this._termLog(`🧹 Pruned ${result.deletedCount} terminal Run Journal ${noun}.`, 'system');
      await this._refreshRunJournal();
    } catch (error) {
      if (status) status.textContent = `Prune unavailable: ${error.message}`;
      this._termLog(`❌ Could not prune run history: ${error.message}`, 'stderr');
    } finally {
      if (button) button.disabled = false;
    }
  }

  async _openRunJournalEntry(runId) {
    if (!runId) return;
    const detail = document.getElementById('run-detail');
    if (!detail) return;
    const request = this._runJournalView.beginDetailRequest(runId);
    detail.innerHTML = '<div class="sched-empty">Loading run detail…</div>';
    document.querySelectorAll('#runs-list .run-row').forEach(row => {
      row.classList.toggle('selected', row.dataset.runId === runId);
    });

    try {
      const response = await window.api.getRunJournal({ runId });
      if (
        !this._runJournalView.isCurrentDetailRequest(request, runId)
      ) return;
      const run = response?.run || response;
      if (!run) throw new Error('Run not found');

      const visits = Array.isArray(run.blocks) ? run.blocks : [];
      const results = Array.isArray(run.results) ? run.results : [];
      const trigger = run.trigger?.kind || 'manual';
      const storage = run.snapshot?.storage === 'memory'
        ? 'Memory only · may expire and is unavailable after restart'
        : 'Protected by the operating system';
      const finished = run.finishedAt
        ? ` → ${this._formatJournalTime(run.finishedAt)}`
        : '';
      const resumeEvidence = run.status === 'interrupted'
        ? describeResumeEvidence(run.resumeEvidence)
        : null;

      detail.innerHTML = `
        <div class="run-detail-head">
          <div>
            <h3>${this._esc(run.workflow?.name || 'Untitled workflow')}</h3>
            <p>${this._esc(this._formatJournalTime(run.startedAt))}${this._esc(finished)}
              · ${this._esc(trigger)} · ${this._esc(storage)}</p>
          </div>
          <span class="run-status status-${this._esc(run.status)}">${this._esc(run.status)}</span>
        </div>
        ${run.truncated ? `
        <div class="run-truncated-note">
          Journal truncated (${this._esc(run.truncated.reason || 'capacity')}).
          The run kept executing, but later block visits and results were not
          recorded; open visits at truncation closed as interrupted.
        </div>` : ''}
        ${resumeEvidence ? `
        <section class="run-resume-evidence resume-evidence-${resumeEvidence.tone}">
          <div class="run-resume-head">
            <span>Resume evidence</span>
            <strong>${this._esc(resumeEvidence.label)}</strong>
          </div>
          <p>${this._esc(resumeEvidence.summary)}</p>
          ${resumeEvidence.reasons.length ? `
          <ul>
            ${resumeEvidence.reasons.map(reason => `<li>${this._esc(reason)}</li>`).join('')}
          </ul>` : ''}
          <small>
            ${this._esc(String(resumeEvidence.completedVisitCount))} completed visit(s)
            · ${this._esc(String(resumeEvidence.uncertainVisitCount))} uncertain
            · ${this._esc(String(resumeEvidence.durableResultCount))} durable result(s)
            · ${this._esc(String(resumeEvidence.unavailableResultCount))} unavailable
          </small>
          ${resumeEvidence.tone !== 'blocked' ? `
          <div class="run-resume-preflight-slot"
            data-preflight-slot="${this._esc(run.id)}">
            <button class="btn quiet btn-sm" type="button"
              data-resume-preflight="${this._esc(run.id)}"
              data-source-revision="${this._esc(String(run.revision))}">
              Inspect protected evidence
            </button>
            <small>Decrypts locally in main and returns redacted facts only.</small>
          </div>` : ''}
          <b>Inspection never executes or retries a workflow.</b>
        </section>` : ''}
        <section class="run-detail-section">
          <h4>Block visits <span>${visits.length}</span></h4>
          ${visits.length ? visits.map((visit, index) => `
            <div class="run-visit">
              <span class="run-visit-index">${index + 1}</span>
              <span class="run-visit-main">
                <strong>${this._esc(visit.blockType || visit.type || 'block')}</strong>
                <small>${this._esc(visit.blockId || '')}</small>
              </span>
              <span class="run-status status-${this._esc(visit.status)}">${this._esc(visit.status)}</span>
            </div>`).join('') : '<div class="run-detail-empty">No block visits were recorded.</div>'}
        </section>
        <section class="run-detail-section">
          <h4>Explicit results <span>${results.length}</span></h4>
          ${results.length ? results.map(result => `
            <div class="run-result">
              <div class="run-result-summary">
                <span>
                  <strong>${this._esc(result.name || 'result')}</strong>
                  <small>${this._esc(String(result.lanes?.length || 0))} lane(s)
                    · ${this._esc(this._formatBytes(result.byteLength))}
                    · ${this._esc(result.storage === 'memory' ? 'memory only' : 'protected')}</small>
                </span>
                <button class="btn quiet btn-sm" type="button"
                  data-producer="${this._esc(result.producerBlockId)}"
                  data-run-id="${this._esc(run.id)}" data-result-id="${this._esc(result.id)}">View</button>
              </div>
              <div class="letters hidden" id="result-body-${this._esc(result.id)}"></div>
            </div>`).join('') : '<div class="run-detail-empty">No explicit result was published.</div>'}
        </section>
        <div class="run-detail-actions">
          <button class="btn danger btn-sm" type="button" data-delete-run="${this._esc(run.id)}">Delete run</button>
        </div>`;
    } catch (error) {
      if (
        !this._runJournalView.isCurrentDetailRequest(request, runId)
      ) return;
      detail.innerHTML = `<div class="sched-empty">Could not load run detail.<br>${this._esc(error.message)}</div>`;
    }
  }

  async _revealRunResult(runId, resultId) {
    const body = document.getElementById(`result-body-${resultId}`);
    if (!body) return;
    if (body.dataset.loaded === 'true') {
      body.classList.toggle('hidden');
      return;
    }
    body.classList.remove('hidden');
    body.textContent = 'Decrypting explicit result…';
    try {
      const response = await window.api.getRunResult({ runId, resultId });
      const result = response?.result || response;
      if (!result) throw new Error('Result not found');
      body.innerHTML = this._lettersHtml(result.body);
      body.dataset.loaded = 'true';
    } catch (error) {
      body.textContent = `Result unavailable: ${error.message}`;
    }
  }

  /** Open one run at the answer it brought home. */
  async readRun(runId, producerBlockId) {
    if (runId) this._runJournalView.selectedRunId = runId;
    document.getElementById('runs-modal').classList.remove('hidden');
    await this._refreshRunJournal();
    if (!runId || this._runJournalView.selectedRunId !== runId) return;
    const wanted = [...document.querySelectorAll('#run-detail [data-result-id]')];
    const button = wanted.filter(item => item.dataset.producer === producerBlockId).pop() || wanted.pop();
    if (!button) return;
    await this._revealRunResult(runId, button.dataset.resultId);
    document.getElementById(`result-body-${button.dataset.resultId}`)?.closest('.run-result')?.scrollIntoView({ block: 'start' });
  }

  /** What the agents wrote, readable, with who wrote it and what it is worth. */
  _lettersHtml(stored) {
    const w = words();
    const letters = lettersOf(stored).map((letter) => {
      const who = letter.label ? `<header>${this.view.faceOf({ profileId: letter.profileId, agent: letter.agent }, 44)}<b>${this._esc(letter.label)}</b></header>` : '';
      const state = letter.truncated ? w.letters.cut : letter.complete ? '' : w.letters.none;
      return `<article class="letter">${who}${letter.text.trim() ? answerHtml(letter.text) : ''}${state ? `<p class="letter-note">${this._esc(state)}</p>` : ''}</article>`;
    }).join('');
    const raw = typeof stored === 'string' ? stored : JSON.stringify(stored, null, 2);
    return `<p class="letter-note untrusted-note">${this._esc(w.letters.untrusted)}</p>${letters}<details class="recorded"><summary>${this._esc(w.letters.raw)}</summary><pre class="run-result-body">${this._esc(raw)}</pre></details>`;
  }

  async _inspectRunResume(button) {
    const runId = button?.dataset?.resumePreflight;
    const sourceRevision = Number(button?.dataset?.sourceRevision);
    const slot = button?.closest('[data-preflight-slot]');
    if (!runId || !Number.isSafeInteger(sourceRevision) || !slot) return;

    button.disabled = true;
    button.textContent = 'Inspecting protected evidence…';
    try {
      const report = await window.api.preflightRunResume({ runId, sourceRevision });
      if (!slot.isConnected || this._runJournalView.selectedRunId !== runId) return;
      slot.innerHTML = this._renderResumePreflight(report);
    } catch (error) {
      if (!slot.isConnected || this._runJournalView.selectedRunId !== runId) return;
      slot.innerHTML = `
        <div class="run-preflight-error">
          Preflight unavailable: ${this._esc(error.message)}
        </div>`;
    }
  }

  _renderResumePreflight(report) {
    const preflight = describeResumePreflight(report);
    if (!preflight) return '<div class="run-preflight-error">Preflight is not applicable.</div>';
    return `
      <section class="run-resume-preflight resume-preflight-${this._esc(preflight.tone)}">
        <div class="run-resume-head">
          <span>Deep preflight · source r${this._esc(String(preflight.sourceRevision))}</span>
          <strong>${this._esc(preflight.label)}</strong>
        </div>
        <p>${this._esc(preflight.summary)}</p>
        <div class="run-preflight-stages">
          ${preflight.stages.map(item => `
          <div class="run-preflight-stage stage-${this._esc(item.state)}">
            <span>
              <strong>${this._esc(item.label)}</strong>
              <small>${this._esc(item.detail)}</small>
            </span>
            <b>${this._esc(item.stateLabel)}</b>
          </div>`).join('')}
        </div>
        ${preflight.boundary ? `<p><strong>Decision boundary:</strong> ${this._esc(preflight.boundary)}</p>` : ''}
        ${preflight.next ? `<p><strong>Next proven visit:</strong> ${this._esc(preflight.next)}</p>` : ''}
        ${preflight.reasons.length ? `
        <ul>
          ${preflight.reasons.map(reason => `<li>${this._esc(reason)}</li>`).join('')}
        </ul>` : ''}
        <b>Resume execution remains unavailable; no effect was emitted.</b>
      </section>`;
  }

  _formatJournalTime(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'Unknown time' : date.toLocaleString();
  }

  _formatBytes(value) {
    const bytes = Number(value);
    if (!Number.isFinite(bytes) || bytes < 0) return 'unknown size';
    if (bytes < 1024) return `${bytes} B`;
    return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KiB`;
  }

  /**
   * One global Escape handler for every modal. Registered once from _init()
   * so adding a modal never means adding another key listener.
   */
  _initModalDismissal() {
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      document.querySelectorAll('.modal-overlay:not(.hidden)').forEach(m => m.classList.add('hidden'));
    });
  }

  async _refreshWorkflowsList() {
    const list = document.getElementById('workflows-list');
    if (!list) return;

    let raw = [];
    try { raw = await window.api.loadWorkflow({}); } catch (_e) { raw = []; }
    this._savedWorkflowsRaw = Array.isArray(raw) ? raw : [];

    const items = this._savedWorkflowsRaw.map(w => {
      const blocks = Array.isArray(w.blocks) ? w.blocks : [];
      const sb = blocks.find(b => b?.type === 'schedule' && b.params?.datetime);
      return {
        file: w.file || '',
        id: w.id || '',
        name: (typeof w.name === 'string' && w.name.trim()) ? w.name : 'Untitled',
        count: blocks.length,
        blocks,
        scheduled: !!sb,
        datetime: sb?.params?.datetime || '',
        mode: sb?.params?.mode || 'once',
      };
    }).filter(it => it.file);

    items.sort((a, b) => a.name.localeCompare(b.name));

    if (items.length === 0) {
      list.innerHTML = `<div class="sched-empty"><b>${this._esc(words().library.none)}</b><br>${this._esc(words().library.noneHow)}</div>`;
      return;
    }

    list.innerHTML = items.map(it => {
      const isCurrent = it.id && this.workflow && it.id === this.workflow.id;
      const w = words();
      const crew = it.blocks.filter(b => b?.type === 'agentStart').length;
      let when = [crew ? w.library.agents(crew) : '', w.library.steps(it.count), isCurrent ? w.library.openNow : ''].filter(Boolean).join(' · ');
      if (it.scheduled) {
        const t = new Date(it.datetime);
        const valid = !isNaN(t.getTime());
        when += ` · ${valid ? t.toLocaleString() : 'invalid time'} (${it.mode === 'cron' ? 'Daily' : 'Once'})`;
      }
      return `
        <div class="wf-row">
          <button type="button" class="wf-main" data-file="${this._esc(it.file)}" ${isCurrent ? 'aria-current="true"' : ''}>
            ${this.view?.mini(it.blocks.map(b => ({ type: b?.type, params: b?.params || {} }))) || ''}
            <span><b class="wf-name">${this._esc(it.name)}</b><span class="wf-when">${this._esc(when)}</span></span>
          </button>
          <button type="button" class="btn quiet btn-sm wf-delete" data-delete="${this._esc(it.file)}"
            data-name="${this._esc(it.name)}">${this._esc(w.library.remove)}</button>
        </div>`;
    }).join('');
  }

  /** Open a saved workflow (by file basename) from the last-fetched list. */
  _openSavedWorkflow(file) {
    const raw = (this._savedWorkflowsRaw || []).find(w => w.file === file);
    if (!raw) return false;
    if (!this._confirmDiscardIfDirty()) return false;

    let next;
    try {
      next = this._normalizeWorkflow(raw);
    } catch (error) {
      this._termLog(`❌ Could not open "${raw.name || file}": ${error.message}`, 'stderr');
      this._flashStatus('Workflow needs a newer or compatible app version', 6000);
      return false;
    }
    this.workflow = next;
    this._workflowSourceFile = file;
    document.getElementById('workflow-name').value = this.workflow.name;
    this.renderBlocks();
    this._onWorkflowChanged();
    // Note: do NOT mark the schedule target handled here — opening an existing
    // workflow must keep its (possibly future) schedule armed. Suppression is
    // only for freshly-created/template schedules that default to "now".
    this._setDirty(false);
    this.view?.backToPlan();
    this._termLog(`📂 Opened: ${this.workflow.name} (${this.workflow.blocks.length} blocks)`, 'system');
    return true;
  }

  async _deleteSavedWorkflow(file, name) {
    if (!confirm(`Delete workflow "${name}"? This removes it from disk and cannot be undone.`)) return;
    // Resolve via the file's saved id (robust to id sanitization) before the
    // list is refreshed underneath us.
    const deleted = (this._savedWorkflowsRaw || []).find(w => w.file === file);
    try {
      await window.api.deleteWorkflow({ file });
      this._termLog(`🗑️ Deleted workflow: ${name}`, 'system');
      // If we just deleted the on-disk copy of what's open, it's now unsaved.
      if (this.workflow && deleted && deleted.id === this.workflow.id) this._setDirty(true);
    } catch (e) {
      this._termLog(`❌ Delete failed: ${e.message}`, 'stderr');
    }
    await this._refreshWorkflowsList();
    this._refreshScheduledJobs();
  }

  /** Start a blank workflow. Returns false if the user cancelled a discard. */
  _newWorkflow() {
    if (!this._confirmDiscardIfDirty()) return false;
    const dir = this._defaultDirectory || '.';
    this.workflow = this._normalizeWorkflow({
      id: `wf-${Date.now()}`, name: 'New Workflow', defaultDirectory: dir, blocks: [],
    });
    this._workflowSourceFile = null;
    document.getElementById('workflow-name').value = this.workflow.name;
    this.renderBlocks();
    this._onWorkflowChanged();
    this._setDirty(false);
    this.view?.backToPlan();
    return true;
  }

  // ── Unsaved-changes (dirty) tracking ───────────────────────

  _setDirty(val) {
    this._dirty = !!val;
    const dot = document.getElementById('dirty-dot');
    if (dot) dot.classList.toggle('hidden', !this._dirty);
    this.view?.saved();
  }

  _markDirty() {
    if (!this._dirty) this._setDirty(true);
  }

  _confirmDiscardIfDirty() {
    if (!this._dirty) return true;
    return confirm(words().confirm.discard);
  }

  // ── Initialization ─────────────────────────────────────────

  _init() {
    this.view = new WindowView(this);
    this._initEditorDrop();
    this._initToolbar();
    this._initTerminal();
    this._initResizer();
    this._initEngine();
    this.renderPalette();
    this._initScheduler();
    this._initSleep();
    this._initTemplates();
    this._initWorkflows();
    this._initRunJournal();
    this._initAgents();
    this._initModalDismissal();
    this._initVersionLabel();
    this._restoreSettings();
    this._updateEmptyState();
  }

  /** Re-apply preferences persisted by a previous session. */
  async _restoreSettings() {
    let stored;
    try {
      stored = await window.api.getSettings?.();
    } catch (_e) { return; }
    if (!stored) return;
    this.view.useSettings(stored);

    if (stored.theme) {
      const select = document.getElementById('theme-selector');
      if (select) select.value = stored.theme;
      this._applyTerminalTheme(stored.theme);
    }
    if (stored.terminalPanelWidth) {
      const panel = document.getElementById('terminal-panel');
      if (panel) this.view.terminalWidth = stored.terminalPanelWidth;
    }
    if (stored.logPaneHeight) {
      const log = document.getElementById('output-log');
      if (log) log.style.flex = `0 0 ${stored.logPaneHeight}px`;
    }
    if (this.fitAddon) this.fitAddon.fit();
  }

  /**
   * Agent accounts: routed Codex aliases discovered from ai-agent-entrypoint
   * plus this app's own env-only profiles. Starting one opens a session tab.
   */
  _initAgents() {
    if (this._isPromoCapture) {
      const badge = document.getElementById('agents-badge');
      if (badge) badge.textContent = '0';
      return;
    }
    this.agents = new AgentsUI({
      onLog: (msg, type) => this._termLog(msg, type),
      onStartSession: async (profileId, { sessionMode = 'account-shell' } = {}) => {
        const id = await this.sessions.startProfile(profileId, {
          cwd: this.workflow?.defaultDirectory || this._defaultDirectory,
          sessionMode,
        });
        if (id) this.view.openTerminal(id);
      },
      onGetOn: profileId => { this.view.close(); this.view.board(profileId); },
      onLoaded: () => { this.view.accountsLoaded(); this.sessions.renderTabs(); },
      faceOf: (profile, size) => this.view.faceOf({ profileId: profile.id, agent: profile.agent }, size),
    });
    this.agents.init();
    // Populate the badge and the block-parameter dropdown without opening the modal.
    this.agents.refresh().catch(() => {});
  }

  /** Fill the title-bar version from package.json instead of hardcoding it. */
  async _initVersionLabel() {
    const el = document.getElementById('app-version');
    if (!el) return;
    try {
      const version = await window.api.getVersion?.();
      if (version) el.textContent = `v${version}`;
    } catch (_e) { /* leave the placeholder */ }
  }

  async _loadDefaultDirectory() {
    try {
      const dir = await window.api.getDefaultDirectory?.();
      if (!dir) return;

      this._defaultDirectory = dir;
      const replaceDefaults = new Set(['', '.']);
      let changed = false;

      if (replaceDefaults.has(this.workflow.defaultDirectory)) {
        this.workflow.defaultDirectory = dir;
        changed = true;
      }

      for (const block of this.workflow.blocks) {
        if (block.type === 'directory' && replaceDefaults.has(block.params?.path || '')) {
          block.params.path = dir;
          changed = true;
        }
      }

      if (changed) {
        this.renderBlocks();
        this._onWorkflowChanged();
      }
    } catch (e) {
      console.warn('Failed to load default directory', e);
    }
  }

  _normalizeWorkflow(data = {}) {
    const { document, diagnostics } = loadWorkflowDocument(data, {
      defaultDirectory: this._defaultDirectory,
    });
    if (diagnostics.length && this.engine) {
      const repaired = diagnostics.filter(item => item.code.endsWith('-id-repaired')).length;
      if (repaired) {
        this._termLog?.(`⚠️ Repaired ${repaired} invalid or duplicate workflow id(s) while loading`, 'system');
      }
    }
    return document;
  }

  _cssEscape(value) {
    if (window.CSS && typeof window.CSS.escape === 'function') {
      return window.CSS.escape(String(value));
    }
    return String(value).replace(/["\\]/g, '\\$&');
  }

  _onWorkflowChanged() {
    if (typeof this._rebuildJobs === 'function' && Array.isArray(this._scheduledJobs)) {
      this._rebuildJobs();
    }
  }

  // ── Palette (Left Panel) ───────────────────────────────────

  /** Drawn again when the language changes. */
  renderPalette() {
    const container = document.getElementById('palette-blocks');
    container.replaceChildren();
    for (const [type, def] of Object.entries(BLOCK_TYPES)) {
      const el = renderPaletteBlock(def);
      el.addEventListener('click', () => this.view.addStop(type));
      el.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('application/x-block-type', type);
        e.dataTransfer.effectAllowed = 'copy';
        el.classList.add('dragging');
      });
      el.addEventListener('dragend', () => el.classList.remove('dragging'));
      container.appendChild(el);
    }
  }

  // ── Editor Canvas Drop Zone ────────────────────────────────

  _initEditorDrop() {
    const canvas = document.getElementById('editor-canvas');
    const list = document.getElementById('block-list');

    canvas.addEventListener('dragover', (e) => {
      // Only accept palette drags (not SortableJS internal drags)
      if (e.dataTransfer.types.includes('application/x-block-type')) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        canvas.classList.add('drag-over');
        this._placeDropMarker(list, e.clientY);
      }
    });

    canvas.addEventListener('dragleave', (e) => {
      if (!canvas.contains(e.relatedTarget)) {
        canvas.classList.remove('drag-over');
        this._removeDropMarker();
      }
    });

    canvas.addEventListener('drop', (e) => {
      e.preventDefault();
      canvas.classList.remove('drag-over');
      const type = e.dataTransfer.getData('application/x-block-type');
      const index = this._dropIndexFromY(list, e.clientY);
      this._removeDropMarker();
      if (type && Object.hasOwn(BLOCK_TYPES, type)) {
        // Drop position determines where the block lands (not always the end).
        this.addBlock(type, index);
      }
    });

    // Workflow name
    const nameInput = document.getElementById('workflow-name');
    nameInput.addEventListener('change', (e) => {
      this.workflow.name = e.target.value;
      this._onWorkflowChanged();
      this._markDirty();
    });

    // Clear all
    document.getElementById('btn-clear').addEventListener('click', () => {
      if (this.workflow.blocks.length === 0) return;
      if (confirm(words().confirm.clear)) {
        this.view.backToPlan();
        this.workflow.blocks = [];
        this.renderBlocks();
        this._onWorkflowChanged();
        this._markDirty();
      }
    });
  }

  /** Index at which a palette drop at the given Y should insert (0..length). */
  _dropIndexFromY(list, clientY) {
    const els = [...list.querySelectorAll('.workflow-block')];
    for (let k = 0; k < els.length; k++) {
      const rect = els[k].getBoundingClientRect();
      if (clientY < rect.top + rect.height / 2) return k;
    }
    return els.length; // past the last block → append
  }

  /** Show a horizontal insertion line at the prospective drop position. */
  _placeDropMarker(list, clientY) {
    if (!this._dropMarker) {
      this._dropMarker = document.createElement('div');
      this._dropMarker.className = 'drop-marker';
    }
    const els = [...list.querySelectorAll('.workflow-block')];
    const idx = this._dropIndexFromY(list, clientY);
    if (idx >= els.length) list.appendChild(this._dropMarker);
    else list.insertBefore(this._dropMarker, els[idx]);
  }

  _removeDropMarker() {
    if (this._dropMarker && this._dropMarker.parentNode) {
      this._dropMarker.parentNode.removeChild(this._dropMarker);
    }
  }

  // ── Bottom Toolbar ─────────────────────────────────────────

  _initToolbar() {
    document.getElementById('btn-run').addEventListener('click', () => this.runWorkflow());
    document.getElementById('btn-stop').addEventListener('click', () => this.engine.abort());
    document.getElementById('btn-save').addEventListener('click', () => this.saveWorkflow());
    document.getElementById('btn-load').addEventListener('click', () => this._openWorkflowsModal());
    document.getElementById('btn-export').addEventListener('click', () => this.exportWorkflow());

    const themeSelect = document.getElementById('theme-selector');
    if (themeSelect) {
      themeSelect.addEventListener('change', (e) => {
        this._applyTerminalTheme(e.target.value);
        // Remember the choice; it used to reset to PowerShell Blue on every launch.
        window.api.updateSettings?.({ theme: e.target.value }).catch(() => {});
      });
    }

    document.getElementById('btn-clear-log').addEventListener('click', () => {
      const log = document.getElementById('output-log');
      log.innerHTML = '';
      this._appendLog('🧹 Log cleared.', 'system');
    });

    document.getElementById('btn-clear-terminal').addEventListener('click', () => {
      this.sessions.clearActive();
    });

    // Tab switching
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        document.querySelectorAll('.tab-btn').forEach(b => { b.classList.remove('active'); b.setAttribute('aria-pressed', 'false'); });
        btn.classList.add('active');
        btn.setAttribute('aria-pressed', 'true');
        const logPane = document.getElementById('output-log');
        const termPane = document.getElementById('terminal-output');
        const resizerH = document.getElementById('resizer-h');
        if (tab === 'log') {
          logPane.style.display = 'block';
          resizerH.style.display = 'block';
          termPane.style.flex = '1';
        } else {
          logPane.style.display = 'none';
          resizerH.style.display = 'none';
          termPane.style.flex = '1';
        }
        if (this.fitAddon) this.fitAddon.fit();
      });
    });
  }

  // ── Engine Callbacks ───────────────────────────────────────

  _initEngine() {
    const engine = this.engine;
    this._runSessionIds = new Set();
    this._visualizedRunId = null;

    engine.onLog = (msg, type) => this._termLog(msg, type);
    const view = this.view;

    // Every PTY a run opens gets a tab, and is remembered so the *next* run
    // can close it without touching sessions started by hand.
    engine.onSessionSpawned = (meta) => {
      this._runSessionIds.add(meta.id);
      this.sessions.adopt(meta);
      view.event({ type: 'spawned', sessionId: meta.id });
    };
    engine.onAgentPrompted = ({ sessionId, handoff, fanout }) => view.event({
      type: 'sent', sessionIds: [sessionId], handoff: handoff && !fanout,
    });
    engine.onAgentWaitEnd = ({ sessionId, reason }) => view.event({ type: 'waited', sessionId, reason });

    engine.onBlockStart = (index, blockId) => {
      const running = view.blocks.find(block => block.id === blockId);
      view.event({ type: 'block-start', blockId, kind: running?.type, resultName: String(running?.params.resultName || '').trim() });
      if (!this._visualizedRunId || this.workflow?.id !== this._visualizedRunId) return;
      this._forEachBlock(el => el.classList.remove('executing'));
      const el = blockId ? this._blockElById(blockId) : this._blockElAt(index);
      if (el) {
        el.classList.remove('done', 'error');
        el.classList.add('executing');
      }
    };

    engine.onBlockEnd = (index, ok, blockId) => {
      view.event({ type: 'block-end', blockId, ok });
      if (!this._visualizedRunId || this.workflow?.id !== this._visualizedRunId) return;
      const el = blockId ? this._blockElById(blockId) : this._blockElAt(index);
      if (el) {
        el.classList.remove('executing');
        el.classList.add(ok ? 'done' : 'error');
      }
    };

    engine.onComplete = (success, outcome = {}) => {
      const completedRunId = outcome.runId || engine.runId;
      const completedVisualId = this._visualizedRunId;
      const stopped = outcome.status === 'stopped';
      // Restore toolbar
      document.getElementById('btn-run').classList.remove('hidden');
      document.getElementById('btn-stop').classList.add('hidden');

      // Status badge
      const badge = document.getElementById('workflow-status');
      badge.textContent = success ? 'Done' : (stopped ? 'Stopped' : 'Error');
      badge.className = `workflow-status ${success ? '' : 'error'}`;

      // Status indicator
      const dot = document.getElementById('status-indicator');
      dot.className = `status-indicator ${success ? '' : 'error'}`;
      document.getElementById('status-text').textContent = success
        ? 'Completed'
        : (stopped ? 'Stopped' : 'Failed');

      view.event({ type: 'complete', status: outcome.status || (success ? 'completed' : 'failed') });

      if (!document.getElementById('runs-modal')?.classList.contains('hidden')) {
        this._refreshRunJournal();
      }

      // Reset visual states after a delay
      setTimeout(() => {
        // A newer run may have started during this four-second result window.
        // Its status and block decorations belong to it, not this old timer.
        if (engine.isRunning || engine.runId !== completedRunId) return;
        if (completedVisualId && this.workflow?.id === completedVisualId) {
          this._forEachBlock((el) => {
            el.classList.remove('done', 'error', 'executing');
          });
          this._clearRunBadges();
        }
        if (this._visualizedRunId === completedVisualId) this._visualizedRunId = null;
        badge.textContent = 'Idle';
        badge.className = 'workflow-status';
        dot.className = 'status-indicator';
        document.getElementById('status-text').textContent = 'Ready';
      }, 4000);
    };

    engine.onStatusChange = (status) => {
      document.getElementById('status-text').textContent = status;
    };

    engine.onLoopIteration = (loopIndex, iter, total, done, blockId) => {
      if (!this._visualizedRunId || this.workflow?.id !== this._visualizedRunId) return;
      const el = blockId ? this._blockElById(blockId) : this._blockElAt(loopIndex);
      if (!el) return;
      const header = el.querySelector('.block-header');
      if (!header) return;
      let badge = header.querySelector('.loop-iter');
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'loop-iter';
        header.appendChild(badge);
      }
      badge.textContent = `${iter}/${total}`;
      badge.classList.toggle('done', !!done);
      if (!done) {
        document.getElementById('status-text').textContent = `🔄 Loop ${iter}/${total}`;
      }
    };

    engine.onAgentJoinProgress = ({ blockId, index, ready, total, session, reason, came }) => {
      view.event({ type: 'join', sessionId: session?.id, reason, came });
      if (!this._visualizedRunId || this.workflow?.id !== this._visualizedRunId) return;
      const el = blockId ? this._blockElById(blockId) : this._blockElAt(index);
      const header = el?.querySelector('.block-header');
      if (!header) return;
      let badge = header.querySelector('.agent-join-progress');
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'agent-join-progress';
        header.appendChild(badge);
      }
      badge.textContent = `${ready}/${total} ready`;
      badge.classList.toggle('done', total > 0 && ready >= total);
    };
  }

  /** Remove transient loop/join badges left on blocks after a run. */
  _clearRunBadges() {
    document
      .querySelectorAll('.workflow-block .loop-iter, .workflow-block .agent-join-progress')
      .forEach(badge => badge.remove());
  }

  // ── Block CRUD ─────────────────────────────────────────────

  addBlock(type, insertIndex = -1) {
    const block = createBlock(type);

    // Adding a Loop also seeds its matching End Loop so the pair stays balanced;
    // the user drags the blocks to repeat in between them.
    const extra = type === 'loop' ? [block, createBlock('loopEnd')] : [block];

    if (insertIndex >= 0 && insertIndex < this.workflow.blocks.length) {
      this.workflow.blocks.splice(insertIndex, 0, ...extra);
    } else {
      this.workflow.blocks.push(...extra);
    }

    this.renderBlocks();
    this._onWorkflowChanged();
    this._markDirty();
    this._markScheduleBlockTargetHandled(block);
    this._scrollToBlock(block.id);
    return block;
  }

  removeBlock(id) {
    this.workflow.blocks = this.workflow.blocks.filter(b => b.id !== id);
    for (const block of this.workflow.blocks) {
      if (block.type === 'agentSend' && block.params?.handoffFrom === id) {
        block.params.handoffFrom = '';
      }
    }
    this.renderBlocks();
    this._onWorkflowChanged();
    this._markDirty();
  }

  duplicateBlock(id) {
    const idx = this.workflow.blocks.findIndex(b => b.id === id);
    if (idx === -1) return;

    const original = this.workflow.blocks[idx];
    const copy = createBlock(original.type);
    copy.params = { ...original.params };

    this.workflow.blocks.splice(idx + 1, 0, copy);
    this.renderBlocks();
    this._onWorkflowChanged();
    this._markDirty();
    this._markScheduleBlockTargetHandled(copy);
    this._scrollToBlock(copy.id);
  }

  // ── Render All Blocks ──────────────────────────────────────

  renderBlocks() {
    const list = document.getElementById('block-list');
    list.innerHTML = '';

    // Indent blocks by their loop-nesting depth so the body of a Loop reads as
    // a visually nested group between its Loop and End Loop markers; flag any
    // structurally broken loop markers.
    const { depths, errors, unmatched } = analyzeLoops(this.workflow.blocks);
    const unmatchedSet = new Set(unmatched);

    this.workflow.blocks.forEach((block, i) => {
      // Add connector line between blocks, indented to follow the loop body
      // so the nesting rail reads as continuous.
      if (i > 0) {
        const conn = document.createElement('div');
        conn.className = 'block-connector';
        list.appendChild(conn);
      }

      const el = renderWorkflowBlock(block, i, this.workflow.blocks);
      if (!el) return;
      const depth = depths[i] || 0;
      if (depth > 0) {
        el.classList.add('nested');
        el.style.setProperty('--depth', Math.min(depth, 6));
      }
      if (unmatchedSet.has(i)) {
        el.classList.add('unmatched');
        el.title = block.type === 'loop'
          ? 'This Loop has no matching “End Loop” — its body will be skipped at run time.'
          : 'This “End Loop” has no matching Loop — it will be ignored at run time.';
      }
      this._attachBlockEvents(el, block);
      list.appendChild(el);
    });

    const handoffWarnings = analyzeHandoffPolicies(this.workflow.blocks)
      .map(warning => warning.message);
    this._renderLoopValidation([...errors, ...handoffWarnings]);

    this.unmatchedLoops = unmatched;
    this._updateEmptyState();
    this._initSortable();
    this.view?.refresh();
  }

  /** Put a new list of blocks in place: boarding, moving a stop, undo. */
  replaceBlocks(blocks, { quiet = false } = {}) {
    this.workflow.blocks = blocks;
    this.renderBlocks();
    this._onWorkflowChanged();
    if (!quiet) this._markDirty();
  }

  /** Change one value from outside its form, and keep the form in step. */
  setParam(blockId, key, value) {
    const block = this.workflow.blocks.find(b => b.id === blockId);
    if (!block || block.params[key] === value) return;
    block.params[key] = value;
    const input = this._blockElById(blockId)?.querySelector(`[data-param="${key}"]`);
    if (input) input.value = value;
    this._markDirty();
  }

  /** Show/hide the loop structure validation banner above the block list. */
  _renderLoopValidation(errors) {
    const banner = document.getElementById('loop-validation');
    if (!banner) return;
    if (!errors || errors.length === 0) {
      banner.classList.add('hidden');
      banner.textContent = '';
      return;
    }
    const head = errors.length === 1
      ? '⚠ 1 workflow structure issue:'
      : `⚠ ${errors.length} workflow structure issues:`;
    banner.textContent = `${head} ${errors.join(' · ')}`;
    banner.classList.remove('hidden');
  }

  _attachBlockEvents(el, block) {
    // Delete
    el.querySelector('.block-action-btn.delete')
      ?.addEventListener('click', () => this.removeBlock(block.id));

    // Duplicate
    el.querySelector('.block-action-btn.duplicate')
      ?.addEventListener('click', () => this.duplicateBlock(block.id));

    // Reorder without a mouse
    for (const [name, by] of [['earlier', -1], ['later', 1]]) {
      el.querySelector(`.block-action-btn.${name}`)?.addEventListener('click', () => {
        const blocks = [...this.workflow.blocks];
        const from = blocks.findIndex(b => b.id === block.id);
        const to = from + by;
        if (from < 0 || to < 0 || to >= blocks.length) return;
        blocks.splice(to, 0, ...blocks.splice(from, 1));
        this.replaceBlocks(blocks);
        this._blockElById(block.id)?.querySelector(`.block-action-btn.${name}`)?.focus();
      });
    }

    // Seconds and minutes on screen, exact milliseconds in the file
    el.querySelectorAll('[data-human]').forEach(field => {
      const key = field.dataset.human;
      const exact = el.querySelector(`[data-param="${key}"]`);
      const unit = el.querySelector(`[data-human-unit="${key}"]`);
      const write = () => {
        if (field.value.trim() === '' || !Number.isFinite(Number(field.value))) return;
        exact.value = String(unitToMs(field.value, unit.value));
        exact.dataset.touched = '1';
        exact.dispatchEvent(new Event('change'));
      };
      field.addEventListener('change', write);
      unit.addEventListener('change', write);
    });

    // Parameter inputs
    el.querySelectorAll('[data-param]').forEach(input => {
      const key = input.dataset.param;
      const handler = () => {
        input.dataset.touched = '1';
        if (input.dataset.singleLine !== undefined) singleLine(input);
        if (input.type === 'checkbox') {
          block.params[key] = input.checked;
        } else if (input.type === 'number') {
          block.params[key] = Number(input.value);
        } else {
          block.params[key] = input.value;
        }
        this._markDirty();
        if (block.type === 'schedule') this._onWorkflowChanged();
        this.view?.road();
        if (key === 'profileId') this.view?.scene();
      };
      input.addEventListener('change', handler);
      if ((block.type === 'agentJoin' && key === 'resultName') || key === 'handoffFrom' || (block.type === 'agentStart' && key === 'profileId')) {
        input.addEventListener('change', () => this.renderBlocks());
      }
      if (input.type === 'text' || input.tagName === 'TEXTAREA') {
        input.addEventListener('input', handler);
      }
    });

    // Browse directory button
    el.querySelectorAll('.browse-dir-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const dir = await window.api.selectDirectory();
        if (dir) {
          const key = btn.dataset.param;
          block.params[key] = dir;
          const input = el.querySelector(`input[data-param="${key}"]`);
          if (input) input.value = dir;
          this._markDirty();
          if (block.type === 'schedule') this._onWorkflowChanged();
          this.view?.road();
        }
      });
    });

    el.querySelectorAll('.set-now-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.param;
        const value = currentDateTimeLocalValue();
        block.params[key] = value;
        const input = el.querySelector(`input[data-param="${key}"]`);
        if (input) input.value = value;
        this._markDirty();
        if (block.type === 'schedule') {
          this._onWorkflowChanged();
          this._markScheduleBlockTargetHandled(block);
          this._flashStatus('Schedule set to now');
        }
        this.view?.road();
      });
    });
  }

  // ── SortableJS ─────────────────────────────────────────────

  _initSortable() {
    if (this.sortable) {
      this.sortable.destroy();
      this.sortable = null;
    }

    const list = document.getElementById('block-list');

    if (typeof Sortable === 'undefined' || this.workflow.blocks.length === 0) return;

    this.sortable = new Sortable(list, {
      handle: '.drag-handle',
      animation: 200,
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      ghostClass: 'sortable-ghost',
      chosenClass: 'sortable-chosen',
      dragClass: 'sortable-drag',
      // Filter out connector elements
      draggable: '.workflow-block',
      onEnd: (evt) => {
        // SortableJS moved DOM elements; we need to sync our data model.
        // Because connectors are interspersed, compute real block indices.
        const blockEls = [...list.querySelectorAll('.workflow-block')];
        const newOrder = blockEls.map(el => el.dataset.blockId);

        // Rebuild blocks array in the new order
        const blockMap = new Map(this.workflow.blocks.map(b => [b.id, b]));
        this.workflow.blocks = newOrder.map(id => blockMap.get(id)).filter(Boolean);

        // Re-render to fix connectors and step numbers
        this.renderBlocks();
        this._onWorkflowChanged();
        this._markDirty();
      }
    });
  }

  // ── Workflow Execution ─────────────────────────────────────

  async runWorkflow(note = null, {
    workflow = null,
    visualize = true,
    trigger = null,
  } = {}) {
    const sourceWorkflow = workflow || this.workflow;
    if (!sourceWorkflow || sourceWorkflow.blocks.length === 0) {
      this._flashStatus('No blocks to run');
      return;
    }
    if (this._runStartPending) {
      this._flashStatus('A run is already starting');
      return;
    }
    if (this.engine.isRunning) {
      this._flashStatus('A run is already active — use Stop first');
      return;
    }

    // Only the editor-owned document has live DOM params. Scheduled workflows
    // arrive as already-normalized documents and must never replace or clear
    // an unrelated dirty editor.
    if (!workflow) this._syncParams();

    this._runStartPending = true;
    let runPlan;
    let journalRun = null;
    let engineStarted = false;
    try {
      assertValidResultReferences(sourceWorkflow.blocks);
      runPlan = createRunSnapshot(sourceWorkflow);
      if (!window.api.startRunJournal) {
        throw new Error('Run Journal is unavailable in this build');
      }
      journalRun = await window.api.startRunJournal({
        workflow: runPlan,
        trigger: trigger || (workflow ? { kind: 'scheduled' } : { kind: 'manual' }),
        opId: this._operationId('run-start'),
      });
      if (!journalRun?.id) throw new Error('Run Journal did not return a run id');

      // Close only the sessions a *previous run* opened. Sessions you started
      // yourself from the Agents panel are left alone — killing a logged-in
      // agent because a workflow happened to start would be hostile.
      this._closePreviousRunSessions();

      document.getElementById('output-log').replaceChildren();
      this._clearRunBadges();
      if (note) this._appendLog(note, 'system');

      this._visualizedRunId = visualize ? runPlan.id : null;
      this.view.startRun(runPlan, { foreign: !visualize, runId: journalRun.id });

      // Toggle buttons
      document.getElementById('btn-run').classList.add('hidden');
      document.getElementById('btn-stop').classList.remove('hidden');

      // Status badge
      const badge = document.getElementById('workflow-status');
      badge.textContent = 'Running';
      badge.className = 'workflow-status running';

      const dot = document.getElementById('status-indicator');
      dot.className = 'status-indicator running';

      // execute() sets its running flag synchronously before its first await.
      // Keep the app-level gate until ownership of the journal has transferred
      // to the engine, so concurrent clicks/ticks cannot create a second run.
      const execution = this.engine.execute(runPlan.blocks, runPlan.defaultDirectory, {
        runId: journalRun.id,
        journal: true,
      });
      engineStarted = this.engine.isRunning && this.engine.runId === journalRun.id;
      if (!engineStarted) throw new Error('The execution engine did not accept the journal run');
      this._runStartPending = false;
      await execution;
    } catch (err) {
      if (!engineStarted && journalRun?.id) {
        try {
          await window.api.finishRunJournal({
            runId: journalRun.id,
            status: 'cancelled',
            opId: this._operationId('run-start-cancel'),
          });
        } catch (journalError) {
          this._termLog(
            `❌ Unstarted Run Journal cancellation failed: ${journalError.message}`,
            'stderr'
          );
        }
      }
      this._termLog(
        `❌ ${engineStarted ? 'Run failed' : 'Run did not start'}: ${err.message}`,
        'stderr'
      );
      document.getElementById('btn-run').classList.remove('hidden');
      document.getElementById('btn-stop').classList.add('hidden');
      const badge = document.getElementById('workflow-status');
      badge.textContent = 'Error';
      badge.className = 'workflow-status error';
      const dot = document.getElementById('status-indicator');
      dot.className = 'status-indicator error';
      document.getElementById('status-text').textContent = 'Failed';
      this._flashStatus(`${engineStarted ? 'Run failed' : 'Run did not start'}: ${err.message}`, 8000);
    } finally {
      this._runStartPending = false;
    }
  }

  /**
   * Close the sessions the last workflow run opened, leaving manually started
   * ones untouched. Before multi-session this was a blanket killAllProcesses().
   */
  _closePreviousRunSessions() {
    for (const id of this._runSessionIds || []) {
      if (this.sessions.has(id)) this.sessions.close(id);
    }
    this._runSessionIds = new Set();
  }

  /**
   * Catch a field that was typed into but never left. Only fields somebody
   * touched are read back: opening and saving a workflow must not rewrite a
   * value this form cannot show exactly.
   */
  _syncParams() {
    document.querySelectorAll('.workflow-block').forEach(el => {
      const id = el.dataset.blockId;
      const block = this.workflow.blocks.find(b => b.id === id);
      if (!block) return;

      el.querySelectorAll('input[data-param], select[data-param], textarea[data-param]').forEach(input => {
        if (!input.dataset.touched && input !== document.activeElement) return;
        const key = input.dataset.param;
        if (input.type === 'checkbox') {
          block.params[key] = input.checked;
        } else if (input.type === 'number') {
          block.params[key] = Number(input.value);
        } else {
          block.params[key] = input.value;
        }
      });
    });
  }

  // ── Save / Load / Export ───────────────────────────────────

  async saveWorkflow() {
    this._syncParams();
    this.workflow = this._normalizeWorkflow({
      ...this.workflow,
      name: document.getElementById('workflow-name').value,
    });
    document.getElementById('workflow-name').value = this.workflow.name;
    this.renderBlocks();
    this._onWorkflowChanged();

    try {
      const path = await window.api.saveWorkflow({
        workflow: this.workflow,
        file: this._workflowSourceFile,
      });
      this._workflowSourceFile ||= String(path).split(/[\\/]/).pop() || null;
      this._termLog(`💾 Saved → ${path}`, 'system');
      this._setDirty(false);
      // Promote exactly what was persisted into the schedule cache now. This
      // avoids a short window where a just-saved due job could execute the
      // previous disk snapshot while the periodic refresh is still pending.
      const persisted = this._normalizeWorkflow(this.workflow);
      this._diskJobs = this._diskJobs.filter(wf => wf.id !== persisted.id);
      if (this._scheduleOf(persisted)) this._diskJobs.push(persisted);
      this._rebuildJobs();
      this._flashStatus('Saved');
    } catch (err) {
      this._termLog(`❌ Save failed: ${err.message}`, 'stderr');
    }
  }

  async loadWorkflow() {
    try {
      if (!this._confirmDiscardIfDirty()) return;
      const filePath = await window.api.openFileDialog();
      if (!filePath) return;

      const data = await window.api.loadWorkflow({ filePath });
      if (!data) return;

      this.workflow = this._normalizeWorkflow(data);
      // Importing from an arbitrary path creates a new managed copy on Save;
      // it must not claim a same-named file in the app's workflow store.
      this._workflowSourceFile = null;
      document.getElementById('workflow-name').value = this.workflow.name || 'Loaded';
      this.renderBlocks();
      this._onWorkflowChanged();
      // Keep an imported workflow's schedule armed (don't suppress its target).
      this._setDirty(false);
      this.view?.backToPlan();
      this._termLog(`📂 Loaded: ${this.workflow.name} (${this.workflow.blocks.length} blocks)`, 'system');
    } catch (err) {
      this._termLog(`❌ Load failed: ${err.message}`, 'stderr');
    }
  }

  async exportWorkflow() {
    this._syncParams();
    this.workflow = this._normalizeWorkflow(this.workflow);
    document.getElementById('workflow-name').value = this.workflow.name;
    this.renderBlocks();
    this._onWorkflowChanged();

    try {
      const filePath = await window.api.saveFileDialog();
      if (!filePath) return;

      await window.api.saveWorkflow({ workflow: this.workflow, filePath });
      this._termLog(`📤 Exported → ${filePath}`, 'system');
    } catch (err) {
      this._termLog(`❌ Export failed: ${err.message}`, 'stderr');
    }
  }

  // ── Terminal Output ────────────────────────────────────────

  _initTerminal() {
    // Terminals are owned by the SessionManager: one xterm per live PTY, all
    // rendering in the background, only the active tab visible. `activeProcessId`
    // stays as the "session the engine and keyboard target" so the engine and
    // saved workflows keep working unchanged.
    this.sessions = new SessionManager({
      onLog: (msg, type) => this._termLog(msg, type),
      faceOf: (meta, size) => this.view.faceOf(meta, size),
      onActiveChange: (id) => {
        this.activeProcessId = id;
        this._renderSessionMeta();
        this.sessionPromptSchedules?.render();
      },
    });
    this.sessions.mount({
      stack: document.getElementById('terminal-output'),
      tabs: document.getElementById('session-tabs'),
      target: document.getElementById('quick-target'),
    });
    this._applyTerminalTheme('ps'); // default until settings load

    // The app owns the single, persistent set of process IPC listeners.
    // They are registered exactly once here and never removed, so terminals
    // keep rendering across multiple workflow runs.
    window.api.onProcessOutput((data) => {
      if (data.stream === 'stdout' || data.stream === 'stderr') {
        this.sessions.handleOutput(data);
        this.view.output(data.id, data.data);
      }
    });

    window.api.onProcessExit((data) => {
      this.sessions.handleExit(data);
      if (this.engine) this.engine.handleProcessExit(data);
      this.view.event({ type: 'exit', sessionId: data.id });
    });

    window.api.onProcessError((data) => {
      if (this.engine) this.engine.handleProcessError(data);
    });

    window.api.onSessionStatus?.((meta) => {
      this.sessions.handleStatus(meta);
      this.sessionPromptSchedules?.render();
    });

    this._initQuickSend();

    // Start a plain shell so the terminal is interactive on load. Authentic
    // promo capture is deliberately inert: it renders the real components
    // without launching a PTY or reading any account source.
    if (!this._isPromoCapture) this._spawnDefaultShell();
  }

  /** Whose terminal this is, and how sure the app is of the account. */
  _renderSessionMeta() {
    const el = document.getElementById('session-meta');
    const meta = this.sessions?.activeMeta;
    if (!el) return;
    const profile = this.agents?.allProfiles().find(p => p.id === meta?.profileId);
    const { make } = meta ? this.view.who(meta.profileId) : {};
    el.textContent = !meta ? '' : [
      profile ? make : meta.label,
      meta.assurance ? `${meta.assurance.slice(0, 2)}: ${profile?.assuranceLabel || ASSURANCE_WORDS[meta.assurance] || meta.assurance}` : '',
    ].filter(Boolean).join(' · ');
  }

  /** The active session's xterm. Engine and toolbar read cols/rows from this. */
  get term() { return this.sessions?.activeTerm || null; }
  get fitAddon() { return this.sessions?.activeFitAddon || null; }

  // ── Quick Send ─────────────────────────────────────────────
  // Fire an ad-hoc command or prompt at one session, every session of one
  // agent, or all of them, using the same human-paced typing the engine uses.

  _initQuickSend() {
    const input = document.getElementById('quick-input');
    const target = document.getElementById('quick-target');
    const button = document.getElementById('btn-quick-send');

    const send = async () => {
      const text = input?.value ?? '';
      if (!text.trim()) return;
      const selector = target?.value || TARGET_ACTIVE;
      const ids = this.sessions.resolveTargets(selector);
      if (ids.length === 0) {
        this._flashStatus('No live session to send to');
        return;
      }

      input.value = '';
      input.disabled = true;
      if (button) button.disabled = true;
      try {
        const delivered = await this.sessions.sendTo(selector, text);
        if (delivered.length) {
          this._appendLog(`▸ Sent to ${delivered.join(', ')}: ${text}`, 'input-echo');
        }
      } finally {
        input.disabled = false;
        if (button) button.disabled = false;
        input.focus();
      }
    };

    button?.addEventListener('click', send);
    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        send();
      }
    });
  }

  async _spawnDefaultShell() {
    try {
      const id = 'default-shell-' + Date.now();
      const result = await window.api.executeCommand({
        id,
        command: '', // Empty command drops into an interactive PowerShell session
        cwd: this.workflow?.defaultDirectory || this._defaultDirectory || '.',
        cols: 80,
        rows: 24,
      });
      if (result.error) throw new Error(result.error);
      this.sessions.adopt({
        id: result.id,
        label: 'Shell',
        agent: 'shell',
        assurance: 'L0-native',
        status: 'running',
      });
    } catch (e) {
      console.error('Failed to start default shell', e);
    }
  }

  _applyTerminalTheme(themeName) {
    if (!this.sessions) return;
    const baseColors = {
      black: '#0c0c0c', red: '#c50f1f', green: '#13a10e', yellow: '#c19c00',
      blue: '#3b78ff', magenta: '#881798', cyan: '#3a96dd', white: '#cccccc',
      brightBlack: '#767676', brightRed: '#e74856', brightGreen: '#16c60c',
      brightYellow: '#f9f1a5', brightBlue: '#3b78ff', brightMagenta: '#b4009e',
      brightCyan: '#61d6d6', brightWhite: '#f2f2f2'
    };
    
    let theme;
    if (themeName === 'dark') {
      theme = { ...baseColors, background: '#0c0c0c', foreground: '#cccccc', cursor: '#ffffff', selectionBackground: '#264f78' };
    } else if (themeName === 'light') {
      theme = { ...baseColors, background: '#ffffff', foreground: '#333333', cursor: '#000000', selectionBackground: '#cce2ff' };
    } else {
      // ps default
      theme = { ...baseColors, background: '#012456', foreground: '#f2f2f2', cursor: '#ffffff', selectionBackground: '#264f78' };
    }
    document.documentElement.style.setProperty('--tty', theme.background);
    // Applies to every session's terminal, present and future.
    this.sessions.setTheme(theme);
  }

  _initResizer() {
    // Every binding the shared mousemove/mouseup handlers close over is
    // declared up front — the handlers below run long after this function
    // returns, but keeping the declarations first makes that obvious instead
    // of relying on hoisting order.
    const resizer = document.getElementById('resizer');            // editor ↔ right panel
    const terminalPanel = document.getElementById('terminal-panel');
    const resizerH = document.getElementById('resizer-h');         // log ↔ terminal
    const logPane = document.getElementById('output-log');
    let isResizingV = false;
    let isResizingH = false;

    resizer.addEventListener('mousedown', (e) => {
      isResizingV = true;
      resizer.classList.add('dragging');
      document.body.style.cursor = 'col-resize';
      e.preventDefault();
    });

    resizerH.addEventListener('mousedown', (e) => {
      isResizingH = true;
      resizerH.classList.add('dragging');
      document.body.style.cursor = 'row-resize';
      e.preventDefault();
    });

    document.addEventListener('mousemove', (e) => {
      if (isResizingV) {
        const newWidth = document.body.clientWidth - e.clientX;
        if (newWidth >= 220 && newWidth <= document.body.clientWidth - 300) {
          this.view.terminalWidth = newWidth;
          this.view.measure();
          this.view.stage.kick();
          if (this.fitAddon) this.fitAddon.fit();
        }
      }
      if (isResizingH) {
        const panelRect = terminalPanel.getBoundingClientRect();
        const headerH = (logPane.offsetTop);
        const offset = e.clientY - panelRect.top - headerH;
        const maxH = panelRect.height - headerH - 84; // leave room for terminal
        if (offset >= 40 && offset <= maxH) {
          logPane.style.flex = `0 0 ${offset}px`;
          if (this.fitAddon) this.fitAddon.fit();
        }
      }
    });

    document.addEventListener('mouseup', () => {
      if (isResizingV) {
        isResizingV = false;
        this.view.terminalWidth ??= terminalPanel.offsetWidth;
        resizer.classList.remove('dragging');
        document.body.style.cursor = 'default';
        if (this.fitAddon) {
          this.fitAddon.fit();
          if (this.engine && this.engine.currentProcessId && this.term) {
            window.api.resizeProcess({
              id: this.engine.currentProcessId,
              cols: this.term.cols,
              rows: this.term.rows
            }).catch(() => {});
          }
        }
        window.api.updateSettings?.({ terminalPanelWidth: this.view.terminalWidth }).catch(() => {});
      }
      if (isResizingH) {
        isResizingH = false;
        resizerH.classList.remove('dragging');
        document.body.style.cursor = 'default';
        if (this.fitAddon) this.fitAddon.fit();
        window.api.updateSettings?.({ logPaneHeight: logPane.offsetHeight }).catch(() => {});
      }
    });
  }

  // ── Scheduler & Countdown Board ────────────────────────────
  // Tracks EVERY scheduled workflow (saved on disk + the one being edited),
  // shows a live per-workflow countdown, and auto-runs each when its time
  // arrives. A workflow is "scheduled" when it contains a Schedule block
  // with a datetime.

  _initScheduler() {
    this._scheduledJobs = [];   // [{ id, name, datetime, mode, workflow, isCurrent }]
    this._diskJobs = [];        // cached workflows loaded from disk
    this._firedTargets = {};    // jobId → the target timestamp we already fired
    this._keepAwake = false;    // whether we've asked main to hold off sleep
    this._lastDiskRefresh = 0;
    this._refreshingSchedules = null;
    // Fire even if a tick lands up to 5 min late (tolerates throttling / brief
    // sleep). Also bounds staleness so ancient schedules don't fire on load.
    this._graceMs = DEFAULT_GRACE_MS;

    const modal = document.getElementById('schedule-modal');
    this.sessionPromptSchedules = new SessionPromptSchedulesUI({
      api: window.api,
      getActiveSession: () => this.sessions?.activeMeta || null,
      getSession: id => this.sessions?.metaFor(id) || null,
      onLog: (message, type) => this._termLog(message, type),
    });
    this.sessionPromptSchedules.init();
    const openModal = () => {
      this._refreshScheduledJobs();
      this.sessionPromptSchedules.selectActiveTarget();
      this.sessionPromptSchedules.refresh();
      modal?.classList.remove('hidden');
    };
    const closeModal = () => modal?.classList.add('hidden');

    document.getElementById('btn-schedules')?.addEventListener('click', openModal);
    document.getElementById('btn-close-schedules')?.addEventListener('click', closeModal);
    document.getElementById('btn-refresh-schedules')?.addEventListener('click', () => {
      this._refreshScheduledJobs();
      this.sessionPromptSchedules.refresh();
    });
    modal?.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

    this._refreshScheduledJobs();
    // Renderer-side ticker (1s) for smooth countdown display...
    this._scheduleTimer = setInterval(() => this._tickSchedules(), 1000);
    // ...plus a main-process heartbeat that keeps firing even when the window
    // is hidden in the tray or the screen is locked (Chromium would otherwise
    // throttle the renderer timer above).
    window.api.onSchedulerTick(() => this._tickSchedules());
  }

  /** Returns the first schedule block (with a datetime) of a workflow, or null. */
  _scheduleOf(wf) {
    const blocks = wf?.blocks || [];
    return blocks.find(b => b.type === 'schedule' && b.params && b.params.datetime) || null;
  }

  /** Reload scheduled workflows from disk, merge with the current one, re-render. */
  async _refreshScheduledJobs() {
    if (this._refreshingSchedules) return this._refreshingSchedules;

    this._refreshingSchedules = (async () => {
      try {
        const all = await window.api.loadWorkflow({});
        this._diskJobs = [];
        const scheduledIds = new Set();
        for (const raw of (Array.isArray(all) ? all : [])) {
          try {
            const wf = this._normalizeWorkflow(raw);
            if (!this._scheduleOf(wf)) continue;
            if (scheduledIds.has(wf.id)) {
              this._termLog(
                `⚠️ Scheduled workflow "${raw?.name || raw?.file || 'unknown'}" was skipped: duplicate workflow id "${wf.id}"`,
                'stderr'
              );
              continue;
            }
            scheduledIds.add(wf.id);
            this._diskJobs.push(wf);
          } catch (error) {
            this._termLog(
              `⚠️ Scheduled workflow "${raw?.name || raw?.file || 'unknown'}" was skipped: ${error.message}`,
              'stderr'
            );
          }
        }
      } catch (e) {
        this._diskJobs = [];
      } finally {
        this._lastDiskRefresh = Date.now();
        this._rebuildJobs();
        this._refreshingSchedules = null;
      }
    })();

    return this._refreshingSchedules;
  }

  /** Build the merged job list (disk ∪ current workflow) and render it. */
  _rebuildJobs() {
    const jobs = [];
    // A persisted workflow is the schedule authority for its id. Dirty editor
    // changes remain visible in the editor but affect only a later save/run.
    for (const wf of mergeScheduledWorkflowSources(this._diskJobs, this.workflow)) {
      const sb = this._scheduleOf(wf);
      if (!sb) continue;
      jobs.push({
        id: wf.id,
        name: wf.name || 'Untitled',
        datetime: sb.params.datetime,
        mode: sb.params.mode || 'once',
        workflow: wf,
        isCurrent: !!(this.workflow && wf.id === this.workflow.id),
      });
    }
    this._scheduledJobs = jobs;
    this._renderScheduleList();
  }

  /** Compute the next trigger timestamp (ms) for a job. Delegates to schedule.js. */
  _jobTarget(job, now) {
    return computeJobTarget(job.datetime, job.mode, now, this._graceMs);
  }

  _formatCountdown(ms) {
    return formatCountdown(ms);
  }

  _tickSchedules() {
    const now = Date.now();

    // Keep the currently-edited workflow's entry fresh (its datetime may change live).
    if (this.workflow) {
      const job = this._scheduledJobs.find(j => j.id === this.workflow.id);
      const sb = this._scheduleOf(this.workflow);
      if (job?.workflow === this.workflow && sb) {
        job.datetime = sb.params.datetime;
        job.mode = sb.params.mode || 'once';
      }
    }

    // Periodically re-sync the job list from disk (picks up newly saved workflows).
    // Refresh the disk list periodically (non-blocking — keep checking fires
    // this tick using the current cached list).
    if (now - this._lastDiskRefresh > 10000) this._refreshScheduledJobs();

    this._renderCountdowns(now);

    if (this._runStartPending || (this.engine && this.engine.isRunning)) return;

    for (const job of this._scheduledJobs) {
      const target = this._jobTarget(job, now);
      if (target <= 0) continue;
      // Due, and not stale beyond the grace window (so a late/throttled tick
      // still fires, but a schedule from hours ago doesn't fire on app load).
      if (isDue(target, now, this._graceMs)) {
        // Fire once per occurrence (the target timestamp is the occurrence key).
        if (this._firedTargets[job.id] !== target) {
          this._firedTargets[job.id] = target;
          this._runScheduledJob(job);
          break;
        }
      }
    }
  }

  _runScheduledJob(job) {
    // Execute an immutable copy without replacing the document currently open
    // in the editor. In particular, a background schedule must not erase
    // unrelated unsaved work or mark it clean.
    try {
      const wf = this._normalizeWorkflow(job.workflow);
      document.getElementById('schedule-modal')?.classList.add('hidden');
      this.runWorkflow(
        `⏰ Scheduled run: "${wf.name}" @ ${new Date().toLocaleString()}`,
        {
          workflow: wf,
          visualize: false,
          trigger: {
            kind: 'scheduled',
            scheduledFor: new Date(this._jobTarget(job, Date.now())).toISOString(),
          },
        }
      );
    } catch (error) {
      this._termLog(`❌ Scheduled workflow could not start: ${error.message}`, 'stderr');
    }
  }

  _operationId(prefix = 'op') {
    const random = globalThis.crypto?.randomUUID?.()
      || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return `${prefix}-${random}`;
  }

  _markScheduleBlockTargetHandled(block) {
    if (!block || block.type !== 'schedule' || !this.workflow || !Array.isArray(this._scheduledJobs)) return;
    if (this._scheduleOf(this.workflow) !== block) return;
    const target = this._jobTarget({
      datetime: block.params?.datetime,
      mode: block.params?.mode || 'once',
    }, Date.now());
    if (target > 0) {
      this._firedTargets[this.workflow.id] = target;
    }
  }

  _renderScheduleList() {
    const badge = document.getElementById('sched-badge');
    if (badge) badge.textContent = String(this._scheduledJobs.length);

    const list = document.getElementById('schedule-list');
    if (!list) return;

    if (this._scheduledJobs.length === 0) {
      list.innerHTML = `<div class="sched-empty">No scheduled workflows yet.<br>Add a <strong>Schedule</strong> stop, set a time, and Save.</div>`;
      this._renderCountdowns(Date.now());
      return;
    }

    const now = Date.now();
    const sorted = [...this._scheduledJobs].sort((a, b) => this._jobTarget(a, now) - this._jobTarget(b, now));
    list.innerHTML = sorted.map(job => {
      const target = this._jobTarget(job, now);
      const valid = !isNaN(new Date(job.datetime).getTime());
      const when = valid ? new Date(target).toLocaleString() : '(invalid time)';
      const id = this._esc(job.id);
      return `
        <div class="sched-row" data-job-id="${id}">
          <div class="sched-main">
            <div class="sched-name">${this._esc(job.name)}</div>
            <div class="sched-when">${this._esc(when)} · ${job.mode === 'cron' ? 'Daily' : 'Once'}</div>
          </div>
          <div class="sched-right">
            <div class="sched-countdown" data-job-id="${id}">—</div>
            <div class="sched-state" data-job-id="${id}"></div>
          </div>
        </div>`;
    }).join('');
    this._renderCountdowns(now);
  }

  /** Update countdown text/state in place each second (no full re-render). */
  _renderCountdowns(now) {
    let next = null;
    for (const job of this._scheduledJobs) {
      const target = this._jobTarget(job, now);
      const remaining = target - now;
      const running = !!(this.engine?.isRunning && this.workflow?.id === job.id);
      const handled = this._firedTargets[job.id] === target;
      const passed = job.mode !== 'cron' && now > target + this._graceMs;
      const sel = `[data-job-id="${this._cssEscape(job.id)}"]`;
      const cdEl = document.querySelector(`#schedule-list .sched-countdown${sel}`);
      const stEl = document.querySelector(`#schedule-list .sched-state${sel}`);

      if (cdEl) {
        cdEl.textContent = running ? 'running' : (passed ? 'passed' : (handled ? 'set' : this._formatCountdown(remaining)));
        cdEl.classList.toggle('due', !running && !passed && !handled && remaining <= 0);
        cdEl.classList.toggle('running', running);
        cdEl.classList.toggle('passed', passed);
        cdEl.classList.toggle('handled', handled && !running && !passed);
      }
      if (stEl) stEl.textContent = running ? '▶' : (passed ? '·' : (handled ? '✓' : (remaining <= 0 ? '⏰' : '')));

      if (!running && !passed && !handled && remaining > 0 && (next === null || remaining < next)) next = remaining;
    }

    const nextEl = document.getElementById('schedule-next');
    if (nextEl) nextEl.textContent = (next !== null) ? words().next(this._formatCountdown(next)) : '';

    // Hold off system sleep only while a future run is actually pending.
    const wantAwake = next !== null;
    if (wantAwake !== this._keepAwake) {
      this._keepAwake = wantAwake;
      window.api.setKeepAwake(wantAwake).catch(() => {});
    }
  }

  // ── Delayed Hibernate Countdown ────────────────────────────
  // A Hibernate block arms a delayed system hibernate in the main process.
  // Here we mirror the armed state as a toolbar banner with a live countdown
  // and a force-cancel button. The authoritative timer lives in main.js.

  _initSleep() {
    this._sleepTarget = null;     // epoch ms when hibernate fires (null = none)

    document.getElementById('btn-cancel-sleep')?.addEventListener('click', async () => {
      const wasArmed = await window.api.cancelSleep().catch(() => false);
      this._sleepTarget = null;
      this._renderSleepBanner();
      if (wasArmed) this._appendLog('🚫 Pending hibernate cancelled by user.', 'system');
    });

    // Main process pushes state whenever hibernate is armed / cancelled / fired.
    window.api.onSleepState((state) => {
      this._sleepTarget = state?.target ?? null;
      this._renderSleepBanner();
    });

    // Re-sync in case hibernate was armed before this renderer (re)loaded.
    window.api.getSleepState?.().then((state) => {
      this._sleepTarget = state?.target ?? null;
      this._renderSleepBanner();
    }).catch(() => {});

    // Smooth 1s countdown (backgroundThrottling is off, so this keeps ticking
    // when hidden). The actual hibernate is fired by the main-process timer.
    this._sleepTicker = setInterval(() => this._renderSleepBanner(), 1000);
    this._renderSleepBanner();
  }

  _renderSleepBanner() {
    const banner = document.getElementById('sleep-banner');
    if (!banner) return;

    const remaining = this._sleepTarget != null ? this._sleepTarget - Date.now() : -1;
    if (this._sleepTarget == null || remaining <= 0) {
      banner.classList.add('hidden');
      return;
    }

    banner.classList.remove('hidden');
    const cd = document.getElementById('sleep-countdown');
    if (cd) cd.textContent = this._formatCountdown(remaining);
  }

  _esc(str) {
    const el = document.createElement('span');
    el.textContent = String(str);
    return el.innerHTML.replaceAll('"', '&quot;');
  }

  _termLog(text, type = 'stdout') {
    if (type === 'stdout') {
      // Raw PTY data → xterm.js only
      if (this.term) this.term.write(text);
    } else {
      // System, stderr, input-echo → Log pane
      this._appendLog(text, type);
    }
  }

  _appendLog(text, type = 'system') {
    const log = document.getElementById('output-log');
    const line = document.createElement('div');
    line.className = `log-line ${type}`;

    // Preserve the engine's intentional blank-line spacing as a top margin,
    // so the timestamp prefix stays on the same row as the message.
    if (typeof text === 'string' && text.startsWith('\n')) {
      line.classList.add('log-spaced');
      text = text.replace(/^\n+/, '');
    }

    const time = document.createElement('span');
    time.className = 'log-time';
    time.textContent = this._timestamp();

    const msg = document.createElement('span');
    msg.className = 'log-msg';
    msg.textContent = text;

    line.append(time, msg);
    log.appendChild(line);
    requestAnimationFrame(() => {
      log.scrollTop = log.scrollHeight;
    });
  }

  /** Wall-clock timestamp like "20:14:07.382" for log prefixes. */
  _timestamp() {
    const d = new Date();
    const p = (n, w = 2) => String(n).padStart(w, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
  }

  // ── Helpers ────────────────────────────────────────────────

  _updateEmptyState() {
    const el = document.getElementById('editor-empty');
    el.classList.toggle('hidden', this.workflow.blocks.length > 0);
  }

  _scrollToBlock(id) {
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-block-id="${this._cssEscape(id)}"]`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }

  _forEachBlock(fn) {
    document.querySelectorAll('.workflow-block').forEach((el, i) => fn(el, i));
  }

  _blockElAt(index) {
    return document.querySelectorAll('.workflow-block')[index] || null;
  }

  _blockElById(id) {
    if (!id) return null;
    return document.querySelector(`[data-block-id="${this._cssEscape(id)}"]`);
  }

  _flashStatus(text, duration = 2000) {
    this.view?.toast(text, null, null, duration + 1500);
    const el = document.getElementById('status-text');
    el.textContent = text;
    setTimeout(() => { el.textContent = 'Ready'; }, duration);
  }
}

// ── Bootstrap ────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  window.app = new App();
});
