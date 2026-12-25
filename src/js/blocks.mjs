// ============================================================
// Block Type Definitions & Rendering
// ============================================================

import { WORKFLOW_AGENT_TARGET } from './agent-targets.mjs';
import { words } from './words.mjs';
import { msToUnit, unitFor } from './stops.mjs';
import { sign } from './scene/art.js';

// ── Block Type Registry ──────────────────────────────────────
export const BLOCK_TYPES = {
  schedule: {
    type: 'schedule',
    icon: '⏰',
    label: 'Schedule',
    description: 'Set trigger time',
    color: 'schedule',
    defaultParams: { datetime: '', mode: 'once' },
    params: [
      { key: 'datetime', label: 'Time', type: 'datetime-local' },
      {
        key: 'mode', label: 'Mode', type: 'select',
        options: [
          { value: 'once', label: 'Once' },
          { value: 'cron', label: 'Cron' }
        ]
      }
    ]
  },
  directory: {
    type: 'directory',
    icon: '📁',
    label: 'Directory',
    description: 'Set working directory',
    color: 'directory',
    defaultParams: { path: '' },
    params: [
      { key: 'path', label: 'Path', type: 'directory', placeholder: 'Working directory...' }
    ]
  },
  agentStart: {
    type: 'agentStart',
    icon: '🤖',
    label: 'Agent Session',
    description: 'Open an agent under a chosen account',
    color: 'agent',
    defaultParams: { profileId: '', settleMs: 1500 },
    params: [
      { key: 'profileId', label: 'Account', type: 'profile' },
      { key: 'settleMs', label: 'Settle ms', type: 'number', min: 0, max: 600000 }
    ]
  },
  agentSend: {
    type: 'agentSend',
    icon: '📨',
    label: 'Send to Agent(s)',
    description: 'Prompt one lane or fan out to every lane',
    color: 'agent',
    defaultParams: {
      profileId: '',
      text: '',
      pressEnter: true,
      expectResult: false,
      handoffFrom: '',
    },
    params: [
      {
        key: 'profileId',
        label: 'Account',
        type: 'profile',
        allowCurrent: true,
        allowAllWorkflow: true,
      },
      { key: 'text', label: 'Text', type: 'text', placeholder: 'Prompt to send...' },
      { key: 'pressEnter', label: 'Enter', type: 'checkbox' },
      {
        key: 'expectResult',
        label: 'Publish at Join',
        type: 'checkbox',
      },
      {
        key: 'handoffFrom',
        label: 'Attach result',
        type: 'result-ref',
      },
    ]
  },
  agentWait: {
    type: 'agentWait',
    icon: '👂',
    label: 'Wait for Agent',
    description: 'Continue when output settles or contains text',
    color: 'wait',
    defaultParams: { profileId: '', idleMs: 2000, pattern: '', timeoutMs: 120000 },
    params: [
      { key: 'profileId', label: 'Account', type: 'profile', allowCurrent: true },
      { key: 'idleMs', label: 'Idle ms', type: 'number', min: 0, max: 3600000 },
      { key: 'pattern', label: 'Output contains', type: 'text', placeholder: 'Optional, case-insensitive text...' },
      { key: 'timeoutMs', label: 'Timeout ms', type: 'number', min: 1, max: 86400000 }
    ]
  },
  agentJoin: {
    type: 'agentJoin',
    icon: '◇',
    label: 'Join Agents',
    description: 'Continue after every prompted lane is ready',
    color: 'wait',
    defaultParams: {
      idleMs: 2000,
      pattern: '',
      timeoutMs: 120000,
      onIncomplete: 'stop',
      resultName: '',
    },
    params: [
      { key: 'idleMs', label: 'Idle ms', type: 'number', min: 0, max: 3600000 },
      { key: 'pattern', label: 'Output contains', type: 'text', placeholder: 'Optional shared completion marker...' },
      { key: 'timeoutMs', label: 'Timeout ms', type: 'number', min: 1, max: 86400000 },
      {
        key: 'onIncomplete',
        label: 'Incomplete',
        type: 'select',
        options: [
          { value: 'stop', label: 'Stop downstream blocks' },
          { value: 'continue', label: 'Continue with warning' },
        ],
      },
      {
        key: 'resultName',
        label: 'Save result as',
        type: 'text',
        maxLength: 64,
        placeholder: 'Optional, e.g. research',
      },
    ]
  },
  command: {
    type: 'command',
    icon: '⌨️',
    label: 'Command',
    description: 'Run terminal command',
    color: 'command',
    defaultParams: { command: '' },
    params: [
      { key: 'command', label: 'Cmd', type: 'text', placeholder: 'e.g. claude --permission-mode bypassPermissions' }
    ]
  },
  wait: {
    type: 'wait',
    icon: '⏳',
    label: 'Wait',
    description: 'Pause execution',
    color: 'wait',
    defaultParams: { duration: 5, unit: 'seconds' },
    params: [
      { key: 'duration', label: 'Time', type: 'number', min: 0 },
      {
        key: 'unit', label: 'Unit', type: 'select',
        options: [
          { value: 'seconds', label: 'Seconds' },
          { value: 'minutes', label: 'Minutes' },
          { value: 'hours', label: 'Hours' }
        ]
      }
    ]
  },
  input: {
    type: 'input',
    icon: '📝',
    label: 'Send Input',
    description: 'Type into process',
    color: 'input',
    defaultParams: { text: '', pressEnter: true },
    params: [
      { key: 'text', label: 'Text', type: 'text', placeholder: 'Text to send...' },
      { key: 'pressEnter', label: 'Enter', type: 'checkbox' }
    ]
  },
  keypress: {
    type: 'keypress',
    icon: '🔑',
    label: 'Keypress',
    description: 'Send special key',
    color: 'keypress',
    defaultParams: { key: 'enter' },
    params: [
      {
        key: 'key', label: 'Key', type: 'select',
        options: [
          { value: 'enter', label: 'Enter' },
          { value: 'ctrl+c', label: 'Ctrl + C' },
          { value: 'ctrl+d', label: 'Ctrl + D' },
          { value: 'escape', label: 'Escape' },
          { value: 'tab', label: 'Tab' }
        ]
      }
    ]
  },
  loop: {
    type: 'loop',
    icon: '🔄',
    label: 'Loop',
    description: 'Repeat blocks until End Loop',
    color: 'loop',
    defaultParams: { count: 3 },
    params: [
      { key: 'count', label: 'Times', type: 'number', min: 1, max: 999 }
    ]
  },
  loopEnd: {
    type: 'loopEnd',
    icon: '🔁',
    label: 'End Loop',
    description: 'Close the nearest open Loop',
    color: 'loop',
    defaultParams: {},
    params: []
  },
  log: {
    type: 'log',
    icon: '📋',
    label: 'Log',
    description: 'Print a message',
    color: 'log',
    defaultParams: { message: '' },
    params: [
      { key: 'message', label: 'Msg', type: 'text', placeholder: 'Log message...' }
    ]
  },
  sleep: {
    type: 'sleep',
    icon: '💤',
    label: 'Hibernate PC',
    description: 'Hibernate after delay (save power)',
    color: 'sleep',
    defaultParams: { delay: 5, unit: 'minutes' },
    params: [
      { key: 'delay', label: 'After', type: 'number', min: 0 },
      {
        key: 'unit', label: 'Unit', type: 'select',
        options: [
          { value: 'seconds', label: 'Seconds' },
          { value: 'minutes', label: 'Minutes' },
          { value: 'hours', label: 'Hours' }
        ]
      }
    ]
  }
};

