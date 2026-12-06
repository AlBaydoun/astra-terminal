/* ASTRA — the Time machine: press a candle and everything goes back to it, then play the inside of that candle.

   Like the playhead of a video editor, on two places:

     REPLAY STUDIO  a Time machine tool in the bar over the chart (T). Press a candle, or drag along the chart to scrub:
                    the playback goes to that candle, and every layer (averages, bands, zones, structure, signals,
                    the RSI pane) is drawn from what had happened by then. Under the chart a track opens with the
                    INSIDE of that candle in smaller steps (a daily candle in 15-minute steps, a 4-hour one in
                    5-minute steps…). Drag the playhead along it: the candle on the chart grows the way it really
                    did, and the indicators show what they read at that minute.
     CHARTS         the same tool in Tools ("Time machine"), and the signals of the Signals tab drawn on the chart
                    as small tags (SuperTrend flip, MACD cross, sweep…), on every timeframe. Press a tag and the
                    chart goes back to that candle with the same track. The fresh signals in the Signals tab go
                    back the same way. "Signals on chart" in Tools switches the tags off and on.

   Candles inside a candle come from the same places as the chart: MetaTrader through the bridge (GET /candles) and
   Binance's public klines. MetaTrader hands them out from a date up to now, so very fine steps far back would mean
   tens of thousands of candles: the step then gets coarser, and the track says so.

   It only reads and draws. It places nothing, changes no order and arms nothing. */
