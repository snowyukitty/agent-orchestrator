const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { pathToFileURL } = require('node:url');

const {
  LENGTH, asBusProgress, busLength, busShape, busSize, createLittleBus, placeBus, spotOf,
} = require('../src/main/little-bus');

const ENTRY = path.resolve('src/little-bus.html');
const trip = (states, phase = 'waiting') => ({
  phase, lang: 'en', night: false, seats: states.map((state, tint) => ({ kind: 'claude', state, tint })),
});

/** Displays in DIP, as Electron reports them. Mixed scales, one to the left. */
const DISPLAYS = [
  { id: 11, scaleFactor: 1.5, bounds: { x: 0, y: 0, width: 2560, height: 1440 }, workArea: { x: 0, y: 0, width: 2560, height: 1392 } },
  { id: 22, scaleFactor: 1, bounds: { x: 2560, y: -300, width: 1920, height: 1080 }, workArea: { x: 2560, y: -300, width: 1920, height: 1040 } },
  { id: 33, scaleFactor: 2.25, bounds: { x: -1280, y: 100, width: 1280, height: 800 }, workArea: { x: -1232, y: 100, width: 1232, height: 800 } },
];

function rig({ display = 0, resizeOnMove = false, spots = null } = {}) {
  const handlers = new Map();
  const windows = [];
  const screen = new EventEmitter();
  screen.home = DISPLAYS[display];
  screen.getDisplayMatching = r => (r.width ? DISPLAYS.find(item => holds(item, r)) : null) || screen.home;
  screen.getPrimaryDisplay = () => DISPLAYS[0];
  screen.all = DISPLAYS;
  screen.getAllDisplays = () => screen.all;
  screen.hand = { x: 0, y: 0 };
  screen.getCursorScreenPoint = () => screen.hand;
  const holds = ({ bounds: b }, p) => p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;
  screen.getDisplayNearestPoint = p => DISPLAYS.find(item => holds(item, p)) || DISPLAYS[0];
  const main = { visible: false, minimized: false, isDestroyed: () => false, isVisible: () => main.visible, isMinimized: () => main.minimized, getNormalBounds: () => ({}) };
  class FakeWindow extends EventEmitter {
    constructor(options) {
      super();
      this.options = options; this.bounds = {}; this.shown = false; this.destroyed = false; this.sent = []; this.sets = 0;
      const frame = { url: pathToFileURL(ENTRY).href };
      this.webContents = Object.assign(new EventEmitter(), {
        mainFrame: frame, isDestroyed: () => this.destroyed, setWindowOpenHandler() {},
        send: (channel, value) => this.sent.push([channel, value]),
      });
      windows.push(this);
    }
    loadFile() { return Promise.resolve(); }
    isDestroyed() { return this.destroyed; }
    isVisible() { return this.shown; }
    showInactive() { this.shown = true; }
    moveTop() { this.raised = (this.raised || 0) + 1; }
    show() { throw new Error('show() would take focus'); }
    focus() { throw new Error('focus() must never be called'); }
    getBounds() { return this.bounds; }
    setBounds(bounds) {
      this.sets += 1;
      // What Windows does to a window that crosses into another scale.
      this.bounds = resizeOnMove && this.sets === 1 ? { ...bounds, width: bounds.width * 1.5, height: bounds.height * 1.5 } : { ...bounds };
    }
    setShape(shape) { this.shape = shape; }
    destroy() { this.destroyed = true; this.shown = false; this.emit('closed'); }
  }
  const timers = [];
  let opened = 0;
  const ticks = new Set();
  const saved = [];
  const bus = createLittleBus({
    BrowserWindow: FakeWindow, screen, entryFile: ENTRY, preload: 'preload-bus.js',
    ipcMain: { handle: (name, fn) => handlers.set(name, fn), removeHandler: name => handlers.delete(name) },
    getMainWindow: () => main, openMainWindow: () => { opened += 1; },
    spots, onSpots: value => saved.push(value),
    setEvery: (fn) => { ticks.add(fn); return fn; }, clearEvery: fn => ticks.delete(fn),
    setTimer: (fn) => { timers.push(fn); return timers.length; }, clearTimer: (id) => { timers[id - 1] = null; },
  });
  const event = win => ({ sender: win.webContents, senderFrame: win.webContents.mainFrame });
  return { bus, main, windows, handlers, screen, timers, event, opened: () => opened, ticks, saved };
}

