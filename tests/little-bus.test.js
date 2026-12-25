const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { pathToFileURL } = require('node:url');

const {
  LENGTH, asBusProgress, busLength, busShape, busSize, createLittleBus, placeBus,
} = require('../src/main/little-bus');

const ENTRY = path.resolve('src/little-bus.html');
const trip = (states, phase = 'waiting') => ({
  phase, lang: 'en', night: false, seats: states.map((state, tint) => ({ kind: 'claude', state, tint })),
});

/** Displays in DIP, as Electron reports them. Mixed scales, one to the left. */
const DISPLAYS = [
  { scaleFactor: 1.5, bounds: { x: 0, y: 0, width: 2560, height: 1440 }, workArea: { x: 0, y: 0, width: 2560, height: 1392 } },
  { scaleFactor: 1, bounds: { x: 2560, y: -300, width: 1920, height: 1080 }, workArea: { x: 2560, y: -300, width: 1920, height: 1040 } },
  { scaleFactor: 2.25, bounds: { x: -1280, y: 100, width: 1280, height: 800 }, workArea: { x: -1232, y: 100, width: 1232, height: 800 } },
];

function rig({ display = 0, resizeOnMove = false } = {}) {
  const handlers = new Map();
  const windows = [];
  const screen = new EventEmitter();
  screen.home = DISPLAYS[display];
  screen.getDisplayMatching = () => screen.home;
  screen.getPrimaryDisplay = () => DISPLAYS[0];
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
  const bus = createLittleBus({
    BrowserWindow: FakeWindow, screen, entryFile: ENTRY, preload: 'preload-bus.js',
    ipcMain: { handle: (name, fn) => handlers.set(name, fn), removeHandler: name => handlers.delete(name) },
    getMainWindow: () => main, openMainWindow: () => { opened += 1; },
    setTimer: (fn) => { timers.push(fn); return timers.length; }, clearTimer: (id) => { timers[id - 1] = null; },
  });
  const event = win => ({ sender: win.webContents, senderFrame: win.webContents.mainFrame });
  return { bus, main, windows, handlers, screen, timers, event, opened: () => opened };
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
  main.minimized = false;
  bus.sync();
  assert.equal(windows[0].destroyed, true);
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
  for (const name of ['little-bus:current', 'little-bus:open', 'little-bus:dismiss']) {
    assert.throws(() => handlers.get(name)({ sender: stranger, senderFrame: stranger.mainFrame }), /Rejected IPC/);
    assert.throws(() => handlers.get(name)({ sender: windows[0].webContents, senderFrame: { url: 'x' } }), /Rejected IPC/);
  }
  assert.equal(handlers.get('little-bus:current')(event(windows[0])).phase, 'waiting');
  bus.stop();
  assert.equal(handlers.size, 0);
});
