const test = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../src/js/answer-view.mjs');

test('an answer becomes plain elements, and nothing it says becomes markup', async () => {
  const { answerHtml } = await load();
  const html = answerHtml('# Plan\n\nLoad the **map** last.\nThen `npm test`.\n\n- one\n- two\n\n1. first\n2. second\n\n```js\nif (a < b) {}\n```');
  assert.equal(html, '<h5>Plan</h5><p>Load the <b>map</b> last.<br>Then <code>npm test</code>.</p><ul><li>one</li><li>two</li></ul><ol><li>first</li><li>second</li></ol><pre>if (a &#60; b) {}</pre>');
  const hostile = answerHtml('<img src=x onerror=alert(1)>\n\n[click](javascript:alert(1)) **<b onclick="x">** `<script>`\n\n```\n</pre><script>1</script>');
  assert.deepEqual([...new Set(hostile.match(/<\/?[a-z0-9]+[^>]*>/g))].sort(), ['</b>', '</code>', '</p>', '</pre>', '<b>', '<code>', '<p>', '<pre>']);
  assert.doesNotMatch(hostile, /<a\b|href/);
});

test('every kind of odd answer ends', async () => {
  const { answerHtml } = await load();
  for (const text of ['', null, undefined, '```', '#', '-', '- ', '1.', '\r\n\r\n', '~~~\n```', '#hashtag', '####### seven']) assert.equal(typeof answerHtml(text), 'string');
  assert.equal(answerHtml('#hashtag'), '<p>#hashtag</p>');
});

test('letters keep who wrote them and whether they are whole; other bodies are still text', async () => {
  const { lettersOf } = await load();
  const body = JSON.stringify({ lanes: [{ laneId: 'a', profileId: 'p', agent: 'claude', label: 'Notes', assurance: 'L2-env', text: 'Hi', complete: true, truncated: false }, { label: 'Field', text: '', complete: false }] });
  assert.deepEqual(lettersOf(body).map(l => [l.label, l.text, l.complete, l.truncated]), [['Notes', 'Hi', true, false], ['Field', '', false, false]]);
  assert.deepEqual(lettersOf('just text'), [{ text: 'just text', complete: true }]);
  assert.equal(lettersOf('{"a":1}')[0].text, '{\n  "a": 1\n}');
});
