/* ASTRA — open the trading programs from Settings → Start & links.

   A FIXED list only: MetaTrader 5 and ASTRA's own start files in this folder. Nothing else can be
   started through it, and no argument from the page reaches a command line. Each start file opens in
   its own window exactly as from the desktop icon, so every gate stays where it was: typing LIVE in
   the real-money MetaTrader window, the Binance trading key, the session codes in ASTRA.
   Works only when ASTRA runs on this Windows PC (never on a hosting panel).

   GET  /api/launch/status        what is running (ports 8644–8647, MetaTrader, the MetaTrader link's mode)
   POST /api/launch {id}          open one of LINKS (or skip it when it is already running)
   POST /api/launch {id:'swap'}   close the READ-ONLY MetaTrader link so the real-money one can start
   GET  /api/launch/auto          which links open by themselves when ASTRA starts
   POST /api/launch/auto {on:[]}  change that list (only ids from AUTO_IDS); {binance:false} = ASTRA's Binance switch is off: no Binance link opens
   POST /api/launch/autostart     open that list (the desktop app calls it once at start)
   ASTRA_LAUNCH_DRY=1 makes it say what it would open, for tests.

   THE METATRADER LINK STARTS SMART. It can only work once the JustMarkets MetaTrader 5 is open AND
   logged in; opened any earlier it stops with "no account is logged in" and stays stopped. So it is
   never opened blind, neither at ASTRA's start nor from its Open button:
     1  a link that is already running and connected is left alone, and so is the real-money one, always
     2  MetaTrader 5 is opened when it is closed
     3  ASTRA waits (up to half an hour) until MetaTrader itself confirms it is connected and logged in to a
        JustMarkets account (bridge/mt5_ready.py: attaches, reads yes / no, lets go; never the account number)
     4  then it opens the read-only link, or REOPENS one that started too early or lost its MetaTrader
        (only that read-only link; its stopped window is closed too, so no dead window is left behind)
     5  and waits for the link to answer with the account
   Every step is in GET /api/launch/status as "start", which Settings → Start & links shows. */
const { spawn, execFile } = require('child_process');
const net = require('net');
const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');

const ROOT = path.join(__dirname, '..');
const MT5 = 'C:\\Program Files\\JustMarkets MetaTrader 5\\terminal64.exe';
const LINKS = {
  mt5:        { name: 'MetaTrader 5', exe: MT5 },
  bridge:     { name: 'MetaTrader link (paper, read-only)', bat: 'START-MT5-Bridge.bat', port: 8644 },
  bridgeLive: { name: 'MetaTrader link (REAL money)', bat: 'START-LIVE-TRADING.bat', port: 8644 },
  bnRead:     { name: 'Binance account link', bat: 'START-BINANCE-LINK.bat', port: 8645 },
  bnTest:     { name: 'Binance testnet link', bat: 'START-BINANCE-TESTNET.bat', port: 8646 },
  bnLive:     { name: 'Binance link (REAL money)', bat: 'START-BINANCE-LIVE.bat', port: 8647 },
  allPaper:   { name: 'Start all (paper)', bat: 'START-ALL-PAPER.bat' },
  allReal:    { name: 'Start all (REAL money)', bat: 'START-ALL-REAL-MONEY.bat' },
};
const DRY = process.env.ASTRA_LAUNCH_DRY === '1';
/* the links that may open by themselves when ASTRA starts: read-only and play-money ones only, never a real-money link */
const AUTO_IDS = ['bridge', 'bnRead', 'bnTest'];
const AUTO_FILE = path.join(process.env.ASTRA_DATA_DIR || path.join(os.homedir(), 'astra-data'), 'launch-auto.json');
function autoRead(){ try { const j = JSON.parse(fs.readFileSync(AUTO_FILE, 'utf8')); return j && typeof j === 'object' ? j : {}; } catch(e){ return {}; } }
function autoGet(){ const j = autoRead(); return Array.isArray(j.on) ? AUTO_IDS.filter(x => j.on.includes(x)) : AUTO_IDS.slice(); }
/* ASTRA's one Binance switch (Settings -> Markets), copied here by the page so that nothing on this PC opens a Binance link while it is off */
function binanceOn(){ return autoRead().binance !== false; }
const BN_IDS = ['bnRead', 'bnTest', 'bnLive'];
function autoSet(on, binance){ const j = autoRead(), list = Array.isArray(on) ? AUTO_IDS.filter(x => on.includes(x)) : autoGet();
  const bn = typeof binance === 'boolean' ? binance : j.binance !== false;
  fs.mkdirSync(path.dirname(AUTO_FILE), { recursive: true }); fs.writeFileSync(AUTO_FILE, JSON.stringify({ on: list, binance: bn, savedAt: new Date().toISOString() }, null, 2)); return list; }
