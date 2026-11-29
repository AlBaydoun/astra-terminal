/* ASTRA Terminal — config, shared state, helpers */
const CFG = {
  REST: ['https://api.binance.com', 'https://data-api.binance.vision'],
  WS: ['wss://stream.binance.com:9443/stream?streams=', 'wss://stream.binance.com:443/stream?streams='],
  DEFAULT_SYMBOL: 'BTCUSDT',
  DEFAULT_TF: '1h',
  TFS: [['1s','1S'],['30s','30S'],['1m','1m'],['5m','5m'],['15m','15m'],['1h','1H'],['4h','4H'],['1d','1D'],['1w','1W']],
  TF_SEC: { '1s': 1, '30s': 30, '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400, '1w': 604800 },
  SUB_MINUTE: ['1s', '30s'],
  KLINE_LIMIT: 1000,
  WATCH_DEFAULT: ['BTCUSDT','ETHUSDT','SOLUSDT','BNBUSDT','XRPUSDT','DOGEUSDT','ADAUSDT','AVAXUSDT','LINKUSDT','DOTUSDT','LTCUSDT','TRXUSDT','SHIBUSDT','PEPEUSDT','NEARUSDT','SUIUSDT'],
  UP: '#2ebd85', DOWN: '#f6465d', ACCENT: '#00e5ff', ACCENT2: '#8b6cff',
};
const TZ_OFF = -new Date().getTimezoneOffset() * 60; // shift epoch so the chart axis shows local time

/* When did a candle happen? epochSec = the REAL start (UTC seconds), tfSec = candle length.
   → { day:'Mon 29 Sep 2026', span:'14:15 – 14:30', utc:'12:15 UTC', full:'…' } in the viewer's own clock;
   daily and weekly candles show the date only. */
/* '15m' → 900, '4h' → 14400, '1w' → 604800 (0 when unknown) */
function tfSeconds(tf){ const m = /^(\d+)([smhdwM])$/.exec(String(tf || '')); return m ? +m[1] * ({ s: 1, m: 60, h: 3600, d: 86400, w: 604800, M: 2592000 })[m[2]] : 0; }
function candleWhen(epochSec, tfSec){
  if (!Number.isFinite(epochSec)) return null;
  const d = new Date(epochSec * 1000), e = new Date((epochSec + (tfSec || 0)) * 1000);
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
  const hm = x => x.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: tfSec && tfSec < 60 ? '2-digit' : undefined, hour12: false });
  const utc = d.toISOString().slice(11, tfSec && tfSec < 60 ? 19 : 16) + ' UTC';
  if (tfSec >= 86400){
    const span = tfSec >= 604800 ? 'week of ' + day : day;
    return { day, span: '', utc: '', full: span };
  }
  const span = hm(d) + (tfSec ? ' – ' + hm(e) : '');
  return { day, span, utc, full: day + ' · ' + span };
}

/* a candle's real start from the second the chart stamps it with: MT5 (broker) candles are stamped in the broker's own
   clock, two or three hours ahead of UTC, so that is taken off (Autopsy.shift: 0 for every other market).
   Daily and weekly candles are left alone: they are the broker's calendar days, and only their date is shown. */
function realStart(sym, stamp, tfSec){ if (tfSec >= 86400) return stamp; try { if (typeof Autopsy !== 'undefined' && Autopsy.shift) return stamp - (Autopsy.shift(sym, stamp) || 0); } catch(e){} return stamp; }

/* ---------- one clock for every page (Settings → Time & clock) ----------
   zone: 'local' (this computer), 'broker' (the MetaTrader server: Eastern European time with EU summer time,
   like JustMarkets), 'UTC' or any time-zone name the browser knows ('America/New_York' …).
   Every time ASTRA prints follows it: the toLocale…String() of every date picks the zone up by itself, and
   the places that build a time from its parts read them through Clock.d(), which hands back a date whose
   ordinary getHours() / getDate() / toTimeString() already read in the chosen clock. */