'use strict';
const TimeMachine = window.TimeMachine = {
  LADDER: [['1m', 60], ['5m', 300], ['15m', 900], ['30m', 1800], ['1h', 3600], ['4h', 14400], ['1d', 86400]],
  SKEY: 'astra_chart_sigs', MAXB: 60000,
  cc: {}, rp: null, ch: null, _pick: false,
  CODE: { st: 'ST', ce: 'CE', ut: 'UT', macd: 'MACD', ichi: 'ICHI', donch: 'DON', gc: 'GC', bos: 'BOS', choch: 'CHoCH', fvg: 'FVG', ob: 'OB', sweep: 'SWP', sqz: 'SQZ', wt: 'WT', srsi: 'SRSI', fisher: 'FSH', rsidiv: 'DIV', nw: 'NW', td9: 'TD9', lor: 'LOR' },
  ICON: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 7v14M8.5 3h7L12 7.5z"/><path d="M3 12h4M17 12h4M3 17h3M18 17h3"/></svg>',
  $: id => document.getElementById(id),
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  px(p){ if (p == null || !isFinite(p)) return '–'; const a = Math.abs(p), d = a >= 1000 ? 1 : a >= 100 ? 2 : a >= 10 ? 3 : a >= 1 ? 4 : 5; return Number(p).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); },
  sg(v, d = 2){ if (v == null || !isFinite(v)) return '–'; return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d); },
  toast(m, k){ try { if (typeof toast === 'function') toast(m, k || 'info'); } catch(e){} },

  /* ---------- time ---------- */
  kind(sym){ try { return Feed.route(sym).kind; } catch(e){ return 'none'; } },
  shift(sym, raw){ try { return typeof Autopsy !== 'undefined' ? Autopsy.shift(sym, raw) || 0 : 0; } catch(e){ return 0; } },
  wall(sym, raw){ const ms = (raw - this.shift(sym, raw)) * 1000; return typeof Clock !== 'undefined' && Clock.d ? Clock.d(ms) : new Date(ms); },
  hm(sym, raw){ const d = this.wall(sym, raw); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); },
  day(sym, raw, S){ if (S >= 86400) return new Date(raw * 1000).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    const d = this.wall(sym, raw); return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + ' ' + this.hm(sym, raw); },
  tfName(S){ const f = this.LADDER.find(x => x[1] === S); return f ? f[0] : S === 604800 ? '1w' : S % 3600 === 0 ? S / 3600 + 'h' : Math.round(S / 60) + 'm'; },
  words(s){ return s < 3600 ? s / 60 + '-minute' : s < 86400 ? s / 3600 + '-hour' : 'daily'; },

  /* ---------- the candles inside a candle ---------- */
  steps(S){ return this.LADDER.filter(x => x[1] < S && S % x[1] === 0 && S / x[1] >= 3 && S / x[1] <= 400); },
  can(sym, T0, s){ return this.kind(sym) !== 'bridge' || (Date.now() / 1000 + 86400 - T0) / s + 10 <= this.MAXB; },
  pick(sym, S, T0){ const c = this.steps(S).filter(x => this.can(sym, T0, x[1])); if (!c.length) return null; return c.find(x => S / x[1] <= 96) || c[c.length - 1]; },
  async subs(sym, S, T0, step){ const tf = step[0], s = step[1], kind = this.kind(sym), key = sym + '|' + tf + '|' + T0; if (this.cc[key]) return this.cc[key]; let bars = null;
    if (kind === 'bridge'){ const bk = sym + '|' + tf, hit = this.cc[bk]; if (hit && hit.from <= T0) bars = hit.bars;
      else { const need = Math.ceil((Date.now() / 1000 + 86400 - T0) / s) + 10; if (need > this.MAXB) throw new Error('far'); bars = await API.klines(sym, tf, need, { from: T0 }); this.cc[bk] = { from: T0, bars }; } }
    else if (kind === 'binance') bars = await API.binanceKlines(Feed.route(sym).addr, tf, Math.min(1000, Math.ceil(S / s) + 2), (T0 + S) * 1000 - 1);
    else throw new Error('none');
    const out = (bars || []).map(b => ({ t: b.rawTime != null ? +b.rawTime : +b.time, o: +b.open, h: +b.high, l: +b.low, c: +b.close, v: +b.volume || 0 })).filter(b => b.t >= T0 && b.t < T0 + S).sort((a, b) => a.t - b.t);
    this.cc[key] = out; return out; },
  /* the candle as it stood at the end of step j: its own open, the highs and lows so far, the close of that step */
  part(st, j){ const B = st.subs; let h = st.O, l = st.O, v = 0; for (let k = 0; k <= j; k++){ h = Math.max(h, B[k].h); l = Math.min(l, B[k].l); v += B[k].v; } return { open: st.O, high: h, low: l, close: B[j].c, volume: v }; },
  async load(st, after){ st.loading = true; st.err = ''; st.subs = null; st.j = null; after();
    if (!st.step){ st.loading = false; st.err = st.S <= 60 ? 'A one-minute candle is the smallest step: there is nothing finer to show inside it.' : this.steps(st.S).length && this.kind(st.sym) === 'bridge' ? 'This candle is too far back to split: MetaTrader hands out at most 60,000 smaller candles, counted from that day up to now.' : 'This candle cannot be split into smaller steps here.'; return after(); }
    try { const b = await this.subs(st.sym, st.S, st.T0, st.step); if (!b.length) st.err = 'No ' + this.words(st.step[1]) + ' candles were found inside this one (the market may have been closed, or the history does not go back that far).'; st.subs = b; }
    catch(e){ st.err = e && e.message === 'none' ? 'This market has no finer candles to read.' : e && e.message === 'far' ? 'That candle is too far back for ' + this.words(st.step[1]) + ' steps.' : 'The finer candles could not be read just now.'; }
    st.loading = false; after(); },

  /* ---------- what the chart read at that moment ---------- */
  read(P, i){ const I = ProInd, o = {}; if (!P || i == null || i < 0 || i >= P.n) return o;
    try { o.e20 = I.ema(P.c, 20)[i]; o.e50 = I.ema(P.c, 50)[i]; o.e200 = I.ema(P.c, 200)[i]; o.rsi = I.rsi(P.c, 14)[i]; } catch(e){}
    try { o.st = I.supertrend(P).dir[i]; } catch(e){}
    try { const m = I.sma(P.c, 20)[i], sd = I.stdev(P.c, 20)[i]; if (sd > 0) o.bb = (P.c[i] - (m - 2 * sd)) / (4 * sd) * 100; } catch(e){}
    return o; },
  sigsAt(P, i){ const out = []; if (typeof ProInd === 'undefined' || !P) return out; for (const S of ProInd.SIGNALS){ let a; try { a = ProInd.signal(P, S.id); } catch(e){ continue; } if (a && a[i]) out.push({ id: S.id, name: S.name, how: S.how, dir: a[i] }); } return out; },
  readHtml(st, P, i){ const r = this.read(P, i), c = P && P.c[i], O = st.O, ar = (d, u, dn) => d > 0 ? '<b class="up">▲ ' + u + '</b>' : d < 0 ? '<b class="dn">▼ ' + dn + '</b>' : '<b>–</b>', sp = (cap, v) => '<span>' + cap + v + '</span>';
    const at = st.j == null ? 'the close · ' + this.hm(st.sym, st.T0 + st.S) : this.hm(st.sym, st.subs[st.j].t + st.step[1]);
    return sp('At ', '<b>' + at + '</b>') + sp('Price ', '<b>' + this.px(c) + '</b>') + sp('Since the candle opened ', '<b class="' + (c >= O ? 'up' : 'dn') + '">' + this.sg((c / O - 1) * 100, 2) + '%</b>') + sp('Range so far ', '<b>' + this.px(P.h[i] - P.l[i]) + '</b>') +
      sp('RSI 14 ', '<b>' + (r.rsi === r.rsi && r.rsi != null ? Math.round(r.rsi) : '–') + '</b>') + sp('20 / 50 ', ar(r.e20 > r.e50 ? 1 : r.e20 < r.e50 ? -1 : 0, '20 above 50', '20 below 50')) + sp('200 average ', ar(r.e200 === r.e200 && r.e200 != null ? (c > r.e200 ? 1 : -1) : 0, 'price above', 'price below')) +
      sp('SuperTrend ', ar(r.st, 'up', 'down')) + sp('Bollinger ', '<b>' + (r.bb == null ? '–' : Math.round(r.bb) + '% up the band') + '</b>') + '<span class="tmeSigs" data-tmesig>signals on this candle: <b>reading…</b></span>'; },
  sigHtml(list){ return list.length ? 'signals on this candle: ' + list.map(s => '<b class="' + (s.dir > 0 ? 'up' : 'dn') + '" title="' + this.esc(s.how) + '">' + (s.dir > 0 ? '▲ ' : '▼ ') + this.esc(s.name) + '</b>').join(' ') : 'no signal fired on this candle'; },

  /* ---------- the track: one candle, played from inside, like a clip on a timeline ---------- */
  st(kind){ return kind === 'rp' ? this.rp : this.ch; },
  paintTrack(box, kind, hint){ const st = this.st(kind);
    if (!st){ box.innerHTML = '<div class="tmeHead"><b>TIME MACHINE</b><span>' + this.esc(hint || 'Press a candle on the chart: everything goes back to it.') + '</span><span class="grow"></span><button type="button" class="tmeBtn" data-tme="close">✕</button></div>'; this.bindTrack(box, kind); return; }
    const steps = this.steps(st.S), n = st.subs ? st.subs.length : 0, why = st.why && st.why.length ? '<span class="tmeWhy">' + st.why.map(s => '<em class="' + (s.dir > 0 ? 'up' : 'dn') + '">' + (s.dir > 0 ? '▲ ' : '▼ ') + this.esc(s.name) + '</em>').join('') + '</span>' : '';
    box.innerHTML = '<div class="tmeHead"><b>INSIDE THE ' + this.esc(this.tfName(st.S).toUpperCase()) + ' CANDLE</b><span class="tmeWhen">' + this.esc(this.day(st.sym, st.T0, st.S)) + '</span>' + why +
        (st.step && n ? '<span>' + n + ' × ' + this.esc(this.words(st.step[1])) + ' steps</span>' : '') + '<span class="grow"></span>' +
        (steps.length > 1 ? '<span class="tmeSeg">' + steps.map(x => '<button type="button" class="tmeBtn' + (st.step && st.step[0] === x[0] ? ' on' : '') + (this.can(st.sym, st.T0, x[1]) ? '' : ' dead') + '" data-tme="step:' + x[0] + '" title="' + (this.can(st.sym, st.T0, x[1]) ? 'Steps of ' + this.esc(this.words(x[1]).replace('-', ' ')) + 's' : 'Too far back for steps this fine') + '">' + x[0] + '</button>').join('') + '</span>' : '') +
        '<button type="button" class="tmeBtn" data-tme="prev" title="The candle before">◀ candle</button><button type="button" class="tmeBtn pri' + (st.playing ? ' on' : '') + '" data-tme="play" title="Play the inside of this candle (space)">' + (st.playing ? '❚❚' : '▶') + '</button><button type="button" class="tmeBtn" data-tme="next" title="The candle after">candle ▶</button>' +
        '<button type="button" class="tmeBtn' + (st.j == null ? ' on' : '') + '" data-tme="whole" title="The candle as it closed">Whole candle</button><button type="button" class="tmeBtn" data-tme="close" title="Close the time machine">✕</button></div>' +
      '<div class="tmeFilm">' + (st.loading ? '<div class="tmeMsg">Reading the candles inside it…</div>' : st.err ? '<div class="tmeMsg">' + this.esc(st.err) + '</div>' : '<canvas></canvas>') + '</div>' +
      '<div class="tmeRead" data-tmeread></div>';
    this.bindTrack(box, kind); this.film(box, kind); this.paintRead(box, kind); },
  film(box, kind){ const st = this.st(kind), cv = box.querySelector('.tmeFilm canvas'); if (!st || !cv || !st.subs || !st.subs.length) return;
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (W < 40) return; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const B = st.subs, n = B.length, L = 10, R = W - 10, slot = (R - L) / n, top = 14, bot = H - 16, hi = Math.max(st.full.h, ...B.map(b => b.h)), lo = Math.min(st.full.l, ...B.map(b => b.l)), Y = p => top + 3 + (hi - p) / ((hi - lo) || 1) * (bot - top - 6), j = st.j == null ? n - 1 : st.j, bw = Math.max(1, Math.min(9, slot * 0.62));
    /* the ruler: a tick on every step, a longer one with the time every so often */
    const every = Math.max(1, Math.ceil(56 / slot)); c.font = '10px JetBrains Mono, monospace'; c.textBaseline = 'top'; c.textAlign = 'center';
    for (let k = 0; k <= n; k++){ const x = Math.round(L + k * slot) + 0.5, big = k % every === 0; c.strokeStyle = big ? 'rgba(126,156,224,.45)' : 'rgba(126,156,224,.18)'; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, big ? 7 : 4); c.stroke();
      if (big && k < n && x < R - 24){ c.fillStyle = '#6F7F9E'; c.fillText(this.hm(st.sym, B[k].t), x, H - 12); } }
    /* the open of the candle */
    { const y = Math.round(Y(st.O)) + 0.5; c.strokeStyle = 'rgba(79,216,247,.28)'; c.setLineDash([3, 4]); c.beginPath(); c.moveTo(L, y); c.lineTo(R, y); c.stroke(); c.setLineDash([]); }
    /* the steps: played ones bright, the ones still to come faint */
    for (let k = 0; k < n; k++){ const b = B[k], x = L + (k + 0.5) * slot, up = b.c >= b.o; c.globalAlpha = k <= j ? 1 : 0.16; c.strokeStyle = '#5C6F92'; c.beginPath(); c.moveTo(Math.round(x) + 0.5, Y(b.h)); c.lineTo(Math.round(x) + 0.5, Y(b.l)); c.stroke(); c.fillStyle = up ? '#3DDC97' : '#FF6B7A'; const yo = Y(b.o), yc = Y(b.c); c.fillRect(x - bw / 2, Math.min(yo, yc), bw, Math.max(1, Math.abs(yc - yo))); }
    c.globalAlpha = 1;
    if (st.j != null){ c.fillStyle = 'rgba(79,216,247,.06)'; c.fillRect(L, top, (j + 1) * slot, bot - top); }
    /* the playhead */
    const x = Math.round(L + (j + 1) * slot) + 0.5; c.strokeStyle = '#4FD8F7'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, 8); c.lineTo(x, H - 14); c.stroke(); c.lineWidth = 1;
    c.fillStyle = '#4FD8F7'; c.beginPath(); c.moveTo(x - 6, 0); c.lineTo(x + 6, 0); c.lineTo(x + 6, 6); c.lineTo(x, 11); c.lineTo(x - 6, 6); c.closePath(); c.fill();
    const lab = st.j == null ? 'close ' + this.hm(st.sym, st.T0 + st.S) : this.hm(st.sym, B[j].t + st.step[1]); c.font = '700 10.5px JetBrains Mono, monospace'; const tw = c.measureText(lab).width + 10, bx = Math.max(2, Math.min(W - tw - 2, x + 8)); c.fillStyle = 'rgba(4,18,26,.92)'; c.fillRect(bx, 12, tw, 15); c.strokeStyle = 'rgba(79,216,247,.6)'; c.strokeRect(bx + 0.5, 12.5, tw - 1, 14); c.fillStyle = '#E6EEFF'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(lab, bx + 5, 20); },
  paintRead(box, kind){ const el = box.querySelector('[data-tmeread]'), st = this.st(kind); if (!el || !st) return; const g = kind === 'rp' ? this.rpP() : this.chP(); if (!g) { el.innerHTML = ''; return; }
    el.innerHTML = this.readHtml(st, g.P, g.i); clearTimeout(this['_sT' + kind]); this['_sT' + kind] = setTimeout(() => { const s2 = el.querySelector('[data-tmesig]'); if (!s2 || !el.isConnected) return; let list = null; if (kind === 'ch'){ const D = this.sigData(); list = D && this.ch ? D.at.get(this.ch.idx) || [] : null; } else { const g2 = this.rpP(); if (g2) list = this.sigsAt(g2.P, g2.i); } if (list) s2.innerHTML = this.sigHtml(list); }, 320); },
  bindTrack(box, kind){ if (box._tmeB) return; box._tmeB = true; box.tabIndex = 0;
    box.addEventListener('click', e => { const b = e.target.closest('[data-tme]'); if (!b) return; e.preventDefault(); e.stopPropagation(); const v = b.dataset.tme, st = this.st(kind);
      if (v === 'close') return kind === 'rp' ? this.rpClose() : this.chClose(true);
      if (!st) return; if (v === 'prev') return this.go(kind, -1); if (v === 'next') return this.go(kind, 1); if (v === 'play') return this.play(kind); if (v === 'whole') return this.setJ(kind, null);
      if (v.startsWith('step:')){ const s = this.LADDER.find(x => x[0] === v.slice(5)); if (!s || !this.can(st.sym, st.T0, s[1])) return; this.stop(kind); this.setJ(kind, null); st.step = s; this.load(st, () => this.repaint(kind)); } });
    box.addEventListener('pointerdown', e => { const cv = e.target.closest('.tmeFilm canvas'), st = this.st(kind); if (!cv || !st || !st.subs || !st.subs.length || e.button !== 0) return; e.preventDefault(); e.stopPropagation(); this.stop(kind); try { cv.setPointerCapture(e.pointerId); } catch(x){}
      const at = ev => { const r = cv.getBoundingClientRect(), n = st.subs.length, slot = (r.width - 20) / n; return Math.max(0, Math.min(n - 1, Math.floor((ev.clientX - r.left - 10) / slot))); };
      this.setJ(kind, at(e)); const mv = ev => this.setJ(kind, at(ev)), up = () => { cv.removeEventListener('pointermove', mv); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); }; cv.addEventListener('pointermove', mv); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); box.focus({ preventScroll: true }); });
    box.addEventListener('keydown', e => { const st = this.st(kind); if (!st || !st.subs || !st.subs.length || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return; const n = st.subs.length, j = st.j == null ? n - 1 : st.j;
      if (e.key === 'ArrowLeft'){ this.stop(kind); this.setJ(kind, Math.max(0, j - 1)); } else if (e.key === 'ArrowRight'){ this.stop(kind); this.setJ(kind, j + 1 >= n - 1 ? null : j + 1); } else if (e.key === 'Home'){ this.stop(kind); this.setJ(kind, 0); } else if (e.key === 'End'){ this.stop(kind); this.setJ(kind, null); } else if (e.key === ' '){ this.play(kind); } else return;
      e.preventDefault(); e.stopPropagation(); }); },
  setJ(kind, j){ const st = this.st(kind); if (!st) return; if (j != null && (!st.subs || j >= st.subs.length - 1)) j = null; if (j === st.j && st._painted) return; st.j = j; st._painted = true; const bar = j == null ? null : this.part(st, j);
    if (kind === 'rp') this.rpPatch(bar); else this.chPatch(bar);
    const box = this.box(kind); if (box){ const w = box.querySelector('[data-tme="whole"]'); if (w) w.classList.toggle('on', j == null); cancelAnimationFrame(this['_fA' + kind]); this['_fA' + kind] = requestAnimationFrame(() => { this.film(box, kind); this.paintRead(box, kind); }); } },
  play(kind){ const st = this.st(kind); if (!st || !st.subs || !st.subs.length) return; if (st.playing) return this.stop(kind); st.playing = true; if (st.j == null) this.setJ(kind, 0);
    const n = st.subs.length; st.timer = setInterval(() => { const s2 = this.st(kind); if (s2 !== st){ clearInterval(st.timer); return; } if (st.j == null || st.j >= n - 2){ this.setJ(kind, null); return this.stop(kind); } this.setJ(kind, st.j + 1); }, Math.max(60, Math.min(600, 7000 / n)));
    this.btns(kind); },
  stop(kind){ const st = this.st(kind); if (!st) return; if (st.timer) clearInterval(st.timer); st.timer = null; if (st.playing){ st.playing = false; this.btns(kind); } },
  btns(kind){ const box = this.box(kind), st = this.st(kind), p = box && box.querySelector('[data-tme="play"]'); if (p && st){ p.textContent = st.playing ? '❚❚' : '▶'; p.classList.toggle('on', !!st.playing); } },
  box(kind){ return this.$(kind === 'rp' ? 'tmeRp' : 'tmeCh'); },
  repaint(kind){ if (kind === 'rp') this.rpStage(); else this.chStage(); },
  go(kind, d){ const st = this.st(kind); if (!st) return; this.stop(kind); if (kind === 'rp') this.rpOpen(st.k + d); else this.chOpen(st.idx + d, null, true); },

  /* ---------- the Replay studio ---------- */
  rpInit(){ const R = typeof Replay !== 'undefined' ? Replay : null; if (!R) return false; if (R._tme) return true; R._tme = true; const me = this;
    const tb = R.toolbar; R.toolbar = function(){ const h = tb.apply(this, arguments); return h.replace('<span class="rpTbPen">', '<button type="button" class="rpTbIco tmeIco' + (this.tool === 'tm' ? ' on' : '') + '" data-r="tool:tm" title="Time machine (T): press a candle and everything goes back to it · drag along the chart to scrub · the track under the chart plays the inside of that candle">' + me.ICON + '</button><span class="rpTbPen">'); };
    const ps = R.paintStage; R.paintStage = function(){ const r = ps.apply(this, arguments); me.rpStage(); return r; };
    const d2 = R.draw2d; R.draw2d = function(){ const r = d2.apply(this, arguments); try { me.rpOverlay(); } catch(e){} return r; };
    const dr = R.draw; R.draw = function(){ me.rpFollow(); return dr.apply(this, arguments); };
    const se = R.select; R.select = function(){ me.rpDrop(); return se.apply(this, arguments); };
    const stl = R.setTool; R.setTool = function(){ const r = stl.apply(this, arguments); me.rpStage(); return r; };
    return true; },
  rpP(){ const R = Replay, st = this.rp; return R && R.V && st ? { P: R.V.P, i: st.k } : null; },
  rpInd(){ const R = Replay, P = R.V.P, bbm = ProInd.sma(P.c, 20), sd = ProInd.stdev(P.c, 20);
    R.ind = { e20: ProInd.ema(P.c, 20), e50: ProInd.ema(P.c, 50), e200: ProInd.ema(P.c, 200), bu: bbm.map((m, i) => m + 2 * sd[i]), bl: bbm.map((m, i) => m - 2 * sd[i]), st: ProInd.supertrend(P), vw: ProInd.avwap(P, 'week').v, rsi: ProInd.rsi(P.c, 14), wt: ProInd.wavetrend(P) }; },
  rpPatch(bar){ const R = Replay, st = this.rp; if (!st || !R.V) return; const P = R.V.P, k = st.k;
    if (!bar){ this.rpUnpatch(); R.draw(); return; }
    if (!st.orig) st.orig = { h: P.h[k], l: P.l[k], c: P.c[k], v: P.v[k] };
    P.h[k] = bar.high; P.l[k] = bar.low; P.c[k] = bar.close; P.v[k] = bar.volume; const b = R.bars && R.bars[k]; if (b){ b.high = bar.high; b.low = bar.low; b.close = bar.close; b.volume = bar.volume; }
    P._m = {}; this.rpInd(); R._Rk = -1; R.draw(); },
  rpUnpatch(){ const R = Replay, st = this.rp; if (!st || !st.orig || !R || !R.V) return; const P = R.V.P, k = st.k, o = st.orig; st.orig = null;
    P.h[k] = o.h; P.l[k] = o.l; P.c[k] = o.c; P.v[k] = o.v; const b = R.bars && R.bars[k]; if (b){ b.high = o.h; b.low = o.l; b.close = o.c; b.volume = o.v; } P._m = {}; this.rpInd(); R._Rk = -1; },
  rpDrop(){ clearTimeout(this._fT); if (!this.rp) return; this.stop('rp'); this.rpUnpatch(); this.rp = null; },
  rpClose(){ this.rpDrop(); const R = Replay; if (R.tool === 'tm') R.setTool('pan'); else this.rpStage(); R.draw(); },
  rpOpen(k){ const R = Replay, V = R && R.V; if (!V) return; clearTimeout(this._fT); k = Math.max(0, Math.min(V.P.n - 1, k)); this.rpDrop(); const P = V.P, t = R.t, S = (typeof Autopsy !== 'undefined' && Autopsy.TF[t.tf]) || tfSeconds(t.tf), T0 = P.t[k];
    const st = this.rp = { k, sym: t.sym, S, T0, O: P.o[k], full: { o: P.o[k], h: P.h[k], l: P.l[k], c: P.c[k], v: P.v[k] }, j: null, subs: null, step: this.pick(t.sym, S, T0) };
    R.pause(); if (k > R.b || k < R.a) R.goTo(k); else { R.cur = k; R.draw(); }
    this.load(st, () => { if (this.rp === st) this.rpStage(); }); },
  /* the playback moved to another candle (step, play, jump): the track follows it once the playback stops */
  rpFollow(){ const R = Replay, st = this.rp; if (!st || !R.V || R.cur === st.k) return; this.rpUnpatch(); clearTimeout(this._fT); if (R.playing) return; const k = R.cur; this._fT = setTimeout(() => { if (Replay.cur === k && !Replay.playing && this.rp) this.rpOpen(k); }, 280); },
  rpStage(){ const R = typeof Replay !== 'undefined' ? Replay : null; if (!R || !R.host) return; const cb = R.host.querySelector('.rpCanvasBox'); let box = this.$('tmeRp');
    if (cb && !cb._tme) this.rpBindCanvas(cb); this.rpKeys(R.host);
    if (!this.rp && R.tool !== 'tm'){ if (box) box.remove(); return; }
    if (!cb) return; if (!box || box.parentElement !== cb){ if (box) box.remove(); box = document.createElement('div'); box.id = 'tmeRp'; box.className = 'tmeTrack'; cb.appendChild(box); }
    this.paintTrack(box, 'rp', 'Press a candle on the chart, or drag along it: the playback and every layer go back to that candle.'); },
  rpBindCanvas(cb){ cb._tme = true; cb.addEventListener('mousedown', e => { const R = Replay; if (R.tool !== 'tm' || e.button !== 0 || !e.target || e.target.id !== 'rpCv' || !R.V) return; e.preventDefault(); e.stopPropagation();
      const cv = e.target, idx = ev => { const r = cv.getBoundingClientRect(), cw = (r.width - 74) / (R.b - R.a + 1); return Math.max(R.a, Math.min(Math.min(R.b, R.V.P.n - 1), Math.round((ev.clientX - r.left - 6) / cw - 0.5) + R.a)); };
      R.pause(); this.stop('rp'); this.rpUnpatch(); R.cur = idx(e); R.draw();
      const mv = ev => { const k = idx(ev); if (k !== R.cur){ R.cur = k; R.draw(); } }, up = () => { window.removeEventListener('mousemove', mv, true); window.removeEventListener('mouseup', up, true); this.rpOpen(R.cur); };
      window.addEventListener('mousemove', mv, true); window.addEventListener('mouseup', up, true); }, true); },
  rpKeys(host){ if (host._tmeK) return; host._tmeK = true; host.addEventListener('keydown', e => { const R = Replay; if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey || !R.V) return;
      if (e.key === 't' || e.key === 'T'){ e.preventDefault(); e.stopPropagation(); R.setTool(R.tool === 'tm' ? 'pan' : 'tm'); return; }
      if (this.rp && e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')){ const st = this.rp; if (!st.subs || !st.subs.length) return; e.preventDefault(); e.stopPropagation(); const n = st.subs.length, j = st.j == null ? n - 1 : st.j; this.stop('rp'); this.setJ('rp', e.key === 'ArrowLeft' ? Math.max(0, j - 1) : j + 1); } }, true); },
  rpOverlay(){ const R = Replay, g = R.g2; if (!g || R.d3 || !(this.rp || R.tool === 'tm')) return; const cv = R.$('rpCv'); if (!cv) return; const dpr = window.devicePixelRatio || 1, c = cv.getContext('2d'); c.save(); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { X, cw, mainH } = g, colx = i => X(i) - cw / 2;
    if (R.tool === 'tm' && R.hov != null && (!this.rp || R.hov !== this.rp.k)){ c.fillStyle = 'rgba(230,238,255,.05)'; c.fillRect(colx(R.hov), 0, cw, mainH); }
    if (this.rp && this.rp.k >= R.a && this.rp.k <= R.b){ const x0 = colx(this.rp.k); c.fillStyle = 'rgba(79,216,247,.10)'; c.fillRect(x0, 0, cw, mainH); c.strokeStyle = 'rgba(79,216,247,.35)'; c.lineWidth = 1; c.strokeRect(Math.round(x0) + 0.5, 0.5, Math.max(1, Math.round(cw) - 1), mainH - 1); }
    const x = Math.round(X(R.cur) + cw / 2) + 0.5; c.strokeStyle = '#4FD8F7'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, 10); c.lineTo(x, mainH); c.stroke();
    c.fillStyle = '#4FD8F7'; c.beginPath(); c.moveTo(x - 7, 0); c.lineTo(x + 7, 0); c.lineTo(x + 7, 7); c.lineTo(x, 13); c.lineTo(x - 7, 7); c.closePath(); c.fill();
    const st = this.rp, lab = st && st.k === R.cur && st.j != null && st.subs ? 'inside · ' + this.hm(st.sym, st.subs[st.j].t + st.step[1]) : R.when(R.V.P.t[R.cur], R.t); c.font = '700 10.5px JetBrains Mono, monospace'; const tw = c.measureText(lab).width + 10, bx = Math.min(g.W - g.padR - tw - 2, x + 10);
    c.fillStyle = 'rgba(4,18,26,.92)'; c.fillRect(bx, 2, tw, 16); c.strokeStyle = 'rgba(79,216,247,.6)'; c.lineWidth = 1; c.strokeRect(bx + 0.5, 2.5, tw - 1, 15); c.fillStyle = '#E6EEFF'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(lab, bx + 5, 10.5); c.restore(); },

  /* ---------- Charts ---------- */
  chInit(){ const C = typeof Chart !== 'undefined' ? Chart : null; if (!C || !C.main || !C.priceSeries) return false; if (C._tme) return true; C._tme = true; const me = this;
    const v0 = C.view; C.view = function(){ const v = v0.apply(this, arguments), s = me.ch; if (!s || !s.part || !this.replay.active || s.idx !== this.replay.idx || !v.length) return v; const out = v.slice(); out[out.length - 1] = Object.assign({}, out[out.length - 1], s.part); return out; };
    const ex = C.replayExit; C.replayExit = function(){ me.chClose(false); return ex.apply(this, arguments); };
    const bg = C.replayBeginAt; C.replayBeginAt = function(){ const pick = me._pick; me._pick = false; const r = bg.apply(this, arguments); if (pick && this.replay.active) me.chOpen(this.replay.idx, null, true); return r; };
    const ui = C.updateReplayUI; C.updateReplayUI = function(){ const r = ui.apply(this, arguments); try { me.chFollow(); } catch(e){} return r; };
    try { C.main.timeScale().subscribeVisibleLogicalRangeChange(() => this.sigSoon()); } catch(e){}
    window.addEventListener('resize', () => this.sigSoon());
    setInterval(() => this.sigTick(), 1500);
    return true; },
  chP(){ const st = this.ch; if (!st || typeof Chart === 'undefined') return null; const v = Chart.view(), w = v.slice(-1500); if (!w.length) return null; const P = ProInd.prep(w.map(b => ({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume || 0 }))); return { P, i: P.n - 1 }; },
  chPatch(bar){ const st = this.ch; if (!st) return; st.part = bar ? { high: bar.high, low: bar.low, close: bar.close, volume: bar.volume } : null; cancelAnimationFrame(this._cR); this._cR = requestAnimationFrame(() => { try { Chart.replayRender(); } catch(e){} this.sigSoon(); }); },
  /* go back to candle idx of the open chart: the chart is cut there (bar replay), and the track opens on it */
  chOpen(idx, why, keep){ const C = Chart; if (!C || !C.raw || C.raw.length < 50){ this.toast('Not enough candles on this chart yet', 'warn'); return; } idx = Math.max(10, Math.min(C.raw.length - 1, idx));
    if (!C.replay.active){ C.replay.active = true; C.replay.selecting = false; C.replay.playing = false; try { C.setComparesVisible(false); } catch(e){} try { C.main.priceScale('right').applyOptions({ mode: 0 }); } catch(e){} const rb = this.$('replayBar'); if (rb) rb.classList.add('show'); const bt = this.$('replayBtn'); if (bt) bt.classList.add('active'); }
    else C.replayPause();
    this.stop('ch'); const c = C.raw[idx], S = tfSeconds(STORE.tf), T0 = c.rawTime != null ? c.rawTime : c.time, prev = this.ch;
    const st = this.ch = { idx, sym: STORE.symbol, S, T0, O: c.open, full: { o: c.open, h: c.high, l: c.low, c: c.close, v: c.volume || 0 }, j: null, part: null, subs: null, why: why || null, step: prev && keep && prev.S === S && prev.step && this.can(STORE.symbol, T0, prev.step[1]) ? prev.step : this.pick(STORE.symbol, S, T0) };
    C.replay.idx = idx; C.replayRender(); try { C.main.timeScale().scrollToRealTime(); } catch(e){}
    this.chStage(); this.load(st, () => { if (this.ch === st) this.chStage(); }); this.sigSoon(); },
  chClose(exit){ clearTimeout(this._cF); if (this._pick){ this._pick = false; try { Chart.replay.selecting = false; } catch(e){} const mw = this.$('mainWrap'); if (mw) mw.classList.remove('drawing'); } if (this.ch){ this.stop('ch'); this.ch = null; } const b = this.$('tmeCh'); if (b) b.remove(); if (exit && typeof Chart !== 'undefined' && Chart.replay.active) Chart.replayExit(); this.sigSoon(); },
  chFollow(){ const st = this.ch, C = Chart; if (!st || !C.replay.active || C.replay.idx === st.idx) return; st.part = null; clearTimeout(this._cF); if (C.replay.playing) return; const k = C.replay.idx; this._cF = setTimeout(() => { if (this.ch && C.replay.active && C.replay.idx === k && !C.replay.playing) this.chOpen(k, null, true); }, 300); },
  chStage(){ const wrap = this.$('mainWrap'); if (!wrap) return; let box = this.$('tmeCh'); if (!this.ch && !this._pick){ if (box) box.remove(); return; }
    if (!box){ box = document.createElement('div'); box.id = 'tmeCh'; box.className = 'tmeTrack'; wrap.appendChild(box); }
    this.paintTrack(box, 'ch', 'Press a candle on the chart: it goes back to that candle, with every indicator as it was then.'); },
  /* Tools: "Time machine" and "Signals on chart" next to Bar replay */
  tools(){ const rb = this.$('replayBtn'); if (!rb) return; let a = this.$('tmeBtn'), s = this.$('tmeSigBtn');
    if (!a){ a = document.createElement('button'); a.id = 'tmeBtn'; a.type = 'button'; a.className = 'tbtn'; a.title = 'Time machine: press a candle and the chart goes back to it, then play the inside of that candle'; a.dataset.tml = 'Time machine'; a.innerHTML = this.ICON.replace('<svg ', '<svg width="15" height="15" ') + ' Time';
      a.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); this.startPick(); try { if (typeof Face !== 'undefined' && Face.closePops) Face.closePops(); } catch(x){} }); }
    if (!s){ s = document.createElement('button'); s.id = 'tmeSigBtn'; s.type = 'button'; s.className = 'tbtn'; s.title = 'The signals of the Signals tab drawn on the chart; press one to go back to it';
      s.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 20V8M12 20V4M19 20v-9"/><path d="m3 10 2-2 2 2M10 6l2-2 2 2"/></svg> Signals';
      s.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); this.sigSet(!this.sigOn()); }); }
    if (rb.nextElementSibling !== a) rb.after(a); if (a.nextElementSibling !== s) a.after(s);
    s.dataset.tml = 'Signals on chart: ' + (this.sigOn() ? 'on' : 'off'); s.classList.toggle('active', this.sigOn()); a.classList.toggle('active', !!(this.ch || this._pick)); },
  startPick(){ const C = typeof Chart !== 'undefined' ? Chart : null; if (!C || !C.raw || C.raw.length < 50){ this.toast('Not enough candles on this chart yet', 'warn'); return; }
    if (typeof Face !== 'undefined' && Face.on && Face.on() && Face.go){ try { Face.go('chart'); } catch(e){} }
    this._pick = true; C.replay.selecting = true; const mw = this.$('mainWrap'); if (mw) mw.classList.add('drawing'); this.chStage(); this.tools();
    this.toast('Time machine: press a candle — the chart goes back to it', 'info'); },

  /* ---------- the signals on the chart ---------- */
  sigOn(){ try { return localStorage.getItem(this.SKEY) !== '0'; } catch(e){ return true; } },
  sigSet(on){ try { localStorage.setItem(this.SKEY, on ? '1' : '0'); } catch(e){} this._sk = null; this.tools(); this.sigLayout(); },
  sigSoon(){ cancelAnimationFrame(this._sA); this._sA = requestAnimationFrame(() => this.sigLayout()); },
  sigTick(){ try { if (!this.chInit()) return; this.tools(); this.sigLayout(); } catch(e){} },
  sigData(){ const v = Chart.view(); if (!v || v.length < 60) return null; const last = v[v.length - 1], key = STORE.symbol + '|' + STORE.tf + '|' + v.length + '|' + last.time + '|' + last.close + '|' + last.high + '|' + last.low;
    if (this._sk === key) return this._sd; const w = v.slice(-1500), off = v.length - w.length, P = ProInd.prep(w.map(b => ({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume || 0 }))), at = new Map();
    for (const S of ProInd.SIGNALS){ let a; try { a = ProInd.signal(P, S.id); } catch(e){ continue; } for (let i = 0; i < P.n; i++) if (a[i]){ const k = i + off; if (!at.has(k)) at.set(k, []); at.get(k).push({ id: S.id, name: S.name, how: S.how, dir: a[i] }); } }
    this._sk = key; this._sd = { v, at }; return this._sd; },
  sigLayer(){ const wrap = this.$('mainWrap'), mc = this.$('mainChart'); if (!wrap || !mc) return null; let el = this.$('tmeSigs'); if (!el){ el = document.createElement('div'); el.id = 'tmeSigs'; wrap.appendChild(el);
      el.addEventListener('click', e => { const b = e.target.closest('[data-tmei]'); if (!b) return; e.preventDefault(); e.stopPropagation(); const i = +b.dataset.tmei, d = this._sd && this._sd.at.get(i); this.chOpen(i, d || null); });
      el.addEventListener('mousedown', e => { if (e.target.closest('[data-tmei]')) e.stopPropagation(); }); }
    const a = wrap.getBoundingClientRect(), b = mc.getBoundingClientRect(); el.style.left = (b.left - a.left) + 'px'; el.style.top = (b.top - a.top) + 'px'; el.style.width = b.width + 'px'; el.style.height = b.height + 'px'; return el; },
  sigLayout(){ if (typeof Chart === 'undefined' || !Chart.main || !Chart.priceSeries || typeof ProInd === 'undefined') return; const el = this.sigLayer(); if (!el) return;
    if (!this.sigOn()){ el.innerHTML = ''; this._sh = ''; return; }
    const D = this.sigData(); if (!D){ el.innerHTML = ''; return; } const ts = Chart.main.timeScale(), lr = ts.getVisibleLogicalRange(); if (!lr){ el.innerHTML = ''; return; }
    const w = (ts.width && ts.width()) || el.clientWidth - 60, i0 = Math.max(0, Math.floor(lr.from)), i1 = Math.min(D.v.length - 1, Math.ceil(lr.to)), span = i1 - i0 + 1, gap = span > 1 ? Math.abs((ts.logicalToCoordinate(i1) || 0) - (ts.logicalToCoordinate(i0) || 0)) / (span - 1) : 30, dots = gap < 11, max = gap >= 26 ? 3 : 1, out = [];
    for (let i = i0; i <= i1; i++){ const list = D.at.get(i); if (!list) continue; const x = ts.logicalToCoordinate(i); if (x == null || x < 4 || x > w - 4) continue; const bar = D.v[i];
      for (const side of [1, -1]){ const L = list.filter(s => s.dir === side); if (!L.length) continue; const y0 = Chart.priceSeries.priceToCoordinate(side > 0 ? bar.low : bar.high); if (y0 == null) continue;
        if (dots){ const y = side > 0 ? y0 + 7 : y0 - 7; out.push('<button type="button" class="tmeSig dot ' + (side > 0 ? 'up' : 'dn') + (this.ch && this.ch.idx === i ? ' cur' : '') + '" style="left:' + x.toFixed(1) + 'px;top:' + y.toFixed(1) + 'px" data-tmei="' + i + '" title="' + this.esc(L.map(s => s.name).join(', ') + (side > 0 ? ' ▲' : ' ▼') + '. Press to go back to this candle.') + '"></button>'); continue; }
        L.slice(0, max).forEach((s, m) => { const y = side > 0 ? y0 + 12 + m * 15 : y0 - 12 - m * 15; out.push('<button type="button" class="tmeSig ' + (side > 0 ? 'up' : 'dn') + (this.ch && this.ch.idx === i ? ' cur' : '') + '" style="left:' + x.toFixed(1) + 'px;top:' + y.toFixed(1) + 'px" data-tmei="' + i + '" title="' + this.esc(s.name + (side > 0 ? ' ▲' : ' ▼') + ' — ' + s.how + '. Press to go back to this candle.') + '">' + this.esc(this.CODE[s.id] || s.id) + '</button>'); });
        if (L.length > max){ const y = side > 0 ? y0 + 12 + max * 15 : y0 - 12 - max * 15; out.push('<button type="button" class="tmeSig more ' + (side > 0 ? 'up' : 'dn') + '" style="left:' + x.toFixed(1) + 'px;top:' + y.toFixed(1) + 'px" data-tmei="' + i + '" title="' + this.esc(L.slice(max).map(s => s.name).join(', ')) + '">+' + (L.length - max) + '</button>'); } } }
    const html = out.join(''); if (html !== this._sh || !el.innerHTML){ this._sh = html; el.innerHTML = html; } },
  /* the fresh signals in the Signals tab go back to their candle too */
  fresh(e){ const d = e.target.closest && e.target.closest('#sgEv > div'); if (!d || typeof Chart === 'undefined' || !Chart.raw) return; const em = d.querySelector('em'), txt = em ? em.textContent : '', m = txt.match(/(\d+)\s+candle/), ago = /this candle/.test(txt) ? 0 : m ? +m[1] : null; if (ago == null) return;
    e.preventDefault(); e.stopPropagation(); const name = (d.querySelector('b') || {}).textContent || '', dir = d.classList.contains('up') ? 1 : -1; this.chOpen(Chart.raw.length - 1 - ago, [{ name, dir, how: d.title || '' }]); },

  init(){ if (this._on) return; this._on = true; document.addEventListener('click', e => this.fresh(e), true);
    let n = 0; const t = setInterval(() => { const a = this.rpInit(), b = this.chInit(); if (b) this.tools(); if ((a && b) || ++n > 400) clearInterval(t); }, 300); },
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => TimeMachine.init()); else TimeMachine.init();
