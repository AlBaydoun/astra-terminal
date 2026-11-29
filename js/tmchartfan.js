/* ASTRA · new look — the Fantasy look on the live chart.

   The same land, stone candles and road the Replay draws, laid on the chart page:

     FANTASY   a button in the chart's toolbar. With it on, every candle on screen is a block of stone with
               depth at its own place and its own prices (the chart's candles step aside so they are not
               drawn twice); a narrow road runs from close to close; the land is mossy where price climbed
               and veined with lava where it fell, emerald peaks behind the highest climbs. When a trade is
               open on this instrument (paper or real), the king stands at its entry and walks to the last
               candle, the princess waits at its target and the warrior at its stop. The price scale, the
               crosshair, indicators, drawings, the ruler and every position line stay as they are, on top.
     3D        opens the last candles as the scene from the Replay, over the chart, following new candles.

   It draws. It reads the chart's own candles and the open trades the chart already shows; it places,
   changes and closes nothing. */
'use strict';
const ChartFan = window.ChartFan = {
  KEY: 'astra_chart_fantasy', on: false, d3: false,
  $: id => document.getElementById(id),
  ICON: {
    fan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 19l5-8 4 5 3-4 6 7z"/><path d="M8 5l1 2 2 1-2 1-1 2-1-2-2-1 2-1z"/></svg>',
    d3: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l9 5v10l-9 5-9-5V7z"/><path d="M12 22V12M21 7l-9 5-9-5"/></svg>' },
  init(){ if (this._init) return true; const bar = this.$('tmMarkBar'), wrap = this.$('mainWrap'); if (!bar || !wrap || typeof Chart === 'undefined' || typeof Draw === 'undefined' || typeof Fantasy === 'undefined') return false; this._init = true;
    try { this.on = localStorage.getItem(this.KEY) === '1'; } catch(e){}
    const mk = (id, icon, label, title) => { const b = document.createElement('button'); b.type = 'button'; b.id = id; b.title = title; b.innerHTML = icon + '<span>' + label + '</span>'; bar.appendChild(b); return b; };
    mk('tmFanBtn', this.ICON.fan, 'Fantasy', 'The Fantasy look: every candle a block of stone, a road from close to close, and when a trade is open here the king walks from its entry, the princess waits at its target, the warrior at its stop. The price scale, indicators, drawings and position lines stay on top.');
    mk('tmFan3Btn', this.ICON.d3, '3D', 'The last candles as a 3D scene you can turn, with the open trade on it, following new candles');
    bar.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'tmFanBtn') this.toggle(); else if (b.id === 'tmFan3Btn') this.show3(!this.d3); });
    const cv = document.createElement('canvas'); cv.id = 'fanCv'; cv.setAttribute('aria-hidden', 'true'); wrap.insertBefore(cv, this.$('drawLayer') || null); this.cv = cv;
    if (typeof Draw !== 'undefined' && !Draw._fanWrap){ Draw._fanWrap = true; const o = Draw.redraw.bind(Draw); Draw.redraw = (...a) => { const r = o(...a); this.later(); return r; }; }
    try { Chart.main.timeScale().subscribeVisibleLogicalRangeChange(() => this.later()); } catch(e){}
    new MutationObserver(() => this.sync()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-face', 'data-tmroom'] });
    addEventListener('resize', () => this.later()); setInterval(() => { if (this.on || this.d3) this.later(); }, 1500);
    try { if (typeof ToolDock !== 'undefined' && ToolDock.apply) ToolDock.apply(); } catch(e){}
    this.sync(); return true; },
  shown(){ return this.on && document.documentElement.dataset.face === 'tm'; },
  toggle(){ this.on = !this.on; try { localStorage.setItem(this.KEY, this.on ? '1' : '0'); } catch(e){} if (this.on) Fantasy.load(); this.sync(); },
  /* the chart's own candles step aside while the stone ones are drawn, and come back after */
  sync(){ const on = this.shown(), b = this.$('tmFanBtn'); if (b){ b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } const b3 = this.$('tmFan3Btn'); if (b3){ b3.classList.toggle('on', this.d3); b3.setAttribute('aria-pressed', String(this.d3)); }
    /* see-through, not hidden: the price scale keeps fitting to the candles, and their last price stays on the scale */
    const S = Chart.priceSeries, K = ['upColor', 'downColor', 'borderUpColor', 'borderDownColor', 'wickUpColor', 'wickDownColor', 'color', 'lineColor', 'topColor', 'bottomColor'];
    if (S){ try { const o = S.options(); if (on && !this._hid){ this._hid = {}; const z = {}; for (const k of K) if (typeof o[k] === 'string'){ this._hid[k] = o[k]; z[k] = 'rgba(0,0,0,0)'; } S.applyOptions(z); this._S = S; } else if (!on && this._hid){ if (this._S === S) S.applyOptions(this._hid); this._hid = null; } else if (on && this._hid && this._S !== S){ this._hid = null; this.sync(); return; } } catch(e){} }
    if (this.cv) this.cv.hidden = !on; if (on) Fantasy.load(); this.later(); },
  later(){ if (this._raf) return; this._raf = requestAnimationFrame(() => { this._raf = 0; try { this.paint(); } catch(e){ console.warn('fantasy chart', e); } }); },
  redraw(){ this.later(); },
  /* the open trade on this instrument, if there is one: the first the chart's own position lines show */
  trade(n){ let rows = []; try { rows = PosLines.rows(); } catch(e){} const r = rows.find(x => x && x.p && x.p.entry > 0); if (!r) return null; const p = r.p;
    let ms = p.entryTime || p.openTime || p.time || p.t0 || 0; if (ms && ms < 1e12) ms *= 1000; let iE = n - 1;
    if (ms){ try { const sec = Math.floor(ms / 1000) + (PosLines.serverShift ? PosLines.serverShift() : 0) + (typeof TZ_OFF !== 'undefined' ? TZ_OFF : 0), l = Draw.logicalFor(sec); if (l != null && isFinite(l)) iE = Math.max(0, Math.min(n - 1, Math.round(l))); } catch(e){} }
    return { entry: +p.entry, dir: p.dir > 0 ? 1 : -1, sl: +p.sl > 0 ? +p.sl : null, tp: +p.tp > 0 ? +p.tp : null, iE, real: !!(r.real || p.live || p.ticket) }; },
  arrays(){ const R = Chart.raw || [], n = R.length, k = n + '|' + (n ? R[n - 1].time + '|' + R[n - 1].close : ''); if (this._pk === k) return this._P; this._pk = k;
    const P = { o: new Array(n), h: new Array(n), l: new Array(n), c: new Array(n), t: new Array(n) }; for (let i = 0; i < n; i++){ const b = R[i]; P.o[i] = b.open; P.h[i] = b.high; P.l[i] = b.low; P.c[i] = b.close; P.t[i] = b.time; } return (this._P = P); },
  paint(){ const cv = this.cv; if (!cv) return; if (this.d3) this.send3(); const on = this.shown(), g = on && typeof ChartPlus !== 'undefined' ? ChartPlus.g() : null, dpr = window.devicePixelRatio || 1, W = g ? g.w : 0, H = g ? g.h : 0;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)){ cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H); if (!g || W < 40) return;
    const ts = Chart.main.timeScale(), S = Chart.priceSeries, R = Chart.raw || [], n = R.length; if (!S || n < 3) return; const vr = ts.getVisibleLogicalRange(); if (!vr) return;
    const a = Math.max(0, Math.floor(vr.from) - 1), b = Math.min(n - 1, Math.ceil(vr.to) + 1); if (b - a < 2) return; const P = this.arrays();
    const X = i => { const x = ts.logicalToCoordinate(i); return x == null ? NaN : x; }, Y = p => { const y = S.priceToCoordinate(p); return y == null ? NaN : y; }, cw = Math.max(1, (X(b) - X(a)) / (b - a)) || ts.options().barSpacing || 6;
    const tr = this.trade(n), t = tr ? { entry: tr.entry, exit: P.c[n - 1], dir: tr.dir, sl: tr.sl, tp: tr.tp } : {}, iE = tr ? tr.iE : n - 1;
    c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
    Fantasy.paint(c, { X, Y, a, b, cur: n - 1, end: b, P, cw, bw: Math.max(1.5, cw * 0.66), right: W, mainH: H, t, iE, iX: n - 1, reach: {}, tool: (typeof Draw !== 'undefined' && Draw.tool) ? 'draw' : '', redraw: () => this.later() });
    c.restore(); },

  /* ---------- 3D: the scene from the Replay, over the chart ---------- */
  show3(on){ this.d3 = on; const wrap = this.$('mainWrap'); let box = this.$('fan3Box');
    if (on && !box && wrap){ box = document.createElement('div'); box.id = 'fan3Box'; box.innerHTML = '<div class="fan3Head"><b>3D</b><span id="fan3Sub">the last candles</span><button type="button" data-f3="close" aria-label="Close the 3D view" title="Back to the chart">✕</button></div><iframe id="fan3Frame" title="The chart as a 3D scene" src="fantasy/scene.html?embed=1"></iframe>'; wrap.appendChild(box);
      box.querySelector('[data-f3="close"]').addEventListener('click', () => this.show3(false)); const fr = box.querySelector('iframe'); this._ok3 = false; fr.addEventListener('load', () => { this._ok3 = true; this._k3 = ''; this.send3(); }); }
    if (box) box.hidden = !on; this.sync(); if (on) this.send3(); },
  send3(){ const fr = this.$('fan3Frame'); if (!this.d3 || !fr || !this._ok3 || !fr.contentWindow) return; const R = Chart.raw || [], n = R.length; if (n < 10) return; const N = Math.min(160, n), a = n - N, tr = this.trade(n), sym = typeof STORE !== 'undefined' ? STORE.symbol : '', tf = typeof STORE !== 'undefined' ? STORE.tf : '';
    const key = [sym, tf, n, R[n - 1].time, tr ? tr.entry + '|' + tr.sl + '|' + tr.tp : ''].join('|'); if (key === this._k3) return; const same = this._k3 && this._k3.split('|').slice(0, 2).join('|') === sym + '|' + tf; this._k3 = key;
    const iE = tr && tr.iE >= a ? tr.iE - a : 0, d = { id: key, sym: String(sym).replace(/\.(s|m|std)$/i, ''), tf, dir: tr ? tr.dir : 1, entry: tr ? tr.entry : R[a].close, exit: R[n - 1].close, sl: tr ? tr.sl : null, tp: tr ? tr.tp : null, iE, iX: N - 1, bars: R.slice(a).map(x => [wallSec(x.rawTime != null ? x.rawTime : x.time - TZ_OFF, sym, tfSeconds(tf)), x.open, x.high, x.low, x.close]), cur: N - 1,
      labels: tr ? {} : { entry: 'START', step: 'CANDLE', left: 'THE LAST CANDLE' } };
    const s = this.$('fan3Sub'); if (s) s.textContent = d.sym + ' · ' + tf + ' · the last ' + N + ' candles' + (tr ? ' · the open trade on it' : '');
    try { fr.contentWindow.postMessage({ fan: 'data', d }, location.origin); } catch(e){} if (!same){} },
};
(function start(k){ if (ChartFan.init() || k > 80) return; setTimeout(() => start(k + 1), 300); })(0);