test('progress keeps counts, kinds and states, and drops everything else', () => {
  const clean = asBusProgress({
    ...trip(['back', 'out']), runId: 'r1', prompt: 'private', path: 'C:/private',
    seats: [{ kind: 'codex', state: 'back', tint: 9, parcel: 'yes', label: 'Codex · private', id: 'sess-1' }, { kind: 'unheard-of', state: 'out', tint: -1 }],
  });
  assert.deepEqual(clean, {
    phase: 'waiting', lang: 'en', night: false,
    seats: [{ kind: 'codex', state: 'back', tint: 1, parcel: false }, { kind: 'shell', state: 'out', tint: 0, parcel: false }],
  });
  assert.equal(asBusProgress(null), null);
  for (const bad of [[], 'x', {}, { ...trip(['out']), phase: 'finished' }, trip(['asleep']), trip(Array(65).fill('out'))]) {
    assert.throws(() => asBusProgress(bad), /Little bus progress is invalid/);
  }
});

test('the main process and the drawing agree on how long the bus is', async () => {
  const art = await import('../src/js/scene/art.js');
  assert.deepEqual({ ...LENGTH }, { tail: art.TAIL, seat: art.WIN, door: art.DOOR, cab: art.CAB });
  for (const seats of [1, 3, 8]) assert.equal(busLength(seats), art.busLength(seats));
  assert.equal(busLength(20), art.busLength(8));
});

test('the bus stays inside the work area of every display, whatever its scale or origin', () => {
  for (const { workArea } of DISPLAYS) for (const seats of [1, 3, 8, 20]) {
    const progress = trip(Array(seats).fill('out'));
    const bounds = placeBus(workArea, busSize(progress));
    assert.equal(bounds.x + bounds.width, workArea.x + workArea.width);
    assert.equal(bounds.y + bounds.height, workArea.y + workArea.height);
    assert.ok(bounds.x >= workArea.x && bounds.y >= workArea.y);
    for (const part of busShape(progress)) {
      assert.ok(part.x >= 0 && part.y >= 0 && part.width > 0 && part.height > 0);
      assert.ok(part.x + part.width <= bounds.width && part.y + part.height <= bounds.height);
    }
  }
});

test('a window that Windows resized for another scale is put right', () => {
  const { bus, windows } = rig({ display: 2, resizeOnMove: true });
  bus.update(trip(['out', 'out', 'back']));
  windows[0].emit('ready-to-show');
  assert.deepEqual(windows[0].getBounds(), placeBus(DISPLAYS[2].workArea, busSize(trip(['out', 'out', 'back']))));
  assert.ok(windows[0].shape.length > 0);
});

test('it appears only while the main window is out of sight, and never takes focus', () => {
  const { bus, main, windows } = rig();
  main.visible = true;
  bus.update(trip(['out', 'out']));
  assert.equal(windows.length, 0);
  main.minimized = true;
  bus.sync();
  assert.equal(windows.length, 1);
  const { options } = windows[0];
  assert.equal(options.focusable, false);
  assert.equal(options.alwaysOnTop, true);
  assert.equal(options.transparent, true);
  assert.deepEqual(
    [options.webPreferences.sandbox, options.webPreferences.contextIsolation, options.webPreferences.nodeIntegration],
    [true, true, false]
  );
  windows[0].emit('ready-to-show');
  assert.equal(windows[0].shown, true);
  bus.update(trip(['out', 'back']));
  assert.equal(windows[0].raised, 1, 'raised when it appears, not with every report');
  main.minimized = false;
  bus.sync();
  assert.equal(windows[0].destroyed, true);
});

test('a report that arrives while the page is loading is shown, not lost', () => {
  const { bus, windows, handlers, event } = rig();
  bus.update(trip(['out', 'out']));
  const [win] = windows;
  assert.equal(handlers.get('little-bus:current')(event(win)).phase, 'waiting');
  bus.update(trip(['back', 'late'], 'missing')); // the last report of this run
  win.emit('ready-to-show');
  assert.equal(win.shown, true);
  assert.equal(win.sent.at(-1)?.[1].phase, 'missing');
});

test('a departure cut short by opening the window leaves the parcel, not an empty window', () => {
  const { bus, main, windows, handlers, event, timers } = rig();
  bus.update(trip(['back', 'back'], 'done'));
  windows[0].emit('ready-to-show');
  main.visible = true; bus.sync();
  assert.equal(windows[0].destroyed, true);
  main.visible = false; bus.sync();
  windows[1].emit('ready-to-show');
  assert.equal(handlers.get('little-bus:current')(event(windows[1])).phase, 'done-parcel');
  assert.equal(timers.filter(Boolean).length, 0);
  // The next run starts with a whole bus again.
  bus.update(trip(['aboard', 'aboard'], 'riding'));
  assert.equal(windows[1].sent.at(-1)[1].phase, 'riding');
});