async function autostart(){ if (!usable()) return { ok: false, why: 'only on this Windows PC' }; const did = [];
  for (const id of autoGet()){ if (id === 'bridge'){ smartStart('ASTRA started'); did.push({ id, did: 'waits for MetaTrader 5 to log in, then opens' }); continue; }
    if (!binanceOn() && BN_IDS.includes(id)){ did.push({ id, did: 'skipped: Binance is switched off in ASTRA' }); continue; } try { const r = await launch(id); did.push({ id, did: r.did || r.why || '' }); } catch(e){ did.push({ id, did: e.message }); } await new Promise(r => setTimeout(r, 600)); }
  return { ok: true, did }; }

/* ---------- the smart start of the MetaTrader link ---------- */
const SMART = { state: 'idle', why: '', step: '', steps: [], startedAt: 0, doneAt: 0, run: 0 };
const WAIT_MT5 = 30 * 60 * 1000, WAIT_LINK = 90 * 1000, SLOWER = 2 * 60 * 1000, NUDGE = 6 * 60 * 1000;
function note(text, kind){ SMART.step = text; SMART.steps.push({ at: Date.now(), text, kind: kind || 'info' }); if (SMART.steps.length > 24) SMART.steps.shift(); }
function smartSnap(){ return { state: SMART.state, why: SMART.why, step: SMART.step, steps: SMART.steps.slice(-8), startedAt: SMART.startedAt, doneAt: SMART.doneAt }; }
function smartBusy(){ return SMART.state === 'waiting' || SMART.state === 'opening' || SMART.state === 'checking'; }
/* runs once at a time; a second ask while it runs just reads where it is */
function smartStart(why){ if (smartBusy()) return smartSnap();
  Object.assign(SMART, { state: 'checking', why: why || '', step: '', steps: [], startedAt: Date.now(), doneAt: 0, run: SMART.run + 1 });
  smartBridge().catch(e => { note('The smart start stopped: ' + e.message, 'warn'); SMART.state = 'warn'; SMART.doneAt = Date.now(); });
  return smartSnap(); }
