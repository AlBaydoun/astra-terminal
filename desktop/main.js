/* ASTRA Terminal — desktop shell.

   The same application, in its own program window instead of a browser tab. It
   starts the data service itself, opens real operating-system windows for every
   torn-off panel (so they can be dragged onto a second or third monitor and are
   never blocked by a pop-up blocker), and remembers where each one was left.

   The rendering engine is the same Chromium the browser uses, so charts, feeds
   and bots run exactly as fast here as they do in the browser. */
const { app, BrowserWindow, Menu, screen, shell, dialog, ipcMain } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const http = require('http');

const ROOT = path.join(__dirname, '..');
const PORT = process.env.PORT || 8642;
const URL_BASE = 'http://localhost:' + PORT + '/';

let server = null;
let mainWin = null;
const extraWins = new Set();

/* ---------- window positions, per panel, so a three-monitor desk stays put ---------- */
const stateFile = () => path.join(app.getPath('userData'), 'windows.json');
function loadBounds(){
  try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch(e){ return {}; }
}
function saveBounds(key, win){
  if (!win || win.isDestroyed()) return;
  try {
    const all = loadBounds();
    all[key] = Object.assign(win.getBounds(), { maximized: win.isMaximized() });
    fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
    fs.writeFileSync(stateFile(), JSON.stringify(all, null, 2));
  } catch(e){}
}
/* only restore a position that still lands on a monitor that exists today */
function usableBounds(b){
  if (!b || b.width == null) return null;
  const displays = screen.getAllDisplays();
  const fits = displays.some(d => {
    const a = d.workArea;
    return b.x + b.width > a.x + 40 && b.x < a.x + a.width - 40 &&
           b.y + b.height > a.y + 20 && b.y < a.y + a.height - 20;
  });
  return fits ? b : null;
}

/* ---------- the data service ---------- */
function startServer(){
  return new Promise(resolve => {
    const probe = () => http.get(URL_BASE + 'api/health', r => { r.resume(); resolve(true); })
      .on('error', () => setTimeout(probe, 250));

    /* if something is already serving on the port, use it rather than fighting it */
    http.get(URL_BASE + 'api/health', r => { r.resume(); resolve(true); }).on('error', () => {
      server = spawn(process.execPath, [path.join(ROOT, 'server', 'astra-api.cjs')], {
        cwd: ROOT, env: Object.assign({}, process.env, { ELECTRON_RUN_AS_NODE: '1' }), stdio: 'ignore',
      });
      server.on('error', err => dialog.showErrorBox('ASTRA', 'The data service would not start:\n' + err.message));
      probe();
    });
  });
}

/* ---------- restart (Settings → Start & links, or the ASTRA menu) ----------
   Closes ASTRA and its data service, then opens it again, as closing and reopening it by hand does.
   The data service is closed first and its port awaited, so the new copy starts a fresh one. */
let restarting = false;
function serverGone(){ return new Promise(res => http.get(URL_BASE + 'api/health', r => { r.resume(); res(false); }).on('error', () => res(true))); }
async function restart(){
  if (restarting) return; restarting = true;
  if (server){ try { server.kill(); } catch(e){} server = null;
    for (let i = 0; i < 40 && !(await serverGone()); i++) await new Promise(r => setTimeout(r, 125)); }
  app.relaunch();
  app.quit();
  setTimeout(() => app.exit(0), 8000);   /* a window that will not close does not stop the restart */
}
/* only ASTRA's own pages may ask */
ipcMain.handle('astra-restart', e => { const u = (e.senderFrame && e.senderFrame.url) || ''; if (!u.startsWith(URL_BASE)) return false; setTimeout(restart, 50); return true; });

/* ---------- the links that open by themselves at start (Settings → Start & links → When ASTRA opens) ----------
   Read-only and play-money links only; whatever already runs is skipped. */
function autoOpen(){
  const req = http.request(URL_BASE + 'api/launch/autostart', { method: 'POST', headers: { 'content-type': 'application/json', 'content-length': 2 } }, r => r.resume());
  req.on('error', () => {}); req.end('{}');
}

