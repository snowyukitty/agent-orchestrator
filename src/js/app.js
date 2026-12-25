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
import { SessionManager, TARGET_ACTIVE } from './sessions.js';
import { SessionPromptSchedulesUI } from './session-prompt-schedules.js';
import { AgentsUI } from './agents-ui.js';
import { singleLine, WindowView } from './window-view.js';
import { isHandOver, unitToMs } from './stops.js';
import { language, words } from './words.js';
import {
  assertValidResultReferences,
  createRunSnapshot,
  loadWorkflowDocument,
} from './workflow-document.js';
import { RunsUI } from './runs-ui.js';
import { clockDay, clockTime, timetableHtml, untilLeaving, nextLeaving } from './timetable-ui.js';

// Same words as ASSURANCE_LABEL in src/main/agents.js, for sessions without a
// profile. tests/trip.test.js fails if they drift apart.
const ASSURANCE_WORDS = {
  'L1-routed': 'routed by ai-agent-entrypoint',
  'L2-env': 'env-only — a weaker guarantee than routed',
  'L0-native': 'native login, no account selected',
};

/** Main refuses files in the sample window, with this code in its message. */
const sampleRefusal = error => String(error?.message).includes('sample-files-refused');

class App {
  constructor() {
    const query = new URLSearchParams(location.search);
    this._isSelfTest = query.get('selftest') === '1';
    this._sampleTrip = query.get('trip') === 'sample';
    this._defaultDirectory = '.';
    /** @type {{ id: string, name: string, defaultDirectory: string, blocks: Array }} */
    this.workflow = this._normalizeWorkflow({
      id: `wf-${Date.now()}`,
      name: 'New Workflow',
      defaultDirectory: this._defaultDirectory,
      blocks: [],
    });

    this._opened();
    this.engine = new ExecutionEngine();
    this.sortable = null;
    this._dirty = false;                // unsaved-changes flag
    this._savedWorkflowsRaw = [];       // last-fetched saved workflows (for the picker)
    this._workflowSourceFile = null;     // basename when the editor owns a stored workflow
    this._runStartPending = false;       // closes the journal-start TOCTOU window

    // Renderer regressions are pure module tests. Do not initialize timers,
    // discovery, settings, or a real PTY in this mode.
    if (this._isSelfTest) {
      this._runSelfTest();
      return;
    }

    this._init();
    this._loadDefaultDirectory();
  }

  // ── Self-Test (headless regression) ────────────────────────
  // The cases live in selftest.js; the app only reports the result to main,
  // which turns it into the `npm test` exit code.

  async _runSelfTest() {
    let result;
    try {
      const { runSelfTest } = await import('./selftest.js'); // not in a released copy
      result = await runSelfTest();
    } catch (err) {
      result = { passed: false, details: `self-test harness threw: ${err?.message || err}` };
    }
    try {
      await window.api.selfTestResult?.({ passed: result.passed, details: result.details });
    } catch (_e) { /* main will time out and exit non-zero */ }
  }

