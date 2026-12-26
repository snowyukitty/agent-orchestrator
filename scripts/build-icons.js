// ============================================================
// build-icons.js — Icon asset generator
// ------------------------------------------------------------
// icon.ico is the built file from site/icon/: its small sizes are drawn
// with fewer details, which shrinking one large picture would lose.
// icon.png is the large picture (src/assets/icon-source.png) at 256 px.
// The packaged .exe, taskbar, window and tray wear these.
//
// Run with:  npm run icons      (which calls `electron scripts/build-icons.js`)
// ============================================================
const { app, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');

const ASSETS = path.join(__dirname, '..', 'src', 'assets');
const SOURCE = path.join(ASSETS, 'icon-source.png'); // the drawing at 1024 px
const ICO_SOURCE = path.join(__dirname, '..', 'site', 'icon', 'out', 'build', 'icon.ico');
const PNG_OUT = path.join(ASSETS, 'icon.png');       // true 256x256 PNG
const ICO_OUT = path.join(ASSETS, 'icon.ico');       // multi-size Windows icon

function main() {
  const master = nativeImage.createFromPath(SOURCE);
  if (master.isEmpty() || !fs.existsSync(ICO_SOURCE)) {
    console.error(`[icons] Missing or unreadable: ${SOURCE} or ${ICO_SOURCE}`);
    app.exit(1);
    return;
  }

  fs.writeFileSync(PNG_OUT, master.resize({ width: 256, height: 256, quality: 'best' }).toPNG());
  console.log(`[icons] Wrote ${path.basename(PNG_OUT)} (${fs.statSync(PNG_OUT).size} bytes)`);
  fs.copyFileSync(ICO_SOURCE, ICO_OUT);
  console.log(`[icons] Wrote ${path.basename(ICO_OUT)} (${fs.statSync(ICO_OUT).size} bytes)`);

  app.exit(0);
}

app.whenReady().then(main);
