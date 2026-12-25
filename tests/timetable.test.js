'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// The renderer module imports a shim; give Node the implementation instead.
async function load() {
  const source = fs.readFileSync(path.join(__dirname, '../src/js/timetable-ui.js'), 'utf8');
  const words = require('node:url').pathToFileURL(path.join(__dirname, '../src/js/words.mjs')).href;
  return import(`data:text/javascript,${encodeURIComponent(source.replace("'./words.js'", `'${words}'`))}`);
}

test('departures are put on the day they leave, by this computer’s calendar', async () => {
  const { boardPart, untilLeaving } = await load();
  const now = new Date(2026, 0, 15, 23, 50).getTime();
  assert.equal(boardPart(new Date(2026, 0, 15, 23, 59).getTime(), now, false), 'today');
  assert.equal(boardPart(new Date(2026, 0, 16, 0, 5).getTime(), now, false), 'tomorrow');
  assert.equal(boardPart(new Date(2026, 0, 17, 0, 5).getTime(), now, false), 'later');
  assert.equal(boardPart(new Date(2026, 0, 15, 8, 0).getTime(), now, true), 'past');
  assert.equal(boardPart(0, now, true), 'broken');
  assert.equal(untilLeaving(new Date(2026, 0, 16, 0, 5).getTime(), now, '00:15:00'), 'in 00:15:00');
  assert.equal(untilLeaving(new Date(2026, 0, 19, 9, 0).getTime(), now, '3d 09:10:00'), 'in 4 days');
});
