// ============================================================
// Agent Accounts UI (renderer)
//
// The people you can put on the bus. Each one shows a face with its scarf, what
// is known about being signed in, and how strongly this app can vouch for it.
// Two lists with deliberately different framing:
//
//   • routed accounts: discovered from ai-agent-entrypoint, read-only here.
//     This app cannot create, edit, or delete them; that repository owns the
//     account manifest.
//   • local profiles: env-only profiles this app does own, for CLIs the
//     entrypoint does not manage yet.
//
// The assurance chip on every row states which is which, so a weaker
// env-only profile is never mistaken for a routed account. Only a routed
// account reports whether it is signed in; for the others we say so.
// ============================================================

import { words } from './words.js';

const ASSURANCE_CHIP = {
  'L1-routed': 'L1 · routed',
  'L2-env': 'L2 · env-only',
  'L0-native': 'L0 · native',
};

/** Default state-directory variable per agent, shown as a hint in the form. */
const HOME_ENV_HINT = {
  claude: 'CLAUDE_CONFIG_DIR',
  codex: 'CODEX_HOME',
  grok: 'GROK_HOME',
  gemini: 'GEMINI_CONFIG_DIR',
  shell: null,
};

export class AgentsUI {
  /**
   * @param {object} opts
   * @param {function} opts.onStartSession (profileId, { sessionMode }) => void
   * @param {function} opts.onLog          (message, type) => void
   * @param {function} opts.pickFolder     () => Promise<path | null>
   * @param {function} opts.aboard         profileId => has it a seat in the plan
   * @param {object} [opts.api]
   */
  constructor({ onStartSession, onLog, onGetOn, onLoaded, faceOf, aboard, pickFolder, api } = {}) {
    this._aboard = aboard || (() => false);
    this._onGetOn = onGetOn || (() => {});
    this._onLoaded = onLoaded || (() => {});
    this._faceOf = faceOf || (() => '');
    this._onStartSession = onStartSession || (() => {});
    this._onLog = onLog || (() => {});
    this._api = api || window.api;
    this._pickFolder = pickFolder || (() => this._api.selectDirectory());
    this._state = { local: [], routed: [], routedError: null, entrypointFound: false, agentKinds: [] };
    this._editing = null;
  }

