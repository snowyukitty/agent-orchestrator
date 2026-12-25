// ============================================================
// The little bus (main process)
//
// A small, transparent, always-on-top window that shows how much of the team
// is back while the main window is hidden or minimised. It never takes focus,
// and clicks on its empty parts reach whatever is underneath, because the
// window's own region is cut to the drawing. No mouse hook is installed.
//
// The channel is one way and narrow. Main sends counts, the kind of each
// passenger, and one state word per passenger: never an account name, a
// prompt, a path, terminal text or a result. The page can ask for exactly four
// things, all without arguments: open the main window, go away, and follow the
// pointer while its handle is held (grab, drop). Where it stands is worked out
// here, from the pointer Windows reports, never from the page.
// ============================================================
const { assertTrustedIpcSender, installNavigationGuards } = require('./trust');

const PHASES = new Set(['riding', 'waiting', 'missing', 'failed', 'stopped', 'done']);
const SEAT_STATES = new Set(['aboard', 'out', 'quiet', 'back', 'late']);
const KINDS = new Set(['claude', 'codex', 'grok', 'gemini', 'shell']);
const LANGS = new Set(['en', 'ja', 'zh-Hant']);
const MAX_SEATS = 64;
const TINTS = 8;

// The bus is drawn at half size. These four lengths repeat the ones in
// src/js/scene/art.js; tests/little-bus.test.js fails if they drift apart.
const SCALE = 0.5;
const LENGTH = Object.freeze({ tail: 26, seat: 94, door: 66, cab: 176 });
/** More passengers than this share the same windows and a "+N" on the sign. */
const DRAWN_SEATS = 8;
const EDGE = 26;
const HEIGHT = 152;
const PARCEL = Object.freeze({ width: 84, height: 66 });

class BusProgressError extends Error {
  constructor(what) {
    super(`Little bus progress is invalid: ${what}`);
    this.name = 'BusProgressError';
  }
}

/** Copy only the fields the bus may know. Anything else is dropped or refused. */
function asBusProgress(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object' || Array.isArray(value)) throw new BusProgressError('not an object');
  if (!PHASES.has(value.phase)) throw new BusProgressError('phase');
  if (!Array.isArray(value.seats) || value.seats.length > MAX_SEATS) throw new BusProgressError('seats');
  const seats = value.seats.map((seat) => {
    if (!seat || !SEAT_STATES.has(seat.state)) throw new BusProgressError('seat state');
    const tint = Number.isInteger(seat.tint) && seat.tint >= 0 ? seat.tint % TINTS : 0;
    return { kind: KINDS.has(seat.kind) ? seat.kind : 'shell', state: seat.state, tint, parcel: seat.parcel === true };
  });
  return {
    phase: value.phase,
    lang: LANGS.has(value.lang) ? value.lang : 'en',
    night: value.night === true,
    seats,
  };
}

/**
 * Only a run where everybody who was asked also answered drives off and leaves
 * a parcel. Anything else stays parked with its sign, because it is not done.
 */
const allHome = progress => progress.phase === 'done'
  && progress.seats.every(seat => seat.state === 'back' || seat.state === 'aboard');

function busLength(seatCount) {
  const drawn = Math.min(Math.max(seatCount, 1), DRAWN_SEATS);
  return LENGTH.tail + drawn * LENGTH.seat + LENGTH.door + LENGTH.cab;
}

function busSize(progress) {
  if (progress.phase === 'done-parcel') return { ...PARCEL };
  return { width: Math.ceil(busLength(progress.seats.length) * SCALE) + EDGE + 6, height: HEIGHT };
}

/**
 * Bottom right of a display's work area, wheels on the taskbar's top edge,
 * unless somebody put it elsewhere. `at` is a share of the free space, 0 to 1
 * each way, so a longer bus or another resolution never pushes it off screen.
 */
function placeBus(workArea, size, at = null) {
  const width = Math.min(size.width, workArea.width);
  const height = Math.min(size.height, workArea.height);
  return {
    x: Math.round(workArea.x + (at ? at.x : 1) * (workArea.width - width)),
    y: Math.round(workArea.y + (at ? at.y : 1) * (workArea.height - height)),
    width,
    height,
  };
}

/** Let go this close to an edge, and it stands on the edge. */
const SNAP = 18;
/** The share of free space that `placeBus` needs to put the bus here again. */
function spotOf(workArea, bounds) {
  const share = (offset, free) => (free <= 0 || offset >= free - SNAP ? 1 : offset <= SNAP ? 0 : Number((offset / free).toFixed(4)));
  return {
    x: share(bounds.x - workArea.x, workArea.width - bounds.width),
    y: share(bounds.y - workArea.y, workArea.height - bounds.height),
  };
}