/* ---------- links that lead outside ASTRA ----------
   Only web addresses (http / https) are handed to the real browser; anything else (file:, other
   programs' link schemes) is ignored, so no page can make Windows start a program. */
function openOutside(target){ try { const u = new URL(target); if (u.protocol === 'https:' || u.protocol === 'http:') shell.openExternal(u.href); } catch(e){} }
/* ---------- a page that stops (out of memory, a crash) comes back by itself ----------
   Without this the window kept its dark background and nothing else: the page behind it had ended. Every chart,
   indicator and layout is saved in the page's storage, so loading it again brings the desk back as it was. Each stop
   is written to crash.log in the app's data folder, with what it used, so the cause can be read afterwards. */
const crashLog = () => path.join(app.getPath('userData'), 'crash.log');
function logLine(s){ try { fs.appendFileSync(crashLog(), new Date().toISOString() + '  ' + s + '\n'); } catch(e){} }
function memNow(){ try { return app.getAppMetrics().map(m => m.type + ' ' + Math.round((m.memory && m.memory.workingSetSize || 0) / 1024) + ' MB').join(', '); } catch(e){ return ''; } }
let lastMem = '';
setInterval(() => { lastMem = memNow(); }, 30000);
function recover(wc){
  const fails = [];
  wc.on('render-process-gone', (e, d) => {
    const now = Date.now(); fails.push(now); while (fails.length && now - fails[0] > 5 * 60000) fails.shift();
    logLine('page stopped: ' + (d && d.reason) + ' (exit ' + (d && d.exitCode) + ') · ' + wc.getURL() + ' · memory 30 s before: ' + lastMem);
    if (d && d.reason === 'clean-exit') return;
    /* three stops within five minutes: ask instead of looping */
    if (fails.length >= 3){
      const win = BrowserWindow.fromWebContents(wc);
      dialog.showMessageBox(win || undefined, { type: 'warning', buttons: ['Load it again', 'Leave it'], defaultId: 0,
        message: 'ASTRA stopped three times in five minutes',
        detail: 'The likely cause is memory: many charts with heavy indicators. Closing a chart or two, or a few indicators, helps. What happened is written in crash.log in ' + app.getPath('userData') + '.' })
        .then(r => { if (r.response === 0 && !wc.isDestroyed()) wc.reload(); }).catch(() => {});
      return;
    }
    setTimeout(() => { if (!wc.isDestroyed()) wc.reload(); }, 800);
  });
  wc.on('unresponsive', () => logLine('page not responding · ' + wc.getURL() + ' · memory: ' + memNow()));
  wc.on('responsive', () => logLine('page responding again · ' + wc.getURL()));
}
/* the graphics helper (GPU) can stop too: the page is fine but the window shows only its dark background until it
   is painted again, so every window is asked to paint once the helper is back */
app.on('child-process-gone', (e, d) => {
  if (!d || d.reason === 'clean-exit') return;
  logLine('helper stopped: ' + d.type + ' ' + d.reason + ' (exit ' + d.exitCode + ') · memory 30 s before: ' + lastMem);
  if (d.type === 'GPU') setTimeout(() => { for (const w of BrowserWindow.getAllWindows()) try { if (!w.isDestroyed()) w.webContents.invalidate(); } catch(x){} }, 1500);
});

function guard(wc, child){
  recover(wc);
  wc.on('will-navigate', (e, target) => { if (!target.startsWith(URL_BASE)){ e.preventDefault(); openOutside(target); } });
  if (child) wc.setWindowOpenHandler(({ url: target }) => { if (!target.startsWith(URL_BASE)){ openOutside(target); return { action: 'deny' }; } return { action: 'allow' }; });
}