const linkUp = h => !!(h && h.ok && h.account);
async function smartBridge(){
  const done = (state, text, kind) => { if (text) note(text, kind || (state === 'ok' ? 'ok' : 'warn')); SMART.state = state; SMART.doneAt = Date.now(); return state; };
  let h = await D.mt5Health();
  if (h && h.trading) return done('ok', 'The real-money MetaTrader link is running: left exactly as it is.');
  if (linkUp(h)) return done('ok', 'The MetaTrader link is already running and connected.');
  /* MetaTrader itself first */
  let opened = false;
  const openMt5 = text => { opened = true; note(DRY ? 'Would open MetaTrader 5 (JustMarkets).' : text); D.open(LINKS.mt5); };
  if (!(await D.terminalOpen())){
    if (!fs.existsSync(MT5)) note('MetaTrader 5 is not where ASTRA expects it (' + MT5 + '). Open it yourself; ASTRA keeps waiting for it.', 'warn');
    else openMt5('Opening MetaTrader 5 (JustMarkets)…');
  }
  SMART.state = 'waiting'; note('Waiting for MetaTrader 5 to open and log in to your JustMarkets account. The link opens by itself after that.', 'wait');
  const t0 = D.now(); let r = null, said = '', nudged = false;
  for (;;){
    h = await D.mt5Health();
    if (h && h.trading) return done('ok', 'The real-money MetaTrader link started meanwhile: left exactly as it is.');
    if (linkUp(h)) return done('ok', 'The MetaTrader link connected meanwhile.');
    if (await D.terminalOpen()){ r = await D.mt5Ready();
      if (r && r.ok && r.loggedIn && r.connected && r.jm) break;
      if (r && r.why === 'other' && !opened && fs.existsSync(MT5)) openMt5('The MetaTrader 5 that is open is another one, not JustMarkets: opening the JustMarkets MetaTrader 5…');
      const now = !r ? '' : r.why === 'other' ? 'The MetaTrader 5 that is open is not the JustMarkets one. Open the JustMarkets MetaTrader 5; ASTRA keeps waiting.' : r.why === 'package' ? 'The MetaTrader 5 Python package is not installed yet: the link installs it when it first opens.' : r.why === 'python' ? 'Python was not found: the link’s window says how to install it.' : r.ok && r.loggedIn && !r.jm ? 'MetaTrader 5 is logged in, but not to a JustMarkets account. Log in to JustMarkets; ASTRA keeps waiting.' : r.ok && r.loggedIn && !r.connected ? 'MetaTrader 5 is logged in but not connected to the JustMarkets server yet (internet?).' : '';
      if (r && (r.why === 'package' || r.why === 'python')) break;   /* nothing to wait for: the link's own start file installs the package, or says how to get Python */
      if (now && now !== said){ said = now; note(now, 'wait'); } }
    if (D.now() - t0 > WAIT_MT5) return done('warn', 'MetaTrader 5 did not confirm a JustMarkets login within half an hour. Open it and log in, then press Open beside the MetaTrader link.');
    if (!nudged && D.now() - t0 > NUDGE){ nudged = true; note('Still waiting: log in to your JustMarkets account in MetaTrader 5. ASTRA keeps checking for half an hour and opens the link by itself.', 'wait'); }
    await D.sleep(D.now() - t0 < SLOWER ? 4000 : 10000);   /* every 4 s at first, then every 10 s */
  }
  if (r && r.ok) note('MetaTrader 5 is open and logged in to JustMarkets.', 'ok');
  /* the link: a read-only one that is up but has no account gets half a minute to connect, then it is reopened */
  if (await D.portUp(8644)){
    for (let i = 0; i < 15; i++){ h = await D.mt5Health(); if (h && h.trading) return done('ok', 'The real-money MetaTrader link is running: left exactly as it is.'); if (linkUp(h)) return done('ok', 'The MetaTrader link is connected.'); await D.sleep(2000); }
    SMART.state = 'opening'; note(DRY ? 'Would reopen the MetaTrader link: it is running without its MetaTrader.' : 'Reopening the MetaTrader link: it was running without its MetaTrader.');
    await D.tidy(true);
    if (!DRY && await D.portUp(8644)) return done('warn', 'The old MetaTrader link did not close. Close its window ("ASTRA - MT5 Bridge"), then press Open beside the MetaTrader link.');
  } else await D.tidy(false);                              /* a link window that stopped earlier is closed, not left behind */
  SMART.state = 'opening'; const o = D.open(LINKS.bridge); note(o === 'opened' ? 'Opening the MetaTrader link (read-only)…' : o.charAt(0).toUpperCase() + o.slice(1) + '.');
  if (DRY) return done('ok', 'Dry run: nothing was opened.', 'ok');
  const t1 = D.now();
  while (D.now() - t1 < WAIT_LINK){ await D.sleep(2000); h = await D.mt5Health(); if (linkUp(h)) return done('ok', 'The MetaTrader link is connected: prices and instruments are coming in.'); }
  return done('warn', 'The MetaTrader link opened but has not connected yet. Its window ("ASTRA - MT5 Bridge") says why.');
}

/* Is MetaTrader 5 open and logged in to JustMarkets? Asked of MetaTrader itself, in a hidden helper. */
let PY = null;
function py(args, timeout){ const tries = PY ? [PY] : [['py', ['-3']], ['python', []], ['python3', []]];
  return new Promise(res => { const next = i => { if (i >= tries.length) return res(null); const [cmd, pre] = tries[i];
    execFile(cmd, pre.concat(args), { cwd: path.join(ROOT, 'bridge'), windowsHide: true, timeout: timeout || 30000, env: env() }, (e, out) => {
      if (e && (e.code === 'ENOENT' || e.code === 9009 || /not recognized|was not found/i.test(String(e.message)))) return next(i + 1);
      PY = tries[i]; res(out || ''); }); }; next(0); }); }
async function mt5Ready(){ const out = await py(['mt5_ready.py'], 40000); if (out == null) return { ok: false, why: 'python' };
  const line = String(out).trim().split(/\r?\n/).pop(); try { return JSON.parse(line); } catch(e){ return { ok: false, why: 'answer' }; } }
/* close the READ-ONLY link (reopen = true) and any read-only link window whose link has stopped. Never the real-money one. */
function tidy(reopen){ if (DRY) return Promise.resolve(reopen ? 'would close the read-only MetaTrader link' : '');
  const ps = (reopen ? "Get-CimInstance Win32_Process -Filter \"Name='python.exe' or Name='py.exe'\" | Where-Object { $_.CommandLine -match 'astra_mt5\\.py' -and $_.CommandLine -notmatch 'enable-trading' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; Start-Sleep -Milliseconds 700; " : '') +
    "Get-CimInstance Win32_Process -Filter \"Name='cmd.exe'\" | Where-Object { $_.CommandLine -match 'START-MT5-Bridge\\.bat' } | ForEach-Object { $k = @(Get-CimInstance Win32_Process -Filter ('ParentProcessId=' + $_.ProcessId) | Where-Object { $_.Name -match '^(py|python)\\.exe$' }); if ($k.Count -eq 0) { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue } }";
  return new Promise(res => execFile('powershell.exe', ['-NoProfile', '-Command', ps], { windowsHide: true, timeout: 20000 }, () => res('')))
    .then(async x => { for (let i = 0; i < 20 && await portUp(8644); i++) await new Promise(r => setTimeout(r, 250)); return x; }); }

