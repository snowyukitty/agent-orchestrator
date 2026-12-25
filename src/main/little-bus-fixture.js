// `electron . --little-bus-fixture`: open the real little bus on throwaway user
// data, ask Windows what is really on screen, report, and exit.
//
// It reads window styles, rectangles and hit tests. It sends no input, moves no
// pointer, and changes no display setting. The bus is visible for a few seconds.
// Being carried is tested with a made-up pointer position; the windows are real.
const { execFile } = require('node:child_process');
const { asBusProgress, busShape, busSize, createLittleBus, placeBus } = require('./little-bus');

const PROBE = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class W {
  [StructLayout(LayoutKind.Sequential)] public struct P { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] public struct R { public int L, T, Ri, B; }
  [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(P p);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll", EntryPoint="GetWindowLongPtrW")] public static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
}
'@
[void][W]::SetThreadDpiAwarenessContext([IntPtr]::new(-4))
$ask = $env:AO_BUS_PROBE | ConvertFrom-Json
$h = [IntPtr]::new([int64]$ask.window)
$r = New-Object W+R
[void][W]::GetWindowRect($h, [ref]$r)
$hits = foreach ($p in $ask.points) {
  $q = New-Object W+P; $q.X = $p.x; $q.Y = $p.y
  [W]::GetAncestor([W]::WindowFromPoint($q), 2) -eq $h
}
@{ foreground = ([W]::GetForegroundWindow() -eq $h); foregroundId = [W]::GetForegroundWindow().ToInt64()
   style = [W]::GetWindowLongPtr($h, -20).ToInt64(); dpi = [W]::GetDpiForWindow($h)
   rect = @{ x = $r.L; y = $r.T; width = $r.Ri - $r.L; height = $r.B - $r.T }; hits = @($hits) } | ConvertTo-Json -Compress -Depth 4
`;

// Reads back only the rectangle covered by this fixture's own backdrop.
const SCREEN = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class D { [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c); }'
[void][D]::SetThreadDpiAwarenessContext([IntPtr]::new(-4))
$ask = $env:AO_BUS_PROBE | ConvertFrom-Json
$b = New-Object System.Drawing.Bitmap $ask.rect.width, $ask.rect.height
$g = [System.Drawing.Graphics]::FromImage($b)
$g.CopyFromScreen($ask.rect.x, $ask.rect.y, 0, 0, $b.Size)
if ($ask.file) { $b.Save($ask.file, [System.Drawing.Imaging.ImageFormat]::Png) }
$c = foreach ($p in $ask.points) { $k = $b.GetPixel($p.x - $ask.rect.x, $p.y - $ask.rect.y); ,@($k.R, $k.G, $k.B) }
@{ colours = @($c) } | ConvertTo-Json -Compress -Depth 4
`;

function ask(script, question) {
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], {
      windowsHide: true, timeout: 30_000, env: { ...process.env, AO_BUS_PROBE: JSON.stringify(question) },
    }, (error, stdout) => {
      if (error) { reject(error); return; }
      try { resolve(JSON.parse(stdout.trim())); } catch (parseError) { reject(parseError); }
    });
  });
}

const pause = ms => new Promise(resolve => { setTimeout(resolve, ms); });
const WS_EX_TOPMOST = 0x8;
const WS_EX_NOACTIVATE = 0x08000000;

async function until(test, limitMs = 10_000) {
  const end = Date.now() + limitMs;
  while (Date.now() < end) {
    if (test()) return true;
    await pause(50);
  }
  return false;
}