/* ---------- windows ---------- */
function makeWindow(url, key, opts){
  opts = opts || {};
  const saved = usableBounds(loadBounds()[key]);
  const win = new BrowserWindow(Object.assign({
    width: opts.width || 1500, height: opts.height || 950,
    minWidth: 380, minHeight: 320,
    backgroundColor: '#070b18',
    autoHideMenuBar: !!opts.child,
    title: 'ASTRA',
    icon: path.join(__dirname, 'icon.ico'),   // the orbit logo on the window and the taskbar
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,     // a background monitor must keep updating
    },
  }, saved ? { x: saved.x, y: saved.y, width: saved.width, height: saved.height } : {}));

  if (saved && saved.maximized) win.maximize();
  win.loadURL(url);

  /* A torn-off panel becomes a real window of its own. Chart windows are
     numbered (?chart=w2), and each NUMBER remembers its own size and place — so
     "the chart window on the left monitor" opens on the left monitor again, and
     a second chart window never lands exactly on top of the first. */
  const winKey = u => {
    const panel = (u.match(/[?&]panel=([a-z0-9_]+)/i) || [])[1] || 'panel';
    const slot = (u.match(/[?&]chart=(w[0-9]{1,2})/i) || [])[1];
    return 'panel:' + panel + (slot ? ':' + slot.toLowerCase() : '');
  };
  win.webContents.setWindowOpenHandler(({ url: target, features }) => {
    /* a page that is not ASTRA's own (a news article, a broker page) opens in the real browser, never in here */
    if (!target.startsWith(URL_BASE)){ openOutside(target); return { action: 'deny' }; }
    const num = n => { const m = features && features.match(new RegExp(n + '=(\\d+)')); return m ? +m[1] : undefined; };
    const bounds = usableBounds(loadBounds()[winKey(target)]) || {};
    const slot = +((target.match(/[?&]chart=w([0-9]{1,2})/i) || [])[1] || 0);
    /* with no remembered place yet, each further window steps down and to the
       right instead of every one landing on the same spot */
    /* chart windows only (1–24): the side panel's own windows are numbered from 51 and would be stepped off the screen */
    const step = bounds.x == null && slot > 1 && slot <= 24 ? (slot - 1) * 36 : 0;
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        width: bounds.width || num('width') || 1280,
        height: bounds.height || num('height') || 860,
        x: bounds.x != null ? bounds.x : (num('left') != null ? num('left') + step : undefined),
        y: bounds.y != null ? bounds.y : (num('top') != null ? num('top') + step : undefined),
        backgroundColor: '#070b18',
        autoHideMenuBar: true,
        webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true,
                          nodeIntegration: false, backgroundThrottling: false },
      },
    };
  });

  win.webContents.on('did-create-window', (child, details) => {
    const key = winKey(details.url);
    guard(child.webContents, true);
    extraWins.add(child);
    const remember = () => saveBounds(key, child);
    child.on('moved', remember);
    child.on('resize', remember);
    child.on('closed', () => extraWins.delete(child));
  });

  /* anything that is not our own app opens in the real browser, never in here */
  guard(win.webContents);

  const remember = () => saveBounds(key, win);
  win.on('moved', remember);
  win.on('resize', remember);
  win.on('maximize', remember);
  win.on('unmaximize', remember);
  return win;
}

function openPanel(panel){
  if (!mainWin) return;
  mainWin.webContents.executeJavaScript(
    'typeof Popout !== "undefined" && Popout.open(' + JSON.stringify(panel) + ')').catch(() => {});
}

/* the look of the main window. Both looks are the same page, so switching never stops a running bot. */
function runInMain(code){
  if (!mainWin) return;
  mainWin.webContents.executeJavaScript(code).catch(() => {});
}

/* move the focused window to the next monitor — the one thing a multi-monitor
   desk needs constantly and Windows makes fiddly */
function moveToNextDisplay(){
  const win = BrowserWindow.getFocusedWindow();
  if (!win) return;
  const displays = screen.getAllDisplays();
  if (displays.length < 2) return;
  const b = win.getBounds();
  const cur = screen.getDisplayMatching(b);
  const i = displays.findIndex(d => d.id === cur.id);
  const next = displays[(i + 1) % displays.length].workArea;
  const wasMax = win.isMaximized();
  if (wasMax) win.unmaximize();
  win.setBounds({
    x: next.x + Math.round((next.width - Math.min(b.width, next.width)) / 2),
    y: next.y + Math.round((next.height - Math.min(b.height, next.height)) / 2),
    width: Math.min(b.width, next.width), height: Math.min(b.height, next.height),
  });
  if (wasMax) win.maximize();
}

