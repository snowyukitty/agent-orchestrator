// Renderer-only management UI for durable prompts owned by the main process.
import { language, words } from './words.js';

export function shortcutTarget(now, hours) {
  if (!Number.isFinite(now) || ![1, 5, 24].includes(hours)) return 0;
  return now + hours * 60 * 60 * 1000;
}

export function datetimeLocalValue(epochMs) {
  const date = new Date(epochMs);
  if (!Number.isFinite(date.getTime())) return '';
  const pad = value => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** The state in the record's own words. Shown as evidence, never translated. */
export function scheduleState(schedule) {
  if (schedule?.lastResult?.status === 'session_changed') return 'session changed — recreate';
  if (schedule?.deliveryInFlight) return 'delivery claimed';
  if (schedule?.lastResult?.status === 'error') return 'error — inspect target composer';
  if (!schedule?.enabled && schedule?.lastResult?.status === 'sent') return 'sent';
  if (!schedule?.enabled) return 'paused';
  return schedule?.lastResult?.status || 'scheduled';
}

/** Which of the plain words in `note.states` says the same. */
function stateWords(schedule) {
  const { states } = words().note, last = schedule?.lastResult?.status;
  if (last === 'session_changed') return states.changed;
  if (schedule?.deliveryInFlight) return states.claimed;
  if (last === 'error') return states.error;
  if (!schedule?.enabled) return last === 'sent' ? states.sent : states.paused;
  return states[last] || last || states.scheduled;
}

export function canResumeSchedule(schedule) {
  if (!schedule || schedule.enabled || schedule.deliveryInFlight) return false;
  if (schedule.lastResult?.status === 'session_changed') return false;
  return !!schedule.repeatIntervalMinutes ||
    !['sent', 'error'].includes(schedule.lastResult?.status);
}

export class SessionPromptSchedulesUI {
  constructor({ api, getActiveSession, getSession, faceOf, nameOf, onLog, now = Date.now, confirmFn = globalThis.confirm } = {}) {
    this._api = api || window.api;
    this._getActiveSession = getActiveSession || (() => null);
    this._getSession = getSession || (() => null);
    this._faceOf = faceOf || (() => '');
    this._nameOf = nameOf || (id => id);
    this._onLog = onLog || (() => {});
    this._now = now;
    this._confirm = confirmFn || (() => true);
    this._schedules = [];
    this._diagnostic = null;
    this._refreshing = null;
    this._target = null;
  }

  init() {
    document.getElementById('btn-create-session-prompt')?.addEventListener('click', () => this.create());
    document.getElementById('btn-use-active-session')?.addEventListener('click', () => {
      this.selectActiveTarget();
    });
    document.querySelectorAll('[data-session-prompt-shortcut]').forEach(button => {
      button.addEventListener('click', () => {
        const hours = Number(button.dataset.sessionPromptShortcut);
        const input = document.getElementById('session-prompt-datetime');
        if (input) input.value = datetimeLocalValue(shortcutTarget(this._now(), hours));
      });
    });
    document.getElementById('session-prompt-list')?.addEventListener('click', async (event) => {
      const button = event.target.closest('[data-session-prompt-action]');
      if (!button) return;
      const id = button.dataset.scheduleId;
      const action = button.dataset.sessionPromptAction;
      if (action === 'delete') {
        if (!this._confirm(words().note.deleteAsk)) return;
        await this._runAction(() => this._api.deleteSessionPrompt(id), 'Deleted scheduled prompt');
      } else {
        await this._runAction(
          () => this._api.setSessionPromptEnabled(id, action === 'resume'),
          action === 'resume' ? 'Resumed scheduled prompt' : 'Paused scheduled prompt'
        );
      }
    });
    this._api.onSessionPromptsChanged?.(() => this.refresh());
    this.refresh();
  }

  selectActiveTarget() {
    const session = this._getActiveSession();
    this._target = session?.id && session?.incarnationId
      ? {
          backendId: session.scheduledPrompt?.backendId,
          sessionId: session.id,
          incarnationId: session.incarnationId,
          label: session.label,
        }
      : null;
    this.render();
    return !!this._target;
  }

  async _runAction(action, success) {
    try {
      await action();
      this._onLog(`⏱ ${success}`, 'system');
    } catch (error) {
      this._onLog(`❌ Scheduled prompt action failed: ${error.message}`, 'stderr');
    }
    await this.refresh();
  }

  async create() {
    const target = this._target;
    const session = target ? this._getSession(target.sessionId) : null;
    const prompt = document.getElementById('session-prompt-text')?.value ?? '';
    const datetime = document.getElementById('session-prompt-datetime')?.value ?? '';
    const repeatRaw = document.getElementById('session-prompt-repeat')?.value ?? '';
    const nextOccurrenceAt = new Date(datetime).getTime();
    const errorBox = document.getElementById('session-prompt-error');
    const setError = message => {
      if (!errorBox) return;
      errorBox.textContent = message || '';
      errorBox.classList.toggle('hidden', !message);
    };

    if (
      !target || !session || session.incarnationId !== target.incarnationId ||
      session.scheduledPrompt?.backendId !== target.backendId ||
      session.status !== 'running' ||
      !session?.scheduledPrompt?.supported || !session.scheduledPrompt.confirmed ||
      !session.scheduledPrompt.bracketedPaste || !session.scheduledPrompt.ready
    ) {
      setError(words().note.errTarget);
      return false;
    }
    if (!prompt.trim()) {
      setError(words().note.errPrompt);
      return false;
    }
    if (!Number.isFinite(nextOccurrenceAt) || nextOccurrenceAt <= this._now()) {
      setError(words().note.errTime);
      return false;
    }
    const repeatIntervalMinutes = repeatRaw === '' ? null : Number(repeatRaw);
    if (repeatIntervalMinutes !== null && (!Number.isInteger(repeatIntervalMinutes) || repeatIntervalMinutes < 1)) {
      setError(words().note.errRepeat);
      return false;
    }

    setError(null);
    try {
      await this._api.createSessionPrompt({
        backendId: target.backendId,
        sessionId: session.id,
        sessionIncarnationId: target.incarnationId,
        prompt,
        nextOccurrenceAt,
        repeatIntervalMinutes,
      });
      document.getElementById('session-prompt-text').value = '';
      this._onLog(`⏱ Scheduled a prompt for ${session.label}`, 'system');
      await this.refresh();
      return true;
    } catch (error) {
      setError(error.message);
      return false;
    }
  }

  async refresh() {
    if (this._refreshing) return this._refreshing;
    this._refreshing = (async () => {
      try {
        const result = await this._api.listSessionPrompts();
        this._schedules = Array.isArray(result?.schedules) ? result.schedules : [];
        this._diagnostic = result?.diagnostic || null;
      } catch (error) {
        this._schedules = [];
        this._diagnostic = { message: error.message };
      } finally {
        this.render();
        this._refreshing = null;
      }
    })();
    return this._refreshing;
  }

  render() {
    this._renderTarget();
    const list = document.getElementById('session-prompt-list');
    if (!list) return;
    const w = words().note;
    if (this._diagnostic) {
      list.innerHTML = `<p class="warn">${escapeHtml(this._diagnostic.message)}</p>`;
      return;
    }
    if (!this._schedules.length) {
      list.innerHTML = `<p>${escapeHtml(w.none)}</p>`;
      return;
    }
    const sorted = [...this._schedules].sort((a, b) => a.nextOccurrenceAt - b.nextOccurrenceAt);
    const open = new Set([...list.querySelectorAll('details[open]')].map(el => el.closest('[data-session-prompt-id]').dataset.sessionPromptId));
    list.innerHTML = sorted.map(schedule => {
      const failed = ['session_changed', 'error'].includes(schedule.lastResult?.status);
      const id = escapeAttribute(schedule.id), off = no => (no ? 'disabled' : '');
      const who = this._nameOf(schedule.expectedProfileId) || schedule.expectedProfileId;
      const when = new Date(schedule.nextOccurrenceAt).toLocaleString(language(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
      return `<article class="waiting-note session-prompt-row" data-session-prompt-id="${id}">
        <header>${this._faceOf({ profileId: schedule.expectedProfileId, agent: schedule.expectedAgent }, 46)}<span><b>${escapeHtml(who)}</b>
          <small>${escapeHtml(when)} · ${escapeHtml(schedule.repeatIntervalMinutes ? w.every(schedule.repeatIntervalMinutes) : w.onceOnly)}</small></span></header>
        <p class="session-prompt-preview">${escapeHtml(schedule.prompt)}</p>
        <p class="${failed ? 'warn' : ''}">${escapeHtml(stateWords(schedule))}</p>
        <div class="acts">
          ${schedule.enabled
            ? `<button class="btn quiet btn-sm" type="button" data-session-prompt-action="pause" data-schedule-id="${id}" ${off(schedule.deliveryInFlight)}>${escapeHtml(w.pause)}</button>`
            : `<button class="btn quiet btn-sm" type="button" data-session-prompt-action="resume" data-schedule-id="${id}" ${off(!canResumeSchedule(schedule))}>${escapeHtml(w.resume)}</button>`}
          <button class="btn danger btn-sm" type="button" data-session-prompt-action="delete" data-schedule-id="${id}" ${off(schedule.deliveryInFlight)}>${escapeHtml(w.remove)}</button>
        </div>
        <details class="deeper"><summary>${escapeHtml(w.details)}</summary><dl class="record">
          <dt>${escapeHtml(w.state)}</dt><dd><code>${escapeHtml(scheduleState(schedule))}</code></dd>
          <dt>${escapeHtml(w.to)}</dt><dd><code>${escapeHtml(schedule.expectedAgent)} · ${escapeHtml(schedule.expectedProfileId)}</code></dd>
          <dt>${escapeHtml(w.backend)}</dt><dd><code>${escapeHtml(schedule.backendId || w.unbound)}</code></dd>
          <dt>${escapeHtml(w.session)}</dt><dd><code>${escapeHtml(schedule.sessionId)}</code></dd>
          <dt>${escapeHtml(w.incarnation)}</dt><dd><code>${escapeHtml(schedule.sessionIncarnationId || w.unbound)}</code></dd>
        </dl></details>
      </article>`;
    }).join('');
    for (const row of list.children) if (open.has(row.dataset.sessionPromptId)) row.querySelector('details').open = true;
  }

  _renderTarget() {
    const target = document.getElementById('session-prompt-target');
    const button = document.getElementById('btn-create-session-prompt');
    if (!target) return;
    const selected = this._target;
    const session = selected ? this._getSession(selected.sessionId) : null;
    const exactMatch = !!session &&
      session.incarnationId === selected?.incarnationId &&
      session.scheduledPrompt?.backendId === selected?.backendId;
    const w = words().note, name = session?.label || selected?.label || selected?.sessionId;
    let message = `${w.noTarget} ${w.needDirect}`;
    let available = false;
    if (selected && !exactMatch) message = w.changed(selected.label || selected.sessionId);
    else if (selected && session?.status !== 'running') message = w.exited(name);
    else if (session?.scheduledPrompt?.supported) {
      available = !!session.scheduledPrompt.ready;
      message = available ? w.locked(name) : w.waiting(name);
    } else if (session) message = `${w.cannot(name)} ${w.needDirect}`;
    target.textContent = message;
    if (available) { const exact = document.createElement('code'); exact.textContent = `${w.incarnation} ${session.incarnationId}`; target.append(' ', exact); }
    if (button) button.disabled = !available || !!this._diagnostic;
    document.querySelectorAll('[data-session-prompt-shortcut]').forEach((el) => { el.textContent = w.plus(Number(el.dataset.sessionPromptShortcut)); });
  }
}

function escapeHtml(value) {
  const element = document.createElement('span');
  element.textContent = String(value ?? '');
  return element.innerHTML;
}

function escapeAttribute(value) {
  return escapeHtml(value).replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}
