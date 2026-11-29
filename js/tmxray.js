/* ASTRA · new look — the candle X-ray: where a candle started, where it ended, and how it spent its time.

   A button, X-ray, on the chart's tool bar and in the Replay's toolbar. While it is on:
     HOVER  the candle under the mouse lights up: a glowing dot where it OPENED (its time and price, on its left),
            one where it CLOSED (its time and price, on its right), a curved arrow from the one to the other in the
            candle's colour, and its high and low.
     PRESS  the candle opens a card: its times and prices, how far it moved, how much of it was body and how much
            wick, and from the smaller candles inside it (1 minute up, as the broker gives them):
              THE PATH       the way the price went inside it, and when its high and its low came;
              WHERE IT STAYED time spent at each price: the price it held longest, and where it passed fastest;
              IN 3D          the candle as a tower you can turn, ringed by its time: a thick bright ring where it stayed
                             long, a thin one where it hardly stopped.
   The smaller candles are read the way the Replay reads candles (Autopsy.candles, GET only). Time at a price is shared
   evenly over each small candle's own range: an estimate, said so on the card. This file draws; it changes nothing. */
'use strict';
const CandleXray = window.CandleXray = {
  KEY: 'astra_candle_xray', on: false, hov: null, pin: null,
  $: id => document.getElementById(id),
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  face(){ return document.documentElement.dataset.face === 'tm'; },
  px(v){ return typeof fmtPrice === 'function' ? fmtPrice(v) : String(+(+v).toPrecision(7)); },
  ICON: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v4M12 18v4"/><rect x="8" y="6" width="8" height="12" rx="1.5"/><path d="M4 9h2M18 15h2"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/></svg>',
  init(){ if (this._on) return true; const bar = this.$('tmMarkBar'), wrap = this.$('mainWrap'); if (!bar || !wrap || typeof Chart === 'undefined' || typeof ChartPlus === 'undefined') return false; this._on = true;
    try { this.on = localStorage.getItem(this.KEY) === '1'; } catch(e){}
    const b = document.createElement('button'); b.type = 'button'; b.id = 'tmXrayBtn'; b.innerHTML = this.ICON + '<span>X-ray</span>'; b.title = 'Candle X-ray: point at a candle to see where it opened and closed; press it to look inside (its path, where it stayed, in 3D)'; bar.appendChild(b);
    b.addEventListener('click', e => { e.stopPropagation(); this.toggle(); }); try { if (typeof ToolDock !== 'undefined' && ToolDock.apply) ToolDock.apply(); } catch(e){}
    const cv = document.createElement('canvas'); cv.id = 'cxCv'; cv.setAttribute('aria-hidden', 'true'); wrap.appendChild(cv); this.cv = cv;
    /* the chart: hover and press */
    wrap.addEventListener('pointermove', e => { if (!this.live()) return; const k = this.chartHit(e); if (k !== this.hov){ this.hov = k; this.paint(); } }, { passive: true });
    wrap.addEventListener('pointerleave', () => { if (this.hov != null){ this.hov = null; this.paint(); } });
    let down = null; wrap.addEventListener('pointerdown', e => { down = this.live() && e.button === 0 ? { x: e.clientX, y: e.clientY } : null; }, true);
    wrap.addEventListener('pointerup', e => { const d = down; down = null; if (!d || !this.live() || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return; if (this.busyChart(e)) return; const k = this.chartHit(e); if (k != null) this.openChart(k, e); else if (this.cardEl && !this.cardEl.hidden) this.close(); }, true);
    try { Chart.main.timeScale().subscribeVisibleLogicalRangeChange(() => this.paint()); } catch(e){}
    if (typeof Draw !== 'undefined' && !Draw._cxWrap){ Draw._cxWrap = true; const o = Draw.redraw.bind(Draw); Draw.redraw = (...a) => { const r = o(...a); this.paint(); return r; }; }
    addEventListener('resize', () => this.paint()); document.addEventListener('keydown', e => { if (e.key === 'Escape' && this.cardEl && !this.cardEl.hidden) this.close(); });
    this.replay(); this.inspectHook(); this.miniHook(); this.journeyHook(); this.j3Hook(); setInterval(() => { this.inspectHook(); this.miniHook(); this.journeyHook(); this.j3Hook(); }, 2000); this.sync(); return true; },
  live(){ return this.on && this.face() && document.documentElement.dataset.tmroom === 'chart'; },
  /* the candle under the pointer only when the pointer is ON it: within its body's width and between its high and its low
     (a few pixels of slack so a thin candle can still be pressed); anywhere else on the chart, lines included, is nothing */
  onCandle(x, y, cx, cw, yH, yL){ if (!isFinite(cx + yH + yL)) return false; const half = Math.max(3, cw * 0.42), top = Math.min(yH, yL) - 3, bot = Math.max(yH, yL) + 3; return Math.abs(x - cx) <= half && y >= top && y <= bot; },
  chartHit(e){ const g = typeof ChartPlus !== 'undefined' ? ChartPlus.g() : null, wrap = this.$('mainWrap'); if (!g || !wrap) return null; const r = wrap.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; if (x < 0 || x > g.w || y < 0 || y > g.h) return null;
    const R = Chart.raw || [], i = g.I(x); if (!(i >= 0 && i < R.length)) return null; const b = R[i], cw = Math.abs(g.X(i + 1) - g.X(i)) || 6; return this.onCandle(x, y, g.X(i), cw, g.Y(b.high), g.Y(b.low)) ? i : null; },
  replayHit(e){ if (typeof Replay === 'undefined' || !Replay.V || !Replay.g2) return null; const i = Replay.hov; if (i == null) return null; const P = Replay.V.P, g = Replay.g2, cv = e.target, r = cv.getBoundingClientRect(); if (!(P.h[i] > 0)) return null;
    return this.onCandle(e.clientX - r.left, e.clientY - r.top, g.X(i), g.cw, g.Y(P.h[i]), g.Y(P.l[i])) ? i : null; },
  /* a press that belongs to something else: a drawing tool, the pen, a position line or a panel */
  busyChart(e){ if (typeof Draw !== 'undefined' && Draw.tool) return true; if (ChartPlus.mode) return true; if (e.target.closest && e.target.closest('#posPanel, #posConfirm, #tpPad, #cxCard, .bcnLayer .bcnCore, button, input, select, a')) return true;
    try { const cv = this.$('drawLayer'), r = cv.getBoundingClientRect(); if (typeof PosLines !== 'undefined' && PosLines.hit(e.clientX - r.left, e.clientY - r.top)) return true; } catch(x){} return false; },
  toggle(){ this.on = !this.on; try { localStorage.setItem(this.KEY, this.on ? '1' : '0'); } catch(e){} if (!this.on){ this.hov = null; this.close(); } this.sync(); if (typeof toast === 'function') toast(this.on ? 'Candle X-ray on: point at a candle to see where it opened and closed; press it to look inside.' : 'Candle X-ray off.', 'info'); },
  sync(){ const b = this.$('tmXrayBtn'); if (b){ b.classList.toggle('on', this.on); b.setAttribute('aria-pressed', String(this.on)); } const r = this.$('rpXrayBtn'); if (r){ r.classList.toggle('on', this.on); r.setAttribute('aria-pressed', String(this.on)); } if (this.cv) this.cv.hidden = !this.on; this.paint(); try { if (typeof Replay !== 'undefined' && Replay.V) Replay.draw(); } catch(e){} try { this.inButton(); this.inPaint(); } catch(e){} try { this.miniPaintAll(); } catch(e){} try { this.jButton(); this.jPaint(); } catch(e){} },
  /* a chart candle's real start: broker candles are stamped in the broker's clock (two or three hours ahead of UTC); the Replay's own conversion takes that off */
  realOf(sym, raw, tf){ if (tf != null && this.tfSec(tf) >= 86400) return raw; let sh = 0; try { if (typeof Autopsy !== 'undefined') sh = Autopsy.shift(sym, raw) || 0; } catch(e){} return raw - sh; },
  tfSec(tf){ return typeof tfSeconds === 'function' ? tfSeconds(tf) : 3600; },
  /* ---------- the light on the candle ---------- */
  paint(){ const cv = this.cv; if (!cv) return; const g = this.live() ? ChartPlus.g() : null, dpr = window.devicePixelRatio || 1, W = g ? g.w : 0, H = g ? g.h : 0;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)){ cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H); if (!g) return; const R = Chart.raw || [], tf = this.tfSec(STORE.tf);
    const draw = (i, pinned) => { const b = R[i]; if (!b) return; const x = g.X(i), cw = Math.max(3, Math.abs(g.X(i + 1) - x) || 6); this.light(c, { x, cw, Y: g.Y, b, when: typeof candleWhen === 'function' ? candleWhen(this.realOf(STORE.symbol, b.rawTime != null ? b.rawTime : b.time, STORE.tf), tf) : null, W, H, pinned }); };
    if (this.pin && this.pin.where === 'chart' && this.pin.sym === STORE.symbol && this.pin.tf === STORE.tf){ const i = R.findIndex(b => b.rawTime === this.pin.raw); if (i >= 0) draw(i, true); }
    if (this.hov != null && !(this.pin && this.pin.where === 'chart' && R[this.hov] && R[this.hov].rawTime === this.pin.raw)) draw(this.hov, false); },
  /* where it opened (left), where it closed (right), the arrow between, its high and low */
  light(c, o){ const { x, cw, Y, b, when, W, pinned } = o, up = b.close >= b.open, col = up ? '#3DDC97' : '#FF6B7A', yo = Y(b.open), yc = Y(b.close), yh = Y(b.high), yl = Y(b.low); if (![yo, yc, yh, yl].every(isFinite)) return;
    const half = cw / 2, x0 = x - half - 5, x1 = x + half + 5, sp = when && when.span ? when.span.split(' – ') : null, t0 = sp ? sp[0] : '', t1 = sp && sp[1] ? sp[1] : '';
    c.save(); c.globalAlpha = pinned ? 1 : 0.92;
    const gr = c.createLinearGradient(0, yh - 14, 0, yl + 14); gr.addColorStop(0, 'rgba(79,216,247,0)'); gr.addColorStop(0.5, pinned ? 'rgba(79,216,247,.16)' : 'rgba(79,216,247,.10)'); gr.addColorStop(1, 'rgba(79,216,247,0)'); c.fillStyle = gr; c.fillRect(x - half - 3, yh - 14, cw + 6, yl - yh + 28);
    c.strokeStyle = 'rgba(230,238,255,.45)'; c.lineWidth = 1; c.setLineDash([2, 3]); for (const [yy, lab] of [[yh, 'H ' + this.px(b.high)], [yl, 'L ' + this.px(b.low)]]){ c.beginPath(); c.moveTo(x - half - 10, Math.round(yy) + 0.5); c.lineTo(x + half + 10, Math.round(yy) + 0.5); c.stroke(); } c.setLineDash([]);
    /* the arrow from the open to the close */
    c.strokeStyle = col; c.lineWidth = 2; c.shadowColor = col; c.shadowBlur = 10; c.beginPath(); const mx = x, my = Math.min(yo, yc) - Math.max(14, Math.abs(yc - yo) * 0.35); c.moveTo(x0, yo); c.quadraticCurveTo(mx, my, x1, yc); c.stroke(); c.shadowBlur = 0;
    const ang = Math.atan2(yc - my, x1 - mx); c.fillStyle = col; c.beginPath(); c.moveTo(x1, yc); c.lineTo(x1 - 8 * Math.cos(ang - 0.45), yc - 8 * Math.sin(ang - 0.45)); c.lineTo(x1 - 8 * Math.cos(ang + 0.45), yc - 8 * Math.sin(ang + 0.45)); c.closePath(); c.fill();
    const dot = (xx, yy, fill) => { c.fillStyle = '#060A12'; c.beginPath(); c.arc(xx, yy, 6, 0, 6.3); c.fill(); c.fillStyle = fill; c.shadowColor = fill; c.shadowBlur = 12; c.beginPath(); c.arc(xx, yy, 4, 0, 6.3); c.fill(); c.shadowBlur = 0; };
    dot(x0, yo, '#E6EEFF'); dot(x1, yc, col);
    const pill = (tx, ty, lines, right, fg) => { c.font = '700 10px Inter, sans-serif'; const w = Math.max(...lines.map(l => c.measureText(l).width)) + 14, hh = 14 * lines.length + 6, lx = right ? tx + 9 : tx - 9 - w, X = Math.max(2, Math.min(W - w - 2, lx)), Yy = ty - hh / 2;
      c.fillStyle = 'rgba(6,10,18,.92)'; c.strokeStyle = fg; c.lineWidth = 1; c.beginPath(); c.roundRect(X, Yy, w, hh, 7); c.fill(); c.stroke(); lines.forEach((l, k) => { c.fillStyle = k ? '#E6EEFF' : fg; c.font = (k ? '600 10px JetBrains Mono, monospace' : '800 9.5px Inter, sans-serif'); c.fillText(l, X + 7, Yy + 14 + k * 14); }); };
    pill(x0, yo, ['OPENED' + (t0 ? ' ' + t0 : ''), this.px(b.open)], false, '#9FB0CE'); pill(x1, yc, ['CLOSED' + (t1 ? ' ' + t1 : ''), this.px(b.close)], true, col);
    if (pinned){ c.strokeStyle = '#FFD778'; c.lineWidth = 1.5; c.setLineDash([4, 3]); c.strokeRect(x - half - 4, yh - 6, cw + 8, yl - yh + 12); c.setLineDash([]); }
    c.restore(); },

  /* ---------- the Replay: its button, its light, its press ---------- */
  replay(){ if (typeof Replay === 'undefined' || Replay._cxWrap) return; Replay._cxWrap = true;
    const ps = Replay.paintStage.bind(Replay); Replay.paintStage = (...a) => { const r = ps(...a); try { this.rpButton(); } catch(e){} return r; };
    const dr = Replay.draw.bind(Replay); Replay.draw = (...a) => { const r = dr(...a); try { this.rpPaint(); } catch(e){} return r; };
    let down = null; document.addEventListener('pointerdown', e => { down = this.on && e.button === 0 && e.target.id === 'rpCv' ? { x: e.clientX, y: e.clientY } : null; }, true);
    document.addEventListener('pointerup', e => { const d = down; down = null; if (!d || !this.on || e.target.id !== 'rpCv' || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4 || e.altKey) return; const tl = Replay.tool; if (tl && tl !== 'pan') return; const k = this.replayHit(e); if (k != null) this.openReplay(k, e); else if (this.cardEl && !this.cardEl.hidden) this.close(); }, true);
    /* where the pointer is over the Replay's chart, so its light shows only on a candle (read before the Replay draws) */
    document.addEventListener('mousemove', e => { if (e.target && e.target.id === 'rpCv'){ const r = e.target.getBoundingClientRect(); this._rp = { x: e.clientX - r.left, y: e.clientY - r.top }; } else this._rp = null; }, true); },
  rpButton(){ const grp = document.querySelector('#rpStage .rpTbG.draw'); if (!grp || this.$('rpXrayBtn')) { this.sync(); return; } const b = document.createElement('button'); b.type = 'button'; b.id = 'rpXrayBtn'; b.className = 'rpTbIco'; b.innerHTML = this.ICON; b.title = 'Candle X-ray: point at a candle to see where it opened and closed; press it to look inside'; b.setAttribute('aria-label', 'Candle X-ray');
    grp.appendChild(b); b.addEventListener('click', e => { e.stopPropagation(); this.toggle(); }); this.sync(); },
  rpPaint(){ const host = this.$('rpCv'); if (!host) return; const box = host.parentElement; let cv = this.$('cxRp'); if (!cv){ cv = document.createElement('canvas'); cv.id = 'cxRp'; cv.className = 'cxRp'; cv.setAttribute('aria-hidden', 'true'); box.appendChild(cv); }
    const dpr = window.devicePixelRatio || 1, W = host.clientWidth, H = host.clientHeight; if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)){ cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H); if (!this.on || !Replay.V || Replay.d3) return; const g = Replay.dg && Replay.dg(); if (!g) return; const P = Replay.V.P, t = Replay.t, tf = this.tfSec(t.tf);
    const draw = (i, pinned) => { if (i == null || i < 0 || i >= P.n) return; const b = { open: P.o[i], high: P.h[i], low: P.l[i], close: P.c[i] }, x = g.X(i), cw = Math.max(3, Math.abs(g.X(i + 1) - x) || 6), real = this.realOf(t.sym, P.t[i], t.tf); this.light(c, { x, cw, Y: g.Y, b, when: typeof candleWhen === 'function' ? candleWhen(real, tf) : null, W, H, pinned }); };
    if (this.pin && this.pin.where === 'replay' && this.pin.sym === t.sym && this.pin.tf === t.tf){ const i = P.t.indexOf(this.pin.raw); if (i >= 0) draw(i, true); } if (Replay.hov != null && this.rpOn(Replay.hov)) draw(Replay.hov, false); },
  rpOn(i){ const p = this._rp, g = Replay.g2, P = Replay.V && Replay.V.P; if (!p || !g || !P || !(P.h[i] > 0)) return false; return this.onCandle(p.x, p.y, g.X(i), g.cw, g.Y(P.h[i]), g.Y(P.l[i])); },

  /* ---------- Inspect: its button, its light, its press (the Move tool only, so the other tools keep their clicks) ---------- */
  inspectHook(){ if (typeof Inspect === 'undefined' || Inspect._cxWrap || !Inspect.draw || !Inspect.paintStage) return; Inspect._cxWrap = true;
    const ps = Inspect.paintStage.bind(Inspect); Inspect.paintStage = (...a) => { const r = ps(...a); try { this.inButton(); } catch(e){} return r; };
    const dr = Inspect.draw.bind(Inspect); Inspect.draw = (...a) => { const r = dr(...a); try { this.inPaint(); } catch(e){} return r; };
    let down = null; document.addEventListener('pointerdown', e => { down = this.on && e.button === 0 && e.target.id === 'inCv' ? { x: e.clientX, y: e.clientY } : null; }, true);
    document.addEventListener('pointerup', e => { const d = down; down = null; if (!d || !this.on || e.target.id !== 'inCv' || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4 || e.altKey) return; if (Inspect.tool && Inspect.tool !== 'pan') return;
      const k = this.inHit(e); if (k != null) this.openInspect(k, e); else if (this.cardEl && !this.cardEl.hidden) this.close(); }, true);
    document.addEventListener('mousemove', e => { if (e.target && e.target.id === 'inCv'){ const r = e.target.getBoundingClientRect(); this._in = { x: e.clientX - r.left, y: e.clientY - r.top }; } else this._in = null; }, true);
    this.inButton(); },
  inButton(){ const host = typeof Inspect !== 'undefined' && Inspect.host, grp = host && host.querySelector('.inTools .inSeg'); if (!grp) return; let b = this.$('inXrayBtn');
    if (!b || !grp.contains(b)){ if (b) b.remove(); b = document.createElement('button'); b.type = 'button'; b.id = 'inXrayBtn'; b.className = 'inTool'; b.innerHTML = this.ICON; b.title = 'Candle X-ray: point at a candle to see where it opened and closed; press it (with Move) to look inside'; b.setAttribute('aria-label', 'Candle X-ray'); grp.appendChild(b);
      b.addEventListener('click', e => { e.stopPropagation(); this.toggle(); }); }
    b.classList.toggle('on', this.on); b.setAttribute('aria-pressed', String(this.on)); },
  inOn(i){ const p = this._in, g = Inspect.g, B = Inspect.bars || []; if (!p || !g || !B[i]) return false; return this.onCandle(p.x, p.y, g.X(i), g.cw, g.Y(B[i].h), g.Y(B[i].l)); },
  inHit(e){ if (typeof Inspect === 'undefined' || !Inspect.g) return null; const i = Inspect.hov, B = Inspect.bars || []; if (i == null || !B[i]) return null; const g = Inspect.g, r = e.target.getBoundingClientRect();
    return this.onCandle(e.clientX - r.left, e.clientY - r.top, g.X(i), g.cw, g.Y(B[i].h), g.Y(B[i].l)) ? i : null; },
  inPaint(){ const host = this.$('inCv'); if (!host || typeof Inspect === 'undefined') return; let cv = this.$('cxIn'); if (!cv || cv.parentElement !== host.parentElement){ if (cv) cv.remove(); cv = document.createElement('canvas'); cv.id = 'cxIn'; cv.className = 'cxRp'; cv.setAttribute('aria-hidden', 'true'); host.parentElement.appendChild(cv); }
    cv.style.left = host.offsetLeft + 'px'; cv.style.top = host.offsetTop + 'px';
    const dpr = window.devicePixelRatio || 1, W = host.clientWidth, H = host.clientHeight; if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)){ cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H); const g = Inspect.g, B = Inspect.bars || []; if (!this.on || !g || !B.length) return; const tf = this.tfSec(Inspect.tf);
    const draw = (i, pinned) => { const k = B[i]; if (!k) return; const x = g.X(i); this.light(c, { x, cw: Math.max(3, g.cw), Y: g.Y, b: { open: k.o, high: k.h, low: k.l, close: k.c }, when: typeof candleWhen === 'function' ? candleWhen(this.realOf(Inspect.sym, k.t, Inspect.tf), tf) : null, W, H: g.mainH || H, pinned }); };
    let pi = -1; if (this.pin && this.pin.where === 'inspect' && this.pin.sym === Inspect.sym && this.pin.tf === Inspect.tf){ pi = B.findIndex(k => k.t === this.pin.raw); if (pi >= 0) draw(pi, true); }
    if (Inspect.hov != null && Inspect.hov !== pi && this.inOn(Inspect.hov)) draw(Inspect.hov, false); },
  openInspect(i, e){ const k = (Inspect.bars || [])[i]; if (!k) return; this.open({ where: 'inspect', sym: Inspect.sym, tf: Inspect.tf, raw: k.t, real: this.realOf(Inspect.sym, k.t, Inspect.tf), o: k.o, h: k.h, l: k.l, c: k.c }, e); },

  /* ---------- the small charts of the multi-chart layout: the same light and press, each on its own instrument ---------- */
  miniHook(){ if (typeof Multi === 'undefined' || !Multi.cells) return; for (const cell of Multi.cells) this.miniCell(cell); },
  miniGeo(cell){ const box = cell && cell.el && cell.el.querySelector('.miniChart'); if (!box || !cell.chart || !cell.price) return null; const ts = cell.chart.timeScale(), S = cell.price; let psw = 0, tsh = 0; try { psw = cell.chart.priceScale('right').width() || 0; } catch(e){} try { tsh = ts.height() || 0; } catch(e){}
    return { box, W: Math.max(0, box.clientWidth - psw), H: Math.max(0, box.clientHeight - tsh), X: i => { const v = ts.logicalToCoordinate(i); return v == null ? NaN : v; }, Y: p => { const v = S.priceToCoordinate(p); return v == null ? NaN : v; }, I: x => { const v = ts.coordinateToLogical(x); return v == null ? null : Math.round(v); } }; },
  miniHit(cell, e){ const g = this.miniGeo(cell); if (!g) return null; const r = g.box.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; if (x < 0 || x > g.W || y < 0 || y > g.H) return null;
    const D = cell.data || [], i = g.I(x); if (i == null || i < 0 || i >= D.length) return null; const cw = Math.abs(g.X(i + 1) - g.X(i)) || 6; return this.onCandle(x, y, g.X(i), cw, g.Y(D[i].high), g.Y(D[i].low)) ? i : null; },
  miniCell(cell){ if (!cell || cell._cx) return; const box = cell.el && cell.el.querySelector('.miniChart'); if (!box) return; cell._cx = true;
    box.addEventListener('pointermove', e => { if (!this.on) return; const k = this.miniHit(cell, e); if (k !== cell._cxHov){ cell._cxHov = k; this.miniPaint(cell); } }, { passive: true });
    box.addEventListener('pointerleave', () => { if (cell._cxHov != null){ cell._cxHov = null; this.miniPaint(cell); } });
    let down = null; box.addEventListener('pointerdown', e => { down = this.on && e.button === 0 ? { x: e.clientX, y: e.clientY } : null; }, true);
    box.addEventListener('pointerup', e => { const d = down; down = null; if (!d || !this.on || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return; if (e.target.closest && e.target.closest('button, input, select, a')) return;
      const k = this.miniHit(cell, e); if (k != null) this.openMini(cell, k, e); else if (this.cardEl && !this.cardEl.hidden) this.close(); }, true);
    try { cell.chart.timeScale().subscribeVisibleLogicalRangeChange(() => { if (this.on || cell._cxCv) this.miniPaint(cell); }); } catch(e){} },
  miniPaint(cell){ const g = this.miniGeo(cell); if (!g) return; let cv = cell._cxCv; if (!cv || !cv.isConnected){ if (!this.on) return; cv = cell._cxCv = document.createElement('canvas'); cv.className = 'cxMini'; cv.setAttribute('aria-hidden', 'true'); cv.style.cssText = 'position:absolute;left:0;top:0;z-index:3;pointer-events:none'; g.box.appendChild(cv); }
    const dpr = window.devicePixelRatio || 1; if (cv.width !== Math.round(g.W * dpr) || cv.height !== Math.round(g.H * dpr)){ cv.width = Math.round(g.W * dpr); cv.height = Math.round(g.H * dpr); cv.style.width = g.W + 'px'; cv.style.height = g.H + 'px'; }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, g.W, g.H); if (!this.on) return; const D = cell.data || [], tf = this.tfSec(cell.tf);
    const draw = (i, pinned) => { const b = D[i]; if (!b) return; const x = g.X(i), cw = Math.max(3, Math.abs(g.X(i + 1) - x) || 6); this.light(c, { x, cw, Y: g.Y, b, when: typeof candleWhen === 'function' ? candleWhen(this.realOf(cell.sym, b.rawTime != null ? b.rawTime : b.time - TZ_OFF, cell.tf), tf) : null, W: g.W, H: g.H, pinned }); };
    let pi = -1; if (this.pin && this.pin.where === 'mini' && this.pin.sym === cell.sym && this.pin.tf === cell.tf){ pi = D.findIndex(b => b.rawTime === this.pin.raw); if (pi >= 0) draw(pi, true); }
    if (cell._cxHov != null && cell._cxHov !== pi) draw(cell._cxHov, false); },
  miniPaintAll(){ if (typeof Multi === 'undefined' || !Multi.cells) return; for (const cell of Multi.cells){ this.miniCell(cell); this.miniPaint(cell); } },
  openMini(cell, i, e){ const b = (cell.data || [])[i]; if (!b) return; const raw = b.rawTime != null ? b.rawTime : b.time - TZ_OFF; this.open({ where: 'mini', sym: cell.sym, tf: cell.tf, raw, real: this.realOf(cell.sym, raw, cell.tf), o: b.open, h: b.high, l: b.low, c: b.close }, e); },

  /* ---------- the Deep Dive / Live Dive journey, inside one trade (2D): the same light and press ---------- */
  journeyHook(){ if (typeof DeepPlus === 'undefined' || DeepPlus._cxWrap || !DeepPlus.draw2in) return; DeepPlus._cxWrap = true;
    const dr = DeepPlus.draw2in.bind(DeepPlus); DeepPlus.draw2in = (...a) => { const r = dr(...a); try { this.jButton(); this.jPaint(); } catch(e){} return r; };
    document.addEventListener('mousemove', e => { if (e.target && e.target.id === 'tmiJ2'){ const r = e.target.getBoundingClientRect(); this._jp = { x: e.clientX - r.left, y: e.clientY - r.top }; if (this.on) this.jPaint(); } else if (this._jp){ this._jp = null; if (this.on) this.jPaint(); } }, true);
    let down = null; document.addEventListener('pointerdown', e => { down = this.on && e.button === 0 && e.target.id === 'tmiJ2' ? { x: e.clientX, y: e.clientY } : null; }, true);
    document.addEventListener('pointerup', e => { const d = down; down = null; if (!d || !this.on || e.target.id !== 'tmiJ2' || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return;
      const k = this.jHit(e.clientX, e.clientY, e.target); if (k != null) this.openJourney(k, e); else if (this.cardEl && !this.cardEl.hidden) this.close(); }, true);
    document.addEventListener('click', e => { if (e.target.closest && e.target.closest('#tmiJXray')){ e.stopPropagation(); e.preventDefault(); this.toggle(); } }, true); },
  jButton(){ const box = this.$('tmiJBox'), sec = box && box.parentElement, bar = sec && sec.querySelector('.tmiJBar .tmiSegs'); if (!bar) return; let b = this.$('tmiJXray');
    if (!b || !bar.contains(b)){ if (b) b.remove(); b = document.createElement('button'); b.type = 'button'; b.id = 'tmiJXray'; b.className = 'tmiChip cxChip'; b.innerHTML = this.ICON + '<span>X-ray</span>'; b.title = 'Candle X-ray inside one trade: point at a candle to see where it opened and closed; press it to look inside'; bar.appendChild(b); }
    b.classList.toggle('on', this.on); b.setAttribute('aria-pressed', String(this.on)); },
  jIdx(x){ const g = typeof DeepPlus !== 'undefined' ? DeepPlus.geo : null; if (!g || !g.Y || x < 6 || x > g.W) return null; return Math.max(g.va, Math.min(g.vb, g.va + Math.floor((x - 6) / g.cw))); },
  jHit(cx, cy, cv){ const J = DeepPlus.J, g = DeepPlus.geo; if (!J || !J.inside || !g || !g.Y) return null; const r = cv.getBoundingClientRect(), x = cx - r.left, y = cy - r.top, i = this.jIdx(x), p = i != null ? J.pts[i] : null; if (!p) return null;
    return this.onCandle(x, y, g.X(i), g.cw, g.Y(p.h), g.Y(p.l)) ? i : null; },
  jPaint(){ try { this.jSync3(); } catch(e){} const host = this.$('tmiJ2'); let cv = this.$('cxJ'); if (!host){ if (cv) cv.remove(); return; } if (!cv || cv.parentElement !== host.parentElement){ if (cv) cv.remove(); cv = document.createElement('canvas'); cv.id = 'cxJ'; cv.className = 'cxRp'; cv.setAttribute('aria-hidden', 'true'); host.parentElement.appendChild(cv); }
    cv.hidden = host.hidden; if (host.hidden) return; cv.style.left = host.offsetLeft + 'px'; cv.style.top = host.offsetTop + 'px';
    const dpr = window.devicePixelRatio || 1, W = host.clientWidth, H = host.clientHeight; if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)){ cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H); const J = DeepPlus.J, g = DeepPlus.geo; if (!this.on || !J || !J.inside || !g || !g.Y) return; const t = J.t, tf = this.tfSec(t.tf);
    const draw = (i, pinned) => { const p = J.pts[i]; if (!p || i < g.va || i > g.vb) return; this.light(c, { x: g.X(i), cw: Math.max(3, g.cw), Y: g.Y, b: { open: p.o, high: p.h, low: p.l, close: p.c }, when: typeof candleWhen === 'function' ? candleWhen(this.realOf(t.sym, p.t, t.tf), tf) : null, W: g.W, H: g.H ? g.H - 20 : H, pinned }); };
    let pi = -1; if (this.pin && this.pin.where === 'journey' && this.pin.sym === t.sym && this.pin.tf === t.tf){ pi = J.pts.findIndex(p => p.t === this.pin.raw); if (pi >= 0) draw(pi, true); }
    const p = this._jp; if (p){ const i = this.jIdx(p.x), q = i != null ? J.pts[i] : null; if (q && i !== pi && this.onCandle(p.x, p.y, g.X(i), g.cw, g.Y(q.h), g.Y(q.l))) draw(i, false); } },
  /* the 3D journey: the scene in its frame finds the candle; this sends it the switch, the pinned candle and the labels */
  j3(){ const fr = this.$('tmiJ3'); return fr && !fr.hidden && fr.contentWindow ? fr : null; },
  jSync3(force){ const fr = this.j3(); if (!fr || typeof DeepPlus === 'undefined') return; const J = DeepPlus.J, on = !!(this.on && J && J.inside), t = on ? J.t : null;
    const pin = on && this.pin && this.pin.where === 'journey' && this.pin.sym === t.sym && this.pin.tf === t.tf ? J.pts.findIndex(p => p.t === this.pin.raw) : -1, key = on ? t.id + '|' + J.pts.length : '';
    const msg = { fan: 'xr', on, pin }; if (on && (force || key !== this._j3k)){ this._j3k = key; const tfS = this.tfSec(t.tf), px = v => typeof Autopsy !== 'undefined' && Autopsy.px ? Autopsy.px(v) : String(v);
      msg.labels = J.pts.map(p => { const w = typeof candleWhen === 'function' ? candleWhen(this.realOf(t.sym, p.t, t.tf), tfS) : null, sp = w && w.span ? w.span.split(' – ') : null; return { o: (sp ? sp[0] : w ? w.day : '') + ' · ' + px(p.o), c: (sp ? sp[1] || '' : w ? w.day : '') + ' · ' + px(p.c) }; }); }
    if (!on) this._j3k = ''; try { fr.contentWindow.postMessage(msg, location.origin); } catch(e){} },
  j3Hook(){ if (this._j3h || typeof DeepPlus === 'undefined' || !DeepPlus.send3) return; this._j3h = true;
    const s3 = DeepPlus.send3.bind(DeepPlus); DeepPlus.send3 = (...a) => { const r = s3(...a); try { this.jButton(); this.jSync3(true); } catch(e){} return r; };
    addEventListener('message', e => { const fr = this.j3(); if (!fr || e.source !== fr.contentWindow || !e.data || e.data.fan !== 'xrPress' || !this.on) return; const r = fr.getBoundingClientRect(), ev = { clientX: r.left + (+e.data.x || 0), clientY: r.top + (+e.data.y || 0) };
      if (e.data.i >= 0) this.openJourney(e.data.i, ev); else if (this.cardEl && !this.cardEl.hidden) this.close(); }); },
  openJourney(i, e){ const J = DeepPlus.J, p = J && J.pts[i]; if (!p) return; const t = J.t; this.open({ where: 'journey', sym: t.sym, tf: t.tf, raw: p.t, real: this.realOf(t.sym, p.t, t.tf), o: p.o, h: p.h, l: p.l, c: p.c }, e); },

  /* ---------- the card ---------- */
  openChart(i, e){ const b = (Chart.raw || [])[i]; if (!b) return; this.open({ where: 'chart', sym: STORE.symbol, tf: STORE.tf, raw: b.rawTime != null ? b.rawTime : b.time, real: this.realOf(STORE.symbol, b.rawTime != null ? b.rawTime : b.time, STORE.tf), o: b.open, h: b.high, l: b.low, c: b.close }, e); },
  openReplay(i, e){ const V = Replay.V, P = V.P, t = Replay.t; this.open({ where: 'replay', sym: t.sym, tf: t.tf, raw: P.t[i], real: this.realOf(t.sym, P.t[i], t.tf), o: P.o[i], h: P.h[i], l: P.l[i], c: P.c[i] }, e); },
  close(){ if (this.cardEl) this.cardEl.hidden = true; this.pin = null; cancelAnimationFrame(this._raf); this.paint(); try { if (typeof Replay !== 'undefined' && Replay.V) this.rpPaint(); } catch(e){} try { this.inPaint(); } catch(e){} try { this.miniPaintAll(); } catch(e){} try { this.jPaint(); } catch(e){} },
  open(k, e){ this.pin = k; this.paint(); try { this.rpPaint(); } catch(x){} try { this.inPaint(); } catch(x){} try { this.miniPaintAll(); } catch(x){} try { this.jPaint(); } catch(x){} let el = this.cardEl; if (!el){ el = this.cardEl = document.createElement('div'); el.id = 'cxCard'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Candle X-ray'); document.body.appendChild(el);
      el.addEventListener('click', ev => { if (ev.target.closest('[data-cx="close"]')) this.close(); }); }
    const tfS = this.tfSec(k.tf), w = typeof candleWhen === 'function' ? candleWhen(k.real, tfS) : null, E = s => this.esc(s), up = k.c >= k.o, rng = k.h - k.l || 1e-12, body = Math.abs(k.c - k.o), uw = k.h - Math.max(k.o, k.c), lw = Math.min(k.o, k.c) - k.l, pc = v => (v / k.o * 100).toFixed(3) + '%';
    const sp = w && w.span ? w.span.split(' – ') : ['', ''];
    el.hidden = false; el.innerHTML = '<header class="cxHead"><div><small>CANDLE X-RAY</small><b>' + E(String(k.sym).replace(/\.(s|m|std)$/i, '')) + ' · ' + E(k.tf) + '</b><span>' + E(w ? w.day + (w.span ? ' · ' + w.span : '') : '') + '</span></div><button type="button" class="cxX" data-cx="close" aria-label="Close" title="Close (Esc)">✕</button></header>' +
      '<div class="cxOC"><div><small>OPENED' + (sp[0] ? ' ' + E(sp[0]) : '') + '</small><b>' + E(this.px(k.o)) + '</b></div><i class="' + (up ? 'up' : 'dn') + '">' + (up ? '▲' : '▼') + ' ' + (up ? '+' : '−') + pc(Math.abs(k.c - k.o)) + '</i><div><small>CLOSED' + (sp[1] ? ' ' + E(sp[1]) : '') + '</small><b class="' + (up ? 'up' : 'dn') + '">' + E(this.px(k.c)) + '</b></div></div>' +
      '<div class="cxBar" title="From its low to its high: the wicks and the body"><i style="width:' + (lw / rng * 100).toFixed(1) + '%" class="wk"></i><i style="width:' + (body / rng * 100).toFixed(1) + '%" class="bd ' + (up ? 'up' : 'dn') + '"></i><i style="width:' + (uw / rng * 100).toFixed(1) + '%" class="wk"></i></div>' +
      '<p class="cxFacts">range ' + E(this.px(k.h)) + ' – ' + E(this.px(k.l)) + ' (' + pc(rng) + ') · body ' + Math.round(body / rng * 100) + '% · upper wick ' + Math.round(uw / rng * 100) + '% · lower wick ' + Math.round(lw / rng * 100) + '%</p>' +
      '<section><h4>The path inside it</h4><div class="cxCvBox"><canvas id="cxPath"></canvas></div><p class="cxSay" id="cxPathSay">Reading the smaller candles inside it…</p></section>' +
      '<section><h4>Where it stayed <small>share of its time at each price</small></h4><div class="cxCvBox"><canvas id="cxProf"></canvas></div><p class="cxSay" id="cxProfSay"></p></section>' +
      '<section><h4>In 3D <small>wider = more time there · drag to turn and tilt</small></h4><div class="cxCvBox"><canvas id="cx3d"></canvas></div><p class="cxSay" id="cx3dSay"></p></section>' +
      '<p class="cxNote" id="cxNote"></p>';
    this.place(el, e); this.inside(k); },
  place(el, e){ const w = Math.min(400, innerWidth - 16); el.style.width = w + 'px'; const h = Math.min(el.offsetHeight || 640, innerHeight - 16); let x = (e ? e.clientX : innerWidth / 2) + 24, y = (e ? e.clientY : 80) - 120; if (x + w > innerWidth - 8) x = (e ? e.clientX : innerWidth / 2) - w - 24; el.style.left = Math.round(Math.max(8, x)) + 'px'; el.style.top = Math.round(Math.max(8, Math.min(innerHeight - h - 8, y))) + 'px'; },
  /* the smaller candles inside: the finest the broker gives without reading too far back */
  SUBS: [['1m', 60], ['5m', 300], ['15m', 900], ['30m', 1800], ['1h', 3600], ['4h', 14400]],
  async inside(k){ const tok = this._tok = (this._tok || 0) + 1, tfS = this.tfSec(k.tf), A = typeof Autopsy !== 'undefined' ? Autopsy : null; let kind = 'none'; try { kind = A ? A.kind(k.sym) : 'none'; } catch(e){}
    const nowRaw = Math.floor(Date.now() / 1000) + (A ? A.shift(k.sym) : 0), cand = this.SUBS.filter(([, s]) => s < tfS && (kind === 'binance' ? tfS / s <= 1000 : (nowRaw - k.raw) / s <= 40000));   /* the broker gives candles up to now from a start: 40,000 small ones is about four weeks of 1-minute candles */
    const say = (t) => { const p = this.$('cxPathSay'); if (p) p.textContent = t; };
    if (!A || kind === 'none'){ say('This market gives no smaller candles here, so only its open, high, low and close can be shown.'); this.draw({ k, sub: null }); return; }
    if (!cand.length){ say(tfS <= 60 ? 'This is the smallest candle the broker gives: there is nothing smaller to look inside.' : 'This candle is too far back to read its smaller candles quickly.'); this.draw({ k, sub: null }); return; }
    const [stf, ss] = cand[0]; let bars = null; try { bars = await A.candles(k.sym, stf, k.raw - ss, k.raw + tfS + ss); } catch(e){} if (tok !== this._tok) return;
    const tm = b => b.rawTime != null ? b.rawTime : b.time, sub = (bars || []).filter(b => tm(b) >= k.raw && tm(b) < k.raw + tfS).map(b => ({ t: tm(b), o: +b.open, h: +b.high, l: +b.low, c: +b.close }));
    if (sub.length < 2){ say('The smaller candles inside it did not come back just now.'); this.draw({ k, sub: null }); return; }
    this.draw({ k, sub, stf, ss }); },
  /* time at each price: each small candle's time shared evenly over its own range */
  profile(k, sub, ss, B){ const lo = k.l, hi = k.h, step = (hi - lo) / B || 1e-12, bins = new Array(B).fill(0);
    for (const s of sub){ const a = Math.max(0, Math.min(B - 1, Math.floor((s.l - lo) / step))), z = Math.max(0, Math.min(B - 1, Math.floor((s.h - lo) / step))), n = z - a + 1; for (let j = a; j <= z; j++) bins[j] += ss / n; } return { bins, step, lo }; },
  draw(d){ const { k, sub, ss } = d, up = k.c >= k.o, col = up ? '#3DDC97' : '#FF6B7A', E = s => this.esc(s), hm = sec => { const x = Clock.d((sec - (typeof Autopsy !== 'undefined' ? Autopsy.shift(k.sym, sec) : 0)) * 1000); return x.toTimeString().slice(0, 5); };
    /* the path */
    const pc = this.$('cxPath'); if (pc){ const W = pc.clientWidth || 360, H = 120, dpr = window.devicePixelRatio || 1; pc.width = W * dpr; pc.height = H * dpr; const c = pc.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
      const pts = sub ? [k.o].concat(sub.map(s => s.c)) : [k.o, up ? k.l : k.h, up ? k.h : k.l, k.c], n = pts.length, X = i => 8 + i / (n - 1) * (W - 16), Y = p => 10 + (k.h - p) / ((k.h - k.l) || 1) * (H - 26);
      c.strokeStyle = 'rgba(230,238,255,.25)'; c.setLineDash([3, 4]); c.beginPath(); c.moveTo(0, Y(k.o)); c.lineTo(W, Y(k.o)); c.stroke(); c.setLineDash([]);
      if (sub){ sub.forEach((s, i) => { const x = X(i + 1); c.strokeStyle = s.c >= s.o ? 'rgba(61,220,151,.35)' : 'rgba(255,107,122,.35)'; c.beginPath(); c.moveTo(x, Y(s.h)); c.lineTo(x, Y(s.l)); c.stroke(); }); }
      const g = c.createLinearGradient(0, 0, W, 0); g.addColorStop(0, '#9FB0CE'); g.addColorStop(1, col); c.strokeStyle = g; c.lineWidth = 2; c.lineJoin = 'round'; c.shadowColor = col; c.shadowBlur = 6; c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(X(i), Y(p)) : c.moveTo(X(i), Y(p))); c.stroke(); c.shadowBlur = 0;
      c.font = '600 9.5px Inter, sans-serif'; c.fillStyle = '#7C8BA8'; c.textBaseline = 'alphabetic'; c.textAlign = 'left'; c.fillText('opened', 6, H - 3); c.textAlign = 'right'; c.fillText('closed', W - 6, H - 3); c.textAlign = 'left';
      if (sub){ let ih = 0, il = 0; sub.forEach((s, i) => { if (s.h > sub[ih].h) ih = i; if (s.l < sub[il].l) il = i; }); const mark = (i, p, lab, cc) => { const x = X(i + 1), y = Y(p); c.fillStyle = cc; c.beginPath(); c.arc(x, y, 3.5, 0, 6.3); c.fill(); c.font = '700 9.5px Inter, sans-serif'; c.textAlign = x > W - 60 ? 'right' : 'left'; c.fillText(lab, x + (x > W - 60 ? -6 : 6), y + (p === k.h ? -4 : 11)); c.textAlign = 'left'; };
        mark(ih, sub[ih].h, 'high ' + hm(sub[ih].t), '#3DDC97'); mark(il, sub[il].l, 'low ' + hm(sub[il].t), '#FF6B7A');
        const s = this.$('cxPathSay'); if (s) s.textContent = 'From ' + sub.length + ' candles of ' + d.stf + ' inside it: the ' + (ih < il ? 'high came first, at ' + hm(sub[ih].t) + ', then the low at ' + hm(sub[il].t) : 'low came first, at ' + hm(sub[il].t) + ', then the high at ' + hm(sub[ih].t)) + '.'; } }
    /* where it stayed: every bar is the share of the candle's time spent at that price */
    const B = 22, pr = sub ? this.profile(k, sub, ss, B) : null, fc = this.$('cxProf');
    if (pr){ pr.tot = pr.bins.reduce((a, b) => a + b, 0) || 1; pr.mx = Math.max(...pr.bins) || 1; pr.poc = pr.bins.indexOf(pr.mx); pr.pct = j => pr.bins[j] / pr.tot * 100; pr.pc = v => v <= 0 ? '0%' : v < 1 ? '<1%' : Math.round(v) + '%';
      pr.lab = j => this.px(pr.lo + j * pr.step) + ' – ' + this.px(pr.lo + (j + 1) * pr.step); pr.dur = v => v >= 60 ? Math.round(v / 60) + ' min' : Math.round(v) + ' s'; }
    if (fc){ const W = fc.clientWidth || 360, H = 190, dpr = window.devicePixelRatio || 1; fc.width = W * dpr; fc.height = H * dpr; const c = fc.getContext('2d'), bh = (H - 8) / B, L = 70, RW = 40;
      const paintP = hov => { c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H); c.textAlign = 'left';
        if (!pr){ c.fillStyle = '#5D6B88'; c.font = '11.5px Inter, sans-serif'; c.textBaseline = 'alphabetic'; c.fillText('Needs the smaller candles inside it.', 8, 22); return; }
        const Yp = p => H - 4 - (p - pr.lo) / (pr.step * B) * (H - 8); c.font = '9.5px JetBrains Mono, monospace'; c.textBaseline = 'middle';
        for (const [p, lab, cc] of [[k.h, 'H', '#9FB0CE'], [k.o, 'O', '#E6EEFF'], [k.c, 'C', col], [k.l, 'L', '#9FB0CE']]){ const y = Math.max(6, Math.min(H - 6, Yp(p))); c.fillStyle = cc; c.fillText(lab + ' ' + this.px(p), 2, y); c.strokeStyle = cc; c.globalAlpha = .28; c.setLineDash([2, 4]); c.beginPath(); c.moveTo(L - 4, y); c.lineTo(W, y); c.stroke(); c.setLineDash([]); c.globalAlpha = 1; }
        pr.bins.forEach((v, j) => { const y = H - 4 - (j + 1) * bh, w = Math.max(1.5, (W - L - RW) * v / pr.mx), hot = v / pr.mx, poc = j === pr.poc;
          if (j === hov){ c.fillStyle = 'rgba(230,238,255,.08)'; c.fillRect(L - 4, y, W - L + 4, bh); }
          c.fillStyle = poc ? '#FFD778' : 'rgba(' + Math.round(79 + 176 * hot) + ',' + Math.round(216 - 40 * hot) + ',' + Math.round(247 - 180 * hot) + ',' + (0.35 + 0.6 * hot).toFixed(2) + ')'; if (poc){ c.shadowColor = '#FFD778'; c.shadowBlur = 10; } c.beginPath(); c.roundRect(L, y + 1, w, bh - 2, 3); c.fill(); c.shadowBlur = 0;
          if (v > 0){ c.font = (poc || j === hov ? '700 ' : '') + '8.5px JetBrains Mono, monospace'; c.fillStyle = poc ? '#FFD778' : j === hov ? '#E6EEFF' : '#8FA3C8'; c.fillText(pr.pc(pr.pct(j)), L + w + 5, y + bh / 2 + 0.5); } });
        if (hov >= 0){ const t = pr.lab(hov) + '  ·  ' + pr.pc(pr.pct(hov)) + ' of its time  ·  about ' + pr.dur(pr.bins[hov]); c.font = '600 10.5px Inter, sans-serif'; const tw = c.measureText(t).width + 16, x = W - tw - 6, y = hov >= B / 2 ? H - 26 : 6;
          c.fillStyle = 'rgba(11,19,36,.94)'; c.strokeStyle = 'rgba(126,156,224,.35)'; c.beginPath(); c.roundRect(x, y, tw, 20, 7); c.fill(); c.stroke(); c.fillStyle = '#E6EEFF'; c.fillText(t, x + 8, y + 10.5); } };
      paintP(-1); let cur = -1;
      fc.onpointermove = pr ? e => { const r = fc.getBoundingClientRect(), y = (e.clientY - r.top) * (H / (r.height || H)), j = Math.floor((H - 4 - y) / bh), h = j >= 0 && j < B && pr.bins[j] > 0 ? j : -1; if (h !== cur){ cur = h; paintP(h); } } : null;
      fc.onpointerleave = () => { if (cur !== -1){ cur = -1; paintP(-1); } };
      const s = this.$('cxProfSay');
      if (s && pr){ let thin = -1; pr.bins.forEach((v, j) => { if (v > 0 && (thin < 0 || v < pr.bins[thin])) thin = j; }); const lo = Math.min(k.o, k.c), hi = Math.max(k.o, k.c); let body = 0; pr.bins.forEach((v, j) => { const a = pr.lo + j * pr.step, z = a + pr.step, ov = Math.max(0, Math.min(z, hi) - Math.max(a, lo)); body += v * Math.min(1, ov / pr.step); }); const bp = body / pr.tot * 100;
        s.innerHTML = '<b class="hot">Stayed longest</b> at ' + E(pr.lab(pr.poc)) + ': <b class="hot">' + pr.pc(pr.pct(pr.poc)) + '</b> of its time (about ' + pr.dur(pr.mx) + ')' + (thin >= 0 && thin !== pr.poc ? ' · <b class="cold">passed fastest</b> through ' + E(pr.lab(thin)) + ': ' + pr.pc(pr.pct(thin)) + ' (about ' + pr.dur(pr.bins[thin]) + ')' : '') + '.<br>Between its open and its close: <b>' + pr.pc(bp) + '</b> of its time · in the wicks: <b>' + pr.pc(100 - bp) + '</b>. Point at a bar for its numbers.'; } }
    const n = this.$('cxNote'); if (n) n.textContent = sub ? 'Time at each price is an estimate: each smaller candle’s time is shared evenly over its own range, so the percentages are close, not exact. Times are in ' + Clock.name() + '.' : 'Times are in ' + Clock.name() + '.';
    const s3 = this.$('cx3dSay'); if (s3) s3.innerHTML = pr ? 'The candle, carved by its own time: each layer is a price, and the wider it is, the longer the price stayed there. <b class="hot">Gold</b> is the longest stay, the candle’s own colour is between open and close, grey is the wicks. Point at a layer for its numbers.' : 'Its plain shape. The smaller candles inside it are needed to carve it by time.';
    this.spin(k, pr, B); },
  /* ---------- 3D: the candle carved by its own time. Each layer is a price level and its width is the share of
     the candle's time spent there. Drag sideways to turn it, up or down to tilt it; point at a layer to read it. ---------- */
  spin(k, pr, B){ const cv = this.$('cx3d'); if (!cv) return; cancelAnimationFrame(this._raf); const W = cv.clientWidth || 360, H = 236, dpr = window.devicePixelRatio || 1; cv.style.height = H + 'px'; cv.width = W * dpr; cv.height = H * dpr; const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    let th = 0.72, ph = 0.24, drag = null, last = performance.now(), hov = -1, ct = 1, st = 0, cp = 1, sp = 0; const t0 = last, still = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    const up = k.c >= k.o, COL = up ? [61, 220, 151] : [255, 107, 122], GOLD = [255, 215, 120], STEEL = [122, 142, 182], rng = (k.h - k.l) || 1e-12, TALL = 150, Yw = p => ((p - k.l) / rng - 0.5) * TALL, cx = W / 2, cy = H / 2 + 8, f = 560;
    const P3 = (x, y, z) => { const xr = x * ct + z * st, zr = -x * st + z * ct, y2 = y * cp + zr * sp, z2 = -y * sp + zr * cp, s = f / (f + z2); return [cx + xr * s, cy - y2 * s]; };
    const tone = (rgb, m, a) => 'rgba(' + rgb.map(x => Math.max(0, Math.min(255, Math.round(x * m)))).join(',') + ',' + a + ')';
    const poly = (pts, fill, stroke) => { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); c.fillStyle = fill; c.fill(); if (stroke){ c.strokeStyle = stroke; c.lineWidth = 1; c.stroke(); } };
    /* one layer: the sides that face the eye, lit from the upper left, then its top */
    const slab = (hw, y0, y1, rgb, m, a, glow) => { const v = [[-hw, -hw], [hw, -hw], [hw, hw], [-hw, hw]]; if (glow){ c.shadowColor = tone(rgb, 1, 0.85); c.shadowBlur = 16; }
      for (let i = 0; i < 4; i++){ const A = v[i], Z = v[(i + 1) % 4], nx = (A[0] + Z[0]) / 2 / hw, nz = (A[1] + Z[1]) / 2 / hw, nxr = nx * ct + nz * st, nzr = -nx * st + nz * ct; if (nzr >= 0) continue;
        poly([P3(A[0], y0, A[1]), P3(Z[0], y0, Z[1]), P3(Z[0], y1, Z[1]), P3(A[0], y1, A[1])], tone(rgb, m * (0.44 + 0.52 * Math.max(0, -0.5 * nxr - 0.75 * nzr)), a), 'rgba(255,255,255,.07)'); }
      c.shadowBlur = 0; poly(v.map(p => P3(p[0], y1, p[1])), tone(rgb, m * 1.16, a), 'rgba(255,255,255,.22)'); };
    const L = []; if (pr){ const lo = Math.min(k.o, k.c), hi = Math.max(k.o, k.c); let any = false;
      pr.bins.forEach((v, j) => { const mid = pr.lo + (j + 0.5) * pr.step, body = mid >= lo && mid <= hi; any = any || body; L.push({ j, v, y0: Yw(pr.lo + j * pr.step), y1: Yw(pr.lo + (j + 1) * pr.step), hw: v > 0 ? 6 + 30 * v / pr.mx : 3, body }); });
      if (!any) L[Math.max(0, Math.min(B - 1, Math.floor((k.c - pr.lo) / pr.step)))].body = true; }
    const ease = x => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3), yOf = p => P3(0, Yw(p), 0)[1];
    const frame = now => { const dt = Math.min(50, now - last); last = now; if (!drag && hov < 0 && !still) th += dt * 0.00045; ct = Math.cos(th); st = Math.sin(th); cp = Math.cos(ph); sp = Math.sin(ph); c.clearRect(0, 0, W, H);
      /* the floor: a soft light and a faint plate that turns with the candle */
      const fy = -TALL / 2 - 8, G = P3(0, fy, 0), gl = c.createRadialGradient(G[0], G[1], 4, G[0], G[1], 120); gl.addColorStop(0, 'rgba(79,216,247,.16)'); gl.addColorStop(1, 'rgba(79,216,247,0)'); c.fillStyle = gl; c.beginPath(); c.ellipse(G[0], G[1], 120, 120 * sp + 8, 0, 0, 6.3); c.fill();
      c.strokeStyle = 'rgba(79,216,247,.12)'; c.lineWidth = 1; c.beginPath(); for (let i = -3; i <= 3; i++){ const a = P3(i * 22, fy, -66), b = P3(i * 22, fy, 66), d = P3(-66, fy, i * 22), e = P3(66, fy, i * 22); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.moveTo(d[0], d[1]); c.lineTo(e[0], e[1]); } c.stroke();
      if (L.length) for (const s of L){ const g = still ? 1 : ease((now - t0 - s.j * 22) / 520), poc = s.j === pr.poc; slab(3 + (s.hw - 3) * g, s.y0, s.y1, poc ? GOLD : s.body ? COL : STEEL, s.j === hov ? 1.22 : poc ? 1 : 0.7 + 0.3 * (s.v / pr.mx), s.v > 0 ? 0.97 : 0.7, poc && g > 0.9); }
      else { const b0 = Yw(Math.min(k.o, k.c)), b1 = Math.max(b0 + 1.5, Yw(Math.max(k.o, k.c))); slab(3.5, Yw(k.l), b0, STEEL, 1, 0.92); slab(15, b0, b1, COL, 1, 0.95); slab(3.5, b1, Yw(k.h), STEEL, 1, 0.92); }
      /* the four prices, on the right, each led to its height */
      c.font = '700 10px Inter, sans-serif'; c.textBaseline = 'middle'; c.textAlign = 'left'; c.lineWidth = 1;
      const R = [[k.h, 'high', '#9FB0CE'], [k.l, 'low', '#9FB0CE'], [k.o, 'open', '#E6EEFF'], [k.c, 'close', tone(COL, 1, 1)]].map(a => ({ y0: yOf(a[0]), y: yOf(a[0]), t: a[1], cc: a[2] })).sort((a, b) => a.y - b.y);
      for (let i = 1; i < R.length; i++) if (R[i].y - R[i - 1].y < 12) R[i].y = R[i - 1].y + 12; const rx = Math.min(W - 36, cx + 88);
      for (const r of R){ c.strokeStyle = 'rgba(159,176,206,.3)'; c.beginPath(); c.moveTo(rx - 22, r.y0); c.lineTo(rx - 5, r.y); c.stroke(); c.fillStyle = r.cc; c.fillText(r.t, rx, r.y); }
      if (pr){ const y = yOf(pr.lo + (pr.poc + 0.5) * pr.step); c.fillStyle = '#FFD778'; c.fillText('longest stay', 8, y - 6); c.font = '700 12px JetBrains Mono, monospace'; c.fillText(pr.pc(pr.pct(pr.poc)), 8, y + 8); if (cx - 58 > 86){ c.strokeStyle = 'rgba(255,215,120,.4)'; c.beginPath(); c.moveTo(82, y); c.lineTo(cx - 58, y); c.stroke(); } }
      if (hov >= 0 && pr){ const t = pr.lab(hov) + '  ·  ' + pr.pc(pr.pct(hov)) + ' of its time  ·  about ' + pr.dur(pr.bins[hov]); c.font = '600 10.5px Inter, sans-serif'; const tw = c.measureText(t).width + 16, x = Math.max(4, (W - tw) / 2);
        c.fillStyle = 'rgba(11,19,36,.94)'; c.strokeStyle = 'rgba(126,156,224,.35)'; c.beginPath(); c.roundRect(x, 6, tw, 20, 7); c.fill(); c.stroke(); c.fillStyle = '#E6EEFF'; c.fillText(t, x + 8, 16.5); }
      if (this.cardEl && !this.cardEl.hidden && cv.isConnected) this._raf = requestAnimationFrame(frame); };
    const pick = (mx, my) => { let best = -1, bd = 6; for (const s of L){ if (!(s.v > 0)) continue; const d = Math.abs(my - yOf(pr.lo + (s.j + 0.5) * pr.step)); if (d < bd && Math.abs(mx - cx) < s.hw * 1.5 + 16){ bd = d; best = s.j; } } return best; };
    cv.onpointerdown = e => { drag = { x: e.clientX, y: e.clientY, th, ph }; hov = -1; try { cv.setPointerCapture(e.pointerId); } catch(x){} };
    cv.onpointermove = e => { if (drag){ th = drag.th + (e.clientX - drag.x) * 0.012; ph = Math.max(0.06, Math.min(1.05, drag.ph + (e.clientY - drag.y) * 0.008)); return; } const r = cv.getBoundingClientRect(); hov = pr ? pick(e.clientX - r.left, e.clientY - r.top) : -1; };
    cv.onpointerup = cv.onpointercancel = () => { drag = null; }; cv.onpointerleave = () => { if (!drag) hov = -1; };
    this._raf = requestAnimationFrame(frame); },
};
(function start(n){ if (CandleXray.init() || n > 80) return; setTimeout(() => start(n + 1), 300); })(0);
