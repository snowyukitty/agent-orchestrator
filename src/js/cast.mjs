// ============================================================
// The cast: which animal stands for which kind of agent
//
// This is the only place that names other companies' products or gives them a
// character. To rename or redraw one, change it here and nowhere else. The
// names say which command-line agent a seat belongs to; the animals are this
// app's own drawings, not anybody's logo or mascot.
// ============================================================

export const CAST = Object.freeze({
  claude: Object.freeze({ name: 'Claude Code', animal: 'sheep' }),
  codex: Object.freeze({ name: 'Codex', animal: 'beaver' }),
  grok: Object.freeze({ name: 'Grok', animal: 'frog' }),
  gemini: Object.freeze({ name: 'Gemini', animal: 'twins' }),
  shell: Object.freeze({ name: 'Shell', animal: 'tortoise' }),
});

/** Shown wherever the app introduces the cast. Translations live in words.mjs. */
export const UNAFFILIATED_NOTE = 'Agent Orchestrator is unofficial and is not affiliated with, or endorsed by, '
  + 'the companies whose agents it can start. Their product names belong to them.';

/** A kind this build does not know still gets a seat: the plain shell's. */
export function castFor(kind) {
  return Object.hasOwn(CAST, kind) ? CAST[kind] : CAST.shell;
}

export function animalFor(kind) {
  return castFor(kind).animal;
}
