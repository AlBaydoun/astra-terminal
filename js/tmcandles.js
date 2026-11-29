/* ASTRA · new look — advanced candle designs, 2D and 3D, in the Candles menu.

   Six flat designs (Glass, Neon, Capsules, Aurora, Blueprint, Lanterns) and five with depth (Blocks, Cylinders,
   Crystals, Glass tubes, Embossed). Each one redraws the SAME candles: every open, high, low and close stays at
   its real price, in the colours chosen under "Colours". The chart's own candles turn see-through while a design
   is on, so the price scale, indicators, drawings and position lines stay exactly where they were, on top.

   Purely additive: it adds its entries to CandleStyles.SHAPES and wraps Chart.rebuildPrice, Chart.tickUpdate,
   Face.thumb and Face.candleFill at runtime. It draws; it changes no price and it trades nothing. */
'use strict';
const CandleArt = window.CandleArt = {
  D2: [['d2glass', 'Glass', 'Rounded glass candles with a soft glow and a light edge'],
       ['d2neon', 'Neon', 'Glowing outlines: the body is a lit tube'],
       ['d2capsule', 'Capsules', 'Pill-shaped bodies, with a dot at the high and at the low'],
       ['d2aurora', 'Aurora', 'The body brightens from its open to its close, so the direction reads inside each candle'],
       ['d2blueprint', 'Blueprint', 'A technical drawing: outlines, capped wicks, falling candles hatched'],
       ['d2lantern', 'Lanterns', 'Dark bodies lit from the end where they closed'],
       ['d2time', 'Time-lit', 'Bright where the price stayed longest inside the candle, almost clear where it spent under 1% of its time']],
  D3: [['d3block', 'Blocks 3D', 'Solid blocks with a lit top and a shaded side'],
       ['d3cylinder', 'Cylinders 3D', 'Round pillars with a lit cap, on a thin rod'],
       ['d3crystal', 'Crystals 3D', 'Cut gems: six facets, light from the upper left'],
       ['d3tube', 'Glass tubes 3D', 'A glass tube from the low to the high, filled from the open to the close'],
       ['d3bevel', 'Embossed 3D', 'Raised tiles with a bevelled edge and a shadow'],
       ['d3time', 'Time-lit 3D', 'Solid candles lit by time: the longest stay glows, a level under 1% of the candle’s time is almost clear']],
  CLEAR: 'rgba(0,0,0,0)',
  $: id => document.getElementById(id),
  is(id){ return /^d[23]/.test(id || ''); },
  cur(){ try { const s = CandleStyles.shape(); return this.is(s) && STORE.chartType === 'candles' ? s : ''; } catch(e){ return ''; } },
  register(){ if (typeof CandleStyles === 'undefined' || this._reg) return; this._reg = true; for (const s of this.D2.concat(this.D3)) if (!CandleStyles.SHAPES.some(x => x[0] === s[0])) CandleStyles.SHAPES.push([s[0], s[1], 'candles', s[2]]); },

  init(){ if (this._init) return true; this.register(); const wrap = this.$('mainWrap');
    if (!wrap || typeof Chart === 'undefined' || !Chart.main || typeof CandleStyles === 'undefined' || !CandleStyles._in || typeof ChartPlus === 'undefined') return false; this._init = true; const self = this;
    const cv = document.createElement('canvas'); cv.id = 'caCv'; cv.setAttribute('aria-hidden', 'true'); cv.hidden = true; cv.style.cssText = 'position:absolute;left:0;top:0;z-index:1;pointer-events:none'; wrap.insertBefore(cv, this.$('fanCv') || this.$('drawLayer') || null); this.cv = cv;
    const oR = Chart.rebuildPrice; Chart.rebuildPrice = function(){ const r = oR.apply(this, arguments); try { self.hide(); } catch(e){} self.later(); return r; };
    const oT = Chart.tickUpdate; Chart.tickUpdate = function(){ const r = oT.apply(this, arguments); if (self.cur()) self.later(); return r; };
    if (typeof Draw !== 'undefined' && !Draw._caWrap){ Draw._caWrap = true; const o = Draw.redraw.bind(Draw); Draw.redraw = (...a) => { const r = o(...a); if (self.cur()) self.later(); return r; }; }
    try { Chart.main.timeScale().subscribeVisibleLogicalRangeChange(() => this.later()); } catch(e){}
    document.addEventListener('candlestyle', () => { this.later(); this.cellsLater(); }); addEventListener('resize', () => { this.later(); this.cellsLater(); }); setInterval(() => { if (this.cur()) this.later(); if (this.cur() || this._cellHid) this.cellsLater(); }, 1500);
    new MutationObserver(() => this.later()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-face', 'data-tmroom'] });
    /* the Chart-type list of the Classic look learns them too */
    const sel = this.$('chartType'); if (sel) for (const s of this.D2.concat(this.D3)) if (![...sel.options].some(o => o.value === 'x:' + s[0])){ const o = document.createElement('option'); o.value = 'x:' + s[0]; o.textContent = s[1]; sel.appendChild(o); }
    if (typeof Face !== 'undefined'){
      if (Face.thumb){ const o = Face.thumb; Face.thumb = function(c, sh, UP, DN){ if (!self.is(sh)) return o.apply(this, arguments); try { self.thumb(c, sh, UP, DN); } catch(e){} }; }
      if (Face.candleFill){ const o = Face.candleFill; Face.candleFill = function(p){ const r = o.apply(this, arguments); try { self.group(p); } catch(e){} return r; }; } }
    if (this.cur()){ try { this.hide(); } catch(e){} try { CandleStyles.sync(); } catch(e){} } this.later(); return true; },

  /* the chart's own candles step aside (see-through, not removed: the scale keeps fitting to them) */
  hide(){ const S = Chart.priceSeries; if (!S || !this.cur()) return; const T = this.CLEAR; S.applyOptions({ upColor: T, downColor: T, borderUpColor: T, borderDownColor: T, wickUpColor: T, wickDownColor: T, borderVisible: false }); this._plc = ''; },
  later(){ if (this._raf) return; this._raf = requestAnimationFrame(() => { this._raf = 0; try { this.paint(); } catch(e){ console.warn('candle designs', e); } }); },
  paint(){ const cv = this.cv; if (!cv) return; const id = this.cur(), fan = typeof ChartFan !== 'undefined' && ChartFan.shown && ChartFan.shown(), on = !!id && !fan; if (cv.hidden === on) cv.hidden = !on; if (!on) return;
    const g = ChartPlus.g(), S = Chart.priceSeries; if (!g || !S) return; const dpr = window.devicePixelRatio || 1, W = g.w, H = g.h;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)){ cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H); if (W < 40) return;
    try { if (S.options().upColor !== this.CLEAR) this.hide(); } catch(e){}
    const ts = Chart.main.timeScale(), V = Chart.view(), n = V.length, vr = ts.getVisibleLogicalRange(); if (!vr || n < 1) return;
    const a = Math.max(0, Math.floor(vr.from) - 1), b = Math.min(n - 1, Math.ceil(vr.to) + 1); if (b < a) return;
    const X = i => { const x = ts.logicalToCoordinate(i); return x == null ? NaN : x; }, Y = p => { const y = S.priceToCoordinate(p); return y == null ? NaN : y; };
    const cw = b > a ? Math.max(1, (X(b) - X(a)) / (b - a)) : (ts.options().barSpacing || 6), [UP, DN] = CandleStyles.colors(), w = Math.max(1, cw * (id.charAt(1) === '3' ? 0.6 : 0.7)), glow = b - a <= 240;
    c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
    const isT = this.isTime(id), sym0 = STORE.symbol, tf0 = STORE.tf; if (isT && V[a] && V[b]) this.want(sym0, tf0, V[a].rawTime, V[b].rawTime, () => this.later());
    for (let i = a; i <= b; i++){ const k = V[i], x = X(i); if (!k || !isFinite(x)) continue; const yo = Y(k.open), yh = Y(k.high), yl = Y(k.low), yc = Y(k.close); if (!isFinite(yo + yh + yl + yc)) continue; this.one(c, id, x, w, cw, yo, yh, yl, yc, k.close >= k.open ? UP : DN, glow, isT ? this.prof(sym0, tf0, k.rawTime) : null, Y); }
    c.restore();
    /* the last price keeps its colour on the scale */
    const L = V[n - 1], pc = L.close >= L.open ? UP : DN; if (this._plc !== pc){ this._plc = pc; try { S.applyOptions({ priceLineColor: pc }); } catch(e){} } },

  /* ---------- the small charts of the multi-chart layout: the same designs, each on its own instrument ---------- */
  cellsLater(){ if (this._craf) return; this._craf = requestAnimationFrame(() => { this._craf = 0; try { this.cellsPaint(); } catch(e){ console.warn('candle designs, small charts', e); } }); },
  cellsPaint(){ if (typeof Multi === 'undefined' || !Multi.cells) return; const id = this.cur(); let hid = false; for (const cell of Multi.cells) if (this.cellOne(cell, id)) hid = true; this._cellHid = hid; },
  cellOne(cell, id){ const box = cell && cell.el && cell.el.querySelector('.miniChart'), S = cell && cell.price; if (!box || !S || !cell.chart) return false;
    let cv = cell._caCv; if (!cv || !cv.isConnected){ cv = cell._caCv = document.createElement('canvas'); cv.className = 'caMini'; cv.setAttribute('aria-hidden', 'true'); cv.style.cssText = 'position:absolute;left:0;top:0;z-index:2;pointer-events:none'; box.appendChild(cv);
      try { cell.chart.timeScale().subscribeVisibleLogicalRangeChange(() => this.cellsLater()); } catch(e){} }
    const T = this.CLEAR;
    if (!id){ if (cell._caHid){ cell._caHid = false; try { S.applyOptions({ upColor: CFG.UP, downColor: CFG.DOWN, wickUpColor: CFG.UP, wickDownColor: CFG.DOWN, borderUpColor: CFG.UP, borderDownColor: CFG.DOWN, borderVisible: false }); } catch(e){} } cv.hidden = true; return false; }
    try { if (S.options().upColor !== T){ S.applyOptions({ upColor: T, downColor: T, wickUpColor: T, wickDownColor: T, borderUpColor: T, borderDownColor: T, borderVisible: false }); } } catch(e){} cell._caHid = true; cv.hidden = false;
    let psw = 0, tsh = 0; try { psw = cell.chart.priceScale('right').width() || 0; } catch(e){} try { tsh = cell.chart.timeScale().height() || 0; } catch(e){}
    const W = Math.max(0, box.clientWidth - psw), H = Math.max(0, box.clientHeight - tsh), dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)){ cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H); const V = cell.data || [], n = V.length; if (W < 30 || n < 1) return true;
    const ts = cell.chart.timeScale(), vr = ts.getVisibleLogicalRange(); if (!vr) return true; const a = Math.max(0, Math.floor(vr.from) - 1), b = Math.min(n - 1, Math.ceil(vr.to) + 1); if (b < a) return true;
    const X = i => { const x = ts.logicalToCoordinate(i); return x == null ? NaN : x; }, Y = p => { const y = S.priceToCoordinate(p); return y == null ? NaN : y; };
    const cw = b > a ? Math.max(1, (X(b) - X(a)) / (b - a)) : (ts.options().barSpacing || 6), [UP, DN] = CandleStyles.colors(), w = Math.max(1, cw * (id.charAt(1) === '3' ? 0.6 : 0.7)), isT = this.isTime(id);
    if (isT && V[a] && V[b]) this.want(cell.sym, cell.tf, V[a].rawTime, V[b].rawTime, () => this.cellsLater());
    c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
    for (let i = a; i <= b; i++){ const k = V[i], x = X(i); if (!k || !isFinite(x)) continue; const yo = Y(k.open), yh = Y(k.high), yl = Y(k.low), yc = Y(k.close); if (!isFinite(yo + yh + yl + yc)) continue;
      this.one(c, id, x, w, cw, yo, yh, yl, yc, k.close >= k.open ? UP : DN, b - a <= 160, isT ? this.prof(cell.sym, cell.tf, k.rawTime) : null, Y); }
    c.restore(); return true; },
  rgb(hex){ const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return [124, 139, 168]; const v = parseInt(m[1], 16); return [v >> 16, (v >> 8) & 255, v & 255]; },
  /* a tone of a colour: above 1 it goes towards white, below 1 towards black */
  tone(rgb, m, a){ return 'rgba(' + rgb.map(x => Math.round(m >= 1 ? x + (255 - x) * Math.min(1, m - 1) : x * m)).join(',') + ',' + (a == null ? 1 : a) + ')'; },

  /* one candle of design `id`, in pixels: centre x, body width w, candle pitch cw, and the four prices as y */
  one(c, id, x, w, cw, yo, yh, yl, yc, hex, glow, pr, Y){
    const up = yc <= yo, top = Math.min(yo, yc), bh = Math.max(1.5, Math.abs(yo - yc)), bot = top + bh, C = this.rgb(hex), T = (m, a) => this.tone(C, m, a), l = x - w / 2, r = l + w; c.lineWidth = 1; c.shadowBlur = 0;
    if (this.isTime(id)) return this.lit(c, id === 'd3time', x, w, cw, yo, yh, yl, yc, T, pr, Y, glow);
    if (w < 3.4){ c.fillStyle = T(1, 1); c.fillRect(x - 0.5, yh, 1, Math.max(1, yl - yh)); c.fillRect(l, top, Math.max(1, w), bh); return; }
    const line = (col, lw, y0, y1) => { if (y1 - y0 < 0.5) return; c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y1); c.stroke(); };
    const rr = (X, Y, Wd, Hh, rad) => { Wd = Math.max(0.5, Wd); Hh = Math.max(0.5, Hh); c.beginPath(); c.roundRect(X, Y, Wd, Hh, Math.max(0, Math.min(rad, Wd / 2, Hh / 2))); };
    const poly = (pts, fill) => { c.beginPath(); for (let i = 0; i < pts.length; i += 2) i ? c.lineTo(pts[i], pts[i + 1]) : c.moveTo(pts[i], pts[i + 1]); c.closePath(); c.fillStyle = fill; c.fill(); };
    const rod = (y0, y1, pw) => { if (y1 - y0 < 0.5) return; c.fillStyle = T(0.6, 1); c.fillRect(x - pw / 2, y0, pw, y1 - y0); c.fillStyle = T(1.35, 1); c.fillRect(x - pw / 2, y0, Math.max(0.6, pw * 0.38), y1 - y0); };
    switch (id){
      case 'd2glass': { line(T(1, 0.75), Math.max(1, w * 0.14), yh, yl); if (glow){ c.shadowColor = T(1, 0.55); c.shadowBlur = 9; }
        const g = c.createLinearGradient(0, top, 0, bot); g.addColorStop(0, T(1.35, 0.96)); g.addColorStop(0.5, T(1, 0.93)); g.addColorStop(1, T(0.58, 0.96)); c.fillStyle = g; rr(l, top, w, bh, w * 0.28); c.fill(); c.shadowBlur = 0;
        const s = c.createLinearGradient(l, 0, r, 0); s.addColorStop(0, 'rgba(255,255,255,.42)'); s.addColorStop(0.5, 'rgba(255,255,255,.04)'); s.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = s; rr(l + 1, top + 1, w * 0.5, bh - 2, w * 0.2); c.fill();
        c.strokeStyle = T(1.5, 0.7); c.lineWidth = 1; rr(l + 0.5, top + 0.5, w - 1, bh - 1, w * 0.28); c.stroke(); break; }
      case 'd2neon': { if (glow){ c.shadowColor = T(1, 1); c.shadowBlur = 12; } line(T(1, 0.95), 1.4, yh, top); line(T(1, 0.95), 1.4, bot, yl);
        c.fillStyle = T(1, 0.13); rr(l, top, w, bh, 3); c.fill(); c.strokeStyle = T(1, 1); c.lineWidth = 1.8; rr(l + 0.9, top + 0.9, w - 1.8, bh - 1.8, 3); c.stroke(); c.shadowBlur = 0;
        c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 0.7; rr(l + 0.9, top + 0.9, w - 1.8, bh - 1.8, 3); c.stroke(); break; }
      case 'd2capsule': { line(T(1, 0.55), 1, yh, yl); c.fillStyle = T(1.25, 1); for (const y of [yh, yl]){ c.beginPath(); c.arc(x, y, Math.min(2.2, w * 0.22), 0, 6.3); c.fill(); }
        const g = c.createLinearGradient(l, 0, r, 0); g.addColorStop(0, T(1.28, 1)); g.addColorStop(1, T(0.7, 1)); c.fillStyle = g; rr(l, top, w, bh, w / 2); c.fill(); break; }
      case 'd2aurora': { const pw = Math.max(1.2, w * 0.16);
        if (top - yh > 0.5){ const g = c.createLinearGradient(0, yh, 0, top); g.addColorStop(0, T(1, 0)); g.addColorStop(1, T(1, 0.85)); c.fillStyle = g; c.fillRect(x - pw / 2, yh, pw, top - yh); }
        if (yl - bot > 0.5){ const g = c.createLinearGradient(0, bot, 0, yl); g.addColorStop(0, T(1, 0.85)); g.addColorStop(1, T(1, 0)); c.fillStyle = g; c.fillRect(x - pw / 2, bot, pw, yl - bot); }
        const g = c.createLinearGradient(0, up ? bot : top, 0, up ? top : bot); g.addColorStop(0, T(0.7, 0.32)); g.addColorStop(1, T(1.12, 1)); c.fillStyle = g; rr(l, top, w, bh, 2); c.fill();
        if (glow){ c.shadowColor = T(1, 1); c.shadowBlur = 8; } c.fillStyle = T(1.6, 1); c.fillRect(l, up ? top : bot - 2, w, Math.min(2, bh)); c.shadowBlur = 0; break; }
      case 'd2blueprint': { const col = T(1.12, 0.95), hw = w * 0.3; line(col, 1, yh, top); line(col, 1, bot, yl); c.strokeStyle = col; c.lineWidth = 1; c.beginPath(); c.moveTo(x - hw, yh); c.lineTo(x + hw, yh); c.moveTo(x - hw, yl); c.lineTo(x + hw, yl); c.stroke();
        c.fillStyle = T(1, 0.07); c.fillRect(l, top, w, bh);
        if (!up){ c.save(); c.beginPath(); c.rect(l, top, w, bh); c.clip(); c.strokeStyle = T(1, 0.7); c.beginPath(); for (let k = top - w; k < bot; k += 4){ c.moveTo(l, k + w); c.lineTo(r, k); } c.stroke(); c.restore(); }
        c.strokeStyle = col; c.strokeRect(l + 0.5, top + 0.5, Math.max(0.5, w - 1), Math.max(0.5, bh - 1)); c.fillStyle = T(1.5, 1); c.fillRect(r, yc - 0.5, 3, 1); c.fillRect(l - 3, yo - 0.5, 3, 1); break; }
      case 'd2lantern': { const ye = up ? top : bot; line(T(0.85, 0.7), Math.max(1, w * 0.12), yh, yl);
        if (glow){ const o = c.createRadialGradient(x, ye, 0, x, ye, w * 1.5); o.addColorStop(0, T(1, 0.4)); o.addColorStop(1, T(1, 0)); c.fillStyle = o; c.beginPath(); c.arc(x, ye, w * 1.5, 0, 6.3); c.fill(); }
        c.fillStyle = T(0.3, 0.96); rr(l, top, w, bh, w * 0.22); c.fill();
        const R = Math.max(w * 1.1, Math.min(bh, w * 3.2)), g = c.createRadialGradient(x, ye, 0, x, ye, R); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.22, T(1.25, 0.95)); g.addColorStop(1, T(1, 0));
        c.save(); rr(l, top, w, bh, w * 0.22); c.clip(); c.fillStyle = g; c.fillRect(l, top, w, bh); c.restore(); c.strokeStyle = T(1, 0.85); c.lineWidth = 1; rr(l + 0.5, top + 0.5, w - 1, bh - 1, w * 0.22); c.stroke(); break; }

      case 'd3block': { const d = Math.min(cw * 0.26, 9), pw = Math.max(1.4, w * 0.18); rod(bot, yl, pw);
        const g = c.createLinearGradient(0, top, 0, bot); g.addColorStop(0, T(1.1, 1)); g.addColorStop(1, T(0.84, 1)); c.fillStyle = g; c.fillRect(l, top, w, bh);
        poly([r, top, r + d, top - d, r + d, bot - d, r, bot], T(0.5, 1)); poly([l, top, l + d, top - d, r + d, top - d, r, top], T(1.5, 1));
        c.strokeStyle = 'rgba(255,255,255,.18)'; c.lineWidth = 1; c.beginPath(); c.moveTo(l, top + 0.5); c.lineTo(r, top + 0.5); c.stroke(); rod(yh, top, pw); break; }
      case 'd3cylinder': { const ry = Math.min(w * 0.2, 5), pw = Math.max(1.4, w * 0.16); rod(bot, yl, pw);
        const g = c.createLinearGradient(l, 0, r, 0); g.addColorStop(0, T(0.5, 1)); g.addColorStop(0.28, T(1.4, 1)); g.addColorStop(0.58, T(1, 1)); g.addColorStop(1, T(0.42, 1)); c.fillStyle = g;
        c.beginPath(); c.moveTo(l, top); c.lineTo(l, bot); c.ellipse(x, bot, w / 2, ry, 0, Math.PI, 0, true); c.lineTo(r, top); c.closePath(); c.fill();
        c.fillStyle = T(1.5, 1); c.beginPath(); c.ellipse(x, top, w / 2, ry, 0, 0, 6.3); c.fill(); c.strokeStyle = T(0.7, 0.55); c.lineWidth = 0.8; c.stroke(); rod(yh, top, pw); break; }
      case 'd3crystal': { const tip = Math.min(w * 0.42, bh / 2), a = top + tip, z = bot - tip; if (glow){ c.shadowColor = T(1, 0.7); c.shadowBlur = 7; } line(T(1.25, 0.85), 1.2, yh, yl); c.shadowBlur = 0;
        poly([x, top, l, a, x, a], T(1.55, 1)); poly([x, top, r, a, x, a], T(1.15, 1));
        if (z - a > 0.2){ poly([l, a, x, a, x, z, l, z], T(1, 1)); poly([x, a, r, a, r, z, x, z], T(0.62, 1)); }
        poly([l, z, x, z, x, bot], T(0.8, 1)); poly([x, z, r, z, x, bot], T(0.42, 1));
        c.strokeStyle = 'rgba(255,255,255,.38)'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(x, top); c.lineTo(x, bot); c.moveTo(l, a); c.lineTo(r, a); c.stroke();
        c.strokeStyle = T(1.6, 0.6); c.beginPath(); c.moveTo(x, top); c.lineTo(r, a); c.lineTo(r, z); c.lineTo(x, bot); c.lineTo(l, z); c.lineTo(l, a); c.closePath(); c.stroke(); break; }
      case 'd3tube': { const tw = w * 0.94, tl = x - tw / 2, th = Math.max(2, yl - yh), rad = tw / 2, ye = up ? top : bot;
        c.fillStyle = 'rgba(200,220,255,.05)'; rr(tl, yh, tw, th, rad); c.fill();
        c.save(); rr(tl + 1, yh + 1, tw - 2, th - 2, rad); c.clip(); const g = c.createLinearGradient(tl, 0, tl + tw, 0); g.addColorStop(0, T(0.52, 1)); g.addColorStop(0.3, T(1.35, 1)); g.addColorStop(0.6, T(1, 1)); g.addColorStop(1, T(0.48, 1)); c.fillStyle = g; c.fillRect(tl, top, tw, bh);
        c.fillStyle = T(1.6, 0.95); c.beginPath(); c.ellipse(x, ye, Math.max(0.5, tw / 2 - 1), Math.min(2.2, tw * 0.16), 0, 0, 6.3); c.fill(); c.restore();
        c.strokeStyle = 'rgba(200,220,255,.32)'; c.lineWidth = 1; rr(tl + 0.5, yh + 0.5, tw - 1, th - 1, rad); c.stroke();
        if (th > rad * 1.6){ c.fillStyle = 'rgba(255,255,255,.2)'; rr(tl + tw * 0.18, yh + rad * 0.6, Math.max(1, tw * 0.12), th - rad * 1.2, 2); c.fill(); } break; }
      case 'd3bevel': { const e = Math.max(1, Math.min(3, w * 0.2)), pw = Math.max(2, w * 0.22), wh = Math.max(0, yl - yh);
        c.fillStyle = T(0.75, 1); c.fillRect(x - pw / 2, yh, pw, wh); c.fillStyle = T(1.4, 1); c.fillRect(x - pw / 2, yh, 1, wh); c.fillStyle = T(0.4, 1); c.fillRect(x + pw / 2 - 1, yh, 1, wh);
        c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(l + 2, top + 3, w, bh); c.fillStyle = T(1, 1); c.fillRect(l, top, w, bh);
        if (bh > e * 2 + 1){ poly([l, top, r, top, r - e, top + e, l + e, top + e, l + e, bot - e, l, bot], T(1.5, 1)); poly([r, top, r, bot, l, bot, l + e, bot - e, r - e, bot - e, r - e, top + e], T(0.5, 1)); }
        else { c.fillStyle = T(1.5, 1); c.fillRect(l, top, w, Math.min(1, bh / 2)); c.fillStyle = T(0.5, 1); c.fillRect(l, bot - Math.min(1, bh / 2), w, Math.min(1, bh / 2)); } break; }
      default: { c.fillStyle = T(1, 1); c.fillRect(x - 0.5, yh, 1, Math.max(1, yl - yh)); c.fillRect(l, top, w, bh); }
    } },

  /* ---------- Time-lit: each candle lit by how long the price stayed at each of its levels ----------
     The smaller candles inside the candles on screen are read (GET only, the same way the candle X-ray reads them),
     each small candle's time is shared over its own range, and every level of the big candle is lit by its share
     of the candle's time: the longest stay glows, a level that took under 1% of the time is almost clear. */
  TIME: ['d2time', 'd3time'],
  isTime(id){ return this.TIME.includes(id); },
  TL: {}, B: 14,
  TSUBS: [['1m', 60], ['5m', 300], ['15m', 900], ['30m', 1800], ['1h', 3600], ['4h', 14400]],
  /* ask for the profiles of the candles from r0 to r1 (their starts, as stamped); redraw() runs when they arrive */
  want(sym, tf, r0, r1, redraw){ if (!sym || !(r1 >= r0) || typeof Autopsy === 'undefined' || typeof API === 'undefined') return; const tfS = typeof tfSeconds === 'function' ? tfSeconds(tf) : 0; if (!tfS || tfS >= 604800) return;
    const key = sym + '|' + tf, E = this.TL[key] || (this.TL[key] = { prof: new Map(), lo: Infinity, hi: -Infinity, at: 0 }); if (E.busy) return;
    let kind = 'none'; try { kind = Autopsy.kind(sym); } catch(e){} if (kind !== 'bridge' && kind !== 'binance'){ E.why = 'This market gives no smaller candles.'; return; }
    const nowRaw = Math.floor(Date.now() / 1000) + (Autopsy.shift ? Autopsy.shift(sym) || 0 : 0), span = r1 - r0 + tfS, cap = kind === 'binance' ? 1000 : 20000;
    const sub = this.TSUBS.find(([, s]) => s < tfS && tfS / s <= 120 && (span * 1.6) / s <= cap); if (!sub){ E.why = tfS <= 60 ? 'One-minute candles have nothing smaller inside them.' : 'Too many candles on screen to light: zoom in a little.'; return; }
    const recent = r1 + 2 * tfS >= nowRaw, fresh = Date.now() - E.at < (recent ? 60000 : 3600000);
    if (E.sub === sub[0] && E.lo <= r0 && E.hi >= r1 && fresh) return; if (Date.now() - (E.tried || 0) < 4000) return; E.tried = Date.now();
    const [stf, ss] = sub, pad = Math.round(span * 0.3), a = Math.floor((r0 - pad) / tfS) * tfS, z = Math.min(nowRaw + tfS, r1 + pad + tfS);
    E.busy = true; E.why = '';
    const get = () => kind === 'bridge' ? (Math.ceil((nowRaw + tfS - a) / ss) + 10 > 60000 ? Promise.resolve(null) : API.klines(sym, stf, Math.ceil((nowRaw + tfS - a) / ss) + 10, { from: a }))
      : API.binanceKlines(Feed.route(sym).addr, stf, Math.min(1000, Math.ceil((z - a) / ss) + 5), (z + ss) * 1000);
    (Autopsy.one ? Autopsy.one(get) : get()).then(bars => { E.busy = false; E.at = Date.now(); if (!bars || !bars.length){ E.why = 'The smaller candles did not come back just now.'; return; }
      const tm = b => b.rawTime != null ? b.rawTime : b.time, G = new Map();
      for (const b of bars){ const t = tm(b), h = +b.high, l = +b.low; if (!(h >= l) || !isFinite(t)) continue; const k = Math.floor(t / tfS) * tfS; let g = G.get(k); if (!g) G.set(k, g = []); g.push([l, h]); }
      const B = this.B, P = new Map(); for (const [k, g] of G){ if (g.length < 2) continue; let lo = Infinity, hi = -Infinity; for (const [l, h] of g){ if (l < lo) lo = l; if (h > hi) hi = h; } const step = (hi - lo) / B || 1e-12, bins = new Array(B).fill(0);
        for (const [l, h] of g){ const i0 = Math.max(0, Math.min(B - 1, Math.floor((l - lo) / step))), i1 = Math.max(0, Math.min(B - 1, Math.floor((h - lo) / step))), n = i1 - i0 + 1; for (let j = i0; j <= i1; j++) bins[j] += 1 / n; }
        const tot = bins.reduce((s, v) => s + v, 0) || 1; for (let j = 0; j < B; j++) bins[j] /= tot; P.set(k, { lo, hi, bins, max: Math.max(...bins) }); }
      E.prof = P; E.lo = a; E.hi = Math.min(z, nowRaw); E.sub = stf; try { redraw && redraw(); } catch(e){} }, () => { E.busy = false; E.at = Date.now(); E.why = 'The smaller candles did not come back just now.'; }); },
  prof(sym, tf, raw){ const E = this.TL[sym + '|' + tf]; return E && raw != null ? E.prof.get(raw) || null : null; },
  /* one candle of any design, for pages that draw their own candles (the Replay studio, Inspect) */
  candle(c, id, x, cw, Y, o, h, l, cl, sym, tf, raw){ const [UP, DN] = CandleStyles.colors(), d3 = id.charAt(1) === '3', w = Math.max(1, cw * (d3 ? 0.6 : 0.7)), yo = Y(o), yh = Y(h), yl = Y(l), yc = Y(cl); if (!isFinite(yo + yh + yl + yc)) return;
    this.one(c, id, x, w, cw, yo, yh, yl, yc, cl >= o ? UP : DN, true, this.isTime(id) ? this.prof(sym, tf, raw) : null, Y); },
  /* the drawing: slices from the low to the high, each as bright as its share of the candle's time */
  lit(c, d3, x, w, cw, yo, yh, yl, yc, T, pr, Y, glow){ const top = Math.min(yo, yc), bh = Math.max(1.5, Math.abs(yo - yc)), bot = top + bh, l = x - w / 2, r = l + w, ww = Math.max(1.2, w * 0.2), d = d3 ? Math.min(cw * 0.22, 8) : 0;
    const poly = (pts, fill) => { c.beginPath(); for (let i = 0; i < pts.length; i += 2) i ? c.lineTo(pts[i], pts[i + 1]) : c.moveTo(pts[i], pts[i + 1]); c.closePath(); c.fillStyle = fill; c.fill(); };
    /* the shape, faintly, so a candle never disappears */
    c.strokeStyle = T(1, pr ? 0.16 : 0.45); c.lineWidth = 1; c.beginPath(); c.moveTo(x, yh); c.lineTo(x, yl); c.stroke(); c.strokeRect(l + 0.5, top + 0.5, Math.max(0.5, w - 1), Math.max(0.5, bh - 1));
    if (!pr || !Y){ c.fillStyle = T(1, 0.3); c.fillRect(l, top, w, bh); if (d3){ poly([r, top, r + d, top - d, r + d, bot - d, r, bot], T(0.5, 0.3)); poly([l, top, l + d, top - d, r + d, top - d, r, top], T(1.4, 0.3)); } return; }
    const B = pr.bins.length, step = (pr.hi - pr.lo) / B; let capDone = false;
    for (let j = B - 1; j >= 0; j--){ const s = pr.bins[j], rel = pr.max > 0 ? s / pr.max : 0, a = s < 0.01 ? 0.045 : 0.12 + 0.88 * Math.pow(rel, 0.8), ya = Y(pr.lo + (j + 1) * step), yb = Y(pr.lo + j * step); if (!isFinite(ya + yb)) continue;
      const hot = rel >= 0.999, col = T(1 + 0.45 * rel, a); if (hot && glow){ c.shadowColor = T(1.3, 0.95); c.shadowBlur = 12; }
      const bt = Math.max(ya, top), bb = Math.min(yb, bot);
      if (bb > bt){ c.fillStyle = col; c.fillRect(l, bt, w, bb - bt + 0.4); if (d3){ c.shadowBlur = 0; poly([r, bt, r + d, bt - d, r + d, bb - d, r, bb], T(0.55 + 0.25 * rel, a)); if (!capDone){ capDone = true; poly([l, bt, l + d, bt - d, r + d, bt - d, r, bt], T(1.5, Math.max(a, 0.35))); } } }
      for (const [p0, p1] of [[ya, Math.min(yb, top)], [Math.max(ya, bot), yb]]) if (p1 > p0){ c.fillStyle = col; c.fillRect(x - ww / 2, p0, ww, p1 - p0 + 0.4); if (d3){ c.shadowBlur = 0; poly([x + ww / 2, p0, x + ww / 2 + d * 0.4, p0 - d * 0.4, x + ww / 2 + d * 0.4, p1 - d * 0.4, x + ww / 2, p1], T(0.55, a)); } }
      c.shadowBlur = 0; }
    c.shadowBlur = 0; },
  /* a made-up profile for the menu's small sample */
  sampleProf(b, i){ const lo = b[2], hi = b[1], B = this.B, peak = [0.75, 0.4, 0.55, 0.25, 0.6, 0.85][i % 6], bins = []; for (let j = 0; j < B; j++){ const u = (j + 0.5) / B, v = Math.exp(-Math.pow((u - peak) / 0.16, 2)); bins.push(v < 0.04 ? 0.002 : v); }
    const tot = bins.reduce((s, v) => s + v, 0); for (let j = 0; j < B; j++) bins[j] /= tot; return { lo, hi, bins, max: Math.max(...bins) }; },
  /* the menu: a small sample of each design, and the designs in their own two groups */
  thumb(cv, sh, UP, DN){ const c = cv.getContext('2d'), W = cv.width, H = cv.height, D = [[33, 40, 31, 38], [38, 47, 36, 45], [45, 48, 39, 41], [41, 43, 33, 35], [35, 46, 34, 44], [44, 54, 42, 52]], n = D.length, cw = (W - 16) / n, d3 = sh.charAt(1) === '3', Y = v => H - 9 - (v - 29) / 27 * (H - 18);
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H); D.forEach((b, i) => this.one(c, sh, 8 + (i + 0.5) * cw - (d3 ? 2 : 0), cw * (d3 ? 0.6 : 0.7), cw, Y(b[0]), Y(b[1]), Y(b[2]), Y(b[3]), b[3] >= b[0] ? UP : DN, true, this.isTime(sh) ? this.sampleProf(b, i) : null, Y)); c.shadowBlur = 0; },
  group(p){ const first = p.querySelector('.tmShapes'); if (!first) return; let after = first;
    for (const [title, re] of [['Advanced 2D designs', /^d2/], ['Advanced 3D designs', /^d3/]]){ const bs = [...first.querySelectorAll('[data-shape]')].filter(b => re.test(b.dataset.shape)); if (!bs.length) continue;
      const h = document.createElement('h4'); h.textContent = title; const d = document.createElement('div'); d.className = 'tmShapes'; bs.forEach(b => d.appendChild(b)); after.after(h); h.after(d); after = d; }
    if (after !== first){ const n = document.createElement('p'); n.className = 'tmNote'; n.textContent = 'The advanced designs redraw the same candles on the main chart, the small charts, the Replay studio and Inspect: every open, high, low and close stays at its real price, in the colours chosen below. Time-lit candles read the smaller candles inside the ones on screen, like the X-ray, so they light up a moment after the chart moves; one-minute candles have nothing smaller and stay faint.'; after.after(n); }
    p.style.maxHeight = 'calc(100vh - 96px)'; p.style.overflowY = 'auto'; },
};
CandleArt.register();
(function start(k){ if (CandleArt.init() || k > 100) return; setTimeout(() => start(k + 1), 300); })(0);
