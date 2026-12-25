// ============================================================
// Stops: the road is a view over the block list, never a second format
//
// A workflow is an ordered list of blocks. The road groups neighbours that
// belong to one idea ("ask these three the same thing") into a stop. Grouping
// never copies, reorders or rewrites a block: joining every stop's blocks back
// together gives exactly the list it came from.
// ============================================================
import { WORKFLOW_AGENT_TARGET } from './agent-targets.mjs';

const isTeamSend = block => block?.type === 'agentSend'
  && block.params?.profileId === WORKFLOW_AGENT_TARGET && !block.params?.handoffFrom;

/**
 * A message belongs to the seats before it only when it goes to all of them:
 * to the whole team, or to the one agent that was just opened. A message for
 * one of several is a stop of its own, with a name on it.
 */
function asksThese(block, starts) {
  if (isTeamSend(block)) return true;
  if (block?.type !== 'agentSend' || block.params?.handoffFrom || starts.length !== 1) return false;
  return !block.params?.profileId || block.params.profileId === starts[0].params?.profileId;
}

/** How many agents a team message reaches: everyone opened before it. */
export function askedBy(blocks, send) {
  return crewOf(blocks.slice(0, blocks.indexOf(send))).length;
}

/**
 * @returns {Array<{kind: string, blocks: Array, first: number, send?: object}>}
 *   kind is 'start', 'ask', 'join', 'hand', or a single block's own type.
 */
export function groupStops(blocks = []) {
  const stops = [];
  let i = 0;
  const take = (kind, extra) => {
    const stop = { kind, blocks: [blocks[i]], first: i++, ...extra };
    stops.push(stop);
    return stop;
  };
  while (i < blocks.length) {
    const block = blocks[i];
    const { type } = block;
    if (stops.length === 0 && (type === 'schedule' || type === 'directory')) {
      const stop = take('start');
      // One of each: a second folder or schedule is a stop of its own.
      if (blocks[i] && blocks[i].type !== type && ['schedule', 'directory'].includes(blocks[i].type)) {
        stop.blocks.push(blocks[i++]);
      }
    } else if (type === 'agentStart') {
      const stop = take('ask');
      while (blocks[i]?.type === 'agentStart') stop.blocks.push(blocks[i++]);
      if (asksThese(blocks[i], stop.blocks)) {
        stop.send = blocks[i];
        stop.blocks.push(blocks[i++]);
      }
    } else if (isTeamSend(block)) {
      take('ask', { send: block });
    } else if (type === 'agentJoin') {
      take('join');
    } else if (type === 'agentSend' && block.params?.handoffFrom) {
      const stop = take('hand', { send: block });
      // Waiting for the write-up belongs to asking for it, whether that is a
      // silence or an explicit result from the one agent that got the answers.
      // A wait for somebody else is a stop of its own.
      const next = blocks[i];
      const asked = block.params.expectResult === true && block.params.profileId !== WORKFLOW_AGENT_TARGET;
      if ((next?.type === 'agentWait' && (next.params?.profileId || '') === (block.params.profileId || '')) || (asked && next?.type === 'agentJoin' && next.params?.resultName)) stop.blocks.push(blocks[i++]);
    } else {
      take(type);
    }
  }
  return stops;
}

/** Back to the block list, in road order. */
export const flattenStops = stops => stops.flatMap(stop => stop.blocks);

export const stopIndexOf = (stops, blockId) => stops.findIndex(
  stop => stop.blocks.some(block => block.id === blockId)
);

/** 'open' | 'inside' | 'close' | '' — where a stop stands in a repeat. */
export function repeatMarks(stops) {
  let depth = 0;
  return stops.map(({ kind }) => {
    if (kind === 'loop') return depth++ === 0 ? 'open' : 'inside';
    if (kind === 'loopEnd') {
      if (depth === 0) return '';
      return --depth === 0 ? 'close' : 'inside';
    }
    return depth > 0 ? 'inside' : '';
  });
}

/** The agentStart blocks, in order. One seat each, even for the same account. */
export const crewOf = blocks => blocks.filter(block => block.type === 'agentStart');

/**
 * Add a passenger: into the first seat still waiting for an account, else
 * after the last passenger, else before the first message. `make` creates the
 * block, so ids and defaults stay in one place. `unaddressed` names the
 * hand-overs of a plan nobody has written an address in yet: those go to the
 * first passenger. Everywhere else an empty address is a choice, “the open
 * session”, and stays one.
 * @returns {{ blocks: Array, seat: string }}
 */