const Clock = window.Clock = {
  KEY: 'astra_clock',
  ZONES: [['local', 'Your computer'], ['broker', 'Broker server'], ['UTC', 'UTC'], ['Europe/London', 'London'], ['Europe/Berlin', 'Frankfurt'], ['America/New_York', 'New York'], ['America/Chicago', 'Chicago'], ['Asia/Tokyo', 'Tokyo'], ['Asia/Hong_Kong', 'Hong Kong'], ['Asia/Dubai', 'Dubai'], ['Australia/Sydney', 'Sydney']],
  cfg(){ let c = {}; try { c = JSON.parse(localStorage.getItem(this.KEY) || '{}') || {}; } catch(e){} const z = typeof c.zone === 'string' && c.zone ? c.zone : 'local'; return { zone: z === 'local' || z === 'broker' || this.valid(z) ? z : 'local' }; },
  c(){ return this._c || (this._c = this.cfg()); },
  set(p){ const c = Object.assign({}, this.cfg(), p); try { localStorage.setItem(this.KEY, JSON.stringify(c)); } catch(e){} this._c = null; this._o = {};
    try { document.dispatchEvent(new CustomEvent('clockchange', { detail: c })); } catch(e){} },
  valid(z){ if (!z) return false; this._v = this._v || {}; if (z in this._v) return this._v[z]; let ok = false; try { new Intl.DateTimeFormat('en-US', { timeZone: z }); ok = true; } catch(e){} return (this._v[z] = ok); },
  /* the zone name to format with (undefined = this computer) */
  tzOf(id){ return id === 'local' ? undefined : id === 'broker' ? this.brokerTz() : this.valid(id) ? id : undefined; },
  tz(){ return this.tzOf(this.c().zone); },
  brokerTz(){ let off = null; try { off = typeof Feed !== 'undefined' && Feed.bridgeClock ? Feed.bridgeClock.offset : null; } catch(e){}
    if (off == null || off === 7200 || off === 10800) return 'Europe/Athens'; const h = off / 3600; return Number.isInteger(h) && Math.abs(h) <= 14 ? (h ? 'Etc/GMT' + (h > 0 ? '-' : '+') + Math.abs(h) : 'UTC') : 'UTC'; },
  /* seconds east of UTC in zone tz (undefined = this computer) at the real moment ms */
  offsetIn(tz, ms){ if (!tz) return -new Date(ms).getTimezoneOffset() * 60; const o = this._o || (this._o = {}), k = tz + '|' + Math.floor(ms / 9e5); if (k in o) return o[k];
    const F = this._f || (this._f = {}), f = F[tz] || (F[tz] = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }));
    const p = {}; for (const x of f.formatToParts(new Date(ms))) p[x.type] = +x.value; const off = Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - Math.floor(ms / 1000) * 1000) / 60000) * 60;
    if (Object.keys(o).length > 5000) this._o = {}; return (this._o[k] = off); },
  offsetAt(ms){ return this.offsetIn(this.tz(), ms); },
  /* a real UTC second → the same moment on the chosen clock, as a second that reads right in UTC */
  wall(sec){ return sec + this.offsetAt(sec * 1000); },
  /* a date whose local getters read in the chosen clock (for code that builds a time from getHours() and co.) */
  d(x){ const ms = +x, w = new Date(ms + (this.offsetAt(ms) + new Date(ms).getTimezoneOffset() * 60) * 1000); w._clk = true; return w; },
  /* a date built from calendar fields in the chosen clock (y, m, d … or a 'YYYY-MM-DD' key): printed as it is */
  f(...a){ const d = new Date(...a); d._clk = true; return d; },
  /* a date from Clock.d() / Clock.f() back to the real moment it stands for */
  real(d){ const v = +d; return v - (this.d(v).getTime() - v); },
  /* 'YYYY-MM-DDTHH:MM' read on the chosen clock → the real ms */
  parse(s){ s = String(s || ''); const x = Date.parse(/T\d\d:\d\d$/.test(s) ? s + ':00Z' : /T\d\d:\d\d:\d\d$/.test(s) ? s + 'Z' : s); if (!isFinite(x)) return NaN; let r = x - this.offsetAt(x) * 1000; r = x - this.offsetAt(r) * 1000; return r; },
  /* the hour and the weekday groups of the Classic pages follow the clock too (their files are not changed) */
  hookGroups(){ try { if (typeof Explorer !== 'undefined' && Explorer.DIMS && !Explorer._clk){ Explorer._clk = true; for (const D of Explorer.DIMS){
        if (D.id === 'hour') D.of = x => String(Clock.d(x.entryTime).getHours()).padStart(2, '0') + ':00';
        else if (D.id === 'dow') D.of = x => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][Clock.d(x.entryTime).getDay()]; }
      if (Explorer.hourStrip){ const o = Explorer.hourStrip; Explorer.hourStrip = function(rows){ return o.call(this, (rows || []).map(x => x && x.entryTime ? Object.assign({}, x, { entryTime: Clock.d(x.entryTime).getTime() }) : x)); }; } }
    if (typeof TradeAnalysis !== 'undefined' && TradeAnalysis.keyOf && !TradeAnalysis._clk){ TradeAnalysis._clk = true; const o = TradeAnalysis.keyOf;
      TradeAnalysis.keyOf = function(x, key){ if ((key === 'hour' || key === 'dow') && x && x.t && this.date && this.date(x.t.entryTime)){ const d = Clock.d(x.t.entryTime); return String(key === 'hour' ? d.getHours() : d.getDay()); } return o.call(this, x, key); }; }
    /* the live desk's trading hours and the day its daily loss limit counts on read the same clock (your choice, 29 Nov 2026);
       with the clock on your computer they give exactly what they gave before */
    if (typeof Live !== 'undefined' && Live.hhmm && !Live._clk){ Live._clk = true; const p2 = n => String(n).padStart(2, '0'), key = d => d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
      Live.hhmm = function(){ const d = Clock.d(Date.now()); return p2(d.getHours()) + ':' + p2(d.getMinutes()); };
      if (Live.dayKey) Live.dayKey = function(){ return key(Clock.d(Date.now())); };
      if (Live.dayOfTs) Live.dayOfTs = function(ts){ return key(Clock.d(ts)); }; }
  } catch(e){ console.warn('clock groups', e); } },
  /* the real ms at which the chosen clock's day that holds ms began */
  dayStart(ms){ const w = this.d(ms), sh = w.getTime() - ms; w.setHours(0, 0, 0, 0); return w.getTime() - sh; },
  utc(off){ const s = off < 0 ? '−' : '+', a = Math.abs(off), h = Math.floor(a / 3600), m = Math.round(a % 3600 / 60); return 'UTC' + (a ? s + h + (m ? ':' + String(m).padStart(2, '0') : '') : ''); },
  /* "your computer’s clock", "the broker’s clock", "UTC", "New York time" */
  name(id){ const z = id || this.c().zone; return z === 'local' ? 'your computer’s clock' : z === 'broker' ? 'the broker’s clock' : z === 'UTC' ? 'UTC' : String(z).split('/').pop().replace(/_/g, ' ') + ' time'; },
  label(id){ const z = id || this.c().zone, f = this.ZONES.find(x => x[0] === z); return f ? f[1] : String(z).split('/').pop().replace(/_/g, ' '); },
  local(){ try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch(e){ return ''; } },
};
document.addEventListener('DOMContentLoaded', () => setTimeout(() => Clock.hookGroups(), 0));
/* every toLocaleString / toLocaleDateString / toLocaleTimeString in ASTRA prints in the chosen clock, unless the
   caller names its own zone, or the date already came from Clock.d() */
