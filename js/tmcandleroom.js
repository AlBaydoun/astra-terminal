/* ASTRA — the candle's own chart: one candle of the time machine, opened into a full chart.

   The time machine (js/tmtime.js) goes back to a candle and plays its inside on a small track. This opens that
   same candle as a chart of its own, over the chart it came from (Charts and the Replay studio alike), so the
   side panel with the signals stays in view and follows:

     · the candle is drawn in smaller candles (seconds, 30 seconds, minutes…), with a run of candles BEFORE it
       so the averages have something to stand on, and, on request, WHAT CAME NEXT;
     · on the right stands the candle itself, growing as the playhead moves: its range so far is the band
       drawn over the small candles;
     · play, scrub, step, zoom and pan; 2D or 3D;
     · tools: measure, price line, time line (the same drawings as the studios, kept per instrument);
     · TEST A TRADE: three presses (entry, target, stop) and the chart says which was reached first, and when.
       In the Replay the real trade's entry, stop and target are drawn too, with the moment each was first touched;
     · THE SIGNALS THROUGH THIS CANDLE: the count of the Signals board (readings pointing up / down) taken at
       many moments inside the candle, and the readings that flipped, by name.

   Everything here reads candles and draws. It places nothing, changes no order and arms nothing: the trade test
   is a ruler over past candles, not an order. */