export function boardAccount(blocks, profileId, make, unaddressed = new Set()) {
  const first = !crewOf(blocks).some(block => block.params.profileId);
  const open = blocks.find(block => block.type === 'agentStart' && !block.params.profileId);
  let next;
  let seat;
  if (open) {
    seat = open.id;
    next = blocks.map(block => (block === open ? { ...block, params: { ...block.params, profileId } } : block));
  } else {
    const start = make('agentStart');
    start.params.profileId = profileId;
    seat = start.id;
    next = [...blocks];
    const last = next.findLastIndex(block => block.type === 'agentStart');
    const send = next.findIndex(block => block.type === 'agentSend');
    next.splice(last >= 0 ? last + 1 : send >= 0 ? send : next.length, 0, start);
  }
  if (first) {
    for (const hand of next.filter(block => unaddressed.has(block.id) && isHandOver(block) && !block.params.profileId)) next = addressTo(next, hand.id, profileId);
  }
  return { blocks: next, seat };
}

export const isHandOver = block => block?.type === 'agentSend' && !!block.params?.handoffFrom;

/** Somebody chose who gets the answers. The wait right after it goes along. */
export function addressTo(blocks, sendId, profileId) {
  const at = blocks.findIndex(block => block.id === sendId), was = blocks[at]?.params.profileId || '';
  if (at < 0) return blocks;
  return blocks.map((block, i) => (
    i === at || (i === at + 1 && block.type === 'agentWait' && (block.params.profileId || '') === was)
      ? { ...block, params: { ...block.params, profileId } } : block
  ));
}

/**
 * Let one passenger off, and touch nothing else. A hand-over or a wait that
 * names this account keeps the name: who gets the answers is never chosen for
 * anybody. `gapsIn` finds the address that has nobody behind it.
 */
export function alightBlock(blocks, blockId) {
  return blocks.filter(block => block.id !== blockId);
}

/**
 * What a run of these blocks would trip over, in the order to ask about it.
 * An account that is named but never opened cannot be reached: the engine only
 * sends to sessions the run itself opened.
 * @returns {Array<{ kind: 'seats'|'address'|'question', count?: number, block?: object }>}
 */
export function gapsIn(blocks = []) {
  const crew = crewOf(blocks), aboard = new Set(crew.map(block => block.params.profileId));
  const empty = crew.filter(block => !block.params.profileId).length || (!crew.length && blocks.some(isTeamMessage) ? 1 : 0);
  const names = block => ['agentSend', 'agentWait'].includes(block.type) && block.params.profileId && block.params.profileId !== WORKFLOW_AGENT_TARGET;
  const lost = blocks.find(block => names(block) && !aboard.has(block.params.profileId));
  // A team with no question would still cost everyone a turn.
  const silent = groupStops(blocks).find(stop => stop.kind === 'ask' && stop.send && !String(stop.send.params.text || '').trim());
  return [empty && { kind: 'seats', count: empty }, lost && { kind: 'address', block: lost }, silent && { kind: 'question', block: silent.send }].filter(Boolean);
}
const isTeamMessage = block => block.type === 'agentSend' && block.params.profileId === WORKFLOW_AGENT_TARGET;

/**
 * Put removed blocks back into the list as it is now, not as it was: whatever
 * was added, moved or written since then stays.
 */
export function putBack(now, before, goneIds) {
  const gone = new Set(goneIds), here = new Set(now.map(block => block.id));
  const back = before.filter(block => gone.has(block.id) && !here.has(block.id));
  if (!back.length) return now;
  const first = before.indexOf(back[0]), last = before.indexOf(back.at(-1));
  const prev = before.slice(0, first).findLast(block => here.has(block.id));
  const next = before.slice(last + 1).find(block => here.has(block.id));
  const at = prev ? now.findIndex(block => block.id === prev.id) + 1 : next ? now.findIndex(block => block.id === next.id) : now.length;
  // A hand-over that lost its source with the removal gets it back, unless
  // somebody has chosen another one.
  const source = new Map(before.filter(block => gone.has(block.params?.handoffFrom)).map(block => [block.id, block.params.handoffFrom]));
  const linked = now.map(block => (source.has(block.id) && !block.params.handoffFrom ? { ...block, params: { ...block.params, handoffFrom: source.get(block.id) } } : block));
  return [...linked.slice(0, at), ...back, ...linked.slice(at)];
}

// ── Time, as people say it ───────────────────────────────────

/** The unit a saved millisecond value reads best in. */
export const unitFor = ms => (Number(ms) >= 60000 && Number(ms) % 60000 === 0 ? 'minutes' : 'seconds');
const UNIT_MS = { seconds: 1000, minutes: 60000 };
export const msToUnit = (ms, unit) => Number(ms) / UNIT_MS[unit];
export const unitToMs = (value, unit) => Math.round(Number(value) * UNIT_MS[unit]);