(function(){ const P = Date.prototype; for (const m of ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString']){ const o = P[m]; if (o._clk) continue;
  const w = function(loc, opt){ if (this._clk || (opt && opt.timeZone)) return o.call(this, loc, opt); let tz; try { tz = Clock.tz(); } catch(e){} return tz ? o.call(this, loc, Object.assign({}, opt || {}, { timeZone: tz })) : o.call(this, loc, opt); };
  w._clk = true; P[m] = w; } })();
/* when the clock changes, the charts print their axis again; every other page reads it the next time it draws */
document.addEventListener('clockchange', () => { try {
  if (typeof Chart !== 'undefined' && Chart.allCharts) for (const [, ch] of Chart.allCharts()) if (ch) try { ch.applyOptions(axisClock(() => STORE.symbol, () => STORE.tf)); } catch(e){}
  if (typeof Multi !== 'undefined' && Multi.cells) Multi.cells.forEach(cell => { try { cell.chart.applyOptions(axisClock(() => cell.sym, () => cell.tf)); } catch(e){} });
  if (typeof TradeReview !== 'undefined') for (const ch of [TradeReview.chart, TradeReview.rsiChart]) if (ch) try { ch.applyOptions(localClock(() => TradeReview.seconds())); } catch(e){}
  if (typeof Chart !== 'undefined' && Chart.updateLegend) try { Chart.updateLegend(); } catch(e){}
  if (typeof Draw !== 'undefined' && Draw.redraw) try { Draw.redraw(); } catch(e){}
  if (typeof SidePanels !== 'undefined' && SidePanels.clockTab) try { SidePanels.clockTab(true); } catch(e){}
  if (typeof TimeHeat !== 'undefined') try { TimeHeat.cache = {}; } catch(e){}
} catch(e){ console.warn('clock', e); } });

