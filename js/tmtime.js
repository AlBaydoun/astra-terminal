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
const ProIndN = () => { try { return ProInd.SIGNALS.length; } catch(e){ return 0; } };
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
  hm(sym, raw, sec){ const d = this.wall(sym, raw); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + (sec ? ':' + String(d.getSeconds()).padStart(2, '0') : ''); },
  day(sym, raw, S){ if (S >= 86400) return new Date(raw * 1000).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    const d = this.wall(sym, raw); return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + ' ' + this.hm(sym, raw); },
  tfName(S){ const f = this.LADDER.find(x => x[1] === S); return f ? f[0] : S === 604800 ? '1w' : S % 3600 === 0 ? S / 3600 + 'h' : Math.round(S / 60) + 'm'; },
  words(s){ return s < 60 ? s + '-second' : s < 3600 ? s / 60 + '-minute' : s < 86400 ? s / 3600 + '-hour' : 'daily'; },
  /* the moment the playhead stands on, in your clock */
  moment(st){ const sec = st.step && st.step[1] < 60, end = st.j != null && st.subs && st.subs[st.j] ? st.subs[st.j].t + st.step[1] : st.T0 + st.S, d = this.wall(st.sym, end); return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + ' ' + this.hm(st.sym, end, sec && st.j != null); },

  /* ---------- the candles inside a candle ---------- */
  /* which smaller steps a candle can be cut into. Seconds come from Binance's 1-second candles, or from MetaTrader's ticks (recent hours only) */
  steps(S, sym){ const k = sym ? this.kind(sym) : 'none', L = (k === 'binance' || k === 'bridge' ? [['1s', 1], ['30s', 30]] : []).concat(this.LADDER);
    return L.filter(x => x[1] < S && S % x[1] === 0 && S / x[1] >= 3 && (x[1] === 1 ? S <= 900 : x[1] === 30 ? S <= 3600 : S / x[1] <= 400)); },
  can(sym, T0, s){ if (this.kind(sym) !== 'bridge') return true; const now = Date.now() / 1000; return s < 60 ? (now - T0) / s <= 1900 : (now + 86400 - T0) / s + 10 <= this.MAXB; },
  pick(sym, S, T0, fine){ const c = this.steps(S, sym).filter(x => this.can(sym, T0, x[1])); if (!c.length) return null; return c.find(x => S / x[1] <= (fine ? 300 : 96)) || c[c.length - 1]; },
  LEAD(s){ return s < 60 ? 90 : 150; },
  agg(raw, s){ const out = []; let cur = null; for (const b of raw){ const t = Math.floor(b.t / s) * s; if (!cur || cur.t !== t){ cur = { t, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v }; out.push(cur); } else { cur.h = Math.max(cur.h, b.h); cur.l = Math.min(cur.l, b.l); cur.c = b.c; cur.v += b.v; } } return out; },
  /* the smaller candles around one candle: a run before it (so the averages have something to stand on), the candle itself, and what came next */
  async all(sym, S, T0, step){ const tf = step[0], s = step[1], kind = this.kind(sym), key = sym + '|' + tf + '|' + T0 + '|' + S; if (this.cc[key]) return this.cc[key];
    const from = T0 - this.LEAD(s) * s, to = T0 + S + Math.min(240, Math.max(12, Math.ceil(S / s * 0.6))) * s, norm = b => ({ t: b.rawTime != null ? +b.rawTime : +b.time, o: +b.open, h: +b.high, l: +b.low, c: +b.close, v: +b.volume || 0 }); let out = [];
    if (kind === 'bridge'){
      if (s < 60) out = ((await API.klines(sym, tf, 2000)) || []).map(norm);
      else { const bk = sym + '|' + tf, hit = this.cc[bk], now = Date.now() / 1000 + 86400; let f = from; if ((now - f) / s + 10 > this.MAXB) f = T0;
        if (hit && hit.from <= f) out = hit.bars; else { const need = Math.ceil((now - f) / s) + 10; if (need > this.MAXB) throw new Error('far'); out = ((await API.klines(sym, tf, need, { from: f })) || []).map(norm); this.cc[bk] = { from: f, bars: out }; } } }
    else if (kind === 'binance'){ const addr = Feed.route(sym).addr, bs = s < 60 ? 1 : s, base = s < 60 ? '1s' : tf, raw = [], end = to * 1000 - 1; let cursor = from * 1000;
      for (let guard = 0; guard < 16 && cursor <= end; guard++){ const rows = await API.fetchJSON('/api/v3/klines?symbol=' + encodeURIComponent(addr) + '&interval=' + base + '&startTime=' + Math.floor(cursor) + '&endTime=' + Math.floor(end) + '&limit=1000'); if (!rows || !rows.length) break;
        for (const k of rows) raw.push({ t: k[0] / 1000, o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] }); if (rows.length < 1000) break; cursor = rows[rows.length - 1][0] + bs * 1000; }
      out = s === bs ? raw : this.agg(raw, s); }
    else throw new Error('none');
    out = out.filter(b => b.t >= from && b.t < to).sort((x, y) => x.t - y.t); this.cc[key] = out; return out; },
  /* the candle as it stood at the end of step j: its own open, the highs and lows so far, the close of that step */
  part(st, j){ const B = st.subs; let h = st.O, l = st.O, v = 0; for (let k = 0; k <= j; k++){ h = Math.max(h, B[k].h); l = Math.min(l, B[k].l); v += B[k].v; } return { open: st.O, high: h, low: l, close: B[j].c, volume: v }; },
  async load(st, after){ st.loading = true; st.err = ''; st.subs = null; st.lead = []; st.after = []; st.j = null; st.rib = null; st._B = null; after(); this.echo(st === this.rp ? 'rp' : 'ch');
    if (!st.step){ st.loading = false; st.err = st.S <= 1 ? 'A one-second candle is the smallest step: there is nothing finer to show inside it.' : this.steps(st.S, st.sym).length && this.kind(st.sym) === 'bridge' ? 'This candle is too far back to split: MetaTrader hands out at most 60,000 smaller candles, counted from that day up to now.' : this.kind(st.sym) === 'bridge' && st.S <= 60 ? 'MetaTrader keeps seconds for the last hours only, so this one-minute candle cannot be opened any more.' : 'This candle cannot be split into smaller steps here.'; return after(); }
    try { const all = await this.all(st.sym, st.S, st.T0, st.step), b = all.filter(x => x.t >= st.T0 && x.t < st.T0 + st.S); st.lead = all.filter(x => x.t < st.T0); st.after = all.filter(x => x.t >= st.T0 + st.S);
      if (!b.length) st.err = 'No ' + this.words(st.step[1]) + ' candles were found inside this one (the market may have been closed, or the history does not go back that far).'; st.subs = b; }
    catch(e){ st.err = e && e.message === 'none' ? 'This market has no finer candles to read.' : e && e.message === 'far' ? 'That candle is too far back for ' + this.words(st.step[1]) + ' steps.' : 'The finer candles could not be read just now.'; }
    st.loading = false; after(); const K = st === this.rp ? 'rp' : 'ch';
    if (st.enter){ const play = st.enter.play; st.enter = null; if (this.st(K) === st){ if (st.subs && st.subs.length){ this.setJ(K, 0); if (play) this.play(K); } else if (K === 'ch') this.chPatch(null); } }
    this.echo(K); },

  /* ---------- what the chart read at that moment ---------- */
  read(P, i){ const I = ProInd, o = {}; if (!P || i == null || i < 0 || i >= P.n) return o;
    try { o.e20 = I.ema(P.c, 20)[i]; o.e50 = I.ema(P.c, 50)[i]; o.e200 = I.ema(P.c, 200)[i]; o.rsi = I.rsi(P.c, 14)[i]; } catch(e){}
    try { o.st = I.supertrend(P).dir[i]; } catch(e){}
    try { const m = I.sma(P.c, 20)[i], sd = I.stdev(P.c, 20)[i]; if (sd > 0) o.bb = (P.c[i] - (m - 2 * sd)) / (4 * sd) * 100; } catch(e){}
    return o; },
  sigsAt(P, i){ const out = []; if (typeof ProInd === 'undefined' || !P) return out; for (const S of ProInd.SIGNALS){ let a; try { a = ProInd.signal(P, S.id); } catch(e){ continue; } if (a && a[i]) out.push({ id: S.id, name: S.name, how: S.how, dir: a[i] }); } return out; },
  readHtml(st, P, i){ const r = this.read(P, i), c = P && P.c[i], O = st.O, ar = (d, u, dn) => d > 0 ? '<b class="up">▲ ' + u + '</b>' : d < 0 ? '<b class="dn">▼ ' + dn + '</b>' : '<b>–</b>', sp = (cap, v) => '<span>' + cap + v + '</span>';
    const at = st.j == null ? 'the close · ' + this.hm(st.sym, st.T0 + st.S) : this.hm(st.sym, st.subs[st.j].t + st.step[1], st.step[1] < 60);
    return sp('At ', '<b>' + at + '</b>') + sp('Price ', '<b>' + this.px(c) + '</b>') + sp('Since the candle opened ', '<b class="' + (c >= O ? 'up' : 'dn') + '">' + this.sg((c / O - 1) * 100, 2) + '%</b>') + sp('Range so far ', '<b>' + this.px(P.h[i] - P.l[i]) + '</b>') +
      sp('RSI 14 ', '<b>' + (r.rsi === r.rsi && r.rsi != null ? Math.round(r.rsi) : '–') + '</b>') + sp('20 / 50 ', ar(r.e20 > r.e50 ? 1 : r.e20 < r.e50 ? -1 : 0, '20 above 50', '20 below 50')) + sp('200 average ', ar(r.e200 === r.e200 && r.e200 != null ? (c > r.e200 ? 1 : -1) : 0, 'price above', 'price below')) +
      sp('SuperTrend ', ar(r.st, 'up', 'down')) + sp('Bollinger ', '<b>' + (r.bb == null ? '–' : Math.round(r.bb) + '% up the band') + '</b>') + '<span class="tmeSigs" data-tmesig>signals on this candle: <b>reading…</b></span>'; },
  sigHtml(list){ return list.length ? 'signals on this candle: ' + list.map(s => '<b class="' + (s.dir > 0 ? 'up' : 'dn') + '" title="' + this.esc(s.how) + '">' + (s.dir > 0 ? '▲ ' : '▼ ') + this.esc(s.name) + '</b>').join(' ') : 'no signal fired on this candle'; },

  /* ---------- the track: one candle, played from inside, like a clip on a timeline ---------- */
  st(kind){ return kind === 'rp' ? this.rp : this.ch; },
  paintTrack(box, kind, hint){ const st = this.st(kind);
    if (!st){ box.innerHTML = '<div class="tmeHead"><b>TIME MACHINE</b><span>' + this.esc(hint || 'Press a candle on the chart: everything goes back to it.') + '</span><span class="grow"></span>' + (kind === 'ch' ? this.spotBtn() : '') + '<button type="button" class="tmeBtn" data-tme="close" title="Close the time machine">✕</button></div>'; this.bindTrack(box, kind); return; }
    const steps = this.steps(st.S, st.sym), n = st.subs ? st.subs.length : 0, why = st.why && st.why.length ? '<span class="tmeWhy">' + st.why.map(s => '<em class="' + (s.dir > 0 ? 'up' : 'dn') + '">' + (s.dir > 0 ? '▲ ' : '▼ ') + this.esc(s.name) + '</em>').join('') + '</span>' : '';
    box.innerHTML = '<div class="tmeHead"><b>INSIDE THE ' + this.esc(this.tfName(st.S).toUpperCase()) + ' CANDLE</b><span class="tmeWhen">' + this.esc(this.day(st.sym, st.T0, st.S)) + '</span>' + why +
        (st.step && n ? '<span>' + n + ' × ' + this.esc(this.words(st.step[1])) + ' steps</span>' : '') + '<span class="grow"></span>' +
        (steps.length > 1 ? '<span class="tmeSeg">' + steps.map(x => '<button type="button" class="tmeBtn' + (st.step && st.step[0] === x[0] ? ' on' : '') + (this.can(st.sym, st.T0, x[1]) ? '' : ' dead') + '" data-tme="step:' + x[0] + '" title="' + (this.can(st.sym, st.T0, x[1]) ? 'Steps of ' + this.esc(this.words(x[1]).replace('-', ' ')) + 's' : 'Too far back for steps this fine') + '">' + x[0] + '</button>').join('') + '</span>' : '') +
        '<button type="button" class="tmeBtn room" data-tme="room" title="Open this candle as a full chart of its own: smaller candles, drawing tools, a trade test and the signals through it (Enter)">⤢ Open this candle</button>' +
        '<button type="button" class="tmeBtn" data-tme="prev" title="The candle before">◀ candle</button><button type="button" class="tmeBtn pri' + (st.playing ? ' on' : '') + '" data-tme="play" title="Play the inside of this candle (space)">' + (st.playing ? '❚❚' : '▶') + '</button><button type="button" class="tmeBtn" data-tme="next" title="The candle after">candle ▶</button>' +
        '<button type="button" class="tmeBtn' + (st.j == null ? ' on' : '') + '" data-tme="whole" title="The candle as it closed">Whole candle</button>' + (kind === 'ch' ? this.spotBtn() : '') + '<button type="button" class="tmeBtn" data-tme="close" title="Close the time machine">✕</button></div>' +
      '<div class="tmeGrip top" data-tmegrip="-1" tabindex="0" role="separator" aria-orientation="horizontal" aria-label="Height of the candles: drag up or down, or use the arrow keys" title="Drag up or down to make the candles bigger or smaller · double-click: big or back to the usual size"></div>' +
      '<div class="tmeGrip bot" data-tmegrip="1" tabindex="0" role="separator" aria-orientation="horizontal" aria-label="Height of the candles: drag up or down, or use the arrow keys" title="Drag up or down to make the candles bigger or smaller · double-click: big or back to the usual size"></div>' +
      '<div class="tmeFilm">' + (st.loading ? '<div class="tmeMsg">Reading the candles inside it…</div>' : st.err ? '<div class="tmeMsg">' + this.esc(st.err) + '</div>' : '<canvas></canvas>') + '</div>' +
      '<div class="tmeRead" data-tmeread></div>' +
      '<div class="tmeTip" title="Press ▶ or drag the blue playhead to watch this candle form. ← → move one step and stop at the candle’s open and close; candle ▶ (Page Down) goes on to the next candle, ◀ candle (Page Up) to the one before. Press another candle on the chart to switch to it. Open this candle (Enter) turns it into a full chart with tools. The signals panel on the right follows the playhead.">▶ or drag the blue line to watch it form · ← → one step (they stop at the open and the close) · <b>candle ▶</b> or Page Down: the next candle · press another candle on the chart to switch to it · <b>⤢ Open this candle</b> (Enter): a full chart with tools</div>';
    this.filmApply(box, kind); this.bindTrack(box, kind); this.film(box, kind); this.paintRead(box, kind); },
  /* ---------- how tall the candles of the track are: dragged at its edge, kept per place (Charts, Replay) ---------- */
  HKEY: 'astra_tme_film', BIG: 240,
  filmH(kind){ if (!this._fh){ let o = {}; try { o = JSON.parse(localStorage.getItem(this.HKEY) || '{}') || {}; } catch(e){} this._fh = o && typeof o === 'object' ? o : {}; } const h = this._fh[kind]; return typeof h === 'number' && h >= 40 ? h : null; },
  filmApply(box, kind){ const h = this.filmH(kind); if (h) box.style.setProperty('--tmeFilmH', h + 'px'); else box.style.removeProperty('--tmeFilmH'); },
  filmMax(kind, box, h0){ const bh = box.getBoundingClientRect().height, rest = bh - h0; let room;
    if (kind === 'ch'){ const mw = this.$('mainWrap'), H = mw ? mw.getBoundingClientRect().height : 400; const ca = this.$('chartArea'), keep = Math.max(150, ca ? ca.clientHeight * 0.4 : 0); room = box.dataset.place === 'float' ? H - rest - 12 : h0 + H - keep; }   /* the chart keeps 150px, and never less than the 40% it holds on to */
    else { const cb = box.parentElement, H = cb ? cb.getBoundingClientRect().height : 400; room = H * 0.8 - rest; }
    return Math.max(60, Math.min(640, Math.round(room))); },
  filmSet(kind, box, h, max){ this.filmH(kind); if (h == null) delete this._fh[kind]; else this._fh[kind] = Math.round(Math.max(40, Math.min(max || 640, h)));
    this.filmApply(box, kind); cancelAnimationFrame(this._fhA); this._fhA = requestAnimationFrame(() => { this.film(box, kind); if (kind === 'ch'){ if (box.dataset.place === 'float') this.floatAt(box); else this.chFit(); } }); },
  filmSave(){ try { localStorage.setItem(this.HKEY, JSON.stringify(this._fh || {})); } catch(e){} },
  film(box, kind){ const st = this.st(kind), cv = box.querySelector('.tmeFilm canvas'); if (!st || !cv || !st.subs || !st.subs.length) return;
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (W < 40) return; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const B = st.subs, n = B.length, L = 10, R = W - 10, slot = (R - L) / n, top = 14, bot = H - 16, hi = Math.max(st.full.h, ...B.map(b => b.h)), lo = Math.min(st.full.l, ...B.map(b => b.l)), Y = p => top + 3 + (hi - p) / ((hi - lo) || 1) * (bot - top - 6), j = st.j == null ? n - 1 : st.j, bw = Math.max(1, Math.min(slot * 0.62, Math.max(9, H * 0.2)));
    /* the ruler: a tick on every step, a longer one with the time every so often */
    const every = Math.max(1, Math.ceil(56 / slot)); c.font = '10px JetBrains Mono, monospace'; c.textBaseline = 'top'; c.textAlign = 'center';
    for (let k = 0; k <= n; k++){ const x = Math.round(L + k * slot) + 0.5, big = k % every === 0; c.strokeStyle = big ? 'rgba(126,156,224,.45)' : 'rgba(126,156,224,.18)'; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, big ? 7 : 4); c.stroke();
      if (big && k < n && x < R - 24){ c.fillStyle = '#6F7F9E'; c.fillText(this.hm(st.sym, B[k].t, st.step[1] < 60), x, H - 12); } }
    /* the open of the candle */
    { const y = Math.round(Y(st.O)) + 0.5; c.strokeStyle = 'rgba(79,216,247,.28)'; c.setLineDash([3, 4]); c.beginPath(); c.moveTo(L, y); c.lineTo(R, y); c.stroke(); c.setLineDash([]); }
    /* the steps: played ones bright, the ones still to come faint */
    for (let k = 0; k < n; k++){ const b = B[k], x = L + (k + 0.5) * slot, up = b.c >= b.o; c.globalAlpha = k <= j ? 1 : 0.16; c.strokeStyle = '#5C6F92'; c.lineWidth = bw > 16 ? 2 : 1; c.beginPath(); c.moveTo(Math.round(x) + 0.5, Y(b.h)); c.lineTo(Math.round(x) + 0.5, Y(b.l)); c.stroke(); c.fillStyle = up ? '#3DDC97' : '#FF6B7A'; const yo = Y(b.o), yc = Y(b.c); c.fillRect(x - bw / 2, Math.min(yo, yc), bw, Math.max(1, Math.abs(yc - yo))); }
    c.globalAlpha = 1; c.lineWidth = 1;
    if (st.j != null){ c.fillStyle = 'rgba(79,216,247,.06)'; c.fillRect(L, top, (j + 1) * slot, bot - top); }
    /* the playhead */
    const x = Math.round(L + (j + 1) * slot) + 0.5; c.strokeStyle = '#4FD8F7'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, 8); c.lineTo(x, H - 14); c.stroke(); c.lineWidth = 1;
    c.fillStyle = '#4FD8F7'; c.beginPath(); c.moveTo(x - 6, 0); c.lineTo(x + 6, 0); c.lineTo(x + 6, 6); c.lineTo(x, 11); c.lineTo(x - 6, 6); c.closePath(); c.fill();
    const lab = st.j == null ? 'close ' + this.hm(st.sym, st.T0 + st.S) : this.hm(st.sym, B[j].t + st.step[1], st.step[1] < 60); c.font = '700 10.5px JetBrains Mono, monospace'; const tw = c.measureText(lab).width + 10, bx = Math.max(2, Math.min(W - tw - 2, x + 8)); c.fillStyle = 'rgba(4,18,26,.92)'; c.fillRect(bx, 12, tw, 15); c.strokeStyle = 'rgba(79,216,247,.6)'; c.strokeRect(bx + 0.5, 12.5, tw - 1, 14); c.fillStyle = '#E6EEFF'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(lab, bx + 5, 20); },
  paintRead(box, kind){ const el = box.querySelector('[data-tmeread]'), st = this.st(kind); if (!el || !st) return; const g = kind === 'rp' ? this.rpP() : this.chP(); if (!g) { el.innerHTML = ''; return; }
    el.innerHTML = this.readHtml(st, g.P, g.i); clearTimeout(this['_sT' + kind]); this['_sT' + kind] = setTimeout(() => { const s2 = el.querySelector('[data-tmesig]'); if (!s2 || !el.isConnected) return; let list = null; if (kind === 'ch'){ const D = this.sigData(); list = D && this.ch ? D.at.get(this.ch.idx) || [] : null; } else { const g2 = this.rpP(); if (g2) list = this.sigsAt(g2.P, g2.i); } if (list) s2.innerHTML = this.sigHtml(list); }, 320); },
  bindTrack(box, kind){ if (box._tmeB) return; box._tmeB = true; box.tabIndex = 0;
    /* the edge: drag it to make the candles taller or shorter */
    box.addEventListener('pointerdown', e => { const g = e.target.closest('[data-tmegrip]'), f = box.querySelector('.tmeFilm'); if (!g || !f || e.button !== 0) return; e.preventDefault(); e.stopPropagation();
      const dir = +g.dataset.tmegrip, h0 = f.getBoundingClientRect().height, y0 = e.clientY, max = this.filmMax(kind, box, h0); box.classList.add('sizing'); g.focus({ preventScroll: true });
      const mv = ev => this.filmSet(kind, box, h0 + dir * (ev.clientY - y0), max), up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); box.classList.remove('sizing'); this.filmSave(); };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up); });
    box.addEventListener('dblclick', e => { if (!e.target.closest('[data-tmegrip]')) return; e.preventDefault(); e.stopPropagation(); const f = box.querySelector('.tmeFilm'); if (!f) return; const h0 = f.getBoundingClientRect().height, max = this.filmMax(kind, box, h0); this.filmSet(kind, box, h0 < this.BIG - 20 ? Math.min(this.BIG, max) : null, max); this.filmSave(); });
    box.addEventListener('keydown', e => { const g = e.target.closest && e.target.closest('[data-tmegrip]'); if (!g || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return; e.preventDefault(); e.stopImmediatePropagation(); const f = box.querySelector('.tmeFilm'); if (!f) return;
      const h0 = f.getBoundingClientRect().height, max = this.filmMax(kind, box, h0); this.filmSet(kind, box, h0 + (e.key === 'ArrowDown' ? 1 : -1) * +g.dataset.tmegrip * (e.shiftKey ? 48 : 12), max); this.filmSave(); });
    box.addEventListener('click', e => { const b = e.target.closest('[data-tme]'); if (!b) return; e.preventDefault(); e.stopPropagation(); const v = b.dataset.tme, st = this.st(kind);
      if (v === 'close') return kind === 'rp' ? this.rpClose() : this.chClose(true);
      if (v === 'place') return this.spotNext();
      if (!st) return; if (v === 'prev') return this.go(kind, -1); if (v === 'next') return this.go(kind, 1); if (v === 'play') return this.play(kind); if (v === 'whole') return this.setJ(kind, null); if (v === 'room') return void (typeof CandleRoom !== 'undefined' && CandleRoom.open(kind));
      if (v.startsWith('step:')){ const s = this.steps(st.S, st.sym).find(x => x[0] === v.slice(5)); if (!s || !this.can(st.sym, st.T0, s[1])) return; this.stop(kind); this.setJ(kind, null); st.step = s; this.load(st, () => this.repaint(kind)); } });
    /* floating: its title bar drags it, inside the chart */
    box.addEventListener('pointerdown', e => { if (kind !== 'ch' || box.dataset.place !== 'float' || e.button !== 0 || !e.target.closest('.tmeHead') || e.target.closest('button')) return; const wrap = this.$('mainWrap'); if (!wrap) return; e.preventDefault(); e.stopPropagation();
      const w = wrap.getBoundingClientRect(), r = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; box.classList.add('drag');
      const mv = ev => { const x = Math.max(0, Math.min(Math.max(0, w.width - r.width), ev.clientX - w.left - dx)), y = Math.max(0, Math.min(Math.max(0, w.height - r.height), ev.clientY - w.top - dy)); box.style.left = x + 'px'; box.style.top = y + 'px'; this._fp = { x, y }; },
        up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); box.classList.remove('drag'); if (this._fp) try { localStorage.setItem(this.FKEY, JSON.stringify(this._fp)); } catch(x){} };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up); });
    box.addEventListener('pointerdown', e => { const cv = e.target.closest('.tmeFilm canvas'), st = this.st(kind); if (!cv || !st || !st.subs || !st.subs.length || e.button !== 0) return; e.preventDefault(); e.stopPropagation(); this.stop(kind); try { cv.setPointerCapture(e.pointerId); } catch(x){}
      const at = ev => { const r = cv.getBoundingClientRect(), n = st.subs.length, slot = (r.width - 20) / n; return Math.max(0, Math.min(n - 1, Math.floor((ev.clientX - r.left - 10) / slot))); };
      this.setJ(kind, at(e)); const mv = ev => this.setJ(kind, at(ev)), up = () => { cv.removeEventListener('pointermove', mv); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); }; cv.addEventListener('pointermove', mv); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); box.focus({ preventScroll: true }); });
    box.addEventListener('keydown', e => { const st = this.st(kind); if (!st || !st.subs || !st.subs.length || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return; const n = st.subs.length, j = st.j == null ? n - 1 : st.j;
      if (e.key === 'ArrowLeft'){ this.stop(kind); if (st.j === 0) this.edge(kind, -1); else this.setJ(kind, Math.max(0, j - 1)); } else if (e.key === 'ArrowRight'){ this.stop(kind); if (st.j == null) this.edge(kind, 1); else this.setJ(kind, j + 1 >= n - 1 ? null : j + 1); } else if (e.key === 'PageDown'){ this.stop(kind); this.walk(kind, 1); } else if (e.key === 'PageUp'){ this.stop(kind); this.walk(kind, -1); } else if (e.key === 'Home'){ this.stop(kind); this.setJ(kind, 0); } else if (e.key === 'End'){ this.stop(kind); this.setJ(kind, null); } else if (e.key === ' '){ this.play(kind); } else if (e.key === 'Enter'){ if (typeof CandleRoom !== 'undefined') CandleRoom.open(kind); } else return;
      e.preventDefault(); e.stopPropagation(); }); },
  setJ(kind, j){ const st = this.st(kind); if (!st) return; if (j != null && (!st.subs || j >= st.subs.length - 1)) j = null; if (j === st.j && st._painted) return; st.j = j; st._painted = true; const bar = j == null ? null : this.part(st, j);
    if (kind === 'rp') this.rpPatch(bar); else this.chPatch(bar);
    const box = this.box(kind); if (box){ const w = box.querySelector('[data-tme="whole"]'); if (w) w.classList.toggle('on', j == null); cancelAnimationFrame(this['_fA' + kind]); this['_fA' + kind] = requestAnimationFrame(() => { this.film(box, kind); this.paintRead(box, kind); }); } this.echo(kind); },
  play(kind){ const st = this.st(kind); if (!st || !st.subs || !st.subs.length) return; if (st.playing) return this.stop(kind); st.playing = true; if (st.j == null) this.setJ(kind, 0); this.pace(kind); this.btns(kind); this.echo(kind); },
  /* the pace: a whole candle takes about twelve seconds at 1×; faster speeds shorten the wait, then skip steps */
  pace(kind){ const st = this.st(kind); if (!st || !st.playing) return; clearInterval(st.timer); const n = st.subs.length; let ms = Math.max(40, Math.min(700, 12000 / n)) / (this.spd || 1), stride = 1; if (ms < 30){ stride = Math.ceil(30 / ms); ms = 30; }
    st.timer = setInterval(() => { if (this.st(kind) !== st){ clearInterval(st.timer); return; } if (st.j == null || st.j + stride >= n - 1){ this.setJ(kind, null); return this.stop(kind); } this.setJ(kind, st.j + stride); }, ms); },
  setSpeed(kind, v){ this.spd = v; this.pace(kind); },
  stop(kind){ const st = this.st(kind); if (!st) return; if (st.timer) clearInterval(st.timer); st.timer = null; if (st.playing){ st.playing = false; this.btns(kind); this.echo(kind); } },
  btns(kind){ const box = this.box(kind), st = this.st(kind), p = box && box.querySelector('[data-tme="play"]'); if (p && st){ p.textContent = st.playing ? '❚❚' : '▶'; p.classList.toggle('on', !!st.playing); } },
  box(kind){ return this.$(kind === 'rp' ? 'tmeRp' : 'tmeCh'); },
  repaint(kind){ if (kind === 'rp') this.rpStage(); else this.chStage(); },
  go(kind, d){ const st = this.st(kind); if (!st) return; this.stop(kind); if (kind === 'rp') this.rpOpen(st.k + d); else this.chOpen(st.idx + d, null, true); },
  /* on into the candle after this one, standing at its open (nothing of it shown yet); back lands on the close of the one before */
  atEnd(kind){ const st = this.st(kind); if (!st) return true; if (kind === 'rp'){ const V = typeof Replay !== 'undefined' && Replay.V; return !V || st.k >= V.P.n - 1; } return st.idx >= Chart.raw.length - 1; },
  /* an arrow at the open or the close stays in this candle: the button that goes on is lit, and a short note says which */
  edge(kind, d){ const R = typeof CandleRoom !== 'undefined' && CandleRoom.on && CandleRoom.el && CandleRoom.kind === kind ? CandleRoom.el : null, box = this.box(kind), bs = [];
    if (R) bs.push(R.querySelector('[data-c="' + (d > 0 ? 'on' : 'off') + '"]')); if (box) bs.push(box.querySelector('[data-tme="' + (d > 0 ? 'next' : 'prev') + '"]'));
    for (const b of bs) if (b){ b.classList.remove('ask'); void b.offsetWidth; b.classList.add('ask'); }
    const now = Date.now(); if (now - (this._edgeT || 0) < 2500) return; this._edgeT = now;
    this.toast(d > 0 ? 'The candle has closed. Press ' + (R ? 'Next candle ▶▶' : 'candle ▶') + ' (or Page Down) to go on to the next one.' : 'This is the candle\'s open. Press ' + (R ? '◀◀' : '◀ candle') + ' (or Page Up) for the candle before.', 'info'); },
  walk(kind, d, play){ const st0 = this.st(kind); if (!st0) return false;
    if (d > 0 && this.atEnd(kind)){ this.toast('This is the newest candle here: the next one has not started yet', 'info'); return false; }
    if (d < 0 && (kind === 'rp' ? st0.k <= 0 : st0.idx <= 10)){ this.toast('This is the first candle that can be opened here', 'info'); return false; }
    this.go(kind, d); const st = this.st(kind); if (!st || st === st0) return false;
    if ((d > 0 || play) && st.loading){ st.enter = { play: !!play }; if (kind === 'ch') this.chPatch({ high: st.O, low: st.O, close: st.O, volume: 0 }); } return true; },

  /* ---------- where the track on Charts sits: under the chart like an indicator window, above it, or floating ---------- */
  PKEY: 'astra_tme_place', FKEY: 'astra_tme_float',
  SPOTS: [['below', '▁ Below', 'under the chart, like an indicator window'], ['above', '▔ Above', 'fixed above the chart'], ['float', '❐ Floating', 'over the chart: drag it by its title']],
  spot(){ let p = ''; try { p = localStorage.getItem(this.PKEY) || ''; } catch(e){} return this.SPOTS.some(x => x[0] === p) ? p : 'below'; },
  spotNext(){ const i = this.SPOTS.findIndex(x => x[0] === this.spot()), p = this.SPOTS[(i + 1) % this.SPOTS.length]; try { localStorage.setItem(this.PKEY, p[0]); } catch(e){} this.chStage(); this.toast('Time machine track: ' + p[2], 'info'); },
  spotBtn(){ const p = this.SPOTS.find(x => x[0] === this.spot()); return '<button type="button" class="tmeBtn tmeSpot" data-tme="place" title="Where this track sits. Now: ' + this.esc(p[2]) + '. Press for the next place: below the chart, above it, floating." aria-label="Where this track sits: ' + this.esc(p[1].slice(2)) + '">' + p[1].slice(0, 1) + '</button>'; },
  floatAt(box){ const wrap = this.$('mainWrap'); if (!wrap) return; let p = this._fp; if (!p){ try { p = JSON.parse(localStorage.getItem(this.FKEY) || 'null'); } catch(e){} }
    const W = wrap.clientWidth, H = wrap.clientHeight, bw = box.offsetWidth || 620, bh = box.offsetHeight || 170; if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') p = { x: 10, y: H - bh - 34 };
    p = { x: Math.max(0, Math.min(Math.max(0, W - bw), p.x)), y: Math.max(0, Math.min(Math.max(0, H - bh), p.y)) }; this._fp = p; box.style.left = p.x + 'px'; box.style.top = p.y + 'px'; },
  chFit(){ requestAnimationFrame(() => { try { window.dispatchEvent(new Event('resize')); } catch(e){} this.sigSoon(); }); },

  /* ---------- the others follow: the candle's own chart, the Signals board, the Replay's signals card ---------- */
  echo(kind){ try { if (typeof CandleRoom !== 'undefined') CandleRoom.sync(kind); } catch(e){ console.warn('candle room', e); }
    this._eW = this._eW || {}; if (this._eW[kind]) return; this._eW[kind] = setTimeout(() => { this._eW[kind] = 0; try { if (kind === 'rp') this.rsFollow(); else this.sbFollow(); } catch(e){ console.warn('time machine', e); } }, 160); },
  /* which step a newly opened candle starts with: the one chosen in the candle's chart, else the one before, else a sensible one */
  stepFor(sym, S, T0, prev){ const room = typeof CandleRoom !== 'undefined' && CandleRoom.on, L = this.steps(S, sym); if (room && CandleRoom.want){ const x = L.find(q => q[0] === CandleRoom.want); if (x && this.can(sym, T0, x[1])) return x; }
    if (prev && prev.S === S && prev.step && this.can(sym, T0, prev.step[1])) return prev.step; return this.pick(sym, S, T0, room); },
  /* Charts: while the chart is cut at a candle (time machine or bar replay), the Signals board reads that moment, not now */
  sbBack(){ try { const C = Chart; return C.replay.active && !C.replay.selecting ? C.view() : null; } catch(e){ return null; } },
  sbInit(){ const SB = typeof SignalBoard !== 'undefined' ? SignalBoard : null; if (!SB || !SB.compute || !SB.paint) return false; if (SB._tme) return true; SB._tme = true; const me = this;
    const cp = SB.compute; SB.compute = function(){ const back = me.sbBack(); if (!back) return cp.apply(this, arguments); const keep = Chart.raw; Chart.raw = back; try { return cp.apply(this, arguments); } finally { Chart.raw = keep; } };
    const pt = SB.paint; SB.paint = function(){ const r = pt.apply(this, arguments); try { me.sbNote(); } catch(e){} return r; };
    return true; },
  sbFollow(){ if (typeof SignalBoard === 'undefined' || !SignalBoard._tme) return; if (SignalBoard.active()) SignalBoard.tick(true); else this.sbNote(); },
  sbNote(){ const w = this.$('sgWrap'); if (!w) return; let el = this.$('tmeSgNote'); const back = this.sbBack(); if (!back || !back.length){ if (el) el.remove(); return; }
    const st = this.ch, last = back[back.length - 1], when = st ? this.moment(st) : this.day(STORE.symbol, last.rawTime != null ? last.rawTime : last.time, tfSeconds(STORE.tf));
    const h = '<b>BACK IN TIME</b><span>' + (back.length < 260 ? 'Only ' + back.length + ' candles lie before this one. The board needs 260 to read every indicator, so it cannot go back this far.' : 'The dial, the lights and the fresh signals are read at <i>' + this.esc(when) + '</i>' + (st && st.j != null ? ', with the candle as it stood then' : '') + '. The other timeframes and the bot rule show now.') + '</span><button type="button" data-tmenow title="Leave the time machine and read the live chart again">Back to now</button>';
    if (!el){ el = document.createElement('div'); el.id = 'tmeSgNote'; el.className = 'tmeNote'; } if (el.parentElement !== w) w.prepend(el); if (el._h !== h){ el._h = h; el.innerHTML = h; } },
  /* Replay: the card "The signals board, when it opened" re-reads the trade's own timeframe at the playhead */
  rsInit(){ const RS = typeof ReplaySig !== 'undefined' ? ReplaySig : null; if (!RS || !RS.paint) return false; if (RS._tme) return true; RS._tme = true; const me = this, p = RS.paint; RS.paint = function(){ const r = p.apply(this, arguments); try { me.rsNote(); } catch(e){} return r; }; return true; },
  rsOwn(){ const RS = typeof ReplaySig !== 'undefined' ? ReplaySig : null, R = typeof Replay !== 'undefined' ? Replay : null; if (!RS || !R || !R.V || !R.t || RS.t !== R.t || !RS.rows) return null; return RS.rows.find(r => r.tf === R.t.tf) || null; },
  rsFollow(){ const own = this.rsOwn(), st = this.rp; if (!own){ this.rsNote(); return; }
    if (!st){ if (own._T0 !== undefined){ own.T = own._T0; delete own._T0; ReplaySig.paint(); } else this.rsNote(); return; }
    if (own._T0 === undefined) own._T0 = own.T === undefined ? null : own.T; const k = st.k, B = Replay.bars || []; let T = null;
    if (k >= 259){ try { T = SignalBoard.tally(B.slice(Math.max(0, k + 1 - SignalBoard.LOOK), k + 1)); } catch(e){} } own.T = T || { few: true }; ReplaySig.paint(); },
  rsNote(){ const box = this.$('rpSig'); if (!box) return; let el = this.$('tmeRsNote'); const st = this.rp; if (!st || typeof Replay === 'undefined' || !Replay.t){ if (el) el.remove(); return; }
    const own = this.rsOwn(); if (own && own._T0 === undefined) this.echo('rp');
    const h = '<b>TIME MACHINE</b><span>The ' + this.esc(Replay.t.tf) + ' lights below are read at <i>' + this.esc(this.moment(st)) + '</i>' + (st.j != null ? ', with the candle as it stood then' : ', when that candle closed') + '. The other timeframes stay as they were at the entry.</span>';
    if (!el || el.parentElement !== box){ if (el) el.remove(); el = document.createElement('div'); el.id = 'tmeRsNote'; el.className = 'tmeNote'; box.prepend(el); } el.innerHTML = h; },
  /* the candles of the chart's own timeframe up to and including the opened one, whole (for reading the signals through it) */
  parent(kind){ const st = this.st(kind); if (!st) return null; const N = 1300, f = st.full, mk = (b, i, a) => i === a.length - 1 ? Object.assign({}, b, { high: f.h, low: f.l, close: f.c, volume: f.v }) : b;
    if (kind === 'rp'){ const B = (typeof Replay !== 'undefined' && Replay.bars) || []; return B.slice(Math.max(0, st.k + 1 - N), st.k + 1).map(mk); }
    const raw = (typeof Chart !== 'undefined' && Chart.raw) || []; return raw.slice(Math.max(0, st.idx + 1 - N), st.idx + 1).map(mk); },
  /* the trade being replayed, with its times on the candles' own clock */
  trade(kind){ if (kind !== 'rp' || typeof Replay === 'undefined' || !Replay.t) return null; const t = Replay.t, raw = ms => { try { const r = Autopsy.raw(t, ms); return isFinite(r) ? r : null; } catch(e){ return null; } };
    return { dir: t.dir > 0 ? 1 : -1, entry: +t.entry || 0, sl: +t.sl || 0, tp: +t.tp || 0, exit: +t.exit || 0, t0: raw(t.t0), t1: t.t1 ? raw(t.t1) : null, name: t.botName || '', win: t.pnl > 0 }; },
  /* where the opened candle sits on the screen (the candle's chart grows out of it) */
  origin(kind){ try { const st = this.st(kind); if (!st) return null;
      if (kind === 'rp'){ const R = Replay, g = R.g2, cv = R.$('rpCv'); if (!g || !cv || R.d3) return null; const r = cv.getBoundingClientRect(); return { x: r.left + g.X(st.k), y: r.top + (g.Y(st.full.h) + g.Y(st.full.l)) / 2 }; }
      const r = this.$('mainChart').getBoundingClientRect(), x = Chart.main.timeScale().logicalToCoordinate(st.idx), y = Chart.priceSeries.priceToCoordinate((st.full.h + st.full.l) / 2); return x == null || y == null ? null : { x: r.left + x, y: r.top + y }; } catch(e){ return null; } },

  /* ---------- the Replay studio ---------- */
  rpInit(){ const R = typeof Replay !== 'undefined' ? Replay : null; if (!R) return false; if (R._tme) return true; R._tme = true; const me = this;
    const tb = R.toolbar; R.toolbar = function(){ const h = tb.apply(this, arguments); return h.replace('<span class="rpTbPen">', '<button type="button" class="rpTbIco tmeIco' + (this.tool === 'tm' ? ' on' : '') + '" data-r="tool:tm" title="Time machine (T): press a candle and everything goes back to it · drag along the chart to scrub · the track under the chart plays the inside of that candle">' + me.ICON + '</button><span class="rpTbPen">'); };
    const ps = R.paintStage; R.paintStage = function(){ const r = ps.apply(this, arguments); me.rpStage(); return r; };
    const d2 = R.draw2d; R.draw2d = function(){ const r = d2.apply(this, arguments); try { me.rpOverlay(); } catch(e){} return r; };
    const dr = R.draw; R.draw = function(){ me.rpFollow(); return dr.apply(this, arguments); };
    const se = R.select; R.select = function(){ me.rpDrop(); me.echo('rp'); return se.apply(this, arguments); };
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
  rpClose(){ this.rpDrop(); const R = Replay; if (R.tool === 'tm') R.setTool('pan'); else this.rpStage(); R.draw(); this.echo('rp'); },
  rpOpen(k){ const R = Replay, V = R && R.V; if (!V) return; clearTimeout(this._fT); k = Math.max(0, Math.min(V.P.n - 1, k)); const prev = this.rp; this.rpDrop(); const P = V.P, t = R.t, S = (typeof Autopsy !== 'undefined' && Autopsy.TF[t.tf]) || tfSeconds(t.tf), T0 = P.t[k];
    const st = this.rp = { k, sym: t.sym, S, T0, O: P.o[k], full: { o: P.o[k], h: P.h[k], l: P.l[k], c: P.c[k], v: P.v[k] }, j: null, subs: null, step: this.stepFor(t.sym, S, T0, prev) };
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
      window.addEventListener('mousemove', mv, true); window.addEventListener('mouseup', up, true); }, true);
    cb.addEventListener('dblclick', e => { if (Replay.tool !== 'tm' || !e.target || e.target.id !== 'rpCv') return; e.preventDefault(); e.stopPropagation(); if (this.rp && typeof CandleRoom !== 'undefined') CandleRoom.open('rp'); }, true); },
  rpKeys(host){ if (host._tmeK) return; host._tmeK = true; host.addEventListener('keydown', e => { const R = Replay; if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey || !R.V) return;
      if (e.key === 't' || e.key === 'T'){ e.preventDefault(); e.stopPropagation(); R.setTool(R.tool === 'tm' ? 'pan' : 'tm'); return; }
      if (this.rp && e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')){ const st = this.rp; if (!st.subs || !st.subs.length) return; e.preventDefault(); e.stopPropagation(); const n = st.subs.length, j = st.j == null ? n - 1 : st.j; this.stop('rp'); this.setJ('rp', e.key === 'ArrowLeft' ? Math.max(0, j - 1) : j + 1); } }, true); },
  rpOverlay(){ const R = Replay, g = R.g2; if (!g || R.d3 || !(this.rp || R.tool === 'tm')) return; const cv = R.$('rpCv'); if (!cv) return; const dpr = window.devicePixelRatio || 1, c = cv.getContext('2d'); c.save(); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { X, cw, mainH } = g, colx = i => X(i) - cw / 2;
    if (R.tool === 'tm' && R.hov != null && (!this.rp || R.hov !== this.rp.k)){ c.fillStyle = 'rgba(230,238,255,.05)'; c.fillRect(colx(R.hov), 0, cw, mainH); }
    if (this.rp && this.rp.k >= R.a && this.rp.k <= R.b){ const x0 = colx(this.rp.k); c.fillStyle = 'rgba(79,216,247,.10)'; c.fillRect(x0, 0, cw, mainH); c.strokeStyle = 'rgba(79,216,247,.35)'; c.lineWidth = 1; c.strokeRect(Math.round(x0) + 0.5, 0.5, Math.max(1, Math.round(cw) - 1), mainH - 1); }
    const x = Math.round(X(R.cur) + cw / 2) + 0.5; c.strokeStyle = '#4FD8F7'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, 10); c.lineTo(x, mainH); c.stroke();
    c.fillStyle = '#4FD8F7'; c.beginPath(); c.moveTo(x - 7, 0); c.lineTo(x + 7, 0); c.lineTo(x + 7, 7); c.lineTo(x, 13); c.lineTo(x - 7, 7); c.closePath(); c.fill();
    const st = this.rp, lab = st && st.k === R.cur && st.j != null && st.subs ? 'inside · ' + this.hm(st.sym, st.subs[st.j].t + st.step[1], st.step[1] < 60) : R.when(R.V.P.t[R.cur], R.t); c.font = '700 10.5px JetBrains Mono, monospace'; const tw = c.measureText(lab).width + 10, bx = Math.min(g.W - g.padR - tw - 2, x + 10);
    c.fillStyle = 'rgba(4,18,26,.92)'; c.fillRect(bx, 2, tw, 16); c.strokeStyle = 'rgba(79,216,247,.6)'; c.lineWidth = 1; c.strokeRect(bx + 0.5, 2.5, tw - 1, 15); c.fillStyle = '#E6EEFF'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(lab, bx + 5, 10.5); c.restore(); },

  /* ---------- Charts ---------- */
  chInit(){ const C = typeof Chart !== 'undefined' ? Chart : null; if (!C || !C.main || !C.priceSeries) return false; if (C._tme) return true; C._tme = true; const me = this;
    const v0 = C.view; C.view = function(){ const v = v0.apply(this, arguments), s = me.ch; if (!s || !s.part || !this.replay.active || s.idx !== this.replay.idx || !v.length) return v; const out = v.slice(); out[out.length - 1] = Object.assign({}, out[out.length - 1], s.part); return out; };
    const ex = C.replayExit; C.replayExit = function(){ me.chClose(false); return ex.apply(this, arguments); };
    const bg = C.replayBeginAt; C.replayBeginAt = function(){ const pick = me._pick; me._pick = false; const r = bg.apply(this, arguments); if (pick && this.replay.active) me.chOpen(this.replay.idx, null, true); return r; };
    const ui = C.updateReplayUI; C.updateReplayUI = function(){ const r = ui.apply(this, arguments); try { me.chFollow(); if (this.replay.active) me.echo('ch'); } catch(e){} return r; };
    try { C.main.timeScale().subscribeVisibleLogicalRangeChange(() => this.sigSoon()); } catch(e){}
    try { C.main.subscribeClick(p => this.chClick(p)); } catch(e){}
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
    const st = this.ch = { idx, sym: STORE.symbol, S, T0, O: c.open, full: { o: c.open, h: c.high, l: c.low, c: c.close, v: c.volume || 0 }, j: null, part: null, subs: null, why: why || null, step: this.stepFor(STORE.symbol, S, T0, keep ? prev : null) };
    C.replay.idx = idx; C.replayRender(); try { C.main.timeScale().scrollToRealTime(); } catch(e){}
    this.chStage(); this.load(st, () => { if (this.ch === st) this.chStage(); }); this.sigSoon(); },
  /* with the time machine open, a press on another candle opens that one (not while a drawing tool or a drawing has the press) */
  chClick(p){ const C = Chart, st = this.ch; if (!st || !p || !p.point || this._pick || !C.replay.active || C.replay.selecting || C.replay.playing) return;
    try { if (typeof Draw !== 'undefined' && (Draw.tool || Draw.hitTest(p.point.x, p.point.y) >= 0)) return; } catch(e){}
    const time = C.main.timeScale().coordinateToTime(p.point.x); if (time == null) return; const idx = C.raw.findIndex(c => c.time >= time); if (idx < 10 || idx === st.idx) return;
    this.chOpen(idx, null, true); },
  chClose(exit){ clearTimeout(this._cF); if (this._pick){ this._pick = false; try { Chart.replay.selecting = false; } catch(e){} const mw = this.$('mainWrap'); if (mw) mw.classList.remove('drawing'); } if (this.ch){ this.stop('ch'); this.ch = null; } const b = this.$('tmeCh'); if (b){ b.remove(); this.chFit(); } if (exit && typeof Chart !== 'undefined' && Chart.replay.active) Chart.replayExit(); this.sigSoon(); this.echo('ch'); },
  chFollow(){ const st = this.ch, C = Chart; if (!st || !C.replay.active || C.replay.idx === st.idx) return; st.part = null; clearTimeout(this._cF); if (C.replay.playing) return; const k = C.replay.idx; this._cF = setTimeout(() => { if (this.ch && C.replay.active && C.replay.idx === k && !C.replay.playing) this.chOpen(k, null, true); }, 300); },
  chStage(){ const wrap = this.$('mainWrap'); if (!wrap) return; let box = this.$('tmeCh'); if (!this.ch && !this._pick){ if (box){ box.remove(); this.chFit(); } return; }
    const fresh = !box; if (fresh){ box = document.createElement('div'); box.id = 'tmeCh'; box.className = 'tmeTrack'; }
    /* its place: a window of its own under the chart (the candles keep their room), above the chart, or floating over it */
    const p = this.spot(), was = box.dataset.place; if (p === 'float'){ if (box.parentNode !== wrap) wrap.appendChild(box); } else if (p === 'above'){ if (wrap.previousElementSibling !== box) wrap.before(box); } else if (wrap.nextElementSibling !== box) wrap.after(box);
    box.dataset.place = p; if (p !== 'float'){ box.style.left = ''; box.style.top = ''; }
    this.paintTrack(box, 'ch', 'Press a candle on the chart: it goes back to that candle, with every indicator as it was then.');
    if (p === 'float') this.floatAt(box); if (fresh || was !== p) this.chFit(); },
  /* the two switches on the chart itself, so they are in sight: Time machine, and the signal dots */
  bar(){ const wrap = this.$('mainWrap'); if (!wrap) return; let el = this.$('tmeBar');
    if (!el){ el = document.createElement('div'); el.id = 'tmeBar'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Time machine and signals');
      el.innerHTML = '<button type="button" data-tmb="time">' + this.ICON.replace('<svg ', '<svg width="13" height="13" ') + '<span>Time machine</span></button>' +
        '<button type="button" data-tmb="sig"><i aria-hidden="true"></i><span>Signals</span></button>' +
        '<button type="button" data-tmb="pick" class="pick" aria-label="Choose which signals are drawn" title="Choose which signals are drawn on the chart">▾</button>';
      el.addEventListener('click', e => { const b = e.target.closest('[data-tmb]'); if (!b) return; e.preventDefault(); e.stopPropagation(); if (b.dataset.tmb === 'sig') this.sigSet(!this.sigOn()); else if (b.dataset.tmb === 'pick') this.pickOpen(!this.$('tmeSigPick')); else if (this.ch || this._pick){ this.chClose(true); this.tools(); } else this.startPick(); });
      for (const ev of ['mousedown', 'dblclick', 'pointerdown']) el.addEventListener(ev, e => e.stopPropagation()); wrap.appendChild(el); }
    else if (el.parentNode !== wrap) wrap.appendChild(el);
    const t = el.querySelector('[data-tmb="time"]'), g = el.querySelector('[data-tmb="sig"]'), on = !!(this.ch || this._pick), sg = this.sigOn(); if (!t || !g) return;
    const pk = el.querySelector('[data-tmb="pick"]'); if (pk){ const offN = this.sigOff().size; pk.classList.toggle('on', !!this.$('tmeSigPick')); pk.textContent = offN ? '▾ ' + (ProIndN() - offN) : '▾'; } t.classList.toggle('on', on); t.setAttribute('aria-pressed', on); g.classList.toggle('on', sg); g.setAttribute('aria-pressed', sg);
    t.title = on ? 'The time machine is on. Press to leave it and come back to now.' : 'Time machine: press, then press a candle. The chart goes back to it, and you can play the inside of that candle.';
    g.title = sg ? 'The signal marks are drawn above and below the candles (green under a candle: pointing up, red over it: pointing down). Press to hide them; ▾ chooses which.' : 'Draw the one-off signals (the Signals tab\'s Fresh signals) above and below the candles. Press one to go back to its candle.';
    /* on the row of the price readout when there is room beside it, else one row down */
    const a = wrap.getBoundingClientRect(), r = el.getBoundingClientRect(); let top = 6; if (el.offsetWidth) for (const id of ['legend', 'replayBar']){ const o = this.$(id); if (!o || o.offsetParent === null) continue; const l = o.getBoundingClientRect(); if (!l.width || !l.height) continue; if (id === 'legend') top = Math.max(top, Math.round(l.top - a.top)); if (l.right + 10 > r.left && l.left < r.right) top = Math.max(top, Math.round(l.bottom - a.top) + 3); }
    const tp = top + 'px'; if (el.style.top !== tp) el.style.top = tp; },
  /* Tools: "Time machine" and "Signals on chart" next to Bar replay */
  tools(){ const rb = this.$('replayBtn'); if (!rb) return; let a = this.$('tmeBtn'), s = this.$('tmeSigBtn');
    if (!a){ a = document.createElement('button'); a.id = 'tmeBtn'; a.type = 'button'; a.className = 'tbtn'; a.title = 'Time machine: press a candle and the chart goes back to it, then play the inside of that candle'; a.dataset.tml = 'Time machine'; a.innerHTML = this.ICON.replace('<svg ', '<svg width="15" height="15" ') + ' Time';
      a.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); this.startPick(); try { if (typeof Face !== 'undefined' && Face.closePops) Face.closePops(); } catch(x){} }); }
    if (!s){ s = document.createElement('button'); s.id = 'tmeSigBtn'; s.type = 'button'; s.className = 'tbtn'; s.title = 'The signals of the Signals tab drawn on the chart; press one to go back to it';
      s.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 20V8M12 20V4M19 20v-9"/><path d="m3 10 2-2 2 2M10 6l2-2 2 2"/></svg> Signals';
      s.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); this.sigSet(!this.sigOn()); }); }
    if (rb.nextElementSibling !== a) rb.after(a); if (a.nextElementSibling !== s) a.after(s);
    s.dataset.tml = 'Signals on chart: ' + (this.sigOn() ? 'on' : 'off'); s.classList.toggle('active', this.sigOn()); a.classList.toggle('active', !!(this.ch || this._pick)); this.bar(); },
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
      el.addEventListener('mousedown', e => { if (e.target.closest('[data-tmei]')) e.stopPropagation(); });
      el.addEventListener('mouseover', e => { const b = e.target.closest('[data-tmei]'); if (b) this.tipShow(b); });
      el.addEventListener('mouseout', e => { const b = e.target.closest('[data-tmei]'); if (b && !(e.relatedTarget && b.contains(e.relatedTarget))) this.tipHide(); });
      el.addEventListener('focusin', e => { const b = e.target.closest('[data-tmei]'); if (b) this.tipShow(b); }); el.addEventListener('focusout', () => this.tipHide()); }
    const a = wrap.getBoundingClientRect(), b = mc.getBoundingClientRect(); el.style.left = (b.left - a.left) + 'px'; el.style.top = (b.top - a.top) + 'px'; el.style.width = b.width + 'px'; el.style.height = b.height + 'px'; return el; },
  sigLayout(){ if (typeof Chart === 'undefined' || !Chart.main || !Chart.priceSeries || typeof ProInd === 'undefined') return; const el = this.sigLayer(); if (!el) return;
    if (!this.sigOn()){ el.innerHTML = ''; this._sh = ''; this.tipHide(); return; }
    const D = this.sigData(); if (!D){ el.innerHTML = ''; return; } const ts = Chart.main.timeScale(), lr = ts.getVisibleLogicalRange(); if (!lr){ el.innerHTML = ''; return; }
    const w = (ts.width && ts.width()) || el.clientWidth - 60, i0 = Math.max(0, Math.floor(lr.from)), i1 = Math.min(D.v.length - 1, Math.ceil(lr.to)), span = i1 - i0 + 1, gap = span > 1 ? Math.abs((ts.logicalToCoordinate(i1) || 0) - (ts.logicalToCoordinate(i0) || 0)) / (span - 1) : 30, dots = gap < 11, max = gap >= 26 ? 3 : 1, out = [];
    const off = this.sigOff(); for (let i = i0; i <= i1; i++){ const all = D.at.get(i), list = all && (off.size ? all.filter(s => !off.has(s.id)) : all); if (!list || !list.length) continue; const x = ts.logicalToCoordinate(i); if (x == null || x < 4 || x > w - 4) continue; const bar = D.v[i];
      for (const side of [1, -1]){ const L = list.filter(s => s.dir === side); if (!L.length) continue; const y0 = Chart.priceSeries.priceToCoordinate(side > 0 ? bar.low : bar.high); if (y0 == null) continue;
        if (dots){ const y = side > 0 ? y0 + 7 : y0 - 7; out.push('<button type="button" class="tmeSig dot ' + (side > 0 ? 'up' : 'dn') + (this.ch && this.ch.idx === i ? ' cur' : '') + '" style="left:' + x.toFixed(1) + 'px;top:' + y.toFixed(1) + 'px" data-tmei="' + i + '" data-side="' + side + '" aria-label="' + this.esc(L.map(s => s.name).join(', ') + (side > 0 ? ', pointing up' : ', pointing down')) + '"></button>'); continue; }
        L.slice(0, max).forEach((s, m) => { const y = side > 0 ? y0 + 12 + m * 15 : y0 - 12 - m * 15; out.push('<button type="button" class="tmeSig ' + (side > 0 ? 'up' : 'dn') + (this.ch && this.ch.idx === i ? ' cur' : '') + '" style="left:' + x.toFixed(1) + 'px;top:' + y.toFixed(1) + 'px" data-tmei="' + i + '" data-side="' + side + '" aria-label="' + this.esc(s.name + (side > 0 ? ', pointing up' : ', pointing down')) + '">' + this.esc(this.CODE[s.id] || s.id) + '</button>'); });
        if (L.length > max){ const y = side > 0 ? y0 + 12 + max * 15 : y0 - 12 - max * 15; out.push('<button type="button" class="tmeSig more ' + (side > 0 ? 'up' : 'dn') + '" style="left:' + x.toFixed(1) + 'px;top:' + y.toFixed(1) + 'px" data-tmei="' + i + '" data-side="' + side + '" aria-label="' + this.esc(L.slice(max).map(s => s.name).join(', ')) + '">+' + (L.length - max) + '</button>'); } } }
    const html = out.join(''); if (html !== this._sh || !el.innerHTML){ this._sh = html; el.innerHTML = html; if (this._tipB && !this._tipB.isConnected) this.tipHide(); } },
  /* the card shown on a signal mark: every signal on that side of that candle, what it reads, and where they are set */
  FAMN: { trend: 'Trend', structure: 'Structure', reversal: 'Turning points', breakout: 'Breakout', model: 'Model' },
  tipShow(b){ const D = this._sd, wrap = this.$('mainWrap'); if (!D || !wrap) return; const i = +b.dataset.tmei, side = +b.dataset.side || 0, off = this.sigOff(), bar = D.v[i];
    const L = (D.at.get(i) || []).filter(s => (!side || s.dir === side) && !off.has(s.id)); if (!L.length || !bar) return this.tipHide();
    let el = this.$('tmeSigTip'); if (!el){ el = document.createElement('div'); el.id = 'tmeSigTip'; el.setAttribute('role', 'tooltip'); wrap.appendChild(el); }
    const fam = id => { const S = (typeof ProInd !== 'undefined' && ProInd.SIGNALS || []).find(x => x.id === id); return S ? this.FAMN[S.family] || S.family : ''; }, when = this.day(STORE.symbol, bar.rawTime != null ? bar.rawTime : bar.time, tfSeconds(STORE.tf));
    el.innerHTML = '<div class="hd"><b class="' + (side > 0 ? 'up' : 'dn') + '">' + (side > 0 ? '▲ Pointing up' : '▼ Pointing down') + '</b><span>' + this.esc(when) + '</span></div>' +
      L.map(s => '<div class="row"><i class="' + (s.dir > 0 ? 'up' : 'dn') + '">' + this.esc(this.CODE[s.id] || s.id) + '</i><div><b>' + this.esc(s.name) + '</b><span>' + this.esc(s.how) + (fam(s.id) ? ' · ' + this.esc(fam(s.id)) : '') + '</span></div></div>').join('') +
      '<div class="ft">One-off signals read from this chart, the same as the Signals tab’s <b>Fresh signals</b>. Press the mark: the chart goes back to this candle. <b>▾</b> beside <b>Signals</b> (top right) chooses which are drawn; <b>Signals</b> turns them all off.</div>';
    el.hidden = false; this._tipB = b; const a = wrap.getBoundingClientRect(), r = b.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, cx = r.left + r.width / 2 - a.left;
    let x = cx + 14; if (x + w > a.width - 8) x = cx - 14 - w; x = Math.max(6, x); let y = side > 0 ? r.bottom - a.top + 8 : r.top - a.top - h - 8; if (y + h > a.height - 6) y = r.top - a.top - h - 8; if (y < 6) y = Math.min(a.height - h - 6, r.bottom - a.top + 8); y = Math.max(6, y);
    el.style.left = Math.round(x) + 'px'; el.style.top = Math.round(y) + 'px'; },
  tipHide(){ this._tipB = null; const el = this.$('tmeSigTip'); if (el) el.hidden = true; },
  /* which signals are drawn: every one unless switched off here (remembered) */
  OKEY: 'astra_tme_sigoff',
  sigOff(){ if (this._off) return this._off; let a = []; try { a = JSON.parse(localStorage.getItem(this.OKEY) || '[]'); } catch(e){} return this._off = new Set(Array.isArray(a) ? a : []); },
  sigOffSet(set){ this._off = new Set(set); try { localStorage.setItem(this.OKEY, JSON.stringify([...this._off])); } catch(e){} this._sh = ''; this.tipHide(); this.sigLayout(); this.bar(); if (this.$('tmeSigPick')) this.pickPaint(); },
  pickOpen(on){ const wrap = this.$('mainWrap'); let el = this.$('tmeSigPick'); if (!on){ if (el) el.remove(); document.removeEventListener('pointerdown', this._pickAway, true); document.removeEventListener('keydown', this._pickKey, true); this.bar(); return; }
    if (!wrap || typeof ProInd === 'undefined') return; if (!el){ el = document.createElement('div'); el.id = 'tmeSigPick'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Signals on the chart'); wrap.appendChild(el);
      for (const ev of ['mousedown', 'dblclick', 'pointerdown', 'wheel']) el.addEventListener(ev, e => e.stopPropagation());
      el.addEventListener('click', e => { const b = e.target.closest('[data-tsp]'); if (!b) return; e.preventDefault(); e.stopPropagation(); const v = b.dataset.tsp, all = ProInd.SIGNALS.map(s => s.id), off = new Set(this.sigOff());
        if (v === 'onoff') return void (this.sigSet(!this.sigOn()), this.pickPaint()); if (v === 'all') return this.sigOffSet([]); if (v === 'none') return this.sigOffSet(all); if (v === 'x') return this.pickOpen(false);
        if (v.startsWith('fam:')){ const ids = ProInd.SIGNALS.filter(s => s.family === v.slice(4)).map(s => s.id), allOn = ids.every(id => !off.has(id)); ids.forEach(id => allOn ? off.add(id) : off.delete(id)); return this.sigOffSet(off); }
        if (v.startsWith('s:')){ const id = v.slice(2); if (off.has(id)) off.delete(id); else off.add(id); if (!this.sigOn()) this.sigSet(true); return this.sigOffSet(off); } });
      this._pickAway = e => { const p = this.$('tmeSigPick'), bar = this.$('tmeBar'); if (p && !p.contains(e.target) && !(bar && bar.contains(e.target))) this.pickOpen(false); };
      this._pickKey = e => { if (e.key === 'Escape' && this.$('tmeSigPick')){ e.stopPropagation(); this.pickOpen(false); } };
      document.addEventListener('pointerdown', this._pickAway, true); document.addEventListener('keydown', this._pickKey, true); }
    this.pickPaint(); this.bar(); },
  pickPaint(){ const el = this.$('tmeSigPick'), wrap = this.$('mainWrap'), bar = this.$('tmeBar'); if (!el || !wrap) return; const off = this.sigOff(), on = this.sigOn(), S = ProInd.SIGNALS, fams = [...new Set(S.map(s => s.family))];
    el.innerHTML = '<div class="hd"><b>SIGNALS ON THE CHART</b><button type="button" class="sw' + (on ? ' on' : '') + '" data-tsp="onoff" aria-pressed="' + on + '">' + (on ? 'On' : 'Off') + '</button><button type="button" class="x" data-tsp="x" aria-label="Close">✕</button></div>' +
      '<p>One-off signals read from this chart: a <b class="up">green</b> mark under a candle points up, a <b class="dn">red</b> mark over it points down. Zoomed out they are dots; zoom in to read their short names. Point at one for what it means.</p>' +
      '<div class="qk"><button type="button" data-tsp="all">All</button><button type="button" data-tsp="none">None</button><span>' + (S.length - off.size) + ' of ' + S.length + ' drawn</span></div>' +
      fams.map(f => { const L = S.filter(s => s.family === f); return '<div class="fam"><button type="button" class="fh" data-tsp="fam:' + f + '" title="Turn the whole group on or off">' + this.esc(this.FAMN[f] || f) + '</button><div class="ch">' + L.map(s => '<button type="button" data-tsp="s:' + s.id + '" class="' + (off.has(s.id) ? '' : 'on') + '" aria-pressed="' + !off.has(s.id) + '" title="' + this.esc(s.how) + '"><i>' + this.esc(this.CODE[s.id] || s.id) + '</i>' + this.esc(s.name) + '</button>').join('') + '</div></div>'; }).join('');
    const a = wrap.getBoundingClientRect(), b = bar ? bar.getBoundingClientRect() : null; el.style.top = Math.round(b ? b.bottom - a.top + 6 : 36) + 'px'; el.style.right = Math.round(b ? a.right - b.right : 112) + 'px'; },
  /* the fresh signals in the Signals tab go back to their candle too */
  fresh(e){ const d = e.target.closest && e.target.closest('#sgEv > div'); if (!d || typeof Chart === 'undefined' || !Chart.raw) return; const em = d.querySelector('em'), txt = em ? em.textContent : '', m = txt.match(/(\d+)\s+candle/), ago = /this candle/.test(txt) ? 0 : m ? +m[1] : null; if (ago == null) return;
    e.preventDefault(); e.stopPropagation(); const name = (d.querySelector('b') || {}).textContent || '', dir = d.classList.contains('up') ? 1 : -1; this.chOpen(Chart.raw.length - 1 - ago, [{ name, dir, how: d.title || '' }]); },

  init(){ if (this._on) return; this._on = true; document.addEventListener('click', e => this.fresh(e), true);
    document.addEventListener('click', e => { if (!e.target.closest || !e.target.closest('[data-tmenow]')) return; e.preventDefault(); e.stopPropagation(); try { if (Chart.replay.active) Chart.replayExit(); else this.chClose(false); } catch(x){} }, true);
    let n = 0; const t = setInterval(() => { const a = this.rpInit(), b = this.chInit(), c = this.sbInit(), d = this.rsInit(); if (b) this.tools(); if ((a && b && c && d) || ++n > 400) clearInterval(t); }, 300); },
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => TimeMachine.init()); else TimeMachine.init();
