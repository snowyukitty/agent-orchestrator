// ============================================================
// The story of a past run, from its journal record alone
//
// The record holds metadata: which blocks were visited, how each ended, and
// which named answers were stored for whom. So the story says who is known to
// have been there, what was brought back, and where the record is silent. It
// never fills a gap with a guess, and it reads no answer.
// ============================================================

/** Runs that can still change. */
export const isOpenRun = run => run?.status === 'running';

/**
 * @returns {{
 *   riders: Array, opened: number, answers: Array, unheard: boolean,
 *   brokeAt: (object|null), tookMs: (number|null)
 * }}
 *   `answers` starts with the last one brought home. `unheard`: something was
 *   asked after it, and the record has no answer to that. `tookMs` is null for
 *   an interrupted run: its end is when it was found, not when it stopped.
 */
export function storyOf(run) {
  const visits = Array.isArray(run?.blocks) ? run.blocks : [];
  const results = Array.isArray(run?.results) ? run.results : [];
  const place = new Map(visits.map((visit, index) => [visit.visitId, index]));
  const at = result => place.get(result.visitId) ?? -1;
  const riders = new Map();
  for (const result of results) {
    for (const lane of result.lanes || []) {
      const key = lane.laneId || `${lane.profileId}|${lane.displayName}`;
      if (!riders.has(key)) riders.set(key, { profileId: lane.profileId, agent: lane.agent, name: lane.displayName || lane.label || lane.profileId || '', assurance: lane.assurance });
    }
  }
  const lastAsk = visits.findLastIndex(visit => visit.blockType === 'agentSend' && visit.status === 'completed');
  const started = Date.parse(run?.startedAt), finished = Date.parse(run?.finishedAt);
  return {
    riders: [...riders.values()],
    opened: visits.filter(visit => visit.blockType === 'agentStart' && visit.status === 'completed').length,
    answers: [...results].sort((a, b) => at(b) - at(a)),
    unheard: !isOpenRun(run) && lastAsk >= 0 && Math.max(-1, ...results.map(at)) < lastAsk,
    brokeAt: visits.findLast(visit => ['failed', 'interrupted', 'cancelled'].includes(visit.status)) || null,
    tookMs: run?.status !== 'interrupted' && Number.isFinite(started) && Number.isFinite(finished) && finished >= started ? finished - started : null,
  };
}