/**
 * The parts of the window that exist at all. Everything outside these
 * rectangles is not part of the window, so the click lands on what is behind.
 */
function busShape(progress) {
  if (progress.phase === 'done-parcel') return [{ x: 8, y: 4, width: PARCEL.width - 16, height: PARCEL.height - 4 }];
  const { width, height } = busSize(progress);
  const length = busLength(progress.seats.length) * SCALE;
  const nose = Math.round(length - 78 * SCALE);
  const roof = Math.round(height - 236 * SCALE);
  // Sign and parcels stand on the roof; the strip ends where the cab begins.
  const roofEnd = Math.round(length - 100 * SCALE);
  return [
    { x: 0, y: 0, width: roofEnd, height: roof },
    { x: 0, y: roof, width: nose, height: height - roof },
    { x: nose, y: Math.round(height - 130 * SCALE), width: Math.ceil(length + 6) - nose, height: Math.round(130 * SCALE) },
  ];
}

const sameRect = (a, b) => ['x', 'y', 'width', 'height'].every(key => Math.abs(a[key] - b[key]) <= 1);

/** The pointer is asked for only while the handle is held, and never for long. */
const FOLLOW_MS = 16;
const HOLD_LIMIT_MS = 60_000;
/** Less than this is a click, not a move. */
const TAP = 4;

/** How long the bus takes to leave before only its parcel stays behind. */
const DEPART_MS = 2600;