/* a candle's start, as stamped (the broker's clock for MT5, real UTC otherwise), moved to the chosen clock and kept as
   seconds that read correctly in UTC: for pictures that print times in UTC, like the 3D scene. Daily and weekly
   candles are the broker's calendar days and stay as they are. */
function wallSec(sec, sym, tfSec){ if (!Number.isFinite(sec) || tfSec >= 86400) return sec; const r = sym ? realStart(sym, sec, tfSec) : sec; return Clock.wall(r); }

/* the time axis and the crosshair's time label in your own clock, for a chart showing symOf() at tfOf().
   The chart stamps candles with realStart's input + TZ_OFF and prints that as UTC; for MT5 that is the broker's
   clock, so the label is moved back by the broker's offset. Dates on the axis (day, month, year marks) stay as they were. */
function axisClock(symOf, tfOf){
  return clockFormat((t, s) => { try { return s >= 86400 ? t : Clock.wall(realStart(symOf(), t - TZ_OFF, s)); } catch(e){ return t; } }, () => { try { return tfSeconds(tfOf()); } catch(e){ return 0; } }, false);
}
/* the same for a chart whose candles carry their real UTC start (the Classic replay): shown in your clock.
   Daily and weekly candles show their date only; an MT5 day starts at 21:00 or 22:00 UTC, so the date is read half a day later. */
function localClock(tfSecOf){
  return clockFormat((t, s) => s >= 86400 ? t + 43200 : Clock.wall(t), () => { try { return +tfSecOf() || 0; } catch(e){ return 0; } }, true);
}
/* shown(t, tfSec) = the second to print, read in UTC; dates = also print the axis's day, month and year marks from it */
function clockFormat(shown, tf, dates){
  const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], p2 = n => String(n).padStart(2, '0');
  const date = d => WD[d.getUTCDay()] + ' ' + p2(d.getUTCDate()) + ' ' + MO[d.getUTCMonth()] + " '" + p2(d.getUTCFullYear() % 100);
  const hm = (d, sec) => p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()) + (sec ? ':' + p2(d.getUTCSeconds()) : '');
  return {
    localization: { timeFormatter: t => { if (typeof t !== 'number') return t && t.year ? p2(t.day) + ' ' + MO[t.month - 1] + " '" + p2(t.year % 100) : String(t);
      const s = tf(), d = new Date(shown(t, s) * 1000); return s >= 86400 ? date(d) : date(d) + '  ' + hm(d, s && s < 60); } },
    timeScale: { tickMarkFormatter: (t, type) => { if (typeof t !== 'number') return null; if (type < 3 && !dates) return null; const d = new Date(shown(t, tf()) * 1000);
      return type === 0 ? String(d.getUTCFullYear()) : type === 1 ? MO[d.getUTCMonth()] : type === 2 ? String(d.getUTCDate()) : hm(d, type === 4); } },
  };
}

/* tiny event bus */
const BUS = {
  m: {},
  on(ev, fn){ (this.m[ev] = this.m[ev] || []).push(fn); },
  emit(ev, d){ (this.m[ev] || []).forEach(fn => { try { fn(d); } catch(e){ console.error(e); } }); }
};

/* ---------------------------------------------------------------------------
   Extra chart screens.

   A screen is this same page, loaded with ?panel=chart&tile=<n>, so it IS the
   real chart with every tool — drawings, all indicators, the price rail, the
   buy/sell buttons — not a small copy of one. To let two screens show two
   different instruments with two different indicator sets, the handful of keys
   that describe ONE chart are stored per screen: 'astra_ind' becomes
   'astra_ind::t3'. Everything else (drawings per symbol, positions, alerts,
   watchlist, theme) deliberately stays shared, so a line drawn on a screen is
   the same line the main chart shows.
   --------------------------------------------------------------------------- */
const TILE_ID = (() => {
  const v = new URLSearchParams(location.search).get('tile');
  return v && /^[0-9a-z]{1,12}$/i.test(v) ? v : null;
})();
/* A chart window on another monitor deserves the same independence as a screen
   on the desk: its own instrument, timeframe and indicators. It carries
   ?chart=w2, ?chart=w3 … — a SLOT, not a random id, so "the chart window on the
   left-hand monitor" comes back the way it was left every time it is opened. */