  // ── Templates ──────────────────────────────────────────────
  /**
   * Another document is on the road. Whatever was begun in the last one ends
   * with it. `unaddressed` holds the hand-overs of a new, unsaved plan that
   * nobody has given an address; an empty one anywhere else was chosen.
   */
  _opened(blocks = []) {
    this.opened = (this.opened || 0) + 1;
    this._fresh(blocks);
  }
  _fresh(blocks) { this.unaddressed = new Set(blocks.filter(block => isHandOver(block) && !block.params.profileId).map(block => block.id)); }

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
      name: words().readyMade[tpl.id]?.[0] || tpl.name,
      defaultDirectory: dir,
      blocks,
    });
    this._workflowSourceFile = null;
    this._opened(this.workflow.blocks);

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
      const count = t.blocks.length, [name, about] = words().readyMade[t.id] || [t.name, t.description];
      return `
        <button type="button" class="tpl-row" data-template-id="${this._esc(t.id)}">
          <span class="tpl-main">
            <b class="tpl-name">${this._esc(name)}</b>
            <span class="tpl-desc">${this._esc(about)}</span>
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
      list.innerHTML = `<div class="sheet-empty"><b>${this._esc(words().library.none)}</b><br>${this._esc(words().library.noneHow)}</div>`;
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
        const tt = w.timetable;
        when += valid ? ` · ${it.mode === 'cron' ? tt.daily : clockDay(t)} ${clockTime(t)}` : ` · ${tt.broken}`;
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
      this._flashStatus(words().toast.cannotOpen(raw.name || file, error.message), 9000);
      return false;
    }
    this.workflow = next;
    this._workflowSourceFile = file;
    this._opened();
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
    if (!confirm(words().confirm.deleteWorkflow(name))) return;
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
      id: `wf-${Date.now()}`, name: words().newName, defaultDirectory: dir, blocks: [],
    });
    this._workflowSourceFile = null;
    this._opened();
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
    this._edits = (this._edits || 0) + 1;
    if (!this._dirty) this._setDirty(true);
    this.view?.edited();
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
    this.runs = new RunsUI({
      log: (text, kind) => this._termLog(text, kind),
      operationId: prefix => this._operationId(prefix),
      faceOf: (meta, size) => this.view.faceOf(meta, size),
      tintOf: id => this.view.tintOf(id),
    });
    this.runs.init();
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
    // An untouched new plan is named in the language that has just been set.
    if (!this._dirty && !this._workflowSourceFile && !this.workflow.blocks.length) this._nameWorkflow(words().newName);
    if (this._sampleTrip) this._openSampleTrip();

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

  _nameWorkflow(name) { this.workflow.name = name; document.getElementById('workflow-name').value = name; }

  /** The sample opened from the real window: one trip ready, and what to do. */
  async _openSampleTrip() {
    this._savedWorkflowsRaw = await window.api.loadWorkflow({}).catch(() => []);
    if (this._openSavedWorkflow('sample-photo-page.json')) this.view.toast(words().toast.sampleHow);
  }

  /**
   * Agent accounts: routed Codex aliases discovered from ai-agent-entrypoint
   * plus this app's own env-only profiles. Starting one opens a session tab.
   */
  _initAgents() {
    this.agents = new AgentsUI({
      pickFolder: () => this._pickFolder(),
      onLog: (msg, type) => this._termLog(msg, type),
      onStartSession: async (profileId, { sessionMode = 'account-shell' } = {}) => {
        const id = await this.sessions.startProfile(profileId, {
          cwd: this.workflow?.defaultDirectory || this._defaultDirectory,
          sessionMode,
        });
        if (id) this.view.openTerminal(id);
      },
      onGetOn: profileId => this.view.getOn(profileId),
      aboard: profileId => this.view.isAboard(profileId),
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
      // Restore toolbar
      document.getElementById('btn-run').classList.remove('hidden');
      document.getElementById('btn-stop').classList.add('hidden');

      view.event({ type: 'complete', status: outcome.status || (success ? 'completed' : 'failed') });

      this.runs.runEnded(completedRunId);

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
      }, 4000);
    };

    // The engine's own status strings are for the log. What the window says
    // out loud comes from the trip, in the person's language.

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
  replaceBlocks(blocks, { quiet = false, fresh = false } = {}) {
    this.workflow.blocks = blocks;
    if (fresh) this._fresh(blocks);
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
        if (key === 'profileId') { this.unaddressed.delete(block.id); this.view?.scene(); }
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
        const dir = await this._pickFolder();
        if (dir && this.workflow.blocks.includes(block)) {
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
          this._flashStatus(words().toast.setToNow);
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
      this._flashStatus(words().toast.nothingToRun);
      return;
    }
    if (this._runStartPending) {
      this._flashStatus(words().starting);
      return;
    }
    if (this.engine.isRunning) {
      this._flashStatus(words().toast.alreadyOut, 5000);
      return;
    }

    // Only the editor-owned document has live DOM params. Scheduled workflows
    // arrive as already-normalized documents and must never replace or clear
    // an unrelated dirty editor.
    if (!workflow) {
      this._syncParams();
      // Asked of the document that is about to run, whatever is on show.
      if (this.view.askFirst()) return;
    }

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
      const { toast } = words();
      this._flashStatus(engineStarted ? toast.broke(err.message) : toast.notStarted(err.message), 8000);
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

    // What is saved is what was there when Save was pressed. While the file is
    // being written somebody may type on, or open another document.
    const saved = this._normalizeWorkflow(this.workflow), { opened, _edits: edits } = this;
    try {
      const path = await window.api.saveWorkflow({
        workflow: saved,
        file: this._workflowSourceFile,
      });
      this._termLog(`💾 Saved → ${path}`, 'system');
      if (this.opened === opened) {
        this.unaddressed.clear(); // saved as it is, an empty address is a choice
        this._workflowSourceFile ||= String(path).split(/[\\/]/).pop() || null;
        if (this._edits === edits) this._setDirty(false); else this.view?.saved();
      }
      this._stored = (this._stored || 0) + 1;
      // Promote exactly what was persisted into the schedule cache now. This
      // avoids a short window where a just-saved due job could execute the
      // previous disk snapshot while the periodic refresh is still pending.
      const persisted = saved;
      this._diskJobs = this._diskJobs.filter(wf => wf.id !== persisted.id);
      if (this._scheduleOf(persisted)) this._diskJobs.push(persisted);
      this._rebuildJobs();
      this._flashStatus(words().toast.saved(saved.name));
    } catch (err) {
      this._termLog(`❌ Save failed: ${err.message}`, 'stderr');
      this._flashStatus(words().toast.notSaved(err.message), 9000);
    }
  }

  /** A folder, or null when nobody picked one or the sample keeps out. */
  async _pickFolder() {
    try { return await window.api.selectDirectory(); } catch (err) {
      if (!sampleRefusal(err)) throw err;
      this._flashStatus(words().toast.sampleFiles, 9000);
      return null;
    }
  }

  async loadWorkflow() {
    try {
      if (!this._confirmDiscardIfDirty()) return;
      const { opened, _edits: edits } = this;
      const filePath = await window.api.openFileDialog();
      if (!filePath) return;

      const data = await window.api.loadWorkflow({ filePath });
      if (!data) return;
      // The question above was about the document as it was then.
      if ((this.opened !== opened || this._edits !== edits) && !this._confirmDiscardIfDirty()) return;

      this.workflow = this._normalizeWorkflow(data);
      // Importing from an arbitrary path creates a new managed copy on Save;
      // it must not claim a same-named file in the app's workflow store.
      this._workflowSourceFile = null;
      this._opened();
      document.getElementById('workflow-name').value = this.workflow.name || 'Loaded';
      this.renderBlocks();
      this._onWorkflowChanged();
      // Keep an imported workflow's schedule armed (don't suppress its target).
      this._setDirty(false);
      this.view?.backToPlan();
      this._termLog(`📂 Loaded: ${this.workflow.name} (${this.workflow.blocks.length} blocks)`, 'system');
    } catch (err) {
      this._termLog(`❌ Load failed: ${err.message}`, 'stderr');
      if (sampleRefusal(err)) this._flashStatus(words().toast.sampleFiles, 9000);
    }
  }

  async exportWorkflow() {
    this._syncParams();
    this.workflow = this._normalizeWorkflow(this.workflow);
    document.getElementById('workflow-name').value = this.workflow.name;
    this.renderBlocks();
    this._onWorkflowChanged();
    const exported = this._normalizeWorkflow(this.workflow);

    try {
      const filePath = await window.api.saveFileDialog();
      if (!filePath) return;

      await window.api.saveWorkflow({ workflow: exported, filePath });
      this._termLog(`📤 Exported → ${filePath}`, 'system');
    } catch (err) {
      this._termLog(`❌ Export failed: ${err.message}`, 'stderr');
      this._flashStatus(sampleRefusal(err) ? words().toast.sampleFiles : words().toast.notSaved(err.message), 9000);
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

    // Start a plain shell so the terminal is interactive on load.
    this._spawnDefaultShell();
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
        this._flashStatus(words().toast.nobodyListens, 5000);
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
    this._scheduleFiles = new Map(); // workflow id → its file, for Open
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
      faceOf: (meta, size) => this.view.faceOf(meta, size),
      nameOf: profileId => this.view.who(profileId).name,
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
    document.getElementById('btn-add-time')?.addEventListener('click', () => this.view.setTime());
    document.getElementById('schedule-list')?.addEventListener('click', (event) => {
      const open = event.target.closest('[data-open-job]');
      if (open) this._openScheduledJob(open.dataset.openJob);
    });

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
        // A list read before a save is older than that save. Read it again.
        let all, stored;
        do { stored = this._stored; all = await window.api.loadWorkflow({}); } while (stored !== this._stored);
        this._savedWorkflowsRaw = Array.isArray(all) ? all : [];
        this._scheduleFiles = new Map();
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
            this._scheduleFiles.set(wf.id, raw.file);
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
    const now = Date.now();
    const rows = this._scheduledJobs.map((job) => {
      const target = this._jobTarget(job, now);
      return { id: job.id, name: job.name, target, daily: job.mode === 'cron', gone: this._isGone(job, target, now), blocks: job.workflow.blocks };
    });
    // The list is read from disk every few seconds. Draw it again only when it
    // says something new, so nobody loses the button they are on.
    const key = JSON.stringify([language(), new Date(now).toDateString(), this.agents?.allProfiles().length, rows]);
    if (key !== this._timetableKey) {
      this._timetableKey = key;
      list.innerHTML = timetableHtml(rows, now, blocks => this.view?.mini(blocks) || '');
    }
    this._renderCountdowns(now);
  }

  _isGone(job, target, now) { return job.mode !== 'cron' && now > target + this._graceMs; }

  _openScheduledJob(id) {
    const job = this._scheduledJobs.find(item => item.id === id);
    if (!job) return;
    if (!job.isCurrent && !this._openSavedWorkflow(this._scheduleFiles.get(id))) return;
    this.view.setTime();
  }

  /** Update countdown text/state in place each second (no full re-render). */
  _renderCountdowns(now) {
    const w = words().timetable;
    let next = null;
    for (const job of this._scheduledJobs) {
      const target = this._jobTarget(job, now);
      const remaining = target - now;
      const running = !!this.engine?.isRunning && this.view?.run?.id === job.id;
      const handled = this._firedTargets[job.id] === target;
      const passed = this._isGone(job, target, now);
      const sel = `[data-job-id="${this._cssEscape(job.id)}"]`;
      const cdEl = document.querySelector(`#schedule-list .sched-countdown${sel}`);


      if (cdEl) {
        cdEl.textContent = running ? w.running : passed ? w.gone : handled ? w.set : remaining <= 0 ? w.due : untilLeaving(target, now);
        cdEl.classList.toggle('due', !running && !passed && !handled && remaining <= 0);
        cdEl.classList.toggle('running', running);
        cdEl.classList.toggle('passed', passed);
        cdEl.classList.toggle('handled', handled && !running && !passed);
      }


      if (!running && !passed && !handled && remaining > 0 && (next === null || target < next)) next = target;
    }

    const nextEl = document.getElementById('schedule-next');
    if (nextEl) nextEl.textContent = next !== null ? nextLeaving(next, now) : '';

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
      document.getElementById('sleep-countdown').textContent = '';
      return;
    }

    const cd = document.getElementById('sleep-countdown'), left = this._formatCountdown(remaining);
    cd.textContent = left;
    if (!banner.classList.contains('hidden')) return;
    banner.classList.remove('hidden');
    // Said once. A clock read out every second is noise.
    this.view.tell(`${words().hibernate.text} ${left}`);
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
  }
}

// ── Bootstrap ────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  window.app = new App();
});