'use strict';
const CandleRoom = window.CandleRoom = {
  on: false, kind: null, st: null, el: null, want: null, max: false, d3: false, next: false, tool: 'pan', v: null, m: null, tt: null, hov: null, sig: null,
  HKEY: 'astra_tmc_help', UP: '#3DDC97', DN: '#FF6B7A', CY: '#4FD8F7', AM: '#FFB648', MUTE: '#6F7F9E',
  ICO: {
    pan: 'M12 3v18M3 12h18M12 3l-2.6 2.6M12 3l2.6 2.6M12 21l-2.6-2.6M12 21l2.6-2.6M3 12l2.6-2.6M3 12l2.6 2.6M21 12l-2.6-2.6M21 12l-2.6 2.6',
    measure: 'M4 17 17 4l3 3L7 20zM8 13l1.6 1.6M11 10l1.6 1.6M14 7l1.6 1.6',
    hl: 'M3 12h18M7 8.5v7M17 8.5v7', vl: 'M12 3v18M8.5 7h7M8.5 17h7',
    trade: 'M12 3a9 9 0 1 0 9 9M12 8a4 4 0 1 0 4 4M12 12l8-8M16 4h4v4',
  },
  esc(s){ return TimeMachine.esc(s); },
  ico(k){ return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + this.ICO[k] + '"/></svg>'; },
  calm(){ return document.documentElement.classList.contains('tmCalm') || !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); },
  sec(){ return !!(this.st && this.st.step && this.st.step[1] < 60); },
  tl(t){ return TimeMachine.hm(this.st.sym, t, this.sec()); },
  /* prices: as many decimals as the candles themselves carry */
  px(p){ if (p == null || !isFinite(p)) return '–'; const d = this._dig != null ? this._dig : 2; return Number(p).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); },
  pct(a, b){ return b ? TimeMachine.sg((a / b - 1) * 100, 2) + '%' : '–'; },
  dur(sec){ sec = Math.abs(Math.round(sec)); if (sec < 120) return sec + ' s'; if (sec < 7200) return Math.round(sec / 60) + ' min'; const h = Math.floor(sec / 3600), m = Math.round(sec % 3600 / 60); return h < 48 ? h + ' h' + (m ? ' ' + m + ' m' : '') : (sec / 86400).toFixed(1) + ' d'; },

  /* ---------- opening and closing ---------- */
  open(kind){ const TM = TimeMachine, st = TM.st(kind); if (!st) return false;
    if (this.on && this.kind === kind){ if (this.el) this.el.focus({ preventScroll: true }); return true; }
    if (this.on) this.close(true);
    this.on = true; this.kind = kind; this.st = null; this.v = null; this.tt = null; this.sig = null; this.tool = 'pan'; this.d3 = false; this.next = false; this._hs = ''; this._d = null;
    this.build(); this.place();
    /* a finer step than the track's: this chart has the room for it */
    const L = TM.steps(st.S, st.sym), w = this.want && L.find(x => x[0] === this.want && TM.can(st.sym, st.T0, x[1])), s = w || TM.pick(st.sym, st.S, st.T0, true);
    if (s && (!st.step || st.step[0] !== s[0])){ TM.stop(kind); TM.setJ(kind, null); st.step = s; TM.load(st, () => TM.repaint(kind)); }
    this.sync(kind); this.grow(TM.origin(kind));
    let seen = false; try { seen = localStorage.getItem(this.HKEY) === '1'; } catch(e){} if (!seen) this.help(true);
    this.el.focus({ preventScroll: true }); return true; },
  close(now){ if (!this.on) return; this.on = false; const el = this.el, kind = this.kind; this.el = null; this.st = null; this.m = null; this.sig = null; this._d = null; clearTimeout(this._sgT); if (this._raf){ cancelAnimationFrame(this._raf); this._raf = 0; }
    try { if (typeof Draws !== 'undefined') Draws.closeCard(); } catch(e){}
    if (el){ if (now || this.calm()) el.remove(); else { el.classList.remove('in'); el.classList.add('out'); setTimeout(() => el.remove(), 170); } }
    try { const b = TimeMachine.box(kind); if (b) b.focus({ preventScroll: true }); } catch(e){} },
  /* the time machine moved (another candle, another step, the playhead, play / pause) */
  sync(kind){ if (!this.on || kind !== this.kind) return; const st = TimeMachine.st(kind); if (!st){ this.close(); return; }
    if (st !== this.st){ this.st = st; this.v = null; this.tt = null; this.sig = null; this.hov = null; this._d = null; this._hs = ''; if (this.tool === 'trade') this.tool = 'pan'; }
    this.soon(); },
  soon(){ if (this._raf || !this.on) return; this._raf = requestAnimationFrame(() => { this._raf = 0; try { this.draw(); } catch(e){ console.warn('candle room', e); } }); },
  /* over the chart it came from, so the side panel stays in view; ⤢ fills the window */
  host(){ return document.getElementById(this.kind === 'rp' ? 'rpStage' : 'chartArea'); },
  place(){ const el = this.el; if (!el) return; const vw = window.innerWidth, vh = window.innerHeight, h = this.max ? null : this.host(), r = h && h.offsetParent !== null ? h.getBoundingClientRect() : null;
    let x0 = 0, y0 = 0, x1 = vw, y1 = vh; if (r){ x0 = Math.max(0, r.left); y0 = Math.max(0, r.top); x1 = Math.min(vw, r.right); y1 = Math.min(vh, r.bottom); if (x1 - x0 < 560 || y1 - y0 < 430){ x0 = Math.max(0, Math.min(x0, vw - 560)); y0 = Math.max(0, Math.min(y0, vh - 560)); x1 = Math.min(vw, Math.max(x1, x0 + 560)); y1 = vh; } }
    const pad = this.max || !r ? 0 : 2; el.style.left = (x0 + pad) + 'px'; el.style.top = (y0 + pad) + 'px'; el.style.width = Math.max(320, x1 - x0 - 2 * pad) + 'px'; el.style.height = Math.max(300, y1 - y0 - 2 * pad) + 'px'; el.classList.toggle('max', !!this.max || !r); },
  grow(o){ const el = this.el; if (!el || this.calm()) return; const r = el.getBoundingClientRect(); el.style.transformOrigin = o ? (o.x - r.left).toFixed(0) + 'px ' + (o.y - r.top).toFixed(0) + 'px' : '50% 60%'; el.classList.add('in'); setTimeout(() => { if (el.isConnected) el.classList.remove('in'); }, 520); },

  /* ---------- the frame ---------- */
  build(){ const el = this.el = document.createElement('div'); el.id = 'tmcRoom'; el.tabIndex = 0; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'The candle as a chart of its own');
    el.innerHTML = '<div class="tmcHead" data-p="head"></div><div class="tmcBar" data-p="bar"></div>' +
      '<div class="tmcBody"><canvas class="tmcCv"></canvas><canvas class="tmc3d" hidden></canvas><div class="tmcMsg" hidden></div></div><div class="tmcHint" data-p="hint" hidden></div>' +
      '<div class="tmcSig"><div class="tmcSigHd"><b>THE SIGNALS THROUGH THIS CANDLE</b><span data-p="sigsum"></span></div><canvas class="tmcSigCv" title="Readings pointing up (green) and down (red) at each moment inside the candle. Press or drag to move the playhead."></canvas><div class="tmcChg" data-p="chg"></div></div>' +
      '<div class="tmcFoot" data-p="foot"></div><div class="tmcHelp" data-p="help" hidden></div>';
    document.body.appendChild(el); this.bind(el); },
  head(){ const el = this.el, st = this.st, TM = TimeMachine; if (!el || !st) return; const steps = TM.steps(st.S, st.sym), tr = TM.trade(this.kind), n = st.subs ? st.subs.length : 0;
    const sig = [st.T0, st.S, st.step && st.step[0], n, this.d3, this.next, this.tool, this.max, this._sure ? 1 : 0, steps.length, this.tt ? this.tt.n : -1].join('|'); if (sig === this._hs) return; this._hs = sig;
    const E = s => this.esc(s), B = (c, lab, tip, on, cls) => '<button type="button" class="tmcBtn' + (on ? ' on' : '') + (cls ? ' ' + cls : '') + '" data-c="' + c + '" title="' + E(tip) + '"' + (on != null ? ' aria-pressed="' + !!on + '"' : '') + '>' + lab + '</button>';
    const tf = TM.tfName(st.S).toUpperCase(), close = st.S >= 86400 ? '' : ' → ' + TM.hm(st.sym, st.T0 + st.S);
    el.querySelector('[data-p="head"]').innerHTML = '<div class="tmcTitle"><i class="tmcGem" aria-hidden="true"><u></u></i><div><b>INSIDE THE ' + E(tf) + ' CANDLE</b><span>' + E(st.sym) + ' · ' + E(TM.day(st.sym, st.T0, st.S)) + E(close) + (n && st.step ? ' · ' + n + ' × ' + E(TM.words(st.step[1])) + ' candles' : '') + (tr ? ' · your ' + (tr.dir > 0 ? 'BUY' : 'SELL') + (tr.name ? ' (' + E(tr.name) + ')' : '') : '') + '</span></div></div>' +
      '<span class="tmcSeg" role="group" aria-label="Other candles">' + B('cprev', '◀', 'Open the candle before this one', null) + '<em class="keep">candle</em>' + B('cnext', '▶', 'Open the candle after this one', null) + '</span>' +
      (steps.length ? '<span class="tmcSeg" role="group" aria-label="Size of the small candles"><em class="opt">small candles</em>' + steps.map(x => { const ok = TM.can(st.sym, st.T0, x[1]); return B('step:' + x[0], x[0], ok ? 'Draw this candle in ' + TM.words(x[1]).replace('-', ' ') + ' candles' : 'Too far back for candles this fine', !!(st.step && st.step[0] === x[0]), ok ? '' : 'dead'); }).join('') + '</span>' : '') +
      '<span class="tmcSeg" role="group" aria-label="View">' + B('d:2', '2D', 'The flat chart, with the tools', !this.d3) + B('d:3', '3D', 'The same candles as blocks you can turn (thicker = more volume)', this.d3) + '</span>' +
      B('next', '<span class="lng">What came next</span><span class="sht">Next</span>', 'Show the candles after the playhead and after this candle closed (N)', this.next, 'wide') + B('help', '<span class="lng">How to use</span><span class="sht">?</span>', 'What everything here does (?)', null, 'wide') + B('max', this.max ? '⤡' : '⤢', this.max ? 'Back over the chart, with the side panel in view' : 'Fill the window', null) + B('close', '✕', 'Close this chart and go back (Esc)', null);
    const T = (k, lab, tip) => B('tool:' + k, this.ico(k) + '<span>' + lab + '</span>', tip, this.tool === k);
    el.querySelector('[data-p="bar"]').innerHTML = '<span class="tmcSeg tools' + (this.d3 ? ' off' : '') + '" role="group" aria-label="Tools">' + T('pan', 'Move', 'Drag to move the chart, scroll to zoom, press inside the candle to put the playhead there (Esc)') + T('measure', 'Measure', 'Drag from one point to another: the move in price and %, the candles and the time (M)') + T('hl', 'Price line', 'One press puts a line at that price (H)') + T('vl', 'Time line', 'One press puts a line at that moment (V)') + T('trade', 'Test a trade', 'Three presses: entry, target, stop. The chart shows which was reached first, and when (T)') + '</span>' +
      B('clear', this._sure ? 'Press again to remove' : 'Clear', 'Remove every drawing and the trade test from this chart', null, this._sure ? 'warn' : '') + '<span class="tmcRead" data-p="read"></span>';
    const c2 = el.querySelector('.tmcCv'), c3 = el.querySelector('.tmc3d'); c2.hidden = this.d3; c3.hidden = !this.d3; c2.dataset.tool = this.tool; },
  foot(){ const el = this.el, st = this.st, TM = TimeMachine; if (!el || !st) return; const f = el.querySelector('[data-p="foot"]'), n = st.subs ? st.subs.length : 0, J = st.j == null ? n - 1 : st.j, sp = TM.spd || 1;
    if (!f._b){ f._b = true; f.innerHTML = '<span class="tmcTrans"><button type="button" class="tmcBtn prv" data-c="off" title="Back to the candle before, at its close (Page Up)">◀◀</button><button type="button" class="tmcBtn" data-c="first" title="To the candle\'s open (Home)">|◀ Open</button><button type="button" class="tmcBtn" data-c="back" title="One step back (←)">◀</button><button type="button" class="tmcBtn pri" data-c="play" title="Play or pause (Space)">▶ Play</button><button type="button" class="tmcBtn" data-c="fwd" title="One step on (→)">▶</button><button type="button" class="tmcBtn" data-c="last" title="To the candle\'s close (End)">Close ▶|</button><button type="button" class="tmcBtn nxt" data-c="on" title="On into the next candle, from its open (Page Down). Play and the arrows stop at this candle’s close: this is the press that goes on."><span class="lng">Next candle</span><span class="sht">Next</span> ▶▶</button></span>' +
        '<input type="range" class="tmcSeek" min="0" max="1" step="1" value="0" aria-label="Moment inside the candle"><span class="tmcClock"><b></b><i></i></span>' +
        '<span class="tmcSeg" role="group" aria-label="Speed"><em>speed</em>' + [1, 2, 5, 10].map(v => '<button type="button" class="tmcBtn" data-c="spd:' + v + '" title="Play at ' + v + '×">' + v + '×</button>').join('') + '</span>'; }
    f.querySelector('[data-c="on"]').classList.toggle('cue', st.j == null && !!n && !st.loading);
    const p = f.querySelector('[data-c="play"]'), lab = st.playing ? '❚❚ Pause' : '▶ Play'; if (p.textContent !== lab) p.textContent = lab; p.classList.toggle('on', !!st.playing);
    const sk = f.querySelector('.tmcSeek'); sk.disabled = !n; if (+sk.max !== Math.max(1, n - 1)) sk.max = Math.max(1, n - 1); if (!this._seeking && +sk.value !== J) sk.value = J; sk.style.setProperty('--f', (n > 1 ? J / (n - 1) * 100 : 100).toFixed(1) + '%');
    const ck = f.querySelector('.tmcClock'), t = !n ? '–' : st.j == null ? 'closed · ' + TM.hm(st.sym, st.T0 + st.S, this.sec()) : this.tl(st.subs[J].t + st.step[1]), s2 = n ? 'step ' + (J + 1) + ' of ' + n : ''; if (ck.firstChild.textContent !== t) ck.firstChild.textContent = t; if (ck.lastChild.textContent !== s2) ck.lastChild.textContent = s2;
    f.querySelectorAll('[data-c^="spd:"]').forEach(b => b.classList.toggle('on', +b.dataset.c.slice(4) === sp)); },
  help(show){ const el = this.el; if (!el) return; const h = el.querySelector('[data-p="help"]'); if (!show){ h.hidden = true; try { localStorage.setItem(this.HKEY, '1'); } catch(e){} el.focus({ preventScroll: true }); return; }
    const st = this.st || TimeMachine.st(this.kind), tf = st ? TimeMachine.tfName(st.S) : '', K = s => '<kbd>' + s + '</kbd>';
    h.innerHTML = '<div class="tmcHelpCard"><h3>One candle, opened into a chart</h3>' +
      '<ul><li><b>What you see.</b> The ' + this.esc(tf) + ' candle you pressed, drawn in smaller candles. The dim candles on the left came before it. The big candle on the right is the candle itself: it grows as time passes, and the blue band shows its range so far.</li>' +
      '<li><b>Play it.</b> ▶ Play (' + K('Space') + '), drag the blue line, or press anywhere inside the candle. ' + K('←') + ' ' + K('→') + ' move one step. The signals panel on the right follows the playhead.</li>' +
      '<li><b>Go finer.</b> “small candles” at the top changes their size, down to seconds where the market keeps them. Scroll to zoom, drag to move, double-click to fit.</li>' +
      '<li><b>Measure and mark.</b> Measure (' + K('M') + '): drag between two points. Price line (' + K('H') + ') and Time line (' + K('V') + '): one press. Click a drawing to edit it, right-click to remove it.</li>' +
      '<li><b>Test a trade.</b> ' + K('T') + ', then three presses: entry, target, stop. The chart says which was reached first and when. “What came next” looks past the playhead and past the candle’s close.</li>' +
      '<li><b>On into the next candle.</b> Play, ▶ and ' + K('→') + ' stop at the close, so nothing moves on by itself. “Next candle ▶▶”, ' + K('Page Down') + ' or a press on “what came next” opens the candle after this one at its open, with nothing of it shown yet. ◀◀ or ' + K('Page Up') + ' goes back to the one before.</li>' +
      '<li><b>The signals through the candle.</b> The strip under the chart counts the readings pointing up and down at each moment. The chips name the readings that flipped: press one to jump there.</li></ul>' +
      '<p>It only reads past candles and draws. Nothing here places or changes an order.</p><button type="button" class="tmcBtn pri" data-c="gotit">Got it</button></div>';
    h.hidden = false; const b = h.querySelector('button'); if (b) b.focus({ preventScroll: true }); },

  /* ---------- pressing things ---------- */
  act(v){ const TM = TimeMachine, kind = this.kind, st = this.st, el = this.el; if (!st || !el) return; const n = st.subs ? st.subs.length : 0, J = st.j == null ? n - 1 : st.j;
    if (v !== 'clear' && this._sure){ this._sure = false; this._hs = ''; }
    if (v === 'close') return this.close();
    if (v === 'help') return this.help(el.querySelector('[data-p="help"]').hidden);
    if (v === 'gotit') return this.help(false);
    if (v === 'max'){ this.max = !this.max; this.place(); this._hs = ''; return this.soon(); }
    if (v === 'next'){ this.next = !this.next; this.v = null; this._hs = ''; return this.soon(); }
    if (v === 'd:2' || v === 'd:3'){ this.d3 = v === 'd:3'; if (this.d3){ this.tool = 'pan'; this.hov = null; try { Draws.closeCard(); } catch(e){} } this._hs = ''; return this.soon(); }
    if (v.startsWith('tool:')) return this.setTool(v.slice(5));
    if (v === 'clear'){ if (!this._sure){ this._sure = true; this._hs = ''; clearTimeout(this._sureT); this._sureT = setTimeout(() => { this._sure = false; this._hs = ''; this.soon(); }, 3200); return this.soon(); }
      this._sure = false; clearTimeout(this._sureT); this.tt = null; try { Draws.clearAll(this.dkey()); } catch(e){} this._hs = ''; return this.soon(); }
    if (v.startsWith('step:')){ const s = TM.steps(st.S, st.sym).find(x => x[0] === v.slice(5)); if (!s) return; if (!TM.can(st.sym, st.T0, s[1])){ TM.toast('That candle is too far back for ' + TM.words(s[1]).replace('-', ' ') + ' candles', 'warn'); return; } this.want = s[0]; if (st.step && st.step[0] === s[0]) return; TM.stop(kind); TM.setJ(kind, null); st.step = s; this.tt = null; TM.load(st, () => TM.repaint(kind)); return; }
    if (v.startsWith('spd:')){ TM.setSpeed(kind, +v.slice(4)); return this.foot(); }
    if (v === 'cprev') return TM.go(kind, -1); if (v === 'cnext') return TM.go(kind, 1);
    if (v === 'on'){ this._nav = Date.now(); return void TM.walk(kind, 1, !!st.playing); } if (v === 'off'){ this._nav = Date.now(); return void TM.walk(kind, -1); }
    if (!n) return;
    if (v === 'play') return TM.play(kind);
    TM.stop(kind); this._nav = Date.now();
    if (v === 'first') return TM.setJ(kind, 0); if (v === 'last') return TM.setJ(kind, null); if (v === 'back') return st.j === 0 ? void TM.edge(kind, -1) : TM.setJ(kind, Math.max(0, J - 1)); if (v === 'fwd') return st.j == null ? void TM.edge(kind, 1) : TM.setJ(kind, J + 1); },
  setTool(t){ if (this.d3) return; this.tool = t; if (t === 'trade') this.tt = { n: 0 }; try { Draws.closeCard(); } catch(e){} this._hs = ''; this.soon(); },
  bind(el){ const TM = TimeMachine;
    el.addEventListener('click', e => { const b = e.target.closest('[data-c]'), k = e.target.closest('[data-k]'); if (b){ e.preventDefault(); e.stopPropagation(); this.act(b.dataset.c); return; } if (k && this.st){ e.preventDefault(); TM.stop(this.kind); this._nav = Date.now(); TM.setJ(this.kind, +k.dataset.k); } });
    el.addEventListener('mousedown', e => e.stopPropagation()); el.addEventListener('dblclick', e => e.stopPropagation());
    el.addEventListener('input', e => { if (!e.target.classList.contains('tmcSeek') || !this.st) return; this._seeking = true; TM.stop(this.kind); TM.setJ(this.kind, +e.target.value); });
    el.addEventListener('change', e => { if (e.target.classList.contains('tmcSeek')){ this._seeking = false; el.focus({ preventScroll: true }); } });
    el.addEventListener('keydown', e => { if (!this.on) return; const st = this.st, tag = e.target.tagName; e.stopPropagation(); if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape'){ e.preventDefault(); const h = el.querySelector('[data-p="help"]'); if (!h.hidden) return this.help(false); if (typeof Draws !== 'undefined' && (Draws.op || document.getElementById('dwCard'))){ Draws.op = null; Draws.closeCard(); return this.soon(); } if (this.tool !== 'pan') return this.setTool('pan'); return this.close(); }
      if (tag === 'INPUT' && e.target.type !== 'range') return; if (!st) return; const n = st.subs ? st.subs.length : 0, J = st.j == null ? n - 1 : st.j, k = e.key.length === 1 ? e.key.toLowerCase() : e.key, big = e.shiftKey ? Math.max(2, Math.round(n / 12)) : 1;
      if (k === ' ' && tag === 'BUTTON') return;
      if (k === 'ArrowLeft'){ if (n){ TM.stop(this.kind); this._nav = Date.now(); if (st.j === 0) TM.edge(this.kind, -1); else TM.setJ(this.kind, Math.max(0, J - big)); } }
      else if (k === 'ArrowRight'){ if (n){ TM.stop(this.kind); this._nav = Date.now(); if (st.j == null) TM.edge(this.kind, 1); else TM.setJ(this.kind, J + big); } }
      else if (k === 'PageDown') this.act('on'); else if (k === 'PageUp') this.act('off');
      else if (k === 'Home'){ if (n){ TM.stop(this.kind); this._nav = Date.now(); TM.setJ(this.kind, 0); } }
      else if (k === 'End'){ if (n){ TM.stop(this.kind); this._nav = Date.now(); TM.setJ(this.kind, null); } }
      else if (k === ' '){ if (n) TM.play(this.kind); }
      else if (k === 'm') this.setTool('measure'); else if (k === 'h') this.setTool('hl'); else if (k === 'v') this.setTool('vl'); else if (k === 't') this.setTool('trade');
      else if (k === 'n') this.act('next'); else if (k === 'f'){ this.v = null; this.soon(); } else if (k === '?') this.act('help');
      else if (k === 'Delete' || k === 'Backspace'){ if (typeof Draws !== 'undefined' && Draws.sel && Draws.sel.key === this.dkey()){ Draws.remove(this.dkey(), Draws.sel.id); this.soon(); } else return; }
      else return; e.preventDefault(); });
    const cv = el.querySelector('.tmcCv'), sc = el.querySelector('.tmcSigCv'), at = (e, c) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    cv.addEventListener('mousedown', e => { if (e.button !== 0 || !this.m) return; el.focus({ preventScroll: true }); const { x, y } = at(e, cv), m = this.m, D = typeof Draws !== 'undefined' ? Draws : null;
      if (this.tool === 'trade' && y < m.mainH && x < m.x1){ e.preventDefault(); return this.tradePress(x, y); }
      const g = this.dg(), key = this.dkey(); if (D && g && (this.tool !== 'pan' || D.hit(g, key, x, y)) && D.down(g, key, this.tool, x, y)){ e.preventDefault(); this._dw = true; this.soon(); return; }
      if (D && D.sel){ D.sel = null; D.closeCard(); }
      e.preventDefault(); if (y >= m.mainH || Math.abs(x - m.xp) < 9){ this._scrub = cv; TM.stop(this.kind); this.scrubTo(x); return; }
      this._pan = { x: e.clientX, a: this.v.a, b: this.v.b, cw: m.cw, moved: false, lx: x }; cv.classList.add('grab'); });
    cv.addEventListener('mousemove', e => { if (this._pan || this._scrub || this._dw) return; const p = at(e, cv); this.hov = p; const m = this.m; if (m) cv.classList.toggle('ew', this.tool === 'pan' && (p.y >= m.mainH || Math.abs(p.x - m.xp) < 9)); this.soon(); });
    cv.addEventListener('mouseleave', () => { if (this.hov){ this.hov = null; this.soon(); } });
    cv.addEventListener('dblclick', e => { e.preventDefault(); if (this.tool === 'pan'){ this.v = null; this.soon(); } });
    cv.addEventListener('contextmenu', e => { const g = this.dg(); if (!g || typeof Draws === 'undefined') return; const p = at(e, cv), h = Draws.hit(g, this.dkey(), p.x, p.y); e.preventDefault(); if (h){ Draws.remove(this.dkey(), h.id); this.soon(); } });
    cv.addEventListener('wheel', e => { const m = this.m, v = this.v; if (!m || !v) return; e.preventDefault(); const p = at(e, cv), f = m.F(Math.min(p.x, m.x1)) + 0.5, span = v.b - v.a, k = Math.exp(Math.max(-1, Math.min(1, e.deltaY / 240)) * 0.32), ns = Math.max(8, Math.min(m.nv + 30, span * k)); v.a = f - (f - v.a) * ns / span; v.b = v.a + ns; this.clampV(); this.soon(); }, { passive: false });
    sc.addEventListener('mousedown', e => { if (e.button !== 0 || !this.st || !this.st.subs) return; e.preventDefault(); el.focus({ preventScroll: true }); this._scrub = sc; TM.stop(this.kind); this.scrubTo(at(e, sc).x); });
    if (!this._win){ this._win = true;
      window.addEventListener('mousemove', e => { if (!this.on || !this.el) return; const c = this.el.querySelector('.tmcCv');
        if (this._dw && typeof Draws !== 'undefined' && Draws.op){ const g = this.dg(), p = at(e, c); if (g){ Draws.move(g, p.x, p.y); this.soon(); } return; }
        if (this._scrub){ this.scrubTo(at(e, this._scrub).x); return; }
        const d = this._pan; if (!d || !this.v) return; const dx = e.clientX - d.x; if (Math.abs(dx) > 3) d.moved = true; if (!d.moved) return; const sh = -dx / d.cw; this.v.a = d.a + sh; this.v.b = d.b + sh; this.clampV(); this.soon(); });
      window.addEventListener('mouseup', e => { if (!this.on || !this.el) return; const c = this.el.querySelector('.tmcCv');
        if (this._dw){ this._dw = false; const line = this.tool === 'hl' || this.tool === 'vl'; if (typeof Draws !== 'undefined' && Draws.op){ const g = this.dg(), p = at(e, c); if (g) Draws.up(c.parentElement, g, p.x, p.y, () => this.soon()); } if (line) this.setTool('pan'); this.soon(); return; }
        if (this._scrub){ this._scrub = null; return; }
        const d = this._pan; if (d){ this._pan = null; c.classList.remove('grab'); const m = this.m; if (!d.moved && m && this.tool === 'pan'){ const i = Math.round(m.F(d.lx)); if (i >= m.n0 && i < m.n0 + m.n){ TimeMachine.stop(this.kind); TimeMachine.setJ(this.kind, i - m.n0); } else if (i >= m.n0 + m.n && this.next && d.lx < m.x1) this.act('on'); } } });
      window.addEventListener('resize', () => { if (this.on){ this.place(); this.soon(); } });
      window.addEventListener('scroll', () => { if (!this.on || this._plT) return; this._plT = requestAnimationFrame(() => { this._plT = 0; if (this.on){ this.place(); } }); }, true); } },
  clampV(){ const v = this.v, D = this._d; if (!v || !D) return; const nv = this.nv(D), span = v.b - v.a; if (v.a < -span * 0.6){ v.a = -span * 0.6; v.b = v.a + span; } if (v.b > nv + span * 0.6){ v.b = nv + span * 0.6; v.a = v.b - span; } },
  /* the playhead goes to the small candle under x (on the chart or on the signals strip: they share the same columns) */
  scrubTo(x){ const m = this.m, st = this.st; if (!st || !st.subs) return; const n = st.subs.length; let k;
    if (m) k = Math.round(m.F(x)) - m.n0; else { const c = this.el.querySelector('.tmcSigCv'); k = Math.floor((x - 10) / ((c.clientWidth - 20) / n)); }
    TimeMachine.setJ(this.kind, Math.max(0, Math.min(n - 1, k))); },

  /* ---------- the candles ---------- */
  ema(a, n){ const o = new Array(a.length).fill(NaN), k = 2 / (n + 1); let e = null; for (let i = 0; i < a.length; i++){ e = e == null ? a[i] : a[i] * k + e * (1 - k); if (i >= n - 1) o[i] = e; } return o; },
  rsi(a, n){ const o = new Array(a.length).fill(NaN); let g = 0, l = 0; for (let i = 1; i < a.length; i++){ const d = a[i] - a[i - 1], u = d > 0 ? d : 0, w = d < 0 ? -d : 0; if (i <= n){ g += u / n; l += w / n; } else { g = (g * (n - 1) + u) / n; l = (l * (n - 1) + w) / n; } if (i >= n) o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } return o; },
  data(){ const st = this.st; if (!st || !st.subs || !st.subs.length || !st.step || st.loading) return null; const lead = st.lead || [], aft = st.after || [], key = st.step[0] + '|' + st.subs.length + '|' + lead.length + '|' + aft.length; if (this._d && this._d.st === st && this._d.key === key) return this._d;
    const A = lead.concat(st.subs, aft), cl = A.map(b => b.c), rh = [], rl = []; let h = st.O, l = st.O, maxV = 0, dig = 0; for (const b of st.subs){ h = Math.max(h, b.h); l = Math.min(l, b.l); rh.push(h); rl.push(l); }
    for (const b of A) if (b.v > maxV) maxV = b.v; { const smp = []; for (let i = 0; i < A.length; i += Math.max(1, Math.floor(A.length / 40))) smp.push(A[i].o, A[i].c, A[i].h, A[i].l); for (dig = 0; dig < 8; dig++) if (smp.every(p => Math.abs(p - +p.toFixed(dig)) <= 1e-9 * Math.max(1, Math.abs(p)))) break; }
    this._dig = Math.min(8, Math.max(dig, st.O >= 1000 ? 1 : 2));
    return this._d = { st, key, A, n0: lead.length, n: st.subs.length, e20: this.ema(cl, 20), e50: this.ema(cl, 50), rsi: this.rsi(cl, 14), rh, rl, maxV }; },
  nv(D){ return this.next ? D.A.length : D.n0 + D.n; },
  fit(D){ const show = Math.min(D.n0, Math.max(12, Math.round(D.n * 0.45)), 80); this.v = { a: D.n0 - show - 0.5, b: this.nv(D) + 1.5 }; },
  idxOf(D, t){ const A = D.A; let lo = 0, hi = A.length - 1; while (lo < hi){ const m = (lo + hi + 1) >> 1; if (A[m].t <= t) lo = m; else hi = m - 1; } return lo; },
  fitCv(cv){ const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)){ cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); } const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H); return { c, W, H }; },
  nice(lo, hi, n){ const raw = (hi - lo) / Math.max(1, n); if (!(raw > 0)) return []; const p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p, s = (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p, out = []; for (let v = Math.ceil(lo / s) * s; v <= hi + s * 1e-6; v += s) out.push(v); return out; },
  tag(c, txt, x, y, col, align, ghost){ c.font = '700 10.5px JetBrains Mono, ui-monospace, monospace'; const w = c.measureText(txt).width + 10, x0 = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x; c.fillStyle = ghost ? 'rgba(6,11,22,.9)' : col; c.beginPath(); if (c.roundRect) c.roundRect(x0, y - 8, w, 16, 4); else c.rect(x0, y - 8, w, 16); c.fill(); if (ghost){ c.strokeStyle = col; c.lineWidth = 1; c.stroke(); }
    c.fillStyle = ghost ? col : '#04121A'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(txt, x0 + 5, y + 0.5); return { x: x0, w }; },
  /* the levels drawn across the chart: the replayed trade's, and the trade test's */
  levels(){ const out = [], tr = TimeMachine.trade(this.kind), t = this.tt;
    if (tr){ if (tr.entry > 0) out.push({ p: tr.entry, lab: 'entry', col: this.CY }); if (tr.sl > 0) out.push({ p: tr.sl, lab: 'stop', col: this.DN }); if (tr.tp > 0) out.push({ p: tr.tp, lab: 'target', col: this.UP }); }
    if (t && t.n >= 1){ out.push({ p: t.entry, lab: 'test entry', col: this.AM, test: 1 }); if (t.n >= 2) out.push({ p: t.tp, lab: 'test target', col: this.UP, test: 1 }); if (t.n >= 3) out.push({ p: t.sl, lab: 'test stop', col: this.DN, test: 1 }); }
    return out; },
  /* the trade test, read on the candles up to lim: where the entry price was first touched, then which of target and stop came first.
     A candle that touches both counts as the stop: inside one candle nobody can know the order. */
  judge(D, t, lim){ const A = D.A; let f = -1; for (let i = t.i0; i <= lim; i++) if (A[i].l <= t.entry && A[i].h >= t.entry){ f = i; break; } if (f < 0) return { fill: -1 };
    for (let i = f + 1; i <= lim; i++){ const b = A[i], hitT = t.dir > 0 ? b.h >= t.tp : b.l <= t.tp, hitS = t.dir > 0 ? b.l <= t.sl : b.h >= t.sl; if (hitS) return { fill: f, end: i, res: -1, both: hitT }; if (hitT) return { fill: f, end: i, res: 1 }; }
    return { fill: f, end: -1, res: 0 }; },
  /* the replayed trade: the first small candle, from its entry on, that touched the target, and the first that touched the stop */
  touches(D, tr, lim){ const A = D.A, s = this.st.step[1]; if (!tr || tr.t0 == null) return null; if (tr.t0 >= A[A.length - 1].t + s) return { before: true }; if (tr.t1 != null && tr.t1 < A[0].t) return { over: true };
    const iE = tr.t0 < A[0].t ? -1 : this.idxOf(D, tr.t0), iX = tr.t1 != null && tr.t1 < A[A.length - 1].t + s ? this.idxOf(D, tr.t1) : -1, end = Math.min(lim, iX >= 0 ? iX : A.length - 1); let tp = -1, sl = -1;
    for (let i = Math.max(0, iE); i <= end; i++){ const b = A[i]; if (tp < 0 && tr.tp > 0 && (tr.dir > 0 ? b.h >= tr.tp : b.l <= tr.tp)) tp = i; if (sl < 0 && tr.sl > 0 && (tr.dir > 0 ? b.l <= tr.sl : b.h >= tr.sl)) sl = i; }
    return { iE, iX, tp, sl }; },
  tradePress(x, y){ const m = this.m, D = this.data(), TM = TimeMachine; if (!m || !D) return; let t = this.tt; if (!t || t.n >= 3) t = this.tt = { n: 0 }; const p = m.P(y);
    if (t.n === 0){ t.i0 = Math.max(0, Math.min(m.sh, Math.round(m.F(x)))); t.entry = p; t.n = 1; }
    else if (t.n === 1){ if (Math.abs(m.Y(p) - m.Y(t.entry)) < 3){ TM.toast('Put the target a little further from the entry', 'warn'); return; } t.tp = p; t.dir = p > t.entry ? 1 : -1; t.n = 2; }
    else { if ((p - t.entry) * t.dir >= 0){ TM.toast('The stop goes on the other side of the entry: ' + (t.dir > 0 ? 'below' : 'above') + ' it for this ' + (t.dir > 0 ? 'buy' : 'sell'), 'warn'); return; } t.sl = p; t.n = 3; this.tool = 'pan'; }
    this._hs = ''; this.soon(); },
  /* what the studios' drawing tools need to know about this chart */
  dkey(){ return typeof Draws !== 'undefined' && this.st ? Draws.key(this.st.sym, 'inside') : ''; },
  dg(){ const m = this.m, D = this._d, st = this.st; if (!m || !D || !st || this.d3) return null; const A = D.A, n = A.length, cl = i => Math.max(0, Math.min(n - 1, i)), sym = st.sym, tr = TimeMachine.trade(this.kind); let pv = null; try { const sp = Feed.specFor(sym); if (sp && sp.pointValue > 0) pv = sp.pointValue; } catch(e){}
    return { X: m.X, Y: m.Y, F: m.F, I: x => cl(Math.round(m.F(x))), P: m.P, idx: t => this.idxOf(D, t), T: i => A[cl(i)].t, w: m.x1, h: m.mainH, W: m.W, padR: m.W - m.x1, side: tr ? tr.dir : 0, size: 'one lot',
      date: (t, full) => { const d = TimeMachine.wall(sym, t); return (full ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + ' ' : '') + this.tl(t); }, px: v => this.px(v), dur: s => this.dur(s), pv, ccy: 'USD', last: A[cl(m.pa)].c }; },

  /* ---------- drawing ---------- */
  draw(){ const el = this.el, st = this.st; if (!el || !st) return; this.head(); this.foot();
    const msg = el.querySelector('.tmcMsg'), D = this.data();
    if (!D){ this.m = null; msg.hidden = false; const t = st.err && !st.loading ? st.err : 'Reading the candles inside it…'; if (msg.textContent !== t) msg.textContent = t; msg.classList.toggle('err', !!(st.err && !st.loading)); this.fitCv(el.querySelector('.tmcCv')); this.read(null); this.hint(null); this.paintSig(); return; }
    msg.hidden = true; this.sigLoad();
    if (this.d3){ this.draw3d(D); this.read(D); this.hint(D); this.paintSig(); return; }
    this.draw2d(D); this.read(D); this.hint(D); this.paintSig(); },
  draw2d(D){ const el = this.el, st = this.st, TM = TimeMachine, cv = el.querySelector('.tmcCv'), { c, W, H } = this.fitCv(cv); if (W < 160 || H < 100) return;
    const A = D.A, n0 = D.n0, n = D.n, fk = D.key + '|' + (this.next ? 1 : 0); if (!this.v || this._fk !== fk){ this._fk = fk; this.fit(D); }
    const nv = this.nv(D), J = st.j == null ? n - 1 : Math.min(n - 1, st.j), pa = n0 + J, whole = st.j == null, sh = this.next ? nv - 1 : pa, v = this.v, up = this.UP, dn = this.DN, cy = this.CY, mono = 'JetBrains Mono, ui-monospace, monospace';
    /* keep the playhead in view while it plays or is stepped */
    if ((st.playing || Date.now() - (this._nav || 0) < 400) && !this._pan){ const span = v.b - v.a; if (pa + 1.5 > v.b){ v.a = pa - span * 0.72; v.b = v.a + span; } else if (pa - 0.5 < v.a){ v.a = pa - span * 0.28; v.b = v.a + span; } }
    const padR = 70, mom = W > 700 ? 104 : 0, x0 = 6, x1 = W - padR - mom, axisH = 20, rsiH = H > 290 ? Math.max(46, Math.min(72, Math.round(H * 0.17))) : 0, mainH = H - axisH - rsiH, cw = (x1 - x0) / (v.b - v.a);
    const X = i => x0 + (i - v.a + 0.5) * cw, F = x => (x - x0) / cw + v.a - 0.5, i0 = Math.max(0, Math.floor(v.a)), i1 = Math.min(nv - 1, Math.ceil(v.b));
    let lo = Infinity, hi = -Infinity; for (let i = i0; i <= Math.min(i1, sh); i++){ if (A[i].l < lo) lo = A[i].l; if (A[i].h > hi) hi = A[i].h; } if (i0 <= n0 + n - 1 && i1 >= n0){ lo = Math.min(lo, st.O); hi = Math.max(hi, st.O); } if (!(hi > lo)){ lo = Math.min(st.full.l, st.O); hi = Math.max(st.full.h, st.O); if (!(hi > lo)){ const d = Math.abs(lo) * 0.0005 || 1e-6; lo -= d; hi += d; } }
    const LV = this.levels(), sp0 = hi - lo; for (const L of LV){ if (L.p > hi && (L.test || L.p - hi < sp0 * 1.6)) hi = L.p; if (L.p < lo && (L.test || lo - L.p < sp0 * 1.6)) lo = L.p; }
    { const pad = Math.max((hi - lo) * 0.1, Math.abs(hi) * 0.00012); lo -= pad; hi += pad; }
    const yT = 24, yB = mainH - 8, Y = p => yT + (hi - p) / (hi - lo) * (yB - yT), P = y => hi - (y - yT) / (yB - yT) * (hi - lo), xp = X(pa) + cw / 2, xs0 = X(n0) - cw / 2, xs1 = X(n0 + n - 1) + cw / 2;
    this.m = { W, H, x0, x1, cw, X, F, Y, P, mainH, n0, n, nv, pa, sh, J, xp, lo, hi };
    const line = (xa, ya, xb, yb) => { c.beginPath(); c.moveTo(xa, ya); c.lineTo(xb, yb); c.stroke(); }, hpx = y => Math.round(y) + 0.5;

    /* the price grid and scale */
    c.font = '10.5px ' + mono; c.textBaseline = 'middle'; c.textAlign = 'left'; c.lineWidth = 1;
    for (const p of this.nice(lo, hi, Math.max(3, Math.round(mainH / 54)))){ const y = hpx(Y(p)); if (y < yT - 6 || y > yB + 6) continue; c.strokeStyle = 'rgba(126,156,224,.08)'; line(x0, y, x1 + mom, y); c.fillStyle = '#6F7F9E'; c.fillText(this.px(p), W - padR + 8, y); }
    c.save(); c.beginPath(); c.rect(x0, 0, x1 - x0, mainH); c.clip();
    /* the three zones: before, the candle, what came next */
    { const a = Math.max(x0, xs0), b = Math.min(x1, xs1); if (b > a){ const g = c.createLinearGradient(0, 0, 0, mainH); g.addColorStop(0, 'rgba(79,216,247,.075)'); g.addColorStop(1, 'rgba(79,216,247,.015)'); c.fillStyle = g; c.fillRect(a, 0, b - a, mainH); c.fillStyle = cy; c.fillRect(a, 0, b - a, 2); }
      c.strokeStyle = 'rgba(79,216,247,.4)'; c.setLineDash([3, 4]); line(hpx(xs0), 0, hpx(xs0), mainH); line(hpx(xs1), 0, hpx(xs1), mainH); c.setLineDash([]);
      c.font = '700 9.5px ' + mono; c.textBaseline = 'top';
      if (xs0 - x0 > 70){ c.fillStyle = 'rgba(134,150,180,.75)'; c.textAlign = 'right'; c.fillText('BEFORE IT', xs0 - 8, 8); }
      if (this.next && x1 - xs1 > 110){ c.fillStyle = 'rgba(134,150,180,.75)'; c.textAlign = 'left'; c.fillText(x1 - xs1 > 300 ? 'WHAT CAME NEXT · PRESS HERE TO GO ON INTO IT' : 'WHAT CAME NEXT', xs1 + 8, 8); }
      if (b - a > 150){ c.fillStyle = cy; c.textAlign = 'left'; c.fillText('OPEN ' + TM.hm(st.sym, st.T0, this.sec()), a + 7, 8); if (b - a > 300){ c.textAlign = 'right'; c.fillText('CLOSE ' + TM.hm(st.sym, st.T0 + st.S, this.sec()), b - 7, 8); } } }
    /* the candle's range so far, as a band over the small candles */
    { c.beginPath(); for (let k = 0; k <= J; k++){ const xa = X(n0 + k) - cw / 2, y = Y(D.rh[k]); if (k === 0) c.moveTo(xa, y); else c.lineTo(xa, y); c.lineTo(xa + cw, y); } for (let k = J; k >= 0; k--){ const xa = X(n0 + k) - cw / 2, y = Y(D.rl[k]); c.lineTo(xa + cw, y); c.lineTo(xa, y); } c.closePath();
      const g = c.createLinearGradient(xs0, 0, xp, 0); g.addColorStop(0, 'rgba(79,216,247,.03)'); g.addColorStop(1, 'rgba(79,216,247,.13)'); c.fillStyle = g; c.fill(); c.strokeStyle = 'rgba(79,216,247,.45)'; c.lineWidth = 1; c.stroke(); }
    /* the open of the candle */
    { const y = hpx(Y(st.O)); c.strokeStyle = 'rgba(255,182,72,.55)'; c.setLineDash([5, 4]); line(Math.max(x0, xs0), y, x1, y); c.setLineDash([]); }
    /* volume */
    if (D.maxV > 0){ const vh = Math.min(46, mainH * 0.16), bw = Math.max(1, Math.min(22, cw * 0.66)); for (let i = i0; i <= Math.min(i1, sh); i++){ const b = A[i], h = b.v / D.maxV * vh; c.fillStyle = b.c >= b.o ? 'rgba(61,220,151,.22)' : 'rgba(255,107,122,.22)'; c.fillRect(X(i) - bw / 2, mainH - h, bw, h); } }
    /* averages of the small candles */
    for (const [arr, col] of [[D.e50, 'rgba(167,139,250,.75)'], [D.e20, 'rgba(255,182,72,.8)']]){ c.strokeStyle = col; c.lineWidth = 1.2; c.beginPath(); let pen = false; for (let i = Math.max(0, i0 - 1); i <= Math.min(i1 + 1, sh, A.length - 1); i++){ const q = arr[i]; if (q !== q){ pen = false; continue; } if (pen) c.lineTo(X(i), Y(q)); else { c.moveTo(X(i), Y(q)); pen = true; } } c.stroke(); }
    /* the small candles */
    { const bw = Math.max(1, Math.min(22, cw * 0.66)); c.lineWidth = 1;
      for (let i = i0; i <= Math.min(i1, sh); i++){ const b = A[i], x = X(i), u = b.c >= b.o; c.globalAlpha = i < n0 ? 0.5 : i <= pa ? 1 : i < n0 + n ? 0.3 : whole ? 0.7 : 0.3;
        c.strokeStyle = u ? up : dn; line(hpx(x) - (cw < 3 ? 0.5 : 0), Y(b.h), hpx(x) - (cw < 3 ? 0.5 : 0), Y(b.l)); if (cw >= 3){ c.fillStyle = u ? up : dn; const yo = Y(b.o), yc = Y(b.c); c.fillRect(x - bw / 2, Math.min(yo, yc), bw, Math.max(1, Math.abs(yc - yo))); } }
      c.globalAlpha = 1; }
    c.restore();

    /* levels: the trade's and the test's */
    const tr = TM.trade(this.kind), t = this.tt, lvl = (L) => { const off = L.p > hi ? -1 : L.p < lo ? 1 : 0, y = off ? (off < 0 ? yT - 6 : yB + 2) : hpx(Y(L.p)); if (!off){ c.strokeStyle = L.col; c.globalAlpha = 0.75; c.setLineDash(L.test ? [7, 4] : [2, 3]); c.lineWidth = L.test ? 1.4 : 1.2; line(x0, y, x1, y); c.setLineDash([]); c.globalAlpha = 1; c.lineWidth = 1; }
      const yy = Math.max(10, Math.min(mainH - 10, y)); this.tag(c, L.lab + (off ? ' ' + this.px(L.p) + (off < 0 ? ' ▲' : ' ▼') : ''), x0 + 6, yy + (off ? (off < 0 ? (L.lab.indexOf('test') ? 0 : 18) : (L.lab.indexOf('test') ? 0 : -18)) : 0), L.col, 'left', true); if (!off) this.tag(c, this.px(L.p), W - padR + 3, yy, L.col, 'left'); };
    c.save(); c.beginPath(); c.rect(x0, 0, x1 - x0, mainH); c.clip();
    const flag = (i, p, col, txt, below) => { if (i < 0 || i > sh) return; const x = X(i), y = Y(p); if (x < x0 - 4 || x > x1 + 4) return; c.fillStyle = col; c.shadowColor = col; c.shadowBlur = 12; c.beginPath(); c.arc(x, y, 5, 0, 6.3); c.fill(); c.shadowBlur = 0; c.fillStyle = '#060B16'; c.beginPath(); c.arc(x, y, 2, 0, 6.3); c.fill(); if (txt) this.tag(c, txt, Math.max(x0 + 4, Math.min(x1 - 4, x)), y + (below ? 17 : -17), col, x > x1 - 120 ? 'right' : 'left', true); };
    if (t && t.n >= 3){ const r = this.judge(D, t, sh); if (r.fill >= 0){ const xa = X(r.fill), xb = r.end >= 0 ? X(r.end) : X(sh) + cw / 2, ye = Y(t.entry); c.fillStyle = 'rgba(61,220,151,.07)'; c.fillRect(xa, Math.min(ye, Y(t.tp)), xb - xa, Math.abs(Y(t.tp) - ye)); c.fillStyle = 'rgba(255,107,122,.07)'; c.fillRect(xa, Math.min(ye, Y(t.sl)), xb - xa, Math.abs(Y(t.sl) - ye));
        flag(r.fill, t.entry, this.AM, (t.dir > 0 ? 'buy ' : 'sell ') + this.tl(A[r.fill].t), t.dir > 0); if (r.end >= 0) flag(r.end, r.res > 0 ? t.tp : t.sl, r.res > 0 ? up : dn, (r.res > 0 ? 'target hit ' : 'stop hit ') + this.tl(A[r.end].t + st.step[1]), r.res < 0 ? t.dir > 0 : t.dir < 0); } }
    if (tr){ const q = this.touches(D, tr, sh); if (q && !q.before && !q.over){ if (q.iE >= 0) flag(q.iE, tr.entry, cy, (tr.dir > 0 ? 'Buy ' : 'Sell ') + this.tl(tr.t0), tr.dir > 0); if (q.tp >= 0) flag(q.tp, tr.tp, up, 'target touched ' + this.tl(A[q.tp].t + st.step[1]), tr.dir < 0); if (q.sl >= 0) flag(q.sl, tr.sl, dn, 'stop touched ' + this.tl(A[q.sl].t + st.step[1]), tr.dir > 0); if (q.iX >= 0 && tr.exit > 0) flag(q.iX, tr.exit, tr.win ? up : dn, 'Out ' + this.tl(tr.t1), false); } }
    c.restore();
    for (const L of LV) lvl(L);
    /* your drawings */
    try { const g = this.dg(); if (g && typeof Draws !== 'undefined'){ c.save(); Draws.draw(c, g, this.dkey()); c.restore(); } } catch(e){ console.warn('candle room drawings', e); }

    /* the candle itself, growing on the right, lit from the playhead */
    const cNow = A[pa].c, yNow = Y(cNow), hiN = D.rh[J], loN = D.rl[J], upC = cNow >= st.O, colC = upC ? up : dn;
    if (mom){ const xm = x1 + mom / 2 + 2, bw = 30, yh = Y(hiN), yl = Y(loN), yo = Y(st.O);
      if (xp < x1){ const g = c.createLinearGradient(Math.max(x0, xp), 0, xm, 0); g.addColorStop(0, 'rgba(79,216,247,.11)'); g.addColorStop(1, 'rgba(79,216,247,.02)'); c.fillStyle = g; c.fillRect(Math.max(x0, xp), yh, xm - bw / 2 - Math.max(x0, xp), Math.max(1, yl - yh)); }
      c.strokeStyle = 'rgba(126,156,224,.14)'; line(hpx(x1 + 4), 0, hpx(x1 + 4), mainH);
      c.strokeStyle = colC; c.lineWidth = 2; line(xm, yh, xm, yl); c.lineWidth = 1;
      const g2 = c.createLinearGradient(xm - bw / 2, 0, xm + bw / 2, 0); g2.addColorStop(0, upC ? '#2AA873' : '#C9505E'); g2.addColorStop(0.5, colC); g2.addColorStop(1, upC ? '#1F8C5E' : '#A8404D'); c.shadowColor = colC; c.shadowBlur = 18; c.fillStyle = g2; const by = Math.min(yo, yNow), bh = Math.max(2, Math.abs(yNow - yo)); c.beginPath(); if (c.roundRect) c.roundRect(xm - bw / 2, by, bw, bh, 3); else c.rect(xm - bw / 2, by, bw, bh); c.fill(); c.shadowBlur = 0;
      c.fillStyle = 'rgba(255,255,255,.16)'; c.fillRect(xm - bw / 2 + 2, by + 1, 3, Math.max(0, bh - 2));
      c.font = '800 10px ' + mono; c.textAlign = 'center'; c.textBaseline = 'top'; c.fillStyle = cy; c.fillText(TM.tfName(st.S).toUpperCase() + ' CANDLE', xm, 6); c.font = '600 9.5px Inter, sans-serif'; c.fillStyle = '#8696B4'; c.fillText(whole ? 'as it closed' : 'so far', xm, 18);
      c.font = '10px ' + mono; c.textBaseline = 'middle'; c.fillStyle = '#8696B4'; if (yh > 40) c.fillText('H ' + this.px(hiN), xm, Math.max(38, yh - 9)); if (yl < mainH - 22) c.fillText('L ' + this.px(loN), xm, Math.min(mainH - 8, yl + 10)); }
    /* the last price, across to the scale */
    { const y = hpx(yNow); c.strokeStyle = colC; c.globalAlpha = 0.55; c.setLineDash([2, 3]); line(Math.max(x0, Math.min(x1, xp)), y, W - padR, y); c.setLineDash([]); c.globalAlpha = 1; this.tag(c, this.px(cNow), W - padR + 3, Math.max(10, Math.min(mainH - 10, y)), colC, 'left'); }

    /* the RSI of the small candles */
    if (rsiH){ const ry0 = mainH + 4, ry1 = mainH + rsiH - 4, RY = q => ry1 - q / 100 * (ry1 - ry0); c.fillStyle = 'rgba(126,156,224,.04)'; c.fillRect(x0, mainH, x1 - x0, rsiH); c.strokeStyle = 'rgba(126,156,224,.16)'; line(x0, hpx(mainH), W, hpx(mainH)); c.setLineDash([3, 4]); c.strokeStyle = 'rgba(126,156,224,.2)'; line(x0, hpx(RY(70)), x1, hpx(RY(70))); line(x0, hpx(RY(30)), x1, hpx(RY(30))); c.setLineDash([]);
      c.save(); c.beginPath(); c.rect(x0, mainH, x1 - x0, rsiH); c.clip(); c.strokeStyle = '#A78BFA'; c.lineWidth = 1.3; c.beginPath(); let pen = false; for (let i = Math.max(0, i0 - 1); i <= Math.min(i1 + 1, sh, A.length - 1); i++){ const q = D.rsi[i]; if (q !== q){ pen = false; continue; } if (pen) c.lineTo(X(i), RY(q)); else { c.moveTo(X(i), RY(q)); pen = true; } } c.stroke(); c.restore(); c.lineWidth = 1;
      const r = D.rsi[pa]; c.font = '10px ' + mono; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = '#6F7F9E'; c.fillText('70', W - padR + 8, RY(70)); c.fillText('30', W - padR + 8, RY(30)); c.fillStyle = '#A78BFA'; c.textBaseline = 'top'; c.fillText('RSI 14' + (r === r ? ' · ' + Math.round(r) : ''), x0 + 6, mainH + 5); }
    /* the time axis */
    { const ay = mainH + rsiH, need = 78 / cw, every = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find(q => q >= need) || Math.ceil(need); c.strokeStyle = 'rgba(126,156,224,.16)'; line(x0, hpx(ay), W, hpx(ay)); c.font = '10.5px ' + mono; c.textAlign = 'center'; c.textBaseline = 'middle';
      for (let i = i0; i <= i1; i++){ if (((i - n0) % every + every) % every) continue; const x = X(i) - cw / 2; if (x < x0 + 22 || x > x1 - 22) continue; c.fillStyle = i >= n0 && i < n0 + n ? '#9FB0CE' : '#5C6B88'; c.fillText(this.tl(A[i].t), x, ay + 11); c.strokeStyle = 'rgba(126,156,224,.25)'; line(hpx(x), ay, hpx(x), ay + 4); } }
    /* the playhead */
    if (xp >= x0 - 1 && xp <= x1 + 1){ const x = hpx(xp), g = c.createLinearGradient(x - 46, 0, x, 0); g.addColorStop(0, 'rgba(79,216,247,0)'); g.addColorStop(1, 'rgba(79,216,247,.10)'); c.fillStyle = g; c.fillRect(Math.max(x0, x - 46), 0, Math.min(46, x - x0), mainH + rsiH);
      c.strokeStyle = cy; c.lineWidth = 2; c.shadowColor = cy; c.shadowBlur = 8; line(x, 12, x, mainH + rsiH); c.shadowBlur = 0; c.lineWidth = 1; c.fillStyle = cy; c.beginPath(); c.moveTo(x - 7, 0); c.lineTo(x + 7, 0); c.lineTo(x + 7, 7); c.lineTo(x, 13); c.lineTo(x - 7, 7); c.closePath(); c.fill();
      this.tag(c, whole ? 'close ' + TM.hm(st.sym, st.T0 + st.S, this.sec()) : this.tl(A[pa].t + st.step[1]), x, mainH + rsiH + 10, cy, x > x1 - 60 ? 'right' : x < x0 + 60 ? 'left' : 'center'); }
    /* the crosshair */
    const hv = this.hov; if (hv && !this._pan && hv.x >= x0 && hv.x <= x1 && hv.y >= 0 && hv.y < mainH){ const i = Math.max(0, Math.min(sh, Math.round(F(hv.x)))), x = hpx(X(i)), y = hpx(hv.y); c.strokeStyle = 'rgba(230,238,255,.28)'; c.setLineDash([3, 3]); line(x, 14, x, mainH + rsiH); line(x0, y, x1 + mom, y); c.setLineDash([]);
      if (this.tool === 'trade' && t && t.n < 3) this.tag(c, 'press: ' + ['entry', 'target', 'stop'][t.n], Math.min(x1 - 6, hv.x + 12), Math.max(34, hv.y - 14), [this.AM, up, dn][t.n], hv.x > x1 - 110 ? 'right' : 'left', true); this.tag(c, this.px(P(hv.y)), W - padR + 3, y, '#E6EEFF', 'left'); this.tag(c, this.tl(A[i].t), x, mainH + rsiH + 10, '#E6EEFF', x > x1 - 60 ? 'right' : x < x0 + 60 ? 'left' : 'center'); this._hi = i; } else this._hi = null; },
  /* the same candles as blocks you can turn */
  draw3d(D){ const el = this.el, st = this.st, cv = el.querySelector('.tmc3d'); this.m = null; this._hi = null; if (typeof Tm3D === 'undefined') return; const A = D.A, nv = this.nv(D), J = st.j == null ? D.n - 1 : Math.min(D.n - 1, st.j), pa = D.n0 + J, start = Math.max(0, D.n0 - 18), end = nv - 1, q = Math.max(1, Math.ceil((end - start + 1) / 150)), bars = [];
    for (let i = start; i <= end; i += q){ const cap = i <= pa && pa < i + q && st.j != null ? pa : Math.min(end, i + q - 1); let h = -Infinity, l = Infinity, v = 0; for (let k = i; k <= cap; k++){ h = Math.max(h, A[k].h); l = Math.min(l, A[k].l); v += A[k].v; } bars.push({ o: A[i].o, h, l, c: A[cap].c, v }); }
    const ix = i => Math.max(0, Math.min(bars.length - 1, Math.floor((i - start) / q))), cur = st.j == null && !this.next ? ix(D.n0 + D.n - 1) : ix(pa); let lo = Infinity, hi = -Infinity; for (const b of bars){ lo = Math.min(lo, b.l); hi = Math.max(hi, b.h); }
    const t = this.tt && this.tt.n >= 3 ? this.tt : null, tr = t ? null : TimeMachine.trade(this.kind), o = { bars, cur, lo, hi, entry: 0, sl: 0, tp: 0, exit: 0, iE: 1e9, iX: 1e9, dir: 1, win: false };
    if (t){ const r = this.judge(D, t, this.next ? nv - 1 : pa); Object.assign(o, { entry: t.entry, sl: t.sl, tp: t.tp, dir: t.dir, iE: r.fill >= 0 ? ix(r.fill) : 1e9, iX: r.end >= 0 ? ix(r.end) : 1e9, win: r.res > 0, exit: r.end >= 0 ? (r.res > 0 ? t.tp : t.sl) : 0 }); }
    else if (tr){ const r = this.touches(D, tr, nv - 1); if (r && !r.before && !r.over) Object.assign(o, { entry: tr.entry, sl: tr.sl, tp: tr.tp, dir: tr.dir, iE: r.iE >= 0 ? ix(r.iE) : 0, iX: r.iX >= 0 ? ix(r.iX) : 1e9, win: tr.win, exit: tr.exit }); }
    for (const p of [o.entry, o.sl, o.tp]) if (p > 0 && Math.abs(p - (lo + hi) / 2) < (hi - lo) * 2){ lo = Math.min(lo, p); hi = Math.max(hi, p); } { const pad = (hi - lo) * 0.06 || 1e-6; o.lo = lo - pad; o.hi = hi + pad; }
    Tm3D.candles(cv, o); },
  /* the line of numbers over the chart: the playhead's moment, or the small candle under the pointer */
  read(D){ const el = this.el, st = this.st, r = el && el.querySelector('[data-p="read"]'); if (!r) return; if (!D){ if (r._h !== ''){ r._h = ''; r.innerHTML = ''; } return; }
    const A = D.A, J = st.j == null ? D.n - 1 : Math.min(D.n - 1, st.j), pa = D.n0 + J, sp = (cap, v, cls) => '<span>' + cap + ' <b' + (cls ? ' class="' + cls + '"' : '') + '>' + v + '</b></span>'; let h;
    if (this._hi != null && this.hov && A[this._hi]){ const b = A[this._hi]; h = '<em>small candle</em>' + sp('at', this.tl(b.t)) + sp('O', this.px(b.o)) + sp('H', this.px(b.h)) + sp('L', this.px(b.l)) + sp('C', this.px(b.c), b.c >= b.o ? 'up' : 'dn') + sp('move', this.pct(b.c, b.o), b.c >= b.o ? 'up' : 'dn'); }
    else { const c = A[pa].c, rs = D.rsi[pa]; h = '<em>' + (st.j == null ? 'the candle, closed' : 'the candle so far') + '</em>' + sp('O', this.px(st.O)) + sp('H', this.px(D.rh[J])) + sp('L', this.px(D.rl[J])) + sp('C', this.px(c), c >= st.O ? 'up' : 'dn') + sp('since the open', this.pct(c, st.O), c >= st.O ? 'up' : 'dn') + sp('range', this.px(D.rh[J] - D.rl[J])) + (rs === rs ? sp('RSI', Math.round(rs)) : ''); }
    if (r._h !== h){ r._h = h; r.innerHTML = h; } },
  /* the line under the chart: what the trade tool wants next, what the test found, what the replayed trade touched */
  hint(D){ const el = this.el, st = this.st, box = el && el.querySelector('[data-p="hint"]'); if (!box) return; const out = [], t = this.tt, E = s => this.esc(s);
    if (D && this.d3) out.push('<span>Drag to turn it. Thicker blocks carried more volume. The tools work in 2D.</span>');
    if (D && !this.d3 && this.tool === 'trade' && t && t.n < 3) out.push('<span class="ask"><b>Test a trade · ' + (t.n + 1) + ' of 3</b> ' + ['Press the chart where you would have entered: the height is your entry price, the candle is the moment.', 'Now press your target: above the entry for a buy, below it for a sell.', 'Last, press your stop, on the other side of the entry.'][t.n] + '</span>');
    if (D && t && t.n >= 3){ const sh = this.next ? this.nv(D) - 1 : D.n0 + (st.j == null ? D.n - 1 : st.j), r = this.judge(D, t, sh), A = D.A, side = t.dir > 0 ? 'BUY' : 'SELL', rr = Math.abs(t.tp - t.entry) / Math.abs(t.entry - t.sl), base = '<b>Test ' + side + '</b> entry ' + E(this.px(t.entry)) + ' · target ' + E(this.px(t.tp)) + ' (' + E(this.pct(t.tp, t.entry)) + ') · stop ' + E(this.px(t.sl)) + ' (' + E(this.pct(t.sl, t.entry)) + ') · reward ' + rr.toFixed(1) + '× the risk. ', more = this.next ? '' : (st.j == null ? ' “What came next” looks past the close.' : ' Move the playhead on, or press “What came next”.');
      out.push('<span class="' + (r.res > 0 ? 'good' : r.res < 0 ? 'bad' : '') + '">' + base + (r.fill < 0 ? 'The price had not come back to the entry by here.' + more
        : r.res > 0 ? '<b class="up">Target reached at ' + E(this.tl(A[r.end].t + st.step[1])) + '</b>, ' + E(this.dur(A[r.end].t + st.step[1] - A[r.fill].t)) + ' after the entry at ' + E(this.tl(A[r.fill].t)) + (r.end >= D.n0 + D.n ? ', after this candle had closed.' : ', inside this candle.')
        : r.res < 0 ? '<b class="dn">Stop reached at ' + E(this.tl(A[r.end].t + st.step[1])) + '</b>, ' + E(this.dur(A[r.end].t + st.step[1] - A[r.fill].t)) + ' after the entry at ' + E(this.tl(A[r.fill].t)) + (r.both ? ' (that candle touched the target too; the stop is assumed first).' : '.')
        : 'Entered at ' + E(this.tl(A[r.fill].t)) + '; neither the target nor the stop had been reached by here.' + more) + '</span>'); }
    const tr = D && !this.d3 ? TimeMachine.trade(this.kind) : null;
    if (tr){ const sh = this.next ? this.nv(D) - 1 : D.n0 + (st.j == null ? D.n - 1 : st.j), q = this.touches(D, tr, sh), A = D.A, lab = 'Your ' + (tr.dir > 0 ? 'BUY' : 'SELL');
      if (q) out.push('<span><b>' + lab + '</b> ' + (q.before ? 'was not open yet during these candles.' : q.over ? 'had already closed before these candles.' : (tr.tp > 0 ? (q.tp >= 0 ? 'Target first touched at <b class="up">' + E(this.tl(A[q.tp].t + st.step[1])) + '</b>' : 'Target not touched by here') : 'No target set') + ' · ' + (tr.sl > 0 ? (q.sl >= 0 ? 'stop first touched at <b class="dn">' + E(this.tl(A[q.sl].t + st.step[1])) + '</b>' : 'stop not touched by here') : 'no stop set') + '.') + '</span>'); }
    const h = out.join(''); if (box._h !== h){ box._h = h; box.innerHTML = h; } box.hidden = !h; },

  /* ---------- the signals through the candle ---------- */
  /* the count of the Signals board, taken on the chart's own timeframe with this candle as it stood at each moment */
  sigLoad(){ const st = this.st, TM = TimeMachine; if (!st || !st.subs || !st.subs.length || !st.step) return; const key = st.step[0] + '|' + st.subs.length, old = this.sig; if (old && old.st === st && old.key === key) return;
    clearTimeout(this._sgT); const S = this.sig = { st, key, S: [], base: null, total: 0, done: false }; this._ck = '';
    if (typeof SignalBoard === 'undefined' || !SignalBoard.tally){ S.none = true; S.done = true; return; }
    const par = TM.parent(this.kind); if (!par || par.length < 261){ S.few = true; S.done = true; return; }
    const bars = par.slice(-SignalBoard.LOOK), li = bars.length - 1, whole = bars[li], n = st.subs.length, cnt = Math.min(n, 48), ks = []; for (let q = 1; q <= cnt; q++){ const k = Math.round(q * n / cnt) - 1; if (ks[ks.length - 1] !== k) ks.push(k); }
    S.total = ks.length; let q = -1;
    const run = () => { if (this.sig !== S || !this.on) return; const t0 = performance.now();
      while (performance.now() - t0 < 22){ if (q < 0){ try { const T = SignalBoard.tally(par.slice(0, -1)); if (T) S.base = { up: T.up, dn: T.dn, of: T.of, last: T.last }; } catch(e){} q = 0; continue; } if (q >= ks.length){ S.done = true; break; }
        const k = ks[q++]; let T = null; try { if (k >= n - 1) bars[li] = whole; else { const p = TM.part(st, k); bars[li] = Object.assign({}, whole, { high: p.high, low: p.low, close: p.close, volume: p.volume }); } T = SignalBoard.tally(bars); } catch(e){} if (T) S.S.push({ k, up: T.up, dn: T.dn, of: T.of, last: T.last }); }
      this.paintSig(); if (!S.done) this._sgT = setTimeout(run, 34); };
    this._sgT = setTimeout(run, 140); },
  paintSig(){ const el = this.el, st = this.st; if (!el || !st) return; const cv = el.querySelector('.tmcSigCv'), sum = el.querySelector('[data-p="sigsum"]'), chg = el.querySelector('[data-p="chg"]'), S = this.sig, m = this.m, { c, W, H } = this.fitCv(cv), put = (e, h) => { if (e._h !== h){ e._h = h; e.innerHTML = h; } };
    if (!S || !st.subs || !st.subs.length){ put(sum, ''); put(chg, ''); return; }
    if (S.none || S.few){ put(sum, S.few ? 'Fewer than 260 candles lie before this one on this chart, so the readings cannot be counted this far back.' : 'The Signals board is not loaded on this page.'); put(chg, ''); return; }
    const n = st.subs.length, J = st.j == null ? n - 1 : st.j, lim = this.next ? n - 1 : J, mid = Math.round(H / 2) + 0.5, half = H / 2 - 3, R = SignalBoard.readings();
    const XA = k => m ? m.X(m.n0 + k) - m.cw / 2 : 10 + k * (W - 20) / n, XB = k => m ? m.X(m.n0 + k) + m.cw / 2 : 10 + (k + 1) * (W - 20) / n, L0 = m ? m.x0 : 10, L1 = m ? m.x1 : W - 10;
    c.strokeStyle = 'rgba(126,156,224,.22)'; c.lineWidth = 1; c.beginPath(); c.moveTo(L0, mid); c.lineTo(L1, mid); c.stroke();
    c.save(); c.beginPath(); c.rect(L0, 0, L1 - L0, H); c.clip();
    const col = (ka, kb, T, a) => { const xa = XA(ka), xb = XB(kb), w = Math.max(1, xb - xa - (xb - xa > 5 ? 1.5 : 0)); if (xb < L0 || xa > L1) return; const hu = T.up / T.of * half, hd = T.dn / T.of * half; c.globalAlpha = a; c.fillStyle = this.UP; c.fillRect(xa, mid - hu, w, hu); c.fillStyle = this.DN; c.fillRect(xa, mid, w, hd); c.globalAlpha = 1; };
    if (S.base && m) { col(-3, -1, S.base, 0.4); } if (S.base && m && XA(-3) - L0 > 86){ c.font = '700 9px JetBrains Mono, ui-monospace, monospace'; c.fillStyle = '#6F7F9E'; c.textAlign = 'right'; c.textBaseline = 'top'; c.fillText('AT THE OPEN', XA(-3) - 6, 2); }
    let prev = -1, pl = S.base ? S.base.last : null, cur = null; const flips = [];
    for (const s of S.S){ if (s.k > lim) break; col(prev + 1, s.k, s, s.k <= J ? 1 : 0.45); const f = []; if (pl) for (let x = 0; x < s.last.length; x++) if (s.last[x] !== pl[x]) f.push({ x, d: s.last[x] });
      if (f.length){ flips.push({ k: s.k, f }); const xm = (XA(s.k) + XB(s.k)) / 2; c.fillStyle = '#F2F6FF'; c.beginPath(); c.moveTo(xm, mid - 4); c.lineTo(xm + 4, mid); c.lineTo(xm, mid + 4); c.lineTo(xm - 4, mid); c.closePath(); c.fill(); }
      if (s.k <= J) cur = s; prev = s.k; pl = s.last; }
    c.restore();
    if (m && m.xp >= L0 && m.xp <= L1){ c.strokeStyle = this.CY; c.lineWidth = 2; c.beginPath(); c.moveTo(Math.round(m.xp) + 0.5, 0); c.lineTo(Math.round(m.xp) + 0.5, H); c.stroke(); c.lineWidth = 1; }
    else if (!m){ const x = Math.round(XB(J)) + 0.5; c.strokeStyle = this.CY; c.lineWidth = 2; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); c.lineWidth = 1; }
    const b = S.base, at = cur ? this.tl(st.subs[cur.k].t + st.step[1]) : '';
    put(sum, (cur ? 'at <i>' + this.esc(at) + '</i> <b class="up">' + cur.up + ' up</b> · <b class="dn">' + cur.dn + ' down</b> · ' + (cur.of - cur.up - cur.dn) + ' neither, of ' + cur.of : b && S.S.length ? 'not counted yet this early in the candle' : 'reading…') + (b ? ' <em>at the open: ' + b.up + ' up · ' + b.dn + ' down</em>' : '') + (S.done ? '' : ' <em>reading ' + S.S.length + ' of ' + S.total + '…</em>'));
    const ck = flips.length + '|' + (flips.length ? flips[flips.length - 1].k : '') + '|' + S.done + '|' + (cur ? cur.k : ''); if (ck === this._ck) return; this._ck = ck;
    put(chg, flips.length ? flips.slice(-40).map(fl => '<button type="button" data-k="' + fl.k + '"' + (cur && fl.k === cur.k ? ' class="cur"' : '') + ' title="Put the playhead here"><i>' + this.esc(this.tl(st.subs[fl.k].t + st.step[1])) + '</i>' + fl.f.slice(0, 3).map(q => '<b class="' + (q.d > 0 ? 'up' : q.d < 0 ? 'dn' : 'fl') + '">' + (q.d > 0 ? '▲ ' : q.d < 0 ? '▼ ' : '– ') + this.esc(R[q.x] ? R[q.x].name : '') + '</b>').join('') + (fl.f.length > 3 ? '<em>+' + (fl.f.length - 3) + '</em>' : '') + '</button>').join('') : '<span class="none">' + (S.done || S.S.length ? 'No reading has changed side ' + (lim >= n - 1 ? 'inside this candle.' : 'by here.') : 'Reading how the signals moved through this candle…') + '</span>');
    if (flips.length){ const last = chg.querySelector('.cur') || chg.lastElementChild; if (last && last.scrollIntoView && st.playing) chg.scrollLeft = Math.max(0, last.offsetLeft - chg.clientWidth + last.offsetWidth + 20); } },
};
