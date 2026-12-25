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
      if (blocks[i]?.type === 'agentSend' && !blocks[i].params?.handoffFrom) {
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
      const next = blocks[i];
      const asked = block.params.expectResult === true && block.params.profileId !== WORKFLOW_AGENT_TARGET;
      if (next?.type === 'agentWait' || (asked && next?.type === 'agentJoin' && next.params?.resultName)) stop.blocks.push(blocks[i++]);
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
 * block, so ids and defaults stay in one place.
 * @returns {{ blocks: Array, seat: string }}
 */
export function boardAccount(blocks, profileId, make) {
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
  // The first passenger also gets the answers, until somebody chooses.
  if (first) {
    next = next.map(block => (
      block.type === 'agentSend' && block.params.handoffFrom && !block.params.profileId
        ? { ...block, params: { ...block.params, profileId } } : block
    ));
  }
  return { blocks: next, seat };
}

/**
 * Let one passenger off. A hand-over addressed to an account that is no longer
 * aboard would fail at run time, so it goes to the first one still there.
 */
export function alightBlock(blocks, blockId) {
  const leaving = blocks.find(block => block.id === blockId);
  const next = blocks.filter(block => block.id !== blockId);
  if (leaving?.type !== 'agentStart') return next;
  const { profileId } = leaving.params;
  const crew = crewOf(next).map(block => block.params.profileId);
  if (crew.includes(profileId)) return next;
  return next.map(block => (
    block.type === 'agentSend' && block.params.handoffFrom && block.params.profileId === profileId
      ? { ...block, params: { ...block.params, profileId: crew[0] || '' } }
      : block
  ));
}

// ── Time, as people say it ───────────────────────────────────

/** The unit a saved millisecond value reads best in. */
export const unitFor = ms => (Number(ms) >= 60000 && Number(ms) % 60000 === 0 ? 'minutes' : 'seconds');
const UNIT_MS = { seconds: 1000, minutes: 60000 };
export const msToUnit = (ms, unit) => Number(ms) / UNIT_MS[unit];
export const unitToMs = (value, unit) => Math.round(Number(value) * UNIT_MS[unit]);