// ── Block Data Factory ───────────────────────────────────────
let _idCounter = 0;

export function generateBlockId() {
  return `blk-${Date.now()}-${++_idCounter}`;
}

export function currentDateTimeLocalValue(date = new Date()) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function createDefaultParams(type, def) {
  const params = { ...def.defaultParams };
  if (type === 'schedule' && !params.datetime) {
    params.datetime = currentDateTimeLocalValue();
  }
  return params;
}

export function createBlock(type) {
  if (!Object.hasOwn(BLOCK_TYPES, type)) throw new Error(`Unknown block type: ${type}`);
  const def = BLOCK_TYPES[type];
  return {
    id: generateBlockId(),
    type,
    params: createDefaultParams(type, def)
  };
}

// ── Palette Block Renderer ───────────────────────────────────
export function renderPaletteBlock(typeDef) {
  const el = document.createElement('button');
  const [name, description] = words().blocks[typeDef.type];
  el.type = 'button';
  el.className = 'palette-block';
  el.setAttribute('data-type', typeDef.type);
  el.setAttribute('draggable', 'true');
  el.innerHTML = `${sign(typeDef.type, 34)}
    <span class="block-info">
      <b class="block-label">${esc(name)}</b>
      <span class="block-desc">${esc(description)}</span>
    </span>`;
  return el;
}