  init() {
    const modal = document.getElementById('agents-modal');
    const editModal = document.getElementById('agent-edit-modal');

    this.open = async () => {
      modal?.classList.remove('hidden');
      await Promise.all([this._loadEntrypointSetting(), this.refresh()]);
    };
    /** Straight to the form, with the list behind it. */
    this.add = async () => { await this.open(); this._openEditor(null); };
    const close = () => modal?.classList.add('hidden');
    const closeEdit = () => editModal?.classList.add('hidden');

    document.getElementById('btn-agents')?.addEventListener('click', () => this.open());
    document.getElementById('btn-add-session')?.addEventListener('click', () => this.open());
    document.getElementById('btn-close-agents')?.addEventListener('click', close);
    modal?.addEventListener('click', (e) => { if (e.target === modal) close(); });

    document.getElementById('btn-refresh-agents')?.addEventListener('click', () => this.refresh({ force: true }));
    document.getElementById('btn-new-agent')?.addEventListener('click', () => this._openEditor(null));
    document.getElementById('btn-browse-entrypoint')?.addEventListener('click', async () => {
      const dir = await this._pickFolder();
      if (dir) document.getElementById('agents-entrypoint-path').value = dir;
    });
    document.getElementById('btn-save-entrypoint')?.addEventListener('click', () => this._saveEntrypointSetting());
    document.getElementById('agents-entrypoint-path')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this._saveEntrypointSetting();
      }
    });

    document.getElementById('btn-close-agent-edit')?.addEventListener('click', closeEdit);
    document.getElementById('btn-cancel-agent')?.addEventListener('click', closeEdit);
    editModal?.addEventListener('click', (e) => { if (e.target === editModal) closeEdit(); });
    document.getElementById('btn-save-agent')?.addEventListener('click', () => this._save());
    document.getElementById('agent-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      this._save();
    });

    // Keep the state-directory hint in step with the chosen agent.
    document.getElementById('agent-field-kind')?.addEventListener('change', (e) => {
      this._updateHomeHint(e.target.value);
      const cmd = document.getElementById('agent-field-command');
      const kind = this._state.agentKinds.find(k => k.key === e.target.value);
      if (cmd && !cmd.value.trim() && kind) cmd.value = kind.command || '';
    });

    for (const [btnId, fieldId] of [['btn-browse-home', 'agent-field-home'], ['btn-browse-cwd', 'agent-field-cwd']]) {
      document.getElementById(btnId)?.addEventListener('click', async () => {
        const dir = await this._pickFolder();
        if (dir) document.getElementById(fieldId).value = dir;
      });
    }

    // Row actions for both lists.
    document.getElementById('agents-body')?.addEventListener('click', async (e) => {
      const on = e.target.closest('[data-get-on]');
      if (on) { this._onGetOn(on.dataset.getOn); return; }
      const direct = e.target.closest('[data-start-direct]');
      if (direct) {
        e.stopPropagation();
        document.getElementById('agents-modal')?.classList.add('hidden');
        this._onStartSession(direct.dataset.startDirect, { sessionMode: 'direct-agent' });
        return;
      }
      const shell = e.target.closest('[data-start-shell]');
      if (shell) {
        e.stopPropagation();
        document.getElementById('agents-modal')?.classList.add('hidden');
        this._onStartSession(shell.dataset.startShell, { sessionMode: 'account-shell' });
        return;
      }
      const edit = e.target.closest('[data-edit-profile]');
      if (edit) {
        e.stopPropagation();
        this._openEditor(this._state.local.find(p => p.id === edit.dataset.editProfile) || null);
        return;
      }
      const del = e.target.closest('[data-delete-profile]');
      if (del) {
        e.stopPropagation();
        await this._delete(del.dataset.deleteProfile, del.dataset.name);
        return;
      }
    });
  }

  // ── Data ─────────────────────────────────────────────────

  async refresh({ force = false } = {}) {
    try {
      this._state = await this._api.listAgents({ force });
    } catch (err) {
      this._onLog(`❌ Could not load agent accounts: ${err.message}`, 'stderr');
      return;
    }
    this.render();
    this._onLoaded();
  }

  async _loadEntrypointSetting() {
    const input = document.getElementById('agents-entrypoint-path');
    if (!input) return;
    try {
      const settings = await this._api.getSettings();
      input.value = settings?.entrypointPath || '';
      this._setEntrypointStatus(null);
    } catch (err) {
      this._setEntrypointStatus(words().people.sourceUnread(err.message), true);
    }
  }

  async _saveEntrypointSetting() {
    const input = document.getElementById('agents-entrypoint-path');
    const button = document.getElementById('btn-save-entrypoint');
    if (!input || !button) return;

    const entrypointPath = input.value.trim();
    button.disabled = true;
    this._setEntrypointStatus(words().people.sourceSaving);
    try {
      await this._api.updateSettings({ entrypointPath });
      await this.refresh({ force: true });
      this._setEntrypointStatus(entrypointPath
        ? words().people.sourceSaved
        : words().people.sourceAuto);
      this._onLog('🤖 Updated the routed account source', 'system');
    } catch (err) {
      this._setEntrypointStatus(words().people.sourceFailed(err.message), true);
    } finally {
      button.disabled = false;
    }
  }

  _setEntrypointStatus(message, isError = false) {
    const status = document.getElementById('agents-entrypoint-status');
    if (!status) return;
    status.textContent = message || words().people.sourceHow;
    status.classList.toggle('error', isError);
  }

  /** The sample window: everybody in it is made up. */
  get sample() { return this._state.sample === true; }

  /** Every startable profile, routed first. Used by the block param dropdown. */
  allProfiles() {
    return [...this._state.routed, ...this._state.local];
  }

  // ── Rendering ────────────────────────────────────────────

  render() {
    const badge = document.getElementById('agents-badge');
    if (badge) badge.textContent = String(this.allProfiles().length);

    this._renderRouted();
    this._renderLocal();
  }

  /** Language, plan or theme changed: the same people, said again. */
  applyWords() { this._setEntrypointStatus(null); this.render(); }

  _renderRouted() {
    const list = document.getElementById('agents-routed-list');
    if (!list) return;
    const { routed, routedError, entrypointFound, entrypointChosen } = this._state, w = words().people;

    // Most people have no routed accounts and never asked for any. That is not
    // a fault: their own accounts come first, and this says what Codex needs.
    const unused = !entrypointFound && !entrypointChosen;
    document.getElementById('agents-body')?.classList.toggle('own-first', unused);
    const title = document.getElementById('agents-routed-title');
    if (title) title.textContent = unused ? w.codex : w.routed;
    if (unused) { list.innerHTML = `<p class="people-none">${esc(w.codexHow)}</p>`; return; }

    if (routedError || !entrypointFound) {
      // Fail closed and say why: a routed account must never quietly become
      // a native login just because discovery failed.
      list.innerHTML = `<div class="people-none" role="status"><b class="warn">${esc(w.unavailable)}</b><p>${esc(routedError || w.notFound)}</p><p>${esc(w.closed)}</p></div>`;
      return;
    }
    if (routed.length === 0) { list.innerHTML = `<p class="people-none">${esc(w.noRouted)}</p>`; return; }

    this._list(list, routed.map((p) => {
      const bad = p.status === 'error';
      const state = bad ? w.trouble : p.authenticated ? w.signedIn : w.notSigned;
      return this._person(p, {
        bad, state, tone: bad ? 'bad' : p.authenticated ? 'in' : 'out',
        note: bad ? (p.errors?.join(' ') || w.trouble) : p.authenticated ? '' : w.notSignedHow,
        facts: (p.warnings || []).map(text => `<p class="warn">${esc(text)}</p>`).join('') + `<p>${esc(w.routedNote)}</p>`,
        acts: `<button class="btn quiet btn-sm" type="button" data-start-shell="${esc(p.id)}">${esc(w.terminal)}</button>`
          + `<button class="btn quiet btn-sm" type="button" data-start-direct="${esc(p.id)}">${esc(w.direct)}</button><small>${esc(w.directHow)}</small>`,
      });
    }));
  }

  _renderLocal() {
    const list = document.getElementById('agents-local-list');
    if (!list) return;
    const w = words().people;
    if (this._state.local.length === 0) { list.innerHTML = `<div class="people-none"><p>${esc(w.noneHere)}</p><p>${esc(w.needs)}</p></div>`; return; }

    this._list(list, this._state.local.map(p => this._person(p, {
      // Nothing here can see a local login, so none is claimed.
      state: p.programFound === false ? w.notFoundHere : p.envKeys.length ? w.ownFolder : w.defaultLogin, tone: p.programFound === false ? 'out' : 'own',
      note: p.programFound === false ? w.notFoundHow(p.command.trim().split(/\s+/)[0]) : '',
      // Show which variable is set, never its value: it is a machine-local path.
      facts: `<p>${esc(w.sets)}: ${p.envKeys.length ? `<code>${esc(p.envKeys.join(', '))}</code>` : esc(w.setsNothing)}</p><p>${esc(w.ownNote)}</p>`,
      acts: `<button class="btn quiet btn-sm" type="button" data-start-shell="${esc(p.id)}">${esc(w.terminal)}</button>`
        + `<button class="btn quiet btn-sm" type="button" data-edit-profile="${esc(p.id)}">${esc(w.edit)}</button>`
        + `<button class="btn danger btn-sm" type="button" data-delete-profile="${esc(p.id)}" data-name="${esc(p.displayName)}">${esc(w.remove)}</button>`,
    })));
  }

  /** Draw a list again without closing what somebody has open. */
  _list(list, people) {
    const open = new Set([...list.querySelectorAll('details[open]')].map(el => el.closest('[data-profile-id]').dataset.profileId));
    list.innerHTML = people.join('');
    for (const el of list.querySelectorAll('.person')) if (open.has(el.dataset.profileId)) el.querySelector('details').open = true;
  }

  _person(p, { state, tone, note = '', facts, acts, bad = false }) {
    const w = words().people, on = !bad && this._aboard(p.id);
    return `<article class="person ${tone}" data-profile-id="${esc(p.id)}">${this._faceOf(p, 84)}`
      + `<div class="person-main"><h4>${esc(p.displayName)}</h4><p>${esc(p.agentLabel)} · <span class="person-state">${esc(state)}</span></p>`
      + `<p class="person-more"><span class="assurance-chip ${esc(p.assurance)}">${esc(ASSURANCE_CHIP[p.assurance] || p.assurance)}</span>${on ? `<span>${esc(w.onBus)}</span>` : ''}</p></div>`
      + (bad ? '' : `<button class="btn ${on ? 'quiet' : ''}" type="button" data-get-on="${esc(p.id)}" aria-label="${esc(`${w.getOn}: ${p.displayName}`)}">${esc(w.getOn)}</button>`)
      + (note ? `<p class="person-note ${bad ? 'warn' : ''}">${esc(note)}</p>` : '')
      + `<details class="deeper"><summary>${esc(w.details)}</summary><p>${esc(w.guarantee)}: <b>${esc(ASSURANCE_CHIP[p.assurance] || p.assurance)}</b>, ${esc(p.assuranceLabel)}</p>`
      + `<p>${esc(w.id)}: <code>${esc(p.id)}</code></p>${facts}<div class="acts">${acts}</div></details></article>`;
  }

  // ── Editor ───────────────────────────────────────────────

  _openEditor(profile) {
    this._editing = profile;
    const kindSelect = document.getElementById('agent-field-kind');
    if (kindSelect) {
      kindSelect.innerHTML = this._state.agentKinds
        .map(k => `<option value="${esc(k.key)}">${esc(k.label)}</option>`)
        .join('');
      kindSelect.value = profile?.agent || 'claude';
    }

    document.getElementById('agent-edit-title').textContent = profile ? words().profile.edit : words().profile.new;
    document.getElementById('agent-field-name').value = profile?.displayName || '';
    document.getElementById('agent-field-id').value = profile?.id || '';
    document.getElementById('agent-field-id').disabled = !!profile;
    document.getElementById('agent-field-command').value = profile?.command || '';
    document.getElementById('agent-field-cwd').value = profile?.cwd || '';
    // Existing env values are not sent to the renderer, so editing a profile
    // starts this field blank; leaving it blank keeps the stored value.
    document.getElementById('agent-field-home').value = '';
    document.getElementById('agent-field-home').placeholder = profile?.envKeys?.length
      ? words().profile.homeKept(profile.envKeys.join(', '))
      : words().profile.homePh;

    this._updateHomeHint(kindSelect?.value || 'claude');
    // The id is made from the name unless somebody wants to choose it.
    document.getElementById('agent-more').open = false;
    this._showFormError(null);
    document.getElementById('agent-edit-modal')?.classList.remove('hidden');
    document.getElementById('agent-field-name')?.focus();
  }

  _updateHomeHint(agentKey) {
    const hint = document.getElementById('agent-field-home-hint');
    if (!hint) return;
    const variable = HOME_ENV_HINT[agentKey], kind = this._state.agentKinds.find(k => k.key === agentKey);
    const missing = document.getElementById('agent-kind-missing');
    if (missing) { missing.textContent = kind?.programFound === false ? words().people.notFoundHow(kind.command) : ''; missing.classList.toggle('hidden', !missing.textContent); }
    hint.textContent = variable
      ? words().profile.homeHow(variable)
      : words().profile.homeNone;
  }

  async _save() {
    const agent = document.getElementById('agent-field-kind').value;
    const displayName = document.getElementById('agent-field-name').value.trim();
    const id = document.getElementById('agent-field-id').value.trim() || slugify(displayName);
    const home = document.getElementById('agent-field-home').value.trim();
    const command = document.getElementById('agent-field-command').value.trim();
    const cwd = document.getElementById('agent-field-cwd').value.trim();

    const payload = { id, agent, displayName, command, cwd };
    const homeEnv = HOME_ENV_HINT[agent];
    if (home && homeEnv) {
      payload.env = { [homeEnv]: home };
    } else if (!this._editing) {
      payload.env = {};
    }
    // Editing an existing profile without touching the folder field omits
    // `env` entirely, which the store reads as "keep what is stored". Env
    // values never reach the renderer, so we cannot echo them back here.

    try {
      await this._api.saveAgentProfile(payload);
      document.getElementById('agent-edit-modal')?.classList.add('hidden');
      this._onLog(`🤖 Saved agent profile: ${displayName}`, 'system');
      await this.refresh();
    } catch (err) {
      this._showFormError(err.message);
    }
  }

  async _delete(id, name) {
    if (!confirm(words().people.deleteAsk(name))) return;
    try {
      await this._api.deleteAgentProfile(id);
      this._onLog(`🗑️ Deleted agent profile: ${name}`, 'system');
      await this.refresh();
    } catch (err) {
      this._onLog(`❌ Delete failed: ${err.message}`, 'stderr');
    }
  }

  _showFormError(message) {
    const box = document.getElementById('agent-form-error');
    if (!box) return;
    box.textContent = message || '';
    box.classList.toggle('hidden', !message);
  }
}

function slugify(text) {
  return String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64) || `profile-${Date.now()}`;
}

function esc(str) {
  const el = document.createElement('span');
  el.textContent = String(str ?? '');
  return el.innerHTML.replaceAll('"', '&quot;');
}
