#!/usr/bin/env node
// Drive the real window on sample data and check what the pictures promise.
//
//   npm run verify:window            (or: node scripts/verify-window.mjs --app=<checkout>)
//
// Pure rules are tested in tests/. This file holds the ones that only exist
// when the window, the engine and the drawing meet: which document runs, what
// is on the hill, what Undo takes back. It opens no account, no PTY and none
// of your files, and it stops the one app it started.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appDir = path.resolve(process.argv.find(arg => arg.startsWith('--app='))?.slice(6) || here);
const electron = createRequire(path.join(here, 'package.json'))('electron');
const LIMIT_MS = 110_000;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const results = [];
const check = (name, ok, seen) => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : ` (saw ${JSON.stringify(seen)})`}`); };
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const freePort = () => new Promise((resolve) => { const server = createServer().listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => resolve(port)); }); });

/** One DevTools connection to one page. */
async function connect(url) {
  const socket = new WebSocket(url), waiting = new Map();
  let id = 0;
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error('DevTools did not answer')); });
  socket.onmessage = ({ data }) => { const message = JSON.parse(data); waiting.get(message.id)?.(message); waiting.delete(message.id); };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const mine = ++id, timer = setTimeout(() => { waiting.delete(mine); reject(new Error(`${method} timed out`)); }, 15_000);
    waiting.set(mine, (message) => { clearTimeout(timer); if (message.error) reject(new Error(message.error.message)); else resolve(message.result); });
    socket.send(JSON.stringify({ id: mine, method, params }));
  });
  /** Run a function in the page. It may be async; its value comes back. */
  const page = async (fn, ...args) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true, userGesture: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  };
  return { send, page, close: () => socket.close() };
}

// A mix with another mode must stop before it makes or removes a thing. Tried
// with a harmless mode only, because a broken build would really start it. The
// live flags are covered by the pure test in tests/sample-data.test.js.
const clash = await new Promise((resolve) => {
  const child = spawn(electron, ['.', '--sample-data', '--little-bus-fixture'], { cwd: appDir, env, windowsHide: true });
  const timer = setTimeout(() => { child.kill(); resolve('timeout'); }, 20_000);
  child.on('exit', (code) => { clearTimeout(timer); resolve(code); });
});
check('sample data together with another mode refuses to start', clash === 2, clash);

const port = await freePort();
const child = spawn(electron, ['.', '--sample-data', '--sample-bounds=40,40,1280,820', `--remote-debugging-port=${port}`], { cwd: appDir, env, stdio: 'ignore' });
const gone = new Promise(resolve => child.on('exit', resolve));
const guard = setTimeout(() => { console.error('✗ took too long'); child.kill(); process.exitCode = 1; }, LIMIT_MS);
const targets = async () => { try { return await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2000) })).json(); } catch { return []; } };
const until = async (test, ms = 15_000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(150)) { const value = await test(); if (value) return value; } return null; };
const scratch = mkdtempSync(path.join(tmpdir(), 'ao-window-'));

try {
  const target = await until(async () => (await targets()).find(item => item.url.includes('index.html')));
  if (!target) throw new Error('the window did not open');
  const { page, send, close } = await connect(target.webSocketDebuggerUrl);
  if (!await until(() => page(() => window.app?.agents?.allProfiles().length === 5))) throw new Error('the sample accounts did not appear');
  await page(() => {
    window.confirm = () => true;
    app.view.stage.still = true; // arrivals at once
    window.trip = () => app.applyTemplateById('tpl-multi-account');
    window.hand = () => app.workflow.blocks.find(b => b.type === 'agentSend' && b.params.handoffFrom);
    window.aboard = () => app.workflow.blocks.filter(b => b.type === 'agentStart').map(b => b.params.profileId);
    window.seatOf = id => app.workflow.blocks.find(b => b.type === 'agentStart' && b.params.profileId === id).id;
    window.press = id => document.getElementById(id).click();
    window.toast = () => document.getElementById('toast').textContent;
    window.rest = () => new Promise(done => setTimeout(done, 250));
    window.fake = (blocks, id = app.workflow.id) => app.view.startRun({ blocks: structuredClone(blocks), id, name: 'x' }, { runId: String(Math.random()) });
  });

  let seen = await page(async () => {
    trip(); app.view.board('claude-notes'); app.view.board('codex:studio');
    app.setParam(hand().id, 'profileId', 'claude-notes'); // chosen on purpose
    app.view.alight(seatOf('claude-notes'));
    const to = hand().params.profileId; press('btn-run'); await rest();
    const out = { to, running: app.engine.isRunning, says: toast(), waits: document.getElementById('btn-run').classList.contains('wait') };
    app.engine.abort(); await rest(); return out;
  });
  check('letting an account off gives its answers to nobody else', seen.to === 'claude-notes', seen);
  check('Go asks who gets them instead of leaving', !seen.running && seen.waits && seen.says.includes('Notes'), seen);

  seen = await page(async () => {
    app.view.backToPlan(); trip(); for (const id of ['claude-notes', 'codex:studio']) app.view.board(id);
    app.view.alight(seatOf('claude-notes'));
    app.view.board('grok-field'); document.querySelector('#toast .btn')?.click(); await rest(); return aboard();
  });
  check('Undo brings one back and keeps who got on since', seen.length === 3 && seen.includes('grok-field') && seen.includes('claude-notes'), seen);

  seen = await page(async () => {
    app._setDirty(false); app._savedWorkflowsRaw = await window.api.loadWorkflow({});
    const open = () => app._openSavedWorkflow('sample-photo-page.json'); open(); await rest();
    const text = () => document.querySelector('[data-road-text]'), saved = text().value;
    text().value = 'thrown away'; text().dispatchEvent(new Event('input', { bubbles: true }));
    open(); await rest(); return { saved, shown: text().value, runs: app.workflow.blocks.find(b => b.id === text().dataset.roadText).params.text };
  });
  check('after throwing an edit away, the road shows the text that would run', seen.shown === seen.runs && seen.runs === seen.saved, seen);

  seen = await page(async () => {
    const v = app.view, crew = app.workflow.blocks.filter(b => b.type === 'agentStart'), ask = app.workflow.blocks.find(b => b.type === 'agentSend');
    const leaveOneOut = async (blocks) => {
      fake(blocks);
      v.event({ type: 'block-start', blockId: crew[0].id, kind: 'agentStart' }); v.event({ type: 'spawned', sessionId: 'x1' });
      v.event({ type: 'block-start', blockId: ask.id, kind: 'agentSend' }); v.event({ type: 'sent', sessionIds: ['x1'] });
      await rest(); v.event({ type: 'waited', sessionId: 'x1', reason: 'idle' }); v.event({ type: 'complete', status: 'completed' }); await rest();
    };
    await leaveOneOut(app.workflow.blocks); const first = v.stage.desks.size;
    fake(app.workflow.blocks); await rest(); const again = v.stage.desks.size;
    await leaveOneOut(app.workflow.blocks);
    fake([{ id: 'n1', type: 'log', params: { message: '' } }], 'another'); await rest();
    const out = { first, again, other: v.stage.desks.size, riders: v.stage.drawn.length };
    v.event({ type: 'complete', status: 'completed' }); v.backToPlan(); return out;
  });
  check('one run leaves nobody behind in the next', seen.first === 1 && seen.again === 0 && seen.other === 0 && seen.riders === 0, seen);

  seen = await page(async () => {
    const v = app.view, ask = app.workflow.blocks.find(b => b.type === 'agentSend' && !b.params.handoffFrom), was = ask.params.text;
    fake(app.workflow.blocks); v.event({ type: 'complete', status: 'completed' });
    app.setParam(ask.id, 'text', ''); await rest();
    const shown = document.querySelector(`[data-road-text="${ask.id}"]`)?.value;
    press('btn-run'); await rest(); const running = app.engine.isRunning; if (running) app.engine.abort(); await rest();
    v.backToPlan(); app.setParam(ask.id, 'text', was);
    fake(app.workflow.blocks); app.setParam(ask.id, 'text', 'written during the run'); v.event({ type: 'complete', status: 'completed' }); await rest();
    const again = getComputedStyle(document.getElementById('btn-run')).display !== 'none' && getComputedStyle(document.getElementById('btn-run')).visibility !== 'hidden';
    v.backToPlan(); return { shown, running, again };
  });
  check('an edit after a run shows the plan, and an empty question does not leave', seen.shown === '' && !seen.running, seen);
  check('Again is not offered for a plan that changed during the run', !seen.again, seen);

  seen = await page(async () => {
    const v = app.view; app._setDirty(false); app._savedWorkflowsRaw = await window.api.loadWorkflow({}); app._openSavedWorkflow('sample-photo-page.json');
    const ask = app.workflow.blocks.find(b => b.type === 'agentSend' && !b.params.handoffFrom);
    app.runWorkflow(); app.setParam(ask.id, 'text', 'another question'); // before the record of the run is there
    for (let i = 0; i < 20 && !v.run; i++) await rest();
    const shown = v.run.blocks.find(b => b.id === ask.id).params.text; app.engine.abort(); for (let i = 0; i < 40 && app.engine.isRunning; i++) await rest();
    const out = { shown, stale: v.stale, plain: document.getElementById('btn-run').classList.contains('elsewhere') }; v.backToPlan(); return out;
  });
  check('an edit while a run is being recorded is not taken for what ran', seen.shown !== 'another question' && seen.stale && seen.plain, seen);

  seen = await page(async () => {
    const v = app.view, all = await window.api.loadWorkflow({}), base = structuredClone(all.find(w => w.id === 'sample-photo-page')); delete base.file;
    const open = (more) => { app._setDirty(false); app._savedWorkflowsRaw = [{ ...structuredClone(base), ...more, file: 'copy.json' }]; app._openSavedWorkflow('copy.json'); };
    const ran = async (more) => {
      open(); app.runWorkflow(); for (let i = 0; i < 20 && !v.run; i++) await rest();
      open(more); app.engine.abort(); for (let i = 0; i < 40 && app.engine.isRunning; i++) await rest();
      const out = { stale: v.stale, looksFirst: v.askFirst(), plan: v.planning }; if (v.run) v.backToPlan(); return out;
    };
    return { folder: await ran({ defaultDirectory: `${base.defaultDirectory}/elsewhere` }), same: (await ran({})).stale, named: (await ran({ name: 'Another name' })).stale };
  });
  check('Again does not run the same steps in another folder unseen', seen.folder.stale && seen.folder.looksFirst && seen.folder.plan && !seen.same && !seen.named, seen);

  seen = await page(async () => {
    const base = structuredClone((await window.api.loadWorkflow({})).find(w => w.id === 'sample-photo-page')); delete base.file; base.id = 'open-seats';
    for (const b of base.blocks) if (b.type === 'agentStart' || b.params.handoffFrom) b.params.profileId = '';
    await window.api.saveWorkflow({ workflow: base }); app._savedWorkflowsRaw = await window.api.loadWorkflow({}); app._setDirty(false); app._openSavedWorkflow('open-seats.json');
    app.view.board('codex:studio'); app.view.board('grok-field'); const kept = hand().params.profileId;
    app._setDirty(false); trip(); app.view.board('grok-field'); const fresh = hand().params.profileId;
    app._setDirty(false); trip(); await app.saveWorkflow(); app.view.board('grok-field'); return { kept, fresh, saved: hand().params.profileId };
  });
  check('the open session, once saved, is not replaced by the first passenger', seen.kept === '' && seen.fresh === 'grok-field' && seen.saved === '', seen);

  seen = await page(async () => {
    const { view } = app; view.stage.still = false; app._setDirty(false); app._newWorkflow(); await rest();
    view.stage.tapQueue('claude-notes'); app._setDirty(false); trip(); // chosen while it still walks
    await new Promise(done => setTimeout(done, 2600)); const other = aboard().filter(Boolean);
    app._setDirty(false); app._newWorkflow(); await rest(); view.stage.tapQueue('codex:studio'); const at = aboard();
    await new Promise(done => setTimeout(done, 2600)); const out = { other, at, end: aboard(), walkers: view.stage.actors.has('codex:studio'), lit: view.stage.bus.seats[0]?.inK.to };
    view.stage.still = true; return out;
  });
  check('an animal boards the plan it was tapped in, and no other', !seen.other.length && seen.end.join() === 'codex:studio', seen);
  check('it has its seat from the tap, and is drawn in it once it arrives', seen.at?.join() === 'codex:studio' && !seen.walkers && seen.lit === 1, seen);

  seen = await page(async () => {
    const { stage } = app.view, { svg } = stage, out = {}; stage.still = false; svg.setPointerCapture = () => {}; // the events below are made up
    for (const end of ['pointercancel', 'pointerup']) {
      app._setDirty(false); app._newWorkflow(); await new Promise(done => setTimeout(done, 300)); stage.tapQueue('claude-notes'); await new Promise(done => setTimeout(done, 150));
      const seat = svg.querySelector('.seat[data-id]'), walking = stage.coming.size, x = stage.L.busX.to + 80, y = stage.L.road.v - 90;
      const say = (type, target, dx = 0) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 7, button: 0, clientX: x + dx, clientY: y }));
      say('pointerdown', seat); say('pointermove', svg, 20); say('pointermove', svg, 30); say(end, svg, 30); await new Promise(done => setTimeout(done, 400));
      out[end] = { walking, coming: stage.coming.size, aboard: aboard().join(), lit: stage.bus.seats[0]?.inK.to };
    }
    delete svg.setPointerCapture; stage.still = true; return out;
  });
  check('picked up on its way to the door and put back, it is in its seat', Object.values(seen).every(one => one.walking === 1 && !one.coming && one.aboard === 'claude-notes' && one.lit === 1), seen);

  seen = await page(async () => {
    app._setDirty(false); trip(); const ask = () => app.workflow.blocks.find(b => b.type === 'agentSend' && !b.params.handoffFrom);
    const saving = app.saveWorkflow(); app.setParam(ask().id, 'text', 'typed on'); await saving; const typed = app._dirty;
    app._setDirty(false); trip(); const other = app.saveWorkflow(); app._setDirty(false); app._newWorkflow(); await other; const file = app._workflowSourceFile;
    trip(); app.view.board('claude-notes'); fake(app.workflow.blocks); app.view.stopAnchor = hand().id; app.view.removeStop(); const undo = document.querySelector('#toast .btn');
    app._setDirty(false); app._newWorkflow(); undo.click(); const back = app.workflow.blocks.length; app.view.event({ type: 'complete', status: 'completed' }); app.view.backToPlan();
    return { typed, file, back };
  });
  check('what is typed while a file is being saved is still unsaved, and stays with its own plan', seen.typed && seen.file === null, seen);
  check('Undo never reaches into another plan', seen.back === 0, seen);

  seen = await page(async () => {
    const at = '2099-01-01T07:30', all = await window.api.loadWorkflow({}), timed = (id, as) => { const w = structuredClone(all.find(item => item.id === id)); delete w.file; w.id = as; w.blocks.unshift({ id: `${as}-t`, type: 'schedule', params: { datetime: at, mode: 'cron' } }); return w; };
    await window.api.saveWorkflow({ workflow: timed('sample-photo-page', 'open-one') }); await window.api.saveWorkflow({ workflow: timed('sample-pair', 'other-one') });
    app._savedWorkflowsRaw = await window.api.loadWorkflow({}); app._setDirty(false); app._openSavedWorkflow('open-one.json'); await app._refreshScheduledJobs();
    press('btn-schedules'); app.runWorkflow(null, { workflow: app._normalizeWorkflow(app._scheduledJobs.find(job => job.id === 'other-one').workflow), visualize: false });
    await new Promise(done => setTimeout(done, 1200)); app._renderCountdowns(Date.now());
    const on = id => document.querySelector(`#schedule-list .sched-countdown[data-job-id="${id}"]`)?.classList.contains('running');
    const out = { open: on('open-one'), other: on('other-one'), running: app.engine.isRunning };
    app.engine.abort(); app.view.close(); for (let i = 0; i < 40 && app.engine.isRunning; i++) await rest(); app.view.backToPlan(); return out;
  });
  check('the timetable marks the trip that is on the road, not the open one', seen.running && seen.other && !seen.open, seen);

  seen = await page(async () => {
    const runs = app.runs, real = runs.api; await runs.refresh();
    let let_go; const late = new Promise((done) => { let_go = done; });
    const record = (await real.getRunJournal({ runId: runs.items[0].id })), run = record.run || record;
    runs.learn(run); for (let i = 0; i < 260; i++) runs.learn({ ...run, id: `r${i}` }); const most = runs.known.size;
    runs.api = { listRunJournal: async () => ({ runs: [] }), getRunJournal: () => late, pruneRunJournal: async o => (o.preview ? { candidateCount: 1, cutoff: 1, previewToken: 't' } : { deletedCount: 1 }) };
    const row = document.createElement('div'); row.dataset.runId = 'slow'; runs.items = [{ id: 'slow', revision: 9 }]; const filling = runs.fillRow(row);
    await runs.prune(); let_go({ ...run, id: 'slow' }); await filling;
    const left = runs.known.size; runs.api = real; return { most, left };
  });
  check('tidying up old trips also forgets what the window remembered of them', seen.left === 0 && seen.most <= 200, seen);

  // Files last: a build that fails here must not be asked to open a dialog.
  const mine = path.join(scratch, 'mine.json');
  writeFileSync(mine, '{"formatVersion":2,"id":"mine","name":"Mine","defaultDirectory":".","blocks":[]}');
  const before = readFileSync(mine, 'utf8');
  seen = await page(async (file, fresh) => {
    const no = promise => promise.then(() => false, () => true);
    const out = { read: await no(window.api.loadWorkflow({ filePath: file })), write: await no(window.api.saveWorkflow({ workflow: app.workflow, filePath: file })), make: await no(window.api.saveWorkflow({ workflow: app.workflow, filePath: fresh })) };
    if (out.read && out.write) { await app.exportWorkflow(); out.says = toast(); await app.loadWorkflow(); out.also = toast(); out.folder = await app._pickFolder(); }
    return out;
  }, mine, path.join(scratch, 'new.json'));
  check('the sample opens and writes none of your files', seen.read && seen.write && seen.make && readFileSync(mine, 'utf8') === before && !existsSync(path.join(scratch, 'new.json')), seen);
  check('and says so kindly', /sample/i.test(seen.says || '') && /sample/i.test(seen.also || '') && seen.folder === null, seen);

  // A run on show, the window put away, and then its page is lost.
  await page(() => { fake(app.workflow.blocks); app.view.scene(); });
  if (process.platform !== 'win32') console.log('- skipped: only Windows can put the window away from here');
  else {
    execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -Name W -Namespace N -MemberDefinition '[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int c);'; [void][N.W]::ShowWindow((Get-Process -Id ${child.pid}).MainWindowHandle, 6)`], { timeout: 15_000, windowsHide: true });
    const bus = async () => (await targets()).some(item => item.url.includes('little-bus.html'));
    const out = await until(bus, 8000);
    send('Page.crash').catch(() => {});
    const left = await until(async () => !(await bus()), 5000);
    check('the little bus goes when the page that reported to it is lost', out && left, { out, left });
  }
  close();
} catch (error) {
  check(`the check ran to its end: ${error.message}`, false);
} finally {
  clearTimeout(guard);
  child.kill();
  await Promise.race([gone, sleep(5000)]);
  rmSync(scratch, { recursive: true, force: true });
}
const failed = results.filter(ok => !ok).length;
console.log(failed ? `${failed} of ${results.length} window check(s) failed` : `${results.length} window checks passed`);
process.exit(failed ? 1 : 0);
