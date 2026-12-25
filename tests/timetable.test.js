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
  const { boardPart, untilLeaving, nextLeaving } = await load();
  const now = new Date(2026, 0, 15, 23, 50).getTime();
  assert.equal(boardPart(new Date(2026, 0, 15, 23, 59).getTime(), now, false), 'today');
  assert.equal(boardPart(new Date(2026, 0, 16, 0, 5).getTime(), now, false), 'tomorrow');
  assert.equal(boardPart(new Date(2026, 0, 17, 0, 5).getTime(), now, false), 'later');
  assert.equal(boardPart(new Date(2026, 0, 15, 8, 0).getTime(), now, true), 'past');
  assert.equal(boardPart(0, now, true), 'broken');
  assert.equal(untilLeaving(new Date(2026, 0, 16, 0, 5).getTime(), now), 'in 15 min');
  assert.equal(untilLeaving(new Date(2026, 0, 16, 11, 11).getTime(), now), 'in 11 h 21 min');
  assert.equal(untilLeaving(new Date(2026, 0, 15, 23, 59, 5).getTime(), now), 'in 9:05');
  assert.equal(untilLeaving(new Date(2026, 0, 19, 9, 0).getTime(), now), 'in 4 days');
  // The menu names the time and counts seconds only near departure.
  assert.equal(nextLeaving(new Date(2026, 0, 15, 23, 59, 5).getTime(), now), 'in 9:05');
  assert.equal(nextLeaving(new Date(2026, 0, 16, 7, 30).getTime(), now), 'next tomorrow 07:30');
  assert.equal(nextLeaving(new Date(2026, 0, 15, 23, 30).getTime(), new Date(2026, 0, 15, 9, 0).getTime()), 'next 23:30');
  assert.equal(nextLeaving(new Date(2026, 0, 18, 9, 0).getTime(), now), 'next Sun 09:00');
});
