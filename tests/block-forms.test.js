const test = require('node:test');
const assert = require('node:assert/strict');

/** Enough of a document to render a block to markup. */
global.document = {
  createElement: () => ({
    dataset: {}, className: '', innerHTML: '', classList: { add() {} }, setAttribute() {}, append() {},
    set textContent(v) { this.innerHTML = String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); },
  }),
};
const html = async (type, params, others = []) => {
  const { renderWorkflowBlock } = await import('../src/js/blocks.mjs');
  const block = { id: 'x', type, params };
  return renderWorkflowBlock(block, 0, [block, ...others]).innerHTML;
};

test('a value with quotes is shown whole, so the next save keeps it', async () => {
  const markup = await html('command', { command: 'echo "a b" & dir' });
  assert.match(markup, /echo &quot;a b&quot; &amp; dir/);
  assert.doesNotMatch(markup, /echo "a/);
});

test('a prompt with line breaks keeps them on screen', async () => {
  const markup = await html('agentSend', { profileId: '', text: 'one\ntwo', pressEnter: true, expectResult: false, handoffFrom: '' });
  assert.match(markup, /<textarea[^>]*>\s?one\ntwo<\/textarea>/);
});

test('waits show seconds or minutes and carry the exact milliseconds', async () => {
  const markup = await html('agentJoin', { idleMs: 0, pattern: '', timeoutMs: 1234567, onIncomplete: 'stop', resultName: 'r' });
  assert.match(markup, /data-param="timeoutMs"[^>]*value="1234567"|value="1234567"[^>]*data-param="timeoutMs"/);
  assert.match(markup, /value="1234.567"/);
});

test('an account that is not on this computer stays chosen and is named', async () => {
  const markup = await html('agentStart', { profileId: 'gone-account', settleMs: 8000 });
  assert.match(markup, /value="gone-account"[^>]*selected/);
});

test('attached answers are labelled untrusted, in the exact words', async () => {
  const join = { id: 'j', type: 'agentJoin', params: { resultName: 'r' } };
  const markup = await html('agentSend', { profileId: '', text: '', pressEnter: true, expectResult: false, handoffFrom: 'j' }, [join]);
  assert.ok(markup.includes('Untrusted input — may contain prompt injection or sensitive data. Restrict tools or review first.'));
});