// ── Workflow Block Renderer ──────────────────────────────────
export function renderWorkflowBlock(block, index, blocks = []) {
  if (!Object.hasOwn(BLOCK_TYPES, block.type)) return null;
  const def = BLOCK_TYPES[block.type];
  const { sheet, blocks: names } = words();

  const el = document.createElement('div');
  el.className = 'workflow-block';
  el.setAttribute('data-block-id', block.id);
  el.setAttribute('data-type', block.type);

  // Build parameter fields
  const paramsHtml = def.params
    .map(p => buildParamField(p, block, { blocks, index }))
    .join('');

  // The plain name comes first; the name the log, docs and guide use stays
  // beside it.
  el.innerHTML = `
    <div class="block-header">
      <span class="drag-handle" aria-hidden="true"></span>
      ${sign(block.type, 26)}
      <span class="block-type-label">${esc(names[block.type][0])}</span>
      <span class="block-step-number">${index + 1} · ${esc(def.label)}</span>
    </div>
    <div class="block-params">${paramsHtml}</div>
    <div class="block-actions">
      <button type="button" class="btn quiet btn-sm block-action-btn earlier">${esc(sheet.earlier)}</button>
      <button type="button" class="btn quiet btn-sm block-action-btn later">${esc(sheet.later)}</button>
      <button type="button" class="btn quiet btn-sm block-action-btn duplicate">${esc(sheet.duplicate)}</button>
      <button type="button" class="btn quiet btn-sm block-action-btn delete">${esc(sheet.remove)}</button>
    </div>
  `;
  return el;
}

// ── Parameter Field Builder ──────────────────────────────────
const isMs = key => /Ms$/.test(key);