async function runLittleBusFixture({ app, BrowserWindow, ipcMain, screen, entryFile, preload, capture = null, log = console.log }) {
  const results = [];
  const check = (name, ok, detail = '') => {
    results.push({ name, ok: !!ok });
    log(`[LittleBus] ${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` - ${detail}` : ''}`);
  };
  // Stands in for a main window that is hidden in the tray. Never shown.
  const main = new BrowserWindow({ width: 1200, height: 800, show: false });
  let opened = 0;
  let backdrop = null;
  let hand = null;  // where the made-up pointer is
  let spots = null;
  const handScreen = new Proxy(screen, {
    get: (target, name) => {
      if (name === 'getCursorScreenPoint' && hand) return () => hand;
      return typeof target[name] === 'function' ? target[name].bind(target) : target[name];
    },
  });
  const bus = createLittleBus({
    BrowserWindow, ipcMain, screen: handScreen, entryFile, preload, onSpots: (value) => { spots = value; },
    getMainWindow: () => main, openMainWindow: () => { opened += 1; },
  });
  const seats = states => states.map((state, index) => ({ kind: ['claude', 'codex', 'grok', 'gemini'][index % 4], state, tint: index }));
  const waiting = { phase: 'waiting', lang: 'en', night: false, seats: seats(['back', 'back', 'out']) };

  try {
    bus.update(waiting);
    check('opens without focus', await until(() => bus.window()?.isVisible()) && !bus.window().isFocused());
    const win = bus.window();
    if (!win) throw new Error('the little bus did not open');
    await pause(2600);
    const handle = Number(win.getNativeWindowHandle().readBigUInt64LE(0));

    const displays = screen.getAllDisplays();
    const scales = new Set(displays.map(display => display.scaleFactor));
    for (const [index, display] of displays.entries()) {
      const wanted = placeBus(display.workArea, busSize(asBusProgress(waiting)));
      bus.place(display);
      // The hit test asks who is at a point, so nobody else may be above.
      win.moveTop();
      await pause(250);
      const shape = busShape(asBusProgress(waiting));
      const at = (x, y) => {
        const point = screen.dipToScreenPoint({ x: wanted.x + x, y: wanted.y + y });
        return { x: Math.round(point.x), y: Math.round(point.y) };
      };
      const body = shape[1];
      const points = [
        at(body.x + 60, body.y + 40),                     // a window with a passenger
        at(wanted.width - EDGE_INSIDE, wanted.height - 20), // the nose
        at(wanted.width - 12, 12),                        // empty, above the nose
        at(wanted.width - 6, wanted.height - 60),         // empty, ahead of the bus
      ];
      const seen = await ask(PROBE, { window: handle, points });
      const physical = screen.dipToScreenRect(win, wanted);
      const near = ['x', 'y', 'width', 'height'].every(key => Math.abs(seen.rect[key] - physical[key]) <= 2);
      const name = `display ${index + 1} of ${displays.length} at scale ${display.scaleFactor}`;
      check(`${name}: sits at the bottom right of the work area`, near, `${seen.rect.width}x${seen.rect.height} physical px, ${seen.dpi} dpi`);
      check(`${name}: the drawing takes clicks`, seen.hits[0] && seen.hits[1]);
      check(`${name}: empty parts pass clicks through`, !seen.hits[2] && !seen.hits[3]);
      check(`${name}: never the foreground window, never activates, stays on top`,
        !seen.foreground && (seen.style & WS_EX_NOACTIVATE) !== 0 && (seen.style & WS_EX_TOPMOST) !== 0);
    }
    if (scales.size < 2) log(`[LittleBus] SKIP mixed scaling: every attached display uses ${[...scales][0]}; covered only by unit tests`);

    const home = screen.getPrimaryDisplay();
    const spot = placeBus(home.workArea, busSize(asBusProgress(waiting)));
    backdrop = new BrowserWindow({
      ...spot, frame: false, focusable: false, skipTaskbar: true, show: false, backgroundColor: '#00a0ff',
      hasShadow: false, roundedCorners: false, thickFrame: false, alwaysOnTop: true,
    });
    backdrop.showInactive();
    backdrop.setBounds(spot);
    bus.place(home);
    win.moveTop();
    await pause(700);
    const rect = screen.dipToScreenRect(win, spot);
    const inside = (x, y) => ({ x: Math.round(rect.x + x * home.scaleFactor), y: Math.round(rect.y + y * home.scaleFactor) });
    const { colours } = await ask(SCREEN, { rect, file: capture, points: [inside(spot.width - 12, 12), inside(70, 113)] });
    const like = (a, b) => a.every((value, index) => Math.abs(value - b[index]) <= 40);
    check('on screen, what is behind shows through and the bus covers it',
      like(colours[0], [0, 160, 255]) && like(colours[1], [255, 248, 230]), JSON.stringify(colours));
    backdrop.destroy();

    const image = await win.webContents.capturePage();
    const { width, height } = image.getSize();
    const pixels = image.toBitmap();
    const alpha = (x, y) => pixels[(Math.min(height - 1, Math.round(y)) * width + Math.min(width - 1, Math.round(x))) * 4 + 3];
    const ratio = width / win.getContentBounds().width;
    check('empty parts are transparent, the body is opaque', alpha(width - 3, 3) === 0 && alpha(40 * ratio, 120 * ratio) === 255);

    const surface = await win.webContents.executeJavaScript(`({
      api: Object.keys(window.littleBus).sort().join(),
      node: typeof require + typeof process, main: typeof window.api,
      extra: JSON.stringify(Object.keys(window).filter(key => /electron|ipc/i.test(key))) })`);
    check('the page has the narrow channel only', surface.api === 'current,dismiss,drop,grab,onProgress,open'
      && surface.node === 'undefinedundefined' && surface.main === 'undefined' && surface.extra === '[]');
    let refused = false;
    try { bus.update({ ...waiting, seats: [{ kind: 'claude', state: 'finished' }] }); } catch (_error) { refused = true; }
    check('an unknown state is refused', refused);
    check('extra fields never reach the page', !JSON.stringify(asBusProgress({
      ...waiting, prompt: 'secret', seats: [{ kind: 'claude', state: 'out', tint: 0, label: 'secret' }],
    })).includes('secret'));

    app.getAppMetrics();
    await pause(5000);
    const pid = win.webContents.getOSProcessId();
    const cpu = app.getAppMetrics().find(metric => metric.pid === pid)?.cpu.percentCPUUsage ?? NaN;
    check('costs nothing while it waits', cpu < 0.5, `page ${cpu.toFixed(2)}% of one core over 5 s`);

    const size = busSize(asBusProgress(waiting));
    for (const [index, display] of displays.entries()) {
      const { workArea } = display, from = win.getBounds();
      hand = { x: from.x + 70, y: from.y + 100 };
      await win.webContents.executeJavaScript('window.littleBus.grab()');
      await pause(80);
      hand = { x: workArea.x + Math.round(workArea.width / 3) + 70, y: workArea.y + Math.round(workArea.height / 2) + 100 };
      await pause(250);
      await win.webContents.executeJavaScript('window.littleBus.drop()');
      await until(() => spots?.at(-1)?.display === String(display.id), 2000);
      await pause(200);
      const now = win.getBounds(), wanted = placeBus(workArea, size, spots?.at(-1));
      const seen = await ask(PROBE, { window: handle, points: [] });
      check(`display ${index + 1} of ${displays.length}: carried there by its handle, and remembered`,
        ['x', 'y', 'width', 'height'].every(key => Math.abs(now[key] - wanted[key]) <= 2)
        && Math.abs(now.x - hand.x + 70) <= 4 && !seen.foreground, JSON.stringify(spots?.at(-1)));
    }
    bus.setSpots(null);
    await pause(150);
    const corner = placeBus(screen.getDisplayMatching(main.getNormalBounds()).workArea, size);
    check('it can be sent back to its corner', ['x', 'y'].every(key => Math.abs(win.getBounds()[key] - corner[key]) <= 2));

    await win.webContents.executeJavaScript('window.littleBus.open()');
    check('a click opens the main window and the bus is gone', await until(() => opened === 1 && !bus.window(), 3000));
    bus.update(null);
    bus.update({ ...waiting, phase: 'riding' });
    await until(() => bus.window()?.isVisible());
    await bus.window().webContents.executeJavaScript('window.littleBus.dismiss()').catch(() => {});
    bus.update(waiting);
    check('put away means put away until the next run', await until(() => !bus.window(), 3000));
  } finally {
    bus.stop();
    if (backdrop && !backdrop.isDestroyed()) backdrop.destroy();
    if (!main.isDestroyed()) main.destroy();
  }
  return { passed: results.every(result => result.ok), results };
}

/** Distance from the window's right edge to a point well inside the nose. */
const EDGE_INSIDE = 48;

module.exports = { runLittleBusFixture };
