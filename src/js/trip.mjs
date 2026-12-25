// ============================================================
// Trip: what a run looks like, from what the engine really said
//
// The picture must never be ahead of the facts. This reducer is the only thing
// the scene and the little bus read. It says "back" only after the engine
// reported that lane ready, "writing" only while output really arrives, and
// "quiet" for a lane that is alive and silent. Quiet is not a result.
// ============================================================

/** Output within this many ms counts as writing. */
export const WRITING_MS = 3000;
const CAME = new Set(['match', 'idle']);
/** Somebody pressed Stop. That says nothing about the lane. */
const CALLED_OFF = new Set(['cancelled', 'canceled', 'aborted', 'stopped']);

export const emptyTrip = () => ({
  phase: 'plan',        // plan | riding | waiting | missing | done | failed | stopped
  lanes: [],            // [{ key, profileId, sessionId, state, reason, since, seen, parcel }]
  blockId: null,        // the block being run
  kind: null,           // its type
  writer: null,         // lane key with the attached answers
  reached: [],          // block ids that finished well
  carries: false,       // the current wait collects named answers
  over: false,          // the engine has reported the end
  failedAt: null,       // the block it ended at, when it did not end well
});

const lane = (trip, test) => trip.lanes.find(test);
const patch = (trip, target, fields) => ({
  ...trip,
  lanes: trip.lanes.map(item => (item === target ? { ...item, ...fields } : item)),
});

/** Lanes in the order their agentStart blocks appear; nobody is running yet. */
export function startTrip(blocks) {
  return {
    ...emptyTrip(),
    phase: 'riding',
    lanes: blocks.filter(block => block.type === 'agentStart').map(block => ({
      key: block.id, profileId: block.params.profileId, sessionId: null,
      state: 'aboard', reason: null, since: 0, seen: 0, parcel: false,
    })),
  };
}

export function reduceTrip(trip, event) {
  if (trip.phase === 'plan') return trip;
  switch (event.type) {
    case 'block-start': {
      const next = { ...trip, blockId: event.blockId, kind: event.kind };
      if (event.kind === 'agentJoin') return { ...next, phase: 'waiting', carries: !!event.resultName };
      return { ...next, phase: 'riding' };
    }
    case 'block-end':
      return event.ok && !trip.reached.includes(event.blockId)
        ? { ...trip, reached: [...trip.reached, event.blockId] } : trip;
    case 'spawned': {
      // agentStart blocks run in order, so the running block names the lane.
      const target = lane(trip, item => item.key === trip.blockId && item.key);
      return target ? patch(trip, target, { sessionId: event.sessionId, seen: event.at }) : trip;
    }
    case 'sent': {
      const ids = new Set(event.sessionIds);
      const lanes = trip.lanes.map(item => (ids.has(item.sessionId)
        ? { ...item, state: 'out', reason: null, since: event.at, seen: event.at, parcel: false } : item));
      const writer = event.handoff ? lanes.find(item => ids.has(item.sessionId))?.key || null : null;
      return {
        ...trip,
        // The answers were handed over, so nobody carries them any more.
        lanes: event.handoff ? lanes.map(item => ({ ...item, parcel: false })) : lanes,
        writer,
      };
    }
    case 'output': {
      const target = lane(trip, item => item.sessionId === event.sessionId);
      return target ? patch(trip, target, { seen: event.at }) : trip;
    }
    case 'join': {
      if (!event.sessionId || CALLED_OFF.has(event.reason)) return trip;
      const target = lane(trip, item => item.sessionId === event.sessionId);
      if (!target) return trip;
      const came = event.came ?? CAME.has(event.reason);
      const next = patch(trip, target, {
        state: came ? 'back' : 'late', reason: event.reason, since: event.at, parcel: came && trip.carries,
      });
      return next;
    }
    case 'waited': {
      const target = lane(trip, item => item.sessionId === event.sessionId);
      if (!target || CALLED_OFF.has(event.reason)) return trip;
      return patch(trip, target, { state: CAME.has(event.reason) ? 'back' : 'late', reason: event.reason, since: event.at });
    }
    case 'exit': {
      const target = lane(trip, item => item.sessionId === event.sessionId);
      // Closing after the answer is fine. Closing before is not yet "missing":
      // only a wait that was counting on this lane can say that.
      return target && ['aboard', 'out'].includes(target.state)
        ? patch(trip, target, { state: 'left', reason: 'exit', since: event.at }) : trip;
    }
    case 'complete': {
      // Only the wait itself fails for want of somebody; later stops fail
      // for reasons of their own.
      const missing = trip.kind === 'agentJoin' && trip.lanes.some(item => item.state === 'late');
      const phase = event.status === 'completed' ? 'done'
        : event.status === 'stopped' ? 'stopped' : missing ? 'missing' : 'failed';
      return { ...trip, phase, over: true, failedAt: phase === 'missing' || phase === 'failed' ? trip.blockId : null };
    }
    default: return trip;
  }
}

export const isLive = trip => trip.phase !== 'plan' && !trip.over;

/** Counts for a sign. A lane counts as back only when the engine said so. */
export function tally(trip) {
  return {
    total: trip.lanes.length,
    ready: trip.lanes.filter(item => item.state === 'back').length,
    late: trip.lanes.filter(item => item.state === 'late').length,
  };
}

/** { mood: 'writing' | 'quiet' | …, seconds } for one lane, at a moment. */
export function laneMood(item, now, live = true) {
  if (item.state !== 'out') return { mood: item.state, seconds: 0 };
  if (!live) return { mood: 'unwatched', seconds: 0 };
  const silent = now - item.seen;
  return silent < WRITING_MS ? { mood: 'writing', seconds: 0 } : { mood: 'quiet', seconds: Math.floor(silent / 1000) };
}

/** Only this leaves for the little bus: counts, kinds and states. */
export function busReport(trip, { lang, night, kindOf, tintOf }) {
  if (trip.phase === 'plan') return null;
  return {
    phase: trip.phase,
    lang,
    night,
    seats: trip.lanes.slice(0, 64).map(item => ({
      kind: kindOf(item.profileId), tint: tintOf(item.profileId), parcel: item.parcel,
      // A closed terminal is a dark window, like someone who is out.
      state: item.state === 'left' ? 'out' : item.state,
    })),
  };
}
