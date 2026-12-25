// ============================================================
// Trip: what a run looks like, from what the engine really said
//
// The picture must never be ahead of the facts. This reducer is the only thing
// the scene and the little bus read. It says "back" only after the engine
// reported that lane ready, "writing" only while output really arrives, and
// "quiet" for a lane that is alive and silent.
//
// Two kinds of evidence end a wait, and they are never mixed. A complete named
// answer or a matched text means the lane answered: "back". Silence only means
// it stopped printing: "quiet". It may be done, thinking, or asking something.
// Quiet is not an answer, so it never counts as back.
// ============================================================

/** Output within this many ms counts as writing. */
export const WRITING_MS = 3000;
/** Somebody pressed Stop. That says nothing about the lane. */
const CALLED_OFF = new Set(['cancelled', 'canceled', 'aborted', 'stopped']);

export const emptyTrip = () => ({
  phase: 'plan',        // plan | riding | waiting | missing | done | failed | stopped
  // A lane is a seat. A repeat can open its block again while a later wait still
  // counts on the first session, so a seat holds every session it opened. The
  // seat's own fields are worked out from them (see `seatOf`), never written.
  // `since` is when a session got its state, `seen` when it last printed (0: not
  // since it was asked), `wait` the wait that found it missing.
  lanes: [],            // [{ key, profileId, sessions, sessionId, state, reason, since, seen, wait, parcel }]
  visit: 0,             // counts the blocks started, so a repeated one is a new one
  blockId: null,        // the block being run
  kind: null,           // its type
  writer: null,         // lane key with the attached answers
  answers: null,        // the last wait that brought a named answer home
  reached: [],          // block ids that finished well
  carries: false,       // the current wait collects named answers
  over: false,          // the engine has reported the end
  failedAt: null,       // the block it ended at, when it did not end well
});

/** What the reason a wait ended really says about the lane. */
const settledAs = reason => (reason === 'match' ? 'back' : reason === 'idle' ? 'quiet' : 'late');
/** What a session still owes, most pressing first. Only the rest is good news. */
const OWES = ['out', 'late', 'quiet', 'left'];
/** Closed before anything was asked of it: it owes nothing. */
const neverAsked = session => session.state === 'left' && !session.asked;
const later = (a, b) => ((b.seen || b.since) > (a.seen || a.since) ? b : a);

/**
 * One seat, told by all of its sessions. It is back only when every one that
 * was asked has answered; until then it shows the session that has not. When
 * several are out, the one heard from last speaks for them. One that closed
 * before it was asked speaks only when there is nobody else.
 */
function seatOf({ key, profileId }, sessions) {
  const counted = sessions.filter(item => !neverAsked(item)), heard = counted.length ? counted : sessions;
  const newest = heard.at(-1) || { sessionId: null, ...FRESH };
  const owing = OWES.map(state => heard.filter(item => item.state === state)).find(list => list.length);
  const voice = owing ? owing.reduce(later) : newest;
  const back = !owing && newest.state === 'back';
  return { key, profileId, sessions, ...voice, parcel: back && sessions.some(item => item.parcel) };
}
/** Change some sessions and work their seats out again. */
const change = (trip, touch) => ({
  ...trip,
  lanes: trip.lanes.map((item) => {
    const next = item.sessions.map(session => touch(session, item));
    return next.some((session, i) => session !== item.sessions[i]) ? seatOf(item, next) : item;
  }),
});
const patch = (trip, id, fields) => change(trip, session => (session.sessionId === id ? { ...session, ...fields } : session));
export const laneOf = (trip, id) => (id ? trip.lanes.find(item => item.sessions.some(session => session.sessionId === id)) : undefined);
export const sessionOf = (trip, id) => laneOf(trip, id)?.sessions.find(session => session.sessionId === id);
/** How many of one seat's sessions were asked something, and how many answered. */
export const answered = (item) => {
  const asked = item.sessions.filter(session => session.state !== 'aboard' && !neverAsked(session));
  return { back: asked.filter(session => session.state === 'back').length, total: asked.length };
};

/** Opened, and nothing asked of it yet. */
const FRESH = Object.freeze({ state: 'aboard', reason: null, since: 0, seen: 0, wait: 0, parcel: false });

/** Lanes in the order their agentStart blocks appear; nobody is running yet. */
export function startTrip(blocks) {
  return {
    ...emptyTrip(),
    phase: 'riding',
    lanes: blocks.filter(block => block.type === 'agentStart')
      .map(block => seatOf({ key: block.id, profileId: block.params.profileId }, [])),
  };
}

