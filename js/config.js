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
   clock, two or three hours ahead of UTC, so that is taken off (Autopsy.shift: 0 for every other market) */
function realStart(sym, stamp){ try { if (typeof Autopsy !== 'undefined' && Autopsy.shift) return stamp - (Autopsy.shift(sym, stamp) || 0); } catch(e){} return stamp; }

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
