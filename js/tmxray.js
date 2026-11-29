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
    wrap.addEventListener('pointermove', e => { if (!this.live()) return; const g = ChartPlus.g(); if (!g) return; const r = wrap.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; const i = x >= 0 && x <= g.w && y >= 0 && y <= g.h ? g.I(x) : null; const n = (Chart.raw || []).length; const k = i != null && i >= 0 && i < n ? i : null; if (k !== this.hov){ this.hov = k; this.paint(); } }, { passive: true });
    wrap.addEventListener('pointerleave', () => { if (this.hov != null){ this.hov = null; this.paint(); } });
    let down = null; wrap.addEventListener('pointerdown', e => { down = this.live() && e.button === 0 ? { x: e.clientX, y: e.clientY } : null; }, true);
    wrap.addEventListener('pointerup', e => { const d = down; down = null; if (!d || !this.live() || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return; if (this.busyChart(e)) return; if (this.hov != null) this.openChart(this.hov, e); }, true);
    try { Chart.main.timeScale().subscribeVisibleLogicalRangeChange(() => this.paint()); } catch(e){}
    if (typeof Draw !== 'undefined' && !Draw._cxWrap){ Draw._cxWrap = true; const o = Draw.redraw.bind(Draw); Draw.redraw = (...a) => { const r = o(...a); this.paint(); return r; }; }
    addEventListener('resize', () => this.paint()); document.addEventListener('keydown', e => { if (e.key === 'Escape' && this.cardEl && !this.cardEl.hidden) this.close(); });
    this.replay(); this.sync(); return true; },
  live(){ return this.on && this.face() && document.documentElement.dataset.tmroom === 'chart'; },
  /* a press that belongs to something else: a drawing tool, the pen, a position line or a panel */
  busyChart(e){ if (typeof Draw !== 'undefined' && Draw.tool) return true; if (ChartPlus.mode) return true; if (e.target.closest && e.target.closest('#posPanel, #posConfirm, #tpPad, #cxCard, .bcnLayer .bcnCore, button, input, select, a')) return true;
    try { const cv = this.$('drawLayer'), r = cv.getBoundingClientRect(); if (typeof PosLines !== 'undefined' && PosLines.hit(e.clientX - r.left, e.clientY - r.top)) return true; } catch(x){} return false; },
  toggle(){ this.on = !this.on; try { localStorage.setItem(this.KEY, this.on ? '1' : '0'); } catch(e){} if (!this.on){ this.hov = null; this.close(); } this.sync(); if (typeof toast === 'function') toast(this.on ? 'Candle X-ray on: point at a candle to see where it opened and closed; press it to look inside.' : 'Candle X-ray off.', 'info'); },
  sync(){ const b = this.$('tmXrayBtn'); if (b){ b.classList.toggle('on', this.on); b.setAttribute('aria-pressed', String(this.on)); } const r = this.$('rpXrayBtn'); if (r){ r.classList.toggle('on', this.on); r.setAttribute('aria-pressed', String(this.on)); } if (this.cv) this.cv.hidden = !this.on; this.paint(); try { if (typeof Replay !== 'undefined' && Replay.V) Replay.draw(); } catch(e){} },
  /* a chart candle's real start: broker candles are stamped in the broker's clock (two or three hours ahead of UTC); the Replay's own conversion takes that off */
  realOf(sym, raw){ let sh = 0; try { if (typeof Autopsy !== 'undefined') sh = Autopsy.shift(sym, raw) || 0; } catch(e){} return raw - sh; },
  tfSec(tf){ return typeof tfSeconds === 'function' ? tfSeconds(tf) : 3600; },
  /* ---------- the light on the candle ---------- */
  paint(){ const cv = this.cv; if (!cv) return; const g = this.live() ? ChartPlus.g() : null, dpr = window.devicePixelRatio || 1, W = g ? g.w : 0, H = g ? g.h : 0;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)){ cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H); if (!g) return; const R = Chart.raw || [], tf = this.tfSec(STORE.tf);
    const draw = (i, pinned) => { const b = R[i]; if (!b) return; const x = g.X(i), cw = Math.max(3, Math.abs(g.X(i + 1) - x) || 6); this.light(c, { x, cw, Y: g.Y, b, when: typeof candleWhen === 'function' ? candleWhen(this.realOf(STORE.symbol, b.rawTime != null ? b.rawTime : b.time), tf) : null, W, H, pinned }); };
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
    document.addEventListener('pointerup', e => { const d = down; down = null; if (!d || !this.on || e.target.id !== 'rpCv' || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4 || e.altKey) return; const tl = Replay.tool; if (tl && tl !== 'pan') return; if (Replay.hov != null) this.openReplay(Replay.hov, e); }, true); },
  rpButton(){ const grp = document.querySelector('#rpStage .rpTbG.draw'); if (!grp || this.$('rpXrayBtn')) { this.sync(); return; } const b = document.createElement('button'); b.type = 'button'; b.id = 'rpXrayBtn'; b.className = 'rpTbIco'; b.innerHTML = this.ICON; b.title = 'Candle X-ray: point at a candle to see where it opened and closed; press it to look inside'; b.setAttribute('aria-label', 'Candle X-ray');
    grp.appendChild(b); b.addEventListener('click', e => { e.stopPropagation(); this.toggle(); }); this.sync(); },
  rpPaint(){ const host = this.$('rpCv'); if (!host) return; const box = host.parentElement; let cv = this.$('cxRp'); if (!cv){ cv = document.createElement('canvas'); cv.id = 'cxRp'; cv.className = 'cxRp'; cv.setAttribute('aria-hidden', 'true'); box.appendChild(cv); }
    const dpr = window.devicePixelRatio || 1, W = host.clientWidth, H = host.clientHeight; if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)){ cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
    const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H); if (!this.on || !Replay.V || Replay.d3) return; const g = Replay.dg && Replay.dg(); if (!g) return; const P = Replay.V.P, t = Replay.t, tf = this.tfSec(t.tf);
    const draw = (i, pinned) => { if (i == null || i < 0 || i >= P.n) return; const b = { open: P.o[i], high: P.h[i], low: P.l[i], close: P.c[i] }, x = g.X(i), cw = Math.max(3, Math.abs(g.X(i + 1) - x) || 6), real = P.t[i] - Autopsy.shift(t.sym, P.t[i]); this.light(c, { x, cw, Y: g.Y, b, when: typeof candleWhen === 'function' ? candleWhen(real, tf) : null, W, H, pinned }); };
    if (this.pin && this.pin.where === 'replay' && this.pin.sym === t.sym && this.pin.tf === t.tf){ const i = P.t.indexOf(this.pin.raw); if (i >= 0) draw(i, true); } if (Replay.hov != null) draw(Replay.hov, false); },

  /* ---------- the card ---------- */
  openChart(i, e){ const b = (Chart.raw || [])[i]; if (!b) return; this.open({ where: 'chart', sym: STORE.symbol, tf: STORE.tf, raw: b.rawTime != null ? b.rawTime : b.time, real: this.realOf(STORE.symbol, b.rawTime != null ? b.rawTime : b.time), o: b.open, h: b.high, l: b.low, c: b.close }, e); },
  openReplay(i, e){ const V = Replay.V, P = V.P, t = Replay.t; this.open({ where: 'replay', sym: t.sym, tf: t.tf, raw: P.t[i], real: P.t[i] - Autopsy.shift(t.sym, P.t[i]), o: P.o[i], h: P.h[i], l: P.l[i], c: P.c[i] }, e); },
  close(){ if (this.cardEl) this.cardEl.hidden = true; this.pin = null; cancelAnimationFrame(this._raf); this.paint(); try { if (typeof Replay !== 'undefined' && Replay.V) this.rpPaint(); } catch(e){} },
  open(k, e){ this.pin = k; this.paint(); try { this.rpPaint(); } catch(x){} let el = this.cardEl; if (!el){ el = this.cardEl = document.createElement('div'); el.id = 'cxCard'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Candle X-ray'); document.body.appendChild(el);
      el.addEventListener('click', ev => { if (ev.target.closest('[data-cx="close"]')) this.close(); }); }
    const tfS = this.tfSec(k.tf), w = typeof candleWhen === 'function' ? candleWhen(k.real, tfS) : null, E = s => this.esc(s), up = k.c >= k.o, rng = k.h - k.l || 1e-12, body = Math.abs(k.c - k.o), uw = k.h - Math.max(k.o, k.c), lw = Math.min(k.o, k.c) - k.l, pc = v => (v / k.o * 100).toFixed(3) + '%';
    const sp = w && w.span ? w.span.split(' – ') : ['', ''];
    el.hidden = false; el.innerHTML = '<header class="cxHead"><div><small>CANDLE X-RAY</small><b>' + E(String(k.sym).replace(/\.(s|m|std)$/i, '')) + ' · ' + E(k.tf) + '</b><span>' + E(w ? w.day + (w.span ? ' · ' + w.span : '') : '') + '</span></div><button type="button" class="cxX" data-cx="close" aria-label="Close" title="Close (Esc)">✕</button></header>' +
      '<div class="cxOC"><div><small>OPENED' + (sp[0] ? ' ' + E(sp[0]) : '') + '</small><b>' + E(this.px(k.o)) + '</b></div><i class="' + (up ? 'up' : 'dn') + '">' + (up ? '▲' : '▼') + ' ' + (up ? '+' : '−') + pc(Math.abs(k.c - k.o)) + '</i><div><small>CLOSED' + (sp[1] ? ' ' + E(sp[1]) : '') + '</small><b class="' + (up ? 'up' : 'dn') + '">' + E(this.px(k.c)) + '</b></div></div>' +
      '<div class="cxBar" title="From its low to its high: the wicks and the body"><i style="width:' + (lw / rng * 100).toFixed(1) + '%" class="wk"></i><i style="width:' + (body / rng * 100).toFixed(1) + '%" class="bd ' + (up ? 'up' : 'dn') + '"></i><i style="width:' + (uw / rng * 100).toFixed(1) + '%" class="wk"></i></div>' +
      '<p class="cxFacts">range ' + E(this.px(k.h)) + ' – ' + E(this.px(k.l)) + ' (' + pc(rng) + ') · body ' + Math.round(body / rng * 100) + '% · upper wick ' + Math.round(uw / rng * 100) + '% · lower wick ' + Math.round(lw / rng * 100) + '%</p>' +
      '<section><h4>The path inside it</h4><div class="cxCvBox"><canvas id="cxPath"></canvas></div><p class="cxSay" id="cxPathSay">Reading the smaller candles inside it…</p></section>' +
      '<section><h4>Where it stayed</h4><div class="cxCvBox"><canvas id="cxProf"></canvas></div><p class="cxSay" id="cxProfSay"></p></section>' +
      '<section><h4>In 3D <small>drag to turn it</small></h4><div class="cxCvBox"><canvas id="cx3d"></canvas></div></section>' +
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
  draw(d){ const { k, sub, ss } = d, up = k.c >= k.o, col = up ? '#3DDC97' : '#FF6B7A', E = s => this.esc(s), hm = sec => { const x = new Date((sec - (typeof Autopsy !== 'undefined' ? Autopsy.shift(k.sym, sec) : 0)) * 1000); return x.toTimeString().slice(0, 5); };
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
    /* where it stayed */
    const B = 22, pr = sub ? this.profile(k, sub, ss, B) : null, fc = this.$('cxProf');
    if (fc){ const W = fc.clientWidth || 360, H = 150, dpr = window.devicePixelRatio || 1; fc.width = W * dpr; fc.height = H * dpr; const c = fc.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
      if (!pr){ c.fillStyle = '#5D6B88'; c.font = '11.5px Inter, sans-serif'; c.fillText('Needs the smaller candles inside it.', 8, 22); }
      else { const mx = Math.max(...pr.bins), bh = (H - 8) / B, L = 70, poc = pr.bins.indexOf(mx); let thin = -1; pr.bins.forEach((v, j) => { if (v > 0 && (thin < 0 || v < pr.bins[thin])) thin = j; });
        pr.bins.forEach((v, j) => { const y = H - 4 - (j + 1) * bh, w = (W - L - 8) * v / mx, hot = v / mx; c.fillStyle = j === poc ? '#FFD778' : 'rgba(' + Math.round(79 + 176 * hot) + ',' + Math.round(216 - 40 * hot) + ',' + Math.round(247 - 180 * hot) + ',' + (0.35 + 0.6 * hot).toFixed(2) + ')'; if (j === poc){ c.shadowColor = '#FFD778'; c.shadowBlur = 10; } c.beginPath(); c.roundRect(L, y + 1, Math.max(1.5, w), bh - 2, 3); c.fill(); c.shadowBlur = 0; });
        const Yp = p => H - 4 - (p - pr.lo) / (pr.step * B) * (H - 8); c.font = '9.5px JetBrains Mono, monospace'; c.textBaseline = 'middle'; for (const [p, lab, cc] of [[k.h, 'H', '#9FB0CE'], [k.o, 'O', '#E6EEFF'], [k.c, 'C', col], [k.l, 'L', '#9FB0CE']]){ const y = Math.max(6, Math.min(H - 6, Yp(p))); c.fillStyle = cc; c.fillText(lab + ' ' + this.px(p), 2, y); c.strokeStyle = cc; c.globalAlpha = .5; c.beginPath(); c.moveTo(L - 4, y); c.lineTo(W, y); c.stroke(); c.globalAlpha = 1; }
        const lab = j => this.px(pr.lo + j * pr.step) + ' – ' + this.px(pr.lo + (j + 1) * pr.step), mins = v => v >= 60 ? Math.round(v / 60) + ' min' : Math.round(v) + ' s', s = this.$('cxProfSay');
        if (s) s.innerHTML = '<b class="hot">Stayed longest</b> at ' + E(lab(poc)) + ' (about ' + mins(mx) + ')' + (thin >= 0 && thin !== poc ? ' · <b class="cold">passed fastest</b> through ' + E(lab(thin)) + ' (about ' + mins(pr.bins[thin]) + ')' : '') + '.'; } }
    const n = this.$('cxNote'); if (n) n.textContent = sub ? 'Time at each price is an estimate: each smaller candle’s time is shared evenly over its own range. Times are your computer’s clock.' : 'Times are your computer’s clock.';
    this.spin(k, pr, B); },
  /* ---------- 3D: the candle as a tower, ringed by its time ---------- */
  spin(k, pr, B){ const cv = this.$('cx3d'); if (!cv) return; cancelAnimationFrame(this._raf); const W = cv.clientWidth || 360, H = 220, dpr = window.devicePixelRatio || 1; cv.width = W * dpr; cv.height = H * dpr; const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    let th = 0.6, drag = null, last = performance.now(); const up = k.c >= k.o, col = up ? [61, 220, 151] : [255, 107, 122], rng = (k.h - k.l) || 1e-12, Yw = p => ((p - k.l) / rng - 0.5) * 150, cx = W / 2, cy = H / 2 + 6, f = 420;
    const P3 = (x, y, z) => { const xr = x * Math.cos(th) + z * Math.sin(th), zr = -x * Math.sin(th) + z * Math.cos(th), s = f / (f + zr); return [cx + xr * s, cy - y * s, zr]; };
    const mx = pr ? Math.max(...pr.bins) : 0, poc = pr ? pr.bins.indexOf(mx) : -1;
    const box = (hw, y0, y1, rgb, a) => { const v = [[-hw, -hw], [hw, -hw], [hw, hw], [-hw, hw]], faces = [];
      for (let i = 0; i < 4; i++){ const [ax, az] = v[i], [bx, bz] = v[(i + 1) % 4], p = [P3(ax, y0, az), P3(bx, y0, bz), P3(bx, y1, bz), P3(ax, y1, az)], z = (p[0][2] + p[1][2] + p[2][2] + p[3][2]) / 4, nx = (az + bz) / 2, nz = -(ax + bx) / 2, lit = Math.max(0.25, Math.min(1, 0.6 + 0.4 * ((nx * Math.cos(th) + nz * Math.sin(th)) / hw))); faces.push({ p, z, lit }); }
      faces.push({ p: [P3(-hw, y1, -hw), P3(hw, y1, -hw), P3(hw, y1, hw), P3(-hw, y1, hw)], z: -1e9, lit: 1.1 }); faces.sort((A, Bf) => Bf.z - A.z);
      for (const F of faces){ c.fillStyle = 'rgba(' + rgb.map(x => Math.min(255, Math.round(x * F.lit))).join(',') + ',' + a + ')'; c.strokeStyle = 'rgba(255,255,255,.12)'; c.beginPath(); F.p.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); c.fill(); c.stroke(); } };
    const ring = (y, R, w, rgb, half) => { const pts = []; for (let a = 0; a <= 48; a++){ const ang = a / 48 * Math.PI * 2; pts.push(P3(R * Math.cos(ang), y, R * Math.sin(ang))); }
      c.lineWidth = w; c.strokeStyle = 'rgba(' + rgb.join(',') + ',' + (half === 'back' ? 0.35 : 0.95) + ')'; c.beginPath(); let on = false; for (const [x, yy, z] of pts){ const front = z < 0; if ((half === 'front') === front){ on ? c.lineTo(x, yy) : c.moveTo(x, yy); on = true; } else on = false; } c.stroke(); };
    const frame = now => { const dt = Math.min(50, now - last); last = now; if (!drag) th += dt * 0.0006; c.clearRect(0, 0, W, H);
      const g = c.createRadialGradient(cx, cy + 70, 10, cx, cy + 70, 150); g.addColorStop(0, 'rgba(79,216,247,.12)'); g.addColorStop(1, 'rgba(79,216,247,0)'); c.fillStyle = g; c.beginPath(); c.ellipse(cx, cy + 82, 120, 22, 0, 0, 6.3); c.fill();
      const R = pr ? pr.bins.map((v, j) => ({ y: Yw(k.l + (j + 0.5) * pr.step), v })) : [];
      for (const r of R) if (r.v > 0) ring(r.y, 22 + 30 * r.v / mx, 1 + 5 * r.v / mx, r.v === mx ? [255, 215, 120] : [79, 216, 247], 'back');
      box(4, Yw(k.l), Yw(k.h), [180, 190, 210], 0.9); box(16, Yw(Math.min(k.o, k.c)), Math.max(Yw(Math.min(k.o, k.c)) + 1.5, Yw(Math.max(k.o, k.c))), col, 0.92);
      for (const r of R) if (r.v > 0) ring(r.y, 22 + 30 * r.v / mx, 1 + 5 * r.v / mx, r.v === mx ? [255, 215, 120] : [79, 216, 247], 'front');
      c.font = '700 10px Inter, sans-serif'; c.fillStyle = '#9FB0CE'; c.textAlign = 'left'; const lab = (p, t, cc) => { const [x, y] = P3(36, Yw(p), 0); c.fillStyle = cc; c.fillText(t, Math.min(W - 70, cx + 70), y + 3); };
      lab(k.h, 'high', '#9FB0CE'); lab(k.l, 'low', '#9FB0CE'); if (pr && poc >= 0){ const [, y] = P3(0, Yw(k.l + (poc + 0.5) * pr.step), 0); c.fillStyle = '#FFD778'; c.fillText('stayed longest', 8, y + 3); }
      if (this.cardEl && !this.cardEl.hidden && cv.isConnected) this._raf = requestAnimationFrame(frame); };
    cv.onpointerdown = e => { drag = { x: e.clientX, th }; try { cv.setPointerCapture(e.pointerId); } catch(x){} }; cv.onpointermove = e => { if (drag) th = drag.th + (e.clientX - drag.x) * 0.012; }; cv.onpointerup = () => { drag = null; };
    this._raf = requestAnimationFrame(frame); },
};
(function start(n){ if (CandleXray.init() || n > 80) return; setTimeout(() => start(n + 1), 300); })(0);