export function reduceTrip(trip, event) {
  if (trip.phase === 'plan') return trip;
  switch (event.type) {
    case 'block-start': {
      const next = { ...trip, blockId: event.blockId, kind: event.kind, visit: trip.visit + 1 };
      if (event.kind === 'agentJoin') return { ...next, phase: 'waiting', carries: !!event.resultName };
      return { ...next, phase: 'riding' };
    }
    case 'block-end':
      return event.ok && !trip.reached.includes(event.blockId)
        ? { ...trip, reached: [...trip.reached, event.blockId] } : trip;
    case 'spawned': {
      // agentStart blocks run in order, so the running block names the lane.
      const target = trip.lanes.find(item => item.key && item.key === trip.blockId);
      if (!target) return trip;
      // A repeat opens the same block again. The new session has answered
      // nothing. The earlier ones stay: a wait may still count on them, and a
      // message to the whole team still reaches them. Only a closed one that
      // owes nobody an answer is forgotten.
      const kept = target.sessions.filter(session => !(session.closed && session.state === 'back') && !neverAsked(session));
      const seat = seatOf(target, [...kept, { ...FRESH, sessionId: event.sessionId }]);
      const next = { ...trip, lanes: trip.lanes.map(item => (item === target ? seat : item)) };
      return trip.writer === target.key ? { ...next, writer: null } : next;
    }
    case 'sent': {
      const ids = new Set(event.sessionIds);
      const writer = event.handoff ? trip.lanes.find(item => item.sessions.some(session => ids.has(session.sessionId)))?.key || null : null;
      const next = change(trip, (session) => {
        if (ids.has(session.sessionId)) return { ...session, state: 'out', reason: null, since: event.at, seen: 0, wait: 0, parcel: false };
        // The answers were handed over, so nobody carries them any more.
        return event.handoff && session.parcel ? { ...session, parcel: false } : session;
      });
      return { ...next, writer };
    }
    case 'output': {
      return laneOf(trip, event.sessionId) ? patch(trip, event.sessionId, { seen: event.at }) : trip;
    }
    case 'join': {
      if (!event.sessionId || CALLED_OFF.has(event.reason)) return trip;
      if (!laneOf(trip, event.sessionId)) return trip;
      const state = event.came === false ? 'late' : settledAs(event.reason), parcel = state === 'back' && trip.carries;
      const next = patch(trip, event.sessionId, { state, reason: event.reason, since: event.at, wait: trip.visit, parcel });
      return parcel ? { ...next, answers: trip.blockId } : next;
    }
    case 'waited': {
      if (!laneOf(trip, event.sessionId) || CALLED_OFF.has(event.reason)) return trip;
      return patch(trip, event.sessionId, { state: settledAs(event.reason), reason: event.reason, since: event.at });
    }
    case 'exit': {
      // Closing after the answer is fine. Closing before is not yet "missing":
      // only a wait that was counting on this session can say that.
      const session = sessionOf(trip, event.sessionId);
      if (!session || session.closed) return trip;
      return patch(trip, event.sessionId, ['aboard', 'out'].includes(session.state)
        ? { closed: true, state: 'left', reason: 'exit', since: event.at, asked: session.state === 'out' } : { closed: true });
    }
    case 'complete': {
      // Only the wait itself fails for want of somebody; later stops fail
      // for reasons of their own.
      const missing = missingLanes(trip).length > 0;
      const phase = event.status === 'completed' ? 'done'
        : event.status === 'stopped' ? 'stopped' : missing ? 'missing' : 'failed';
      return { ...trip, phase, over: true, failedAt: phase === 'missing' || phase === 'failed' ? trip.blockId : null };
    }
    default: return trip;
  }
}

/** Who the wait that is running, or that ended the run, did not get back. */
export const missingLanes = trip => (trip.kind === 'agentJoin'
  ? trip.lanes.flatMap((item) => {
    const session = item.sessions.find(one => one.state === 'late' && one.wait === trip.visit);
    return session ? [{ ...item, ...session }] : [];
  }) : []);

export const isLive = trip => trip.phase !== 'plan' && !trip.over;

/** Counts for a sign. A lane counts as back only when the engine said so. */
export function tally(trip, now = Infinity) {
  return {
    total: trip.lanes.length,
    ready: trip.lanes.filter(item => item.state === 'back').length,
    late: trip.lanes.filter(item => item.state === 'late').length,
    quiet: trip.lanes.filter(item => item.state === 'quiet' && !resumed(item, now)).length,
    // Asked something, and no answer was seen: the run may be over, not done.
    open: trip.lanes.filter(item => ['quiet', 'out', 'left'].includes(item.state)).length,
  };
}

/** Went quiet, was let go, and is printing again right now: all of them. */
export const resumed = (item, now) => item.state === 'quiet' && item.sessions.filter(one => one.state === 'quiet')
  .every(one => one.seen > one.since && now - one.seen < WRITING_MS);

/** { mood: 'asked' | 'writing' | 'quiet' | …, seconds } for one lane, at a moment. */
export function laneMood(item, now, live = true) {
  if (resumed(item, now)) return { mood: 'again', seconds: 0 };
  if (item.state === 'quiet') return { mood: 'hushed', seconds: 0 };
  if (item.state !== 'out') return { mood: item.state, seconds: 0 };
  if (!live) return { mood: 'unwatched', seconds: 0 };
  // Asking is not hearing: until something is printed, nobody is “writing”.
  const silent = now - (item.seen || item.since);
  if (silent < WRITING_MS) return { mood: item.seen ? 'writing' : 'asked', seconds: 0 };
  return { mood: 'quiet', seconds: Math.floor(silent / 1000) };
}

/** Only this leaves for the little bus: counts, kinds and states. */
export function busReport(trip, { lang, night, kindOf, tintOf, now = Infinity }) {
  if (trip.phase === 'plan') return null;
  return {
    phase: trip.phase,
    lang,
    night,
    seats: trip.lanes.slice(0, 64).map(item => ({
      kind: kindOf(item.profileId), tint: tintOf(item.profileId), parcel: item.parcel,
      // A closed terminal is a dark window, like someone who is out.
      state: item.state === 'left' || resumed(item, now) ? 'out' : item.state,
    })),
  };
}