const CHART_WIN = (() => {
  const v = new URLSearchParams(location.search).get('chart');
  return v && /^w[0-9]{1,2}$/.test(v) ? v : null;
})();
const CHART_ID = TILE_ID || CHART_WIN;
const PER_CHART_KEYS = new Set([
  'astra_ind', 'astra_panestate', 'astra_panemode',
  'astra_ctype', 'astra_compare', 'astra_symbol', 'astra_tf',
]);
/* per-chart key: the plain key in the main window, a suffixed one in a screen */
function PCK(k){ return CHART_ID && PER_CHART_KEYS.has(k) ? k + '::t' + CHART_ID : k; }
/* A screen that has never been touched reads the MAIN chart's value, so a new
   screen opens showing exactly what the main chart shows — which is what you
   expect when you split the screen. The first change it saves makes it its own. */
function rawPC(k){
  const own = localStorage.getItem(PCK(k));
  return own == null && CHART_ID ? localStorage.getItem(k) : own;
}

/* central market store */
const STORE = {
  tickers: new Map(),   // symbol -> {last, open, high, low, vol, quoteVol, pct, count}
  universe: [],         // USDT symbols sorted by quote volume
  /* a torn-off window or an extra screen is opened with its own symbol in the
     address, so three monitors can watch three different instruments */
  symbol: localStorage.getItem(PCK('astra_symbol'))
    || (new URLSearchParams(location.search).get('panel')
      ? new URLSearchParams(location.search).get('symbol') : null)
    || localStorage.getItem('astra_symbol') || CFG.DEFAULT_SYMBOL,
  tf: localStorage.getItem(PCK('astra_tf'))
    || (new URLSearchParams(location.search).get('panel')
      ? new URLSearchParams(location.search).get('tf') : null)
    || localStorage.getItem('astra_tf') || CFG.DEFAULT_TF,
  chartType: rawPC('astra_ctype') || 'candles',
  theme: localStorage.getItem('astra_theme') || 'dark',   // dark is the default
};
document.documentElement.dataset.theme = STORE.theme;

function lsGet(k, def){ try { const v = rawPC(k); return v == null ? def : JSON.parse(v); } catch(e){ return def; } }
function lsSet(k, v){
  try { localStorage.setItem(PCK(k), JSON.stringify(v)); return true; }
  catch(e){
    console.error('ASTRA could not save ' + k + ':', e.message);
    if (!lsSet.warnedAt || Date.now() - lsSet.warnedAt > 30000){
      lsSet.warnedAt = Date.now();
      toast('Browser storage could not save your latest changes. Keep ASTRA open; a restart may lose them.', 'warn');
    }
    return false;
  }
}

/* formatting */
function fmtPrice(p){
  if (p == null || isNaN(p)) return '—';
  const a = Math.abs(p);
  if (a >= 1000) return p.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
  if (a >= 1) return p.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 4});
  if (a === 0) return '0.00';
  const digs = Math.min(10, Math.max(4, 2 - Math.floor(Math.log10(a)) + 3));
  return p.toFixed(digs);
}
function fmtNum(n){
  if (n == null || isNaN(n)) return '—';
  const a = Math.abs(n);
  if (a >= 1e12) return (n/1e12).toFixed(2) + 'T';
  if (a >= 1e9)  return (n/1e9).toFixed(2) + 'B';
  if (a >= 1e6)  return (n/1e6).toFixed(2) + 'M';
  if (a >= 1e3)  return (n/1e3).toFixed(1) + 'K';
  return n.toFixed(2);
}
function fmtPct(p){ if (p == null || isNaN(p)) return '—'; return (p > 0 ? '+' : '') + p.toFixed(2) + '%'; }
function pctClass(p){ return p > 0 ? 'up' : p < 0 ? 'down' : 'flat'; }
/* short display label — crypto drops USDT, other markets get a readable ticker */
function baseAsset(sym){
  if (typeof MK !== 'undefined' && !MK.isCrypto(sym)) return MK.short(sym);
  return sym.replace(/USDT$/, '');
}
function esc(s){ return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

/* toasts + sound */
function toast(msg, kind){
  let host = document.getElementById('toasts');
  if (!host){ host = document.createElement('div'); host.id = 'toasts'; document.body.appendChild(host); }
  const t = document.createElement('div');
  t.className = 'toast ' + (kind || 'info');
  t.textContent = msg;
  host.appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 450); }, 4200);
}
function beep(){
  try {
    const ctx = beep.ctx = beep.ctx || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = ctx.currentTime;
    [880, 1320].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, t0 + i*0.18);
      g.gain.exponentialRampToValueAtTime(0.22, t0 + i*0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + i*0.18 + 0.16);
      o.connect(g); g.connect(ctx.destination);
      o.start(t0 + i*0.18); o.stop(t0 + i*0.18 + 0.18);
    });
  } catch(e){}
}
