// Human-readable presentation for the main process's metadata-only resume
// assessment. This module never decides whether execution is safe. Its words
// are `evidence` in words-sheets.mjs; block types and codes stay as recorded.
import { words } from './words.js';

const STATE_TONE = Object.freeze({ blocked: 'blocked', 'review-required': 'review', 'recorded-boundary': 'recorded' });
const PREFLIGHT_TONE = Object.freeze({
  blocked: 'blocked', 'decision-required': 'review', 'boundary-verified': 'verified', 'no-remaining-work': 'recorded',
});

function count(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function display(state, tones, copy) {
  const known = Object.hasOwn(tones, state) ? state : 'blocked';
  const [label, summary] = copy[known];
  return { label, tone: tones[known], summary };
}

function reasonsOf(report) {
  const w = words().evidence;
  const codes = Array.isArray(report.reasonCodes)
    ? [...new Set(report.reasonCodes.filter(code => typeof code === 'string'))]
    : ['evidence-invalid'];
  return codes.map(code => (Object.hasOwn(w.reasons, code) ? w.reasons[code] : w.unknown(code)));
}

export function describeResumeEvidence(evidence) {
  if (!evidence || evidence.state === 'not-applicable') return null;
  return {
    ...display(evidence.state, STATE_TONE, words().evidence.states),
    reasons: reasonsOf(evidence),
    completedVisitCount: count(evidence.completedVisitCount),
    uncertainVisitCount: count(evidence.uncertainVisitCount),
    durableResultCount: count(evidence.durableResultCount),
    unavailableResultCount: count(evidence.unavailableResultCount),
    executionAvailable: false,
  };
}

function addressLabel(address) {
  if (!address || !Number.isSafeInteger(address.blockIndex)) return null;
  const w = words().evidence.detail;
  const path = Array.isArray(address.iterationPath) && address.iterationPath.length
    ? ` · ${w.loop} ${address.iterationPath.map(frame => (
      `${count(frame.iteration)}/${count(frame.total)}`
    )).join(' › ')}`
    : '';
  return `${w.step(address.blockIndex + 1)} · ${address.blockType || w.block}${path}`;
}

function stageDetail(key, value) {
  const w = words().evidence.detail;
  if (!value || value.state === 'not-run') return w.notRun;
  if (value.state === 'blocked' && !Number.isSafeInteger(value.blockCount)
    && !Number.isSafeInteger(value.verifiedCount)
    && !Number.isSafeInteger(value.referencedCount)
    && value.remainingVisitCount === undefined
    && value.workingDirectoryReconstructed === undefined) {
    return w.stopped;
  }
  const list = parts => parts.filter(Boolean).join(' · ');
  if (key === 'snapshot') {
    return list([w.blocks(count(value.blockCount)), value.migrated
      ? w.migrated(count(value.sourceFormatVersion), count(value.currentFormatVersion))
      : w.format(count(value.currentFormatVersion))]);
  }
  if (key === 'trace') {
    return list([w.completed(count(value.completedVisitCount)), w.uncertain(count(value.uncertainVisitCount)),
      value.remainingVisitCount === null ? w.remainingUnknown : w.remaining(count(value.remainingVisitCount))]);
  }
  if (key === 'results') {
    return list([w.verifiedResults(count(value.verifiedCount)), w.handoffs(count(value.availableRequiredCount), count(value.requiredCount))]);
  }
  if (key === 'runtime') {
    return list([value.workingDirectoryReconstructed ? w.directory : w.noDirectory, w.recipes(count(value.sessionRecipeCount)),
      w.opaque(count(value.opaqueInteractionCount)), value.pendingTeamStage && w.pending]);
  }
  return list([w.resolve(count(value.resolvedCount), count(value.referencedCount)), w.assurance(count(value.assuranceChangedCount)),
    w.baseline(count(value.baselineMissingCount))]);
}

/** Human copy for a redacted, main-owned protected inspection report. */
export function describeResumePreflight(report) {
  if (!report || report.state === 'not-applicable') return null;
  const w = words().evidence;
  return {
    ...display(report.state, PREFLIGHT_TONE, w.preflight),
    reasons: reasonsOf(report),
    stages: Object.keys(w.stages).map((key) => {
      const value = report[key] || { state: 'not-run' };
      const state = value.state || 'not-run';
      return { key, label: w.stages[key], state, stateLabel: w.stageStates[state] || w.stageStates.unknown, detail: stageDetail(key, value) };
    }),
    boundary: addressLabel(report.trace?.boundary),
    next: addressLabel(report.trace?.next),
    sourceRevision: count(report.source?.revision),
    executionAvailable: false,
  };
}
