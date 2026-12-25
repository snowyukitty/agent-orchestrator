// ============================================================
// Reading an answer
//
// An agent's answer is untrusted text. It is turned into a few plain elements
// (paragraphs, headings, lists, code, bold) and nothing else: every character
// is escaped first, links stay text, and no attribute ever comes from it.
// ============================================================

const esc = text => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

/** Bold and inline code, on text that is already escaped. */
const inline = text => esc(text).split(/(`[^`]+`)/).map(part => (
  part.length > 2 && part.startsWith('`') && part.endsWith('`')
    ? `<code>${part.slice(1, -1)}</code>`
    : part.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
)).join('');

const HEADING = /^#{1,6}\s+(.+?)\s*#*$/;
const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBER = /^\s*\d{1,3}[.)]\s+(.*)$/;
const FENCE = /^\s*(```|~~~)/;

/** Markdown as agents write it, reduced to what reads well in a narrow sheet. */
export function answerHtml(text) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let i = 0;
  const list = (pattern, tag) => {
    const items = [];
    while (i < lines.length && pattern.test(lines[i])) items.push(`<li>${inline(lines[i++].match(pattern)[1])}</li>`);
    out.push(`<${tag}>${items.join('')}</${tag}>`);
  };
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (FENCE.test(line)) {
      const fence = line.match(FENCE)[1];
      const body = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence)) body.push(lines[i++]);
      i++;
      out.push(`<pre>${esc(body.join('\n'))}</pre>`);
    } else if (HEADING.test(line)) {
      out.push(`<h5>${inline(line.match(HEADING)[1])}</h5>`);
      i++;
    } else if (BULLET.test(line)) list(BULLET, 'ul');
    else if (NUMBER.test(line)) list(NUMBER, 'ol');
    else {
      const body = [];
      while (i < lines.length && lines[i].trim() && ![FENCE, HEADING, BULLET, NUMBER].some(p => p.test(lines[i]))) body.push(lines[i++]);
      out.push(`<p>${body.map(inline).join('<br>')}</p>`);
    }
  }
  return out.join('');
}

/**
 * The letters inside a stored result. A body that is not a bundle is still
 * somebody's text, so it becomes one letter without a sender.
 */
export function lettersOf(body) {
  let value = body;
  if (typeof body === 'string') {
    try { value = JSON.parse(body); } catch (_error) { return [{ text: body, complete: true }]; }
  }
  if (!Array.isArray(value?.lanes)) return [{ text: typeof value === 'string' ? value : JSON.stringify(value, null, 2), complete: true }];
  return value.lanes.map(lane => ({
    profileId: lane.profileId, agent: lane.agent, label: lane.label, assurance: lane.assurance,
    text: String(lane.text ?? ''), complete: lane.complete === true, truncated: lane.truncated === true,
  }));
}