function usable(){ return process.platform === 'win32' && (process.env.ASTRA_HOST || '127.0.0.1') === '127.0.0.1'; }
function portUp(port){ return new Promise(res => { const s = net.connect({ port, host: '127.0.0.1' }); const done = v => { s.destroy(); res(v); };
  s.setTimeout(500, () => done(false)); s.once('connect', () => done(true)); s.once('error', () => done(false)); }); }
function mt5Health(){ return new Promise(res => { const r = http.get({ host: '127.0.0.1', port: 8644, path: '/health', timeout: 3000 }, x => { let b = ''; x.on('data', d => b += d);
  x.on('end', () => { try { res(JSON.parse(b)); } catch(e){ res(null); } }); }); r.on('timeout', () => { r.destroy(); res(null); }); r.on('error', () => res(null)); }); }
function terminalOpen(){ return new Promise(res => execFile('tasklist', ['/fi', 'imagename eq terminal64.exe', '/fo', 'csv', '/nh'], { windowsHide: true, timeout: 5000 },
  (e, out) => res(!e && /terminal64\.exe/i.test(out || '')))); }

async function status(){
  const [m, h, p44, p45, p46, p47] = await Promise.all([D.terminalOpen(), D.mt5Health(), D.portUp(8644), D.portUp(8645), D.portUp(8646), D.portUp(8647)]);
  /* a start that gave up is settled as soon as the link is connected after all (started by hand, say) */
  if (SMART.state === 'warn' && p44 && linkUp(h)){ note('The MetaTrader link is connected now.', 'ok'); SMART.state = 'ok'; SMART.doneAt = Date.now(); }
  /* stale: its window answers but it has no MetaTrader account (it started too early, or MetaTrader closed under it) */
  return { ok: true, usable: usable(), mt5: m, mt5Installed: fs.existsSync(MT5),
    bridge: p44 ? (h ? (h.trading ? 'live' : h.account ? 'paper' : 'stale') : 'starting') : 'off', bnRead: p45, bnTest: p46, bnLive: p47, start: smartSnap(), at: Date.now() };
}

/* a clean environment: ASTRA's own server runs inside Electron as Node, which a child must not inherit */
function env(){ const e = Object.assign({}, process.env); delete e.ELECTRON_RUN_AS_NODE; return e; }
function open(link){
  if (link.exe){ if (DRY) return 'would open ' + link.exe;
    spawn(link.exe, [], { cwd: path.dirname(link.exe), detached: true, stdio: 'ignore', env: env() }).unref(); return 'opened'; }
  const file = path.join(ROOT, link.bat);
  if (!fs.existsSync(file)) throw new Error(link.bat + ' is missing from the ASTRA folder');
  if (DRY) return 'would open ' + link.bat;
  /* "start" gives the file its own console window, as a double-click does */
  spawn('cmd.exe', ['/c', 'start', '', file], { cwd: ROOT, detached: true, stdio: 'ignore', env: env(), windowsHide: true }).unref();
  return 'opened';
}