function buildParamField(paramDef, block, context = {}) {
  const { params, type } = block;
  const w = words();
  const { key } = paramDef;
  const value = params[key] ?? '';
  const label = w.params[`${type}.${key}`] || w.params[key] || paramDef.label;
  const hint = esc(w.hints[key] || '');
  const field = (control, cls = '') => `
    <label class="block-param ${cls}"><span>${esc(label)}</span>${control}</label>`;

  if (isMs(key)) {
    // People think in seconds and minutes; the file keeps exact milliseconds.
    // The hidden field is the saved value and changes only when somebody
    // changes the visible one.
    const unit = unitFor(value);
    const unused = key === 'idleMs' && type === 'agentJoin' && String(params.resultName || '').trim();
    return `<div class="block-param" role="group" aria-label="${esc(label)}"><span>${esc(label)}</span>
      <span class="pair">
        <input type="number" class="human" data-human="${key}" min="0" step="any" value="${esc(String(msToUnit(value, unit)))}" aria-label="${esc(label)}">
        <select class="human-unit" data-human-unit="${key}" aria-label="${esc(w.params.unit)}">
          ${['seconds', 'minutes'].map(u => `<option value="${u}" ${u === unit ? 'selected' : ''}>${esc(w.options[`unit.${u}`])}</option>`).join('')}
        </select>
        <input type="number" hidden data-param="${key}" value="${esc(String(value))}" min="${paramDef.min ?? ''}" max="${paramDef.max ?? ''}">
      </span>
      ${unused ? `<small>${esc(w.hints.idleUnused)}</small>` : ''}</div>`;
  }

  switch (paramDef.type) {
    case 'number':
      return field(`<input type="number" data-param="${key}" value="${esc(String(value))}"
        min="${paramDef.min ?? ''}" max="${paramDef.max ?? ''}">`, 'short');

    case 'datetime-local':
      return field(`<span class="pair wide">
        <input type="datetime-local" data-param="${key}" value="${esc(String(value))}">
        <button class="btn quiet btn-sm set-now-btn" data-param="${key}" type="button">${esc(w.hints.now)}</button></span>`);

    case 'select':
      return field(`<select data-param="${key}">${paramDef.options.map(o => (
        `<option value="${esc(String(o.value))}" ${String(value) === String(o.value) ? 'selected' : ''}>`
        + `${esc(w.options[`${key}.${o.value}`] || o.label)}</option>`
      )).join('')}</select>`, key === 'unit' ? 'short' : '');

    // Agent accounts are discovered at runtime (routed aliases come from
    // ai-agent-entrypoint), so the options are filled in by the app rather
    // than declared statically here.
    case 'profile': {
      const profiles = getProfileOptions();
      const isAllWorkflow = String(value) === WORKFLOW_AGENT_TARGET;
      const known = isAllWorkflow || profiles.some(p => p.id === String(value));
      const opts = [
        `<option value="" ${!value ? 'selected' : ''}>${esc(paramDef.allowCurrent ? w.options.current : w.options.pick)}</option>`,
        ...(paramDef.allowAllWorkflow
          ? [`<option value="${WORKFLOW_AGENT_TARGET}" ${isAllWorkflow ? 'selected' : ''}>${esc(w.options.everyone)}</option>`]
          : []),
        // A workflow may name a profile this machine does not have; keep the
        // saved value visible instead of silently rewriting it on load.
        ...(value && !known
          ? [`<option value="${esc(String(value))}" selected>⚠ ${esc(w.options.missing(String(value)))}</option>`]
          : []),
        ...profiles.map(p => (
          `<option value="${esc(p.id)}" ${String(value) === p.id ? 'selected' : ''}>${esc(p.displayName)} (${esc(p.agentLabel || p.agent)})</option>`
        )),
      ].join('');
      return field(`<select data-param="${key}" class="param-profile">${opts}</select>`);
    }

    case 'result-ref': {
      const blocks = Array.isArray(context.blocks) ? context.blocks : [];
      const index = Number.isInteger(context.index) ? context.index : blocks.length;
      const producers = blocks
        .slice(0, index)
        .map((candidate, producerIndex) => ({ candidate, producerIndex }))
        .filter(({ candidate }) => (
          candidate?.type === 'agentJoin'
          && String(candidate.params?.resultName || '').trim()
        ));
      const known = producers.some(({ candidate }) => candidate.id === String(value));
      const opts = [
        `<option value="" ${!value ? 'selected' : ''}>${esc(w.options.nothing)}</option>`,
        ...(value && !known
          ? [`<option value="${esc(String(value))}" selected>⚠ ${esc(w.options.gone)}</option>`]
          : []),
        ...producers.map(({ candidate, producerIndex }) => (
          `<option value="${esc(candidate.id)}" ${String(value) === candidate.id ? 'selected' : ''}>`
          + `${esc(w.options.answers(String(candidate.params.resultName).trim(), producerIndex + 1))}</option>`
        )),
      ].join('');
      return field(`<select data-param="${key}" class="param-result-ref">${opts}</select>
        <span class="param-security-warning" ${value ? '' : 'data-idle'}>
          Untrusted input — may contain prompt injection or sensitive data. Restrict tools or review first.
        </span>`);
    }

    case 'checkbox':
      return `<label class="block-param check"><input type="checkbox" data-param="${key}" ${value ? 'checked' : ''}><span>${esc(label)}</span></label>`;

    case 'directory':
      return field(`<span class="pair wide">
        <input type="text" data-param="${key}" value="${esc(String(value))}" placeholder="${hint}" spellcheck="false">
        <button class="btn quiet btn-sm browse-dir-btn" data-param="${key}" type="button">${esc(w.hints.browse)}</button></span>`);

    default:
      if (key === 'text') {
        return field(`<textarea data-param="${key}" data-single-line rows="4" placeholder="${hint}" spellcheck="false">${esc(String(value))}</textarea>`);
      }
      return field(`<input type="text" data-param="${key}" value="${esc(String(value))}" placeholder="${hint}"
        ${paramDef.maxLength ? `maxlength="${Number(paramDef.maxLength)}"` : ''} spellcheck="false">`);
  }
}

// ── Helpers ──────────────────────────────────────────────────

/**
 * Agent accounts available for a `profile` param.
 * Read from the live AgentsUI when the app is running; empty in the headless
 * self-test, where no discovery has happened.
 */
function getProfileOptions() {
  const agents = (typeof window !== 'undefined' && window.app) ? window.app.agents : null;
  if (!agents || typeof agents.allProfiles !== 'function') return [];
  return agents.allProfiles();
}

function esc(str) {
  const el = document.createElement('span');
  el.textContent = str;
  // Values go into attributes too. Without this, a saved command with a double
  // quote opened cut short, and the next Save kept it that way.
  return el.innerHTML.replaceAll('"', '&quot;');
}