test('one seat with two sessions does not drive off while one of them never answered', async () => {
  const { startTrip, reduceTrip, busReport } = await import('../src/js/trip.mjs');
  const run = (first) => {
    const round = id => [{ type: 'block-start', blockId: 'a', kind: 'agentStart' }, { type: 'spawned', sessionId: id }, { type: 'block-start', blockId: 'q', kind: 'agentSend' }, { type: 'sent', sessionIds: [id], at: 1 }];
    const events = [...round('s1'), ...round('s2'), { type: 'block-start', blockId: 'j', kind: 'agentJoin' }, { type: 'join', sessionId: 's1', reason: first, at: 2 }, { type: 'join', sessionId: 's2', reason: 'match', at: 3 }, { type: 'complete', status: 'completed' }];
    const { bus, windows, handlers, event } = rig();
    bus.update(busReport(events.reduce(reduceTrip, startTrip([{ id: 'a', type: 'agentStart', params: { profileId: 'x' } }])), { lang: 'en', night: false, kindOf: () => 'codex', tintOf: () => 0 }));
    return handlers.get('little-bus:current')(event(windows[0]));
  };
  assert.equal(run('idle').leaving, false);
  assert.equal(run('match').leaving, true);
});

test('put away stays away until the next run; no passengers means no bus', () => {
  const { bus, windows, handlers, event } = rig();
  bus.update(trip([], 'riding'));
  assert.equal(windows.length, 0);
  bus.update(trip(['aboard'], 'riding'));
  windows[0].emit('ready-to-show');
  handlers.get('little-bus:dismiss')(event(windows[0]));
  bus.update(trip(['out']));
  assert.equal(windows.length, 1);
  bus.update(null);
  bus.update(trip(['aboard'], 'riding'));
  assert.equal(windows.length, 2);
});

test('a finished run leaves one parcel, and opening it opens the main window', () => {
  const { bus, windows, handlers, timers, event, opened } = rig();
  bus.update(trip(['back', 'back']));
  windows[0].emit('ready-to-show');
  bus.update(trip(['back', 'back'], 'done'));
  assert.equal(windows[0].sent.at(-1)[1].phase, 'done');
  timers.filter(Boolean).at(-1)();
  assert.equal(windows[0].sent.at(-1)[1].phase, 'done-parcel');
  assert.ok(windows[0].getBounds().width < 100);
  handlers.get('little-bus:open')(event(windows[0]));
  assert.equal(opened(), 1);
  assert.equal(windows[0].destroyed, true);
});

test('a run that only went quiet stays parked: nothing drives off, nothing is delivered', () => {
  for (const states of [['back', 'quiet'], ['quiet'], ['back', 'late'], ['out']]) {
    const { bus, windows, timers } = rig();
    bus.update(trip(states));
    windows[0].emit('ready-to-show');
    bus.update(trip(states, 'done'));
    assert.equal(timers.filter(Boolean).length, 0, states.join());
    assert.deepEqual([windows[0].sent.at(-1)[1].phase, windows[0].sent.at(-1)[1].leaving], ['done', false]);
  }
});

test('only the bus page itself may call back', () => {
  const { bus, windows, handlers, event } = rig();
  bus.update(trip(['out']));
  windows[0].emit('ready-to-show');
  const stranger = { mainFrame: { url: pathToFileURL(path.resolve('src/index.html')).href }, isDestroyed: () => false };
  for (const name of ['little-bus:current', 'little-bus:open', 'little-bus:dismiss', 'little-bus:grab', 'little-bus:drop']) {
    assert.throws(() => handlers.get(name)({ sender: stranger, senderFrame: stranger.mainFrame }), /Rejected IPC/);
    assert.throws(() => handlers.get(name)({ sender: windows[0].webContents, senderFrame: { url: 'x' } }), /Rejected IPC/);
  }
  assert.equal(handlers.get('little-bus:current')(event(windows[0])).phase, 'waiting');
  bus.stop();
  assert.equal(handlers.size, 0);
});