async function launch(id){
  if (!usable()) return { ok: false, why: 'Programs can be opened from here only when ASTRA runs on this Windows PC.' };
  if (id === 'swap'){   /* the read-only MetaTrader link steps aside for the real-money one: only that process */
    if (DRY) return { ok: true, did: 'would close the read-only MetaTrader link' };
    const ps = "Get-CimInstance Win32_Process -Filter \"Name='python.exe' or Name='py.exe'\" | Where-Object { $_.CommandLine -match 'astra_mt5\\.py' -and $_.CommandLine -notmatch 'enable-trading' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }";
    await new Promise(res => execFile('powershell.exe', ['-NoProfile', '-Command', ps], { windowsHide: true, timeout: 15000 }, () => res()));
    for (let i = 0; i < 20 && await portUp(8644); i++) await new Promise(r => setTimeout(r, 250));
    return { ok: !(await portUp(8644)), did: 'closed the read-only MetaTrader link', why: (await portUp(8644)) ? 'It is still open: close its window ("ASTRA - MT5 Bridge") yourself.' : '' };
  }
  const link = LINKS[id]; if (!link) return { ok: false, why: 'unknown program' };
  if (BN_IDS.includes(id) && !binanceOn()) return { ok: false, bnOff: true, why: 'Binance is switched off in Settings → Markets. Switch it on there first.' };
  const s = await status();
  if (id === 'mt5' && s.mt5) return { ok: true, already: true, did: 'MetaTrader 5 is already open' };
  if (id === 'mt5' && !s.mt5Installed) return { ok: false, why: 'MetaTrader 5 was not found at ' + MT5 };
  if (id === 'bridge' && (s.bridge === 'paper' || s.bridge === 'live')) return { ok: true, already: true, did: 'the MetaTrader link is already running' + (s.bridge === 'live' ? ' (the real-money one; paper works with it too)' : '') };
  if (id === 'bridge'){ const st = smartStart('Open pressed'); return { ok: true, smart: true, did: st.step || 'checking MetaTrader 5 first' }; }
  if (id === 'bridgeLive' && s.bridge === 'live') return { ok: true, already: true, did: 'the real-money MetaTrader link is already running' };
  if (id === 'bridgeLive' && s.bridge !== 'off') return { ok: false, needSwap: true, why: 'The read-only MetaTrader link is running. Both use the same connection, so it has to close first.' };
  if (link.port && id !== 'bridgeLive' && id !== 'bridge' && await portUp(link.port)) return { ok: true, already: true, did: link.name + ' is already running' };
  const r = open(link);
  return { ok: true, did: r === 'opened' ? 'opened ' + link.name : r };
}

async function handle(req, res, url, sendJSON){
  if (url.pathname === '/api/launch/status'){ if (req.method !== 'GET') return sendJSON(res, { error: 'method_not_allowed' }, 405, 0); return sendJSON(res, await status(), 200, 0); }
  const post = async () => {   /* the same guard for every change: JSON from this PC only */
    if (req.method !== 'POST'){ sendJSON(res, { error: 'method_not_allowed' }, 405, 0); return null; }
    if (!/application\/json/.test(req.headers['content-type'] || '')){ sendJSON(res, { error: 'json_only' }, 415, 0); return null; }
    const ra = req.socket.remoteAddress || ''; if (!/^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/.test(ra)){ sendJSON(res, { error: 'this_pc_only' }, 403, 0); return null; }
    let body = ''; for await (const c of req){ body += c; if (body.length > 2000){ sendJSON(res, { error: 'too_big' }, 413, 0); return null; } }
    try { return JSON.parse(body || '{}') || {}; } catch(e){ sendJSON(res, { error: 'bad_json' }, 400, 0); return null; } };
  if (url.pathname === '/api/launch/auto'){
    if (req.method === 'GET') return sendJSON(res, { ok: true, on: autoGet(), ids: AUTO_IDS, binance: binanceOn() }, 200, 0);
    const j = await post(); if (!j) return;
    try { return sendJSON(res, { ok: true, on: autoSet(j.on, j.binance), binance: binanceOn() }, 200, 0); } catch(e){ return sendJSON(res, { ok: false, why: e.message }, 200, 0); } }
  if (url.pathname === '/api/launch/autostart'){ const j = await post(); if (!j) return; return sendJSON(res, await autostart(), 200, 0); }
  if (url.pathname === '/api/launch'){
    if (req.method !== 'POST') return sendJSON(res, { error: 'method_not_allowed' }, 405, 0);
    if (!/application\/json/.test(req.headers['content-type'] || '')) return sendJSON(res, { error: 'json_only' }, 415, 0);
    const ra = req.socket.remoteAddress || ''; if (!/^(127\.0\.0\.1|::1|::ffff:127\.0\.0\.1)$/.test(ra)) return sendJSON(res, { error: 'this_pc_only' }, 403, 0);
    let body = ''; for await (const c of req){ body += c; if (body.length > 2000) return sendJSON(res, { error: 'too_big' }, 413, 0); }
    let id = ''; try { id = String(JSON.parse(body || '{}').id || ''); } catch(e){ return sendJSON(res, { error: 'bad_json' }, 400, 0); }
    try { return sendJSON(res, await launch(id), 200, 0); } catch(e){ return sendJSON(res, { ok: false, why: e.message }, 200, 0); }
  }
  return sendJSON(res, { error: 'not_found' }, 404, 0);
}

/* what the smart start touches, in one place so the checks can stand in for MetaTrader and the windows */
const D = { mt5Health, terminalOpen, mt5Ready, portUp, open, tidy, sleep: ms => new Promise(r => setTimeout(r, ms)), now: () => Date.now() };

module.exports = { handle, status, launch, autostart, autoGet, binanceOn, LINKS, smartStart, smartSnap, _D: D };