function buildMenu(){
  const panels = [
    ['Chart', 'chart'], ['Bots', 'bots'], ['Screener', 'screener'], ['Heatmap', 'heatmap'],
    ['Observer', 'observer'], ['Intel & news', 'intel'], ['Watchlist', 'watch'],
    ['Order book', 'book'], ['Alerts', 'alerts'], ['Paper account', 'portfolio'],
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'ASTRA', submenu: [
      { label: 'Reload', accelerator: 'F5', click: () => { const w = BrowserWindow.getFocusedWindow(); if (w) w.reload(); } },
      { label: 'Restart ASTRA', click: restart },
      { type: 'separator' },
      { label: 'Quit', accelerator: 'CmdOrCtrl+Q', role: 'quit' },
    ] },
    { label: 'Windows', submenu: panels.map(([label, key]) => ({
        label: 'Open ' + label + ' in its own window', click: () => openPanel(key) }))
      .concat([
        { type: 'separator' },
        { label: 'Move this window to the next monitor', accelerator: 'CmdOrCtrl+Shift+M', click: moveToNextDisplay },
        { label: 'Full screen', accelerator: 'F11', role: 'togglefullscreen' },
        { type: 'separator' },
        { label: 'Close every extra window', click: () => {
            for (const w of Array.from(extraWins)) { try { w.close(); } catch(e){} } } },
      ]) },
    { label: 'Face', submenu: [
      /* F12, because Classic's own shortcuts already use F1 to F10 (F9 is the live desk) */
      { label: 'Switch between Classic and Timurila', accelerator: 'F12', click: () => runInMain('typeof Face !== "undefined" && Face.toggle()') },
      { label: 'Classic look', click: () => runInMain('typeof Face !== "undefined" && Face.set(false)') },
      { label: 'Timurila look', click: () => runInMain('typeof Face !== "undefined" && Face.set(true)') },
      { type: 'separator' },
      { label: 'Find anything…', accelerator: 'CmdOrCtrl+K', click: () => runInMain('typeof Face !== "undefined" && (Face.on() || Face.set(true), Face.palette(true))') },
      { label: 'Open Timurila in its own window', click: () => {
          const w = makeWindow(URL_BASE + 'timurila/index.html', 'timurila', { width: 1500, height: 950, child: true });
          extraWins.add(w); w.on('closed', () => extraWins.delete(w)); } },
    ] },
    { label: 'View', submenu: [
      { role: 'zoomIn', accelerator: 'CmdOrCtrl+=' }, { role: 'zoomOut' }, { role: 'resetZoom' },
      { type: 'separator' },
      { label: 'Developer tools', accelerator: 'CmdOrCtrl+Shift+I',
        click: () => { const w = BrowserWindow.getFocusedWindow(); if (w) w.webContents.toggleDevTools(); } },
    ] },
  ]));
}

/* ONE copy only. The bots, the live desk and the Binance links run inside the
   window, so a second copy on the same profile would run every bot twice (two
   paper trades, two live orders) and fight over the same storage. Opening the
   app again just brings the running window to the front. */
if (!app.requestSingleInstanceLock()){
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWin || mainWin.isDestroyed()) return;
    if (mainWin.isMinimized()) mainWin.restore();
    mainWin.show(); mainWin.focus();
  });
}

if (app.hasSingleInstanceLock()) app.whenReady().then(async () => {
  await startServer();
  buildMenu();
  mainWin = makeWindow(URL_BASE, 'main', { width: 1600, height: 1000 });
  mainWin.on('closed', () => { mainWin = null; });
  autoOpen();
});

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => { if (server) { try { server.kill(); } catch(e){} } });