/** Hold the handle, move the pointer, let go. */
function carry(r, win, to) {
  const at = win.getBounds();
  r.screen.hand = { x: at.x + 70, y: at.y + 100 };
  r.handlers.get('little-bus:grab')(r.event(win));
  r.screen.hand = to;
  for (const tick of [...r.ticks]) tick();
  r.handlers.get('little-bus:drop')(r.event(win));
}
const opens = (r, states = ['out', 'out']) => { r.bus.update(trip(states)); const win = r.windows.at(-1); win.emit('ready-to-show'); return win; };

test('it goes where it is carried, stays on screen, and is there again next time', () => {
  const r = rig();
  const win = opens(r), size = busSize(trip(['out', 'out']));
  carry(r, win, { x: 2560 + 600 + 70, y: 200 + 100 });
  assert.deepEqual([win.getBounds().x, win.getBounds().y], [3160, 200]);
  assert.equal(r.saved.at(-1).at(-1).display, '22');
  assert.equal(r.ticks.size, 0, 'the pointer is not followed after letting go');

  // The next run, and the next start of the app, on that display.
  const again = rig({ spots: r.saved.at(-1) });
  assert.deepEqual(opens(again).getBounds(), win.getBounds());
  // A longer bus keeps its place without leaving the screen.
  const long = opens(rig({ spots: r.saved.at(-1) }), Array(8).fill('out')).getBounds();
  assert.ok(long.x >= 2560 && long.x + long.width <= 2560 + 1920);

  // Far outside every display: held at the edge.
  carry(r, win, { x: 2570, y: -5000 });
  const { workArea } = DISPLAYS.find(item => String(item.id) === r.saved.at(-1).at(-1).display);
  const b = win.getBounds();
  assert.ok(b.x >= workArea.x && b.y >= workArea.y && b.x + size.width <= workArea.x + workArea.width && b.y + size.height <= workArea.y + workArea.height);
});

test('each display keeps its own place, and one that is gone sends the bus home', () => {
  const r = rig();
  const win = opens(r);
  carry(r, win, { x: 400, y: 400 });
  carry(r, win, { x: -900, y: 400 });
  assert.deepEqual(r.saved.at(-1).map(item => item.display), ['11', '33']);
  carry(r, win, { x: 500, y: 500 });
  assert.deepEqual(r.saved.at(-1).map(item => item.display), ['33', '11']);

  const gone = rig({ spots: [{ display: '99', x: 0.2, y: 0.2 }] });
  assert.deepEqual(opens(gone).getBounds(), placeBus(DISPLAYS[0].workArea, busSize(trip(['out', 'out']))));
  r.bus.setSpots(null);
  assert.deepEqual(win.getBounds(), placeBus(DISPLAYS[0].workArea, busSize(trip(['out', 'out']))));
});

test('a press without a move is a click, and nothing follows the pointer for ever', () => {
  const r = rig();
  let win = opens(r);
  r.screen.hand = { x: 100, y: 100 };
  r.handlers.get('little-bus:grab')(r.event(win));
  r.screen.hand = { x: 102, y: 101 };
  for (const tick of [...r.ticks]) tick();
  r.handlers.get('little-bus:drop')(r.event(win));
  assert.equal(r.opened(), 1);
  assert.equal(r.saved.length, 0);

  const s = rig();
  win = opens(s);
  s.handlers.get('little-bus:grab')(s.event(win));
  s.screen.hand = { x: 900, y: 500 };
  // The page never says "drop": it is let go after a minute, where it is.
  for (let i = 0; i < 4000 && s.ticks.size; i += 1) for (const tick of [...s.ticks]) tick();
  assert.equal(s.ticks.size, 0);
  assert.equal(s.saved.length, 1);

  // The main window comes back while the bus is held.
  s.handlers.get('little-bus:grab')(s.event(win));
  s.main.visible = true; s.bus.sync();
  assert.equal(s.ticks.size, 0);
});

test('close to an edge means on the edge', () => {
  const area = DISPLAYS[2].workArea, size = { width: 300, height: 152 };
  for (const at of [{ x: 0, y: 1 }, { x: 1, y: 0 }, { x: 0.25, y: 0.5 }]) {
    const bounds = placeBus(area, size, at), back = spotOf(area, { ...bounds, x: bounds.x + 1, y: bounds.y - 1 });
    assert.ok(Math.abs(back.x - at.x) < 0.01 && Math.abs(back.y - at.y) < 0.01, JSON.stringify(back));
  }
  assert.deepEqual(spotOf(area, { x: area.x + 9, y: area.y + 9, ...size }), { x: 0, y: 0 });
});