function createLittleBus({
  BrowserWindow, ipcMain, screen, entryFile, preload, getMainWindow, openMainWindow,
  spots = null, onSpots = () => {},
  log = () => {}, setTimer = setTimeout, clearTimer = clearTimeout, setEvery = setInterval, clearEvery = clearInterval,
}) {
  let win = null;
  let progress = null;
  let enabled = true;
  let dismissed = false;
  let departTimer = null;
  let parcelOnly = false;
  let ready = false;
  let places = spots || []; // [{ display, x, y }], the last one is where it lives
  let held = null; // { dx, dy, from, moved, ticks, timer } while the handle is down

  const alive = () => win && !win.isDestroyed();
  const drawn = () => progress && ({ ...progress, phase: parcelOnly ? 'done-parcel' : progress.phase, leaving: allHome(progress) });

  function trusted(event) {
    if (!alive()) throw new Error('Rejected IPC from an unknown little bus');
    assertTrustedIpcSender(event, entryFile, win.webContents);
  }
  ipcMain.handle('little-bus:current', (event) => { trusted(event); return drawn(); });
  ipcMain.handle('little-bus:open', (event) => { trusted(event); hide(); openMainWindow(); });
  ipcMain.handle('little-bus:dismiss', (event) => { trusted(event); dismissed = true; hide(); });
  ipcMain.handle('little-bus:grab', (event) => { trusted(event); grab(); });
  ipcMain.handle('little-bus:drop', (event) => { trusted(event); drop(); });

  /** Where somebody last put it; else the display the main window was on. */
  function homeDisplay() {
    const last = places.at(-1), chosen = last && screen.getAllDisplays().find(display => String(display.id) === last.display);
    if (chosen) return chosen;
    const main = getMainWindow();
    if (main && !main.isDestroyed()) return screen.getDisplayMatching(main.getNormalBounds());
    return screen.getPrimaryDisplay();
  }

  const spotOn = display => places.find(item => item.display === String(display.id)) || null;

  function place(display = homeDisplay()) {
    if (!alive() || !progress) return null;
    if (held?.moved) return follow();
    return put(placeBus(display.workArea, busSize(drawn()), spotOn(display)));
  }

  function put(bounds) {
    win.setBounds(bounds);
    // Moving between displays with different scales makes Windows resize the
    // window for the new scale after the move. Ask again once it is there.
    if (!sameRect(win.getBounds(), bounds)) win.setBounds(bounds);
    win.setShape(busShape(drawn()));
    return bounds;
  }

  function grab() {
    if (!alive() || !ready || held || parcelOnly) return;
    const from = screen.getCursorScreenPoint(), bounds = win.getBounds();
    held = { from, dx: from.x - bounds.x, dy: from.y - bounds.y, moved: false, ticks: 0, at: null };
    held.timer = setEvery(() => {
      held.ticks += 1;
      if (!alive() || held.ticks * FOLLOW_MS > HOLD_LIMIT_MS) drop(); else follow();
    }, FOLLOW_MS);
  }

  function follow() {
    const now = screen.getCursorScreenPoint();
    if (!held.moved && Math.hypot(now.x - held.from.x, now.y - held.from.y) < TAP) return null;
    held.moved = true;
    const { workArea } = screen.getDisplayNearestPoint(now), size = busSize(drawn());
    const within = (value, start, free) => Math.round(Math.min(Math.max(value, start), start + Math.max(0, free)));
    const width = Math.min(size.width, workArea.width), height = Math.min(size.height, workArea.height);
    const bounds = {
      x: within(now.x - held.dx, workArea.x, workArea.width - width),
      y: within(now.y - held.dy, workArea.y, workArea.height - height),
      width, height,
    };
    if (held.at && ['x', 'y', 'width', 'height'].every(key => held.at[key] === bounds[key])) return bounds;
    held.at = bounds;
    return put(bounds);
  }

  function release() { if (held) clearEvery(held.timer); held = null; }

  function drop() {
    if (!held) return;
    const { moved, at } = held;
    release();
    if (!alive()) return;
    if (!moved) { hide(); openMainWindow(); return; }
    const display = screen.getDisplayMatching(at), id = String(display.id);
    places = [...places.filter(item => item.display !== id), { display: id, ...spotOf(display.workArea, at) }];
    place(display);
    win.moveTop();
    onSpots(places);
  }

  function wanted() {
    if (!enabled || dismissed || !progress || progress.seats.length === 0) return false;
    const main = getMainWindow();
    if (!main || main.isDestroyed()) return false;
    return !main.isVisible() || main.isMinimized();
  }

  function create() {
    const home = homeDisplay(), bounds = placeBus(home.workArea, busSize(drawn()), spotOn(home));
    ready = false;
    win = new BrowserWindow({
      ...bounds,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      roundedCorners: false,
      thickFrame: false,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      // Not focusable is what keeps the keyboard where the person is typing;
      // it also keeps the bus out of the taskbar and Alt+Tab.
      focusable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      show: false,
      title: 'Agent Orchestrator',
      webPreferences: {
        preload,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: true,
      },
    });
    const opened = win;
    installNavigationGuards(opened.webContents, entryFile, log);
    opened.on('closed', () => { if (win === opened) win = null; });
    opened.once('ready-to-show', () => {
      if (win !== opened || opened.isDestroyed()) return;
      ready = true;
      // Reports that came while the page loaded were kept, not sent.
      sync();
    });
    opened.loadFile(entryFile).catch(() => { if (win === opened) hide(); });
  }

  function reveal() {
    place();
    if (!win.isVisible()) {
      win.showInactive();
      place();
      // Ordinary windows can end up above the always-on-top ones, the taskbar
      // included. Asked once, when it appears; this does not take focus.
      win.moveTop();
    }
  }

  function hide() {
    release();
    // Cut short while driving off: it has left. Next time only the parcel is
    // there, not a bus that drives out of a window that stays behind.
    if (departTimer) { clearTimer(departTimer); departTimer = null; parcelOnly = true; }
    // Gone means gone: no hidden page keeps a process and timers alive.
    if (alive()) win.destroy();
    win = null;
    ready = false;
  }

  function sync() {
    if (!wanted()) { if (alive()) hide(); return; }
    if (!alive()) { create(); return; }
    if (!ready) return;
    try { win.webContents.send('little-bus:progress', drawn()); } catch (_error) { /* closing */ }
    reveal();
  }

  const onDisplays = () => { if (alive() && ready) place(); };
  for (const name of ['display-metrics-changed', 'display-removed', 'display-added']) screen.on(name, onDisplays);

  return {
    /** Latest progress from the main renderer; null when no run is under way. */
    update(value) {
      const next = asBusProgress(value);
      const newTrip = next && (!progress || (progress.phase !== 'riding' && next.phase === 'riding'));
      if (newTrip) dismissed = false;
      if (!next || !allHome(next)) {
        parcelOnly = false;
        if (departTimer) { clearTimer(departTimer); departTimer = null; }
      }
      progress = next;
      if (next && allHome(next) && !parcelOnly && !departTimer) {
        departTimer = setTimer(() => { departTimer = null; parcelOnly = true; sync(); }, DEPART_MS);
        departTimer?.unref?.();
      }
      sync();
    },
    /** The main window was shown, hidden, minimised or restored. */
    sync,
    setEnabled(value) { enabled = value !== false; sync(); },
    /** Remembered places, or none: back to the corner. */
    setSpots(value) { places = value || []; release(); if (alive() && ready) place(); },
    place,
    window: () => (alive() ? win : null),
    stop() {
      hide();
      for (const name of ['display-metrics-changed', 'display-removed', 'display-added']) screen.removeListener(name, onDisplays);
      for (const channel of ['current', 'open', 'dismiss', 'grab', 'drop']) ipcMain.removeHandler(`little-bus:${channel}`);
    },
  };
}

module.exports = {
  BusProgressError, DEPART_MS, DRAWN_SEATS, LENGTH, SCALE,
  allHome, asBusProgress, busLength, busShape, busSize, createLittleBus, placeBus, spotOf,
};
