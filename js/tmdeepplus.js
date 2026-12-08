/* ASTRA · new look — the Deep Dive infographic, filled in.

   The Infographic view of the Deep Dive (and the Live Dive) now carries what the Classic page and the
   Visual view show, drawn for the eye:

     FILTERS        Paper / Live, 7 · 30 · 90 days · All, or your own dates (from, to), a search over
                    instrument, bot and signal, and every way to slice in one row of menus: bot,
                    instrument, market, timeframe, signal, side, trend, how it ended, how long it ran,
                    won or lost, who closed it, weekday, hour and day. Every bar, cell and dot below
                    is a filter too; a second press lets go of it.
     THE PICTURE    net, win rate and profit factor, average trade, deepest drop, then today, best and
                    worst trade, the longest runs of wins and of losses (press one: the dates of that
                    run), time in trades, money put to work and its return, fees, and the trades you
                    closed yourself.
     THE JOURNEY    the account's running result told as the Replay tells a trade: every trade a block
                    of stone (or every day, when there are many), the road from result to result, the
                    king walking it, the princess on the highest point and the warrior in the deepest
                    dip. 2D on a canvas you can hover and press, 3D as the scene from the Replay.
     SIGNALS        what opened the trades: bars, and a map of signals (how often each won across, what
                    a trade made up, how many trades as the size of the bubble).
     DAY BY DAY     a calendar of every day with trades; press a day.
     WHEN           weekday by hour as plain bars (in place of the 3D city), and how long each trade
                    ran against what it made, a dot each.
     THE TRADES     signal, R, how long it ran, and the way to its Autopsy and the Replay.

   It reads the trades Autopsy collects (paper ledgers, and MetaTrader's deals with GET only) and
   draws. It changes no trade, no setting and no order. */
'use strict';
(function(){
const D = {
  venOf(t){ const o = (t && t.orig) || {}; return t && (t.venue === 'BN' || o.venue === 'BN' || (o.meta && o.meta.venue === 'BN') || (t.meta && t.meta.venue === 'BN')) ? 'BN' : 'JM'; },   /* which platform a trade was on, as the Classic page tells it */
  K: ['ven', 'bot', 'sym', 'mkt', 'tf', 'sig', 'dir', 'trend', 'reason', 'hold', 'res', 'hand', 'dow', 'hour', 'hrs', 'size', 'tag', 'day', 'from', 'to', 'q'],
  HOLD: ['< 15 min', '15–60 min', '1–4 h', '4–24 h', '> 1 day'],
  jv: '2d', jm: 'auto', jcur: null, menus: false, play: 0, rulesOpen: false, arr: false, jz: null,
  init(){ if (typeof Info === 'undefined' || Info._dp) return !!(typeof Info !== 'undefined' && Info._dp); Info._dp = true; const I = Info;
    for (const k of this.K) if (I.f[k] == null) I.f[k] = '';
    /* the record of a trade, read the way the Classic Deep Dive reads it */
    const memo = new WeakMap();
    I.meta = t => { let m = memo.get(t); if (m) return m; const o = t.orig || {}, live = t.src === 'live'; let sig = '', trend = 'Not stated', hand = false, inv = null, mkt = 'Other';
      try { if (!live && typeof Explorer !== 'undefined') sig = Explorer.triggerOf(o) || ''; } catch(e){} if (!sig) sig = String(o.trigger || o.signal || o.model || '').trim(); if (!sig && typeof Replay !== 'undefined'){ try { sig = Replay.sigOf(t); } catch(e){} } if (!sig || /not recorded/i.test(sig)) sig = live && t.botName ? t.botName : 'Not recorded';   /* a real trade records no signal of its own: the strategy that sent it is the signal */
      try { if (!live && typeof Explorer !== 'undefined') trend = Explorer.trendOf(o) || trend; } catch(e){}
      try { hand = !live && typeof Explorer !== 'undefined' ? !!Explorer.byHand(o) : false; } catch(e){}
      try { if (!live && typeof Explorer !== 'undefined'){ const v = Explorer.invested(o); inv = v > 0 ? v : null; } } catch(e){}
      try { if (typeof MarketFit !== 'undefined'){ const k = MarketFit.marketOf(t.sym); mkt = (MarketFit.MARKET_LABEL && MarketFit.MARKET_LABEL[k]) || k || 'Other'; } } catch(e){}
      const ms = Math.max(0, (t.t1 || 0) - (t.t0 || 0)), m2 = ms / 60000, hold = m2 < 15 ? D.HOLD[0] : m2 < 60 ? D.HOLD[1] : m2 < 240 ? D.HOLD[2] : m2 < 1440 ? D.HOLD[3] : D.HOLD[4];
      const closer = live ? (/stop|target|sl|tp/i.test(t.reason) ? 'At its stop or target' : 'Closed another way') : hand ? 'You, at market' : 'The bot’s own rules';
      m = { sig, trend, hand, inv, mkt, hold, ms, closer, res: t.pnl > 0 ? 'Won' : 'Lost', fees: +(o.fees || 0) || 0 }; memo.set(t, m); return m; };
    const day0 = s => { const v = Clock.parse(s + 'T00:00'); return isFinite(v) ? v : null; };
    /* the filter, with every slice the Classic page has */
    I.rows = function(skip){ const f = this.f, sk = k => Array.isArray(skip) ? skip.includes(k) : k === skip, on = k => !sk(k) && f[k] != null && f[k] !== '';
      let since = 0, until = Infinity; if (on('from') || on('to')){ if (on('from')) since = day0(f.from) || 0; if (on('to')) until = (day0(f.to) || 0) + 86400000; } else if (f.period !== 'all' && f.period !== 'custom') since = Date.now() - (+f.period) * 86400000;
      const q = on('q') ? String(f.q).toLowerCase() : '';
      return this.trades.filter(t => { if (t.src !== f.src || t.t1 < since || t.t1 >= until) return false; if (on('ven') && D.venOf(t) !== f.ven) return false; if (on('bot') && t.bot !== f.bot) return false; if (on('sym') && t.sym !== f.sym) return false; if (on('tf') && t.tf !== f.tf) return false; if (on('dir') && String(t.dir) !== f.dir) return false; if (on('reason') && this.reasonOf(t) !== f.reason) return false;
        if (on('dow') && String(Clock.d(t.t0).getDay()) !== f.dow) return false; if (on('hour') && String(Clock.d(t.t0).getHours()) !== f.hour) return false; if (on('day') && this.dayKey(t.t1) !== f.day) return false;
        if (on('hrs') && !D.hrsIn(Clock.d(t.t0).getHours(), f.hrs)) return false; if (on('tag') && !(typeof TradeTags !== 'undefined' && TradeTags.of(t).includes(f.tag))) return false; if (on('size') && !D.sizeIn(t, f.size)) return false;
        if (q && !D.hayHas(t, q)) return false;
        if (on('sig') || on('mkt') || on('trend') || on('hold') || on('res') || on('hand')){ const m = this.meta(t); if (on('sig') && m.sig !== f.sig) return false; if (on('mkt') && m.mkt !== f.mkt) return false; if (on('trend') && m.trend !== f.trend) return false; if (on('hold') && m.hold !== f.hold) return false; if (on('res') && m.res !== f.res) return false; if (on('hand') && m.closer !== f.hand) return false;
          }
        if (!sk('rules')) for (const r of D.st().rules) if (r.on !== false && !D.ruleOk(t, r)) return false;
        return true; }); };
    const click = I.click.bind(I);
    I.click = function(e){ const b = e.target.closest('[data-i]'); if (!b) return click(e); const s = b.dataset.i, i = s.indexOf(':'), k = s.slice(0, i), v = s.slice(i + 1);
      if (D.act(this, k, v, e)) return;
      if (k === 'clear'){ for (const x of D.K) this.f[x] = ''; if (this.f.period === 'custom') this.f.period = 'all'; this._sig = ''; this.paint(); return; }
      if (k === 'drill'){ click(e); for (const x of D.K) if (this.f[x] == null) this.f[x] = ''; return; }
      if (k === 'f' && v.startsWith('period=')){ this.f.from = ''; this.f.to = ''; }
      if (k === 'f' && (v.startsWith('from=') || v.startsWith('to='))){ const key = v.slice(0, v.indexOf('=')); this.f[key] = ''; if (!this.f.from && !this.f.to && this.f.period === 'custom') this.f.period = 'all'; this._sig = ''; this.paint(); return; }
      if (k === 'more'){ D.menus = !D.menus; this._sig = ''; this.paint(); return; }
      if (k === 'look'){ const [id, how] = v.split('|'); if (!D.LOOK[id]) return; D.st().look[id] = how === '2d' ? '2d' : '3d'; D.keep(); document.querySelectorAll('[data-i^="look:' + id + '|"]').forEach(x => { const on = x.dataset.i === 'look:' + id + '|' + D.look(id); x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); }); D.repaintPics(); return; }
      if (k === 'jv'){ D.jv = v; D.journey(); return; } if (k === 'jm'){ D.jm = v; D.jcur = null; D.journey(); return; } if (k === 'jplay'){ D.playJ(); return; }
      if (k === 'run'){ const [a, z] = v.split('|'); this.f.from = a; this.f.to = z; this.f.period = 'custom'; this._sig = ''; this.paint(); return; }
      if (k === 'replay'){ e.preventDefault(); D.toReplay(v); return; }
      return click(e); };
    I.paint_deep = function(body, live){ D.paint(this, body, live); };
    return true; },

  /* ---------- the numbers ---------- */
  more(I, list){ const s = list.slice().sort((a, b) => a.t1 - b.t1), today = I.dayKey(Date.now()), td = s.filter(t => I.dayKey(t.t1) === today);
    let best = null, worst = null, run = 0, last = null, r0 = 0, bw = { n: 0 }, bl = { n: 0 }, hs = 0, longT = null, inv = 0, invN = 0, fees = 0, hand = [];
    s.forEach((t, i) => { if (!best || t.pnl > best.pnl) best = t; if (!worst || t.pnl < worst.pnl) worst = t; const w = t.pnl > 0; if (w === last) run++; else { run = 1; last = w; r0 = i; }
      if (w && run > bw.n) bw = { n: run, a: s[r0].t1, z: t.t1 }; if (!w && run > bl.n) bl = { n: run, a: s[r0].t1, z: t.t1 };
      const m = I.meta(t); hs += m.ms; if (!longT || m.ms > I.meta(longT).ms) longT = t; if (m.inv){ inv += m.inv; invN++; } fees += m.fees; if (m.hand) hand.push(t); });
    return { today: td.length, todayNet: td.reduce((a, t) => a + t.pnl, 0), best, worst, bw, bl, avgHold: s.length ? hs / s.length : 0, longT, inv, invN, fees, hand, handNet: hand.reduce((a, t) => a + t.pnl, 0) }; },
  dur(ms){ const m = Math.round(ms / 60000); if (m < 60) return m + ' min'; const h = Math.floor(m / 60); if (h < 48) return h + ' h ' + (m % 60 ? (m % 60) + ' min' : ''); return Math.round(h / 24) + ' days'; },
  kpi(I, label, val, cls, sub, act, tip){ return '<' + (act ? 'button type="button" data-i="' + I.esc(act) + '"' : 'div') + ' class="tmiCard tmiTilt tmiKpi tmiKpiS"' + (tip ? ' title="' + I.esc(tip) + '"' : '') + '><small>' + label + '</small><b class="' + (cls || '') + '">' + val + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + '</' + (act ? 'button' : 'div') + '>'; },

  /* ---------- the sections: which, in what order, how wide, folded or not, and your rules (kept in astra_deep_plus) ---------- */
  LKEY: 'astra_deep_plus',
  SEC: { pic: ['The picture', 'F'], more: ['More numbers', 'F'], curve: ['Running result', 'L'], hist: ['How big the wins and losses were', 'S'], journey: ['The journey', 'F'],
    bub: ['The signals', 'L'], sigbars: ['What opened the trades', 'S'], tags: ['Your tags', 'F'], cal: ['Day by day', 'M'], clock: ['Time of day', 'M'],
    bot: ['By bot', 'S'], sym: ['By instrument', 'S'], mkt: ['By market', 'S'], tf: ['By timeframe', 'S'], side: ['By side', 'S'], trend: ['With or against the trend', 'S'], vs: ['Paper against real', 'S'],
    res: ['Won or lost', 'S'], closer: ['Who closed it', 'S'], holdb: ['How long it ran', 'S'], reason: ['By how it ended', 'S'], dowb: ['By weekday', 'S'], hourb: ['By hour of entry', 'S'],
    wh: ['When it pays: weekday by hour', 'L'], scat: ['How long it ran, and what it made', 'L'], trades: ['The trades', 'S'] },
  TALL: ['curve', 'hist', 'journey', 'bub', 'clock', 'scat', 'trades'],
  SZ: ['S', 'M', 'L', 'F'], SZN: { S: 'a third', M: 'a half', L: 'two thirds', F: 'the whole width' },
  /* the fields a rule can test: [name, number or words, the value of a trade] */
  RF: { pnl: ['Result in money', 'n', t => t.pnl], r: ['Result in R', 'n', t => t.r], min: ['Minutes in the trade', 'n', t => Info.meta(t).ms / 60000], hour: ['Hour it opened (0–23)', 'n', t => Clock.d(t.t0).getHours()],
    dow: ['Weekday (1 Mon … 7 Sun)', 'n', t => (Clock.d(t.t0).getDay() + 6) % 7 + 1], sym: ['Instrument', 's', t => Info.sym(t.sym)], venue: ['Platform (JustMarkets or Binance)', 's', t => typeof Venue !== 'undefined' ? Venue.name(t.sym) : ''], bot: ['Bot', 's', t => t.botName || t.bot], sig: ['Signal', 's', t => Info.meta(t).sig],
    reason: ['How it ended', 's', t => Info.reasonOf(t)], tf: ['Timeframe', 's', t => t.tf], side: ['Side (buy or sell)', 's', t => t.dir > 0 ? 'buy' : 'sell'], trend: ['Trend', 's', t => Info.meta(t).trend], mkt: ['Market', 's', t => Info.meta(t).mkt], tags: ['My tags', 's', t => typeof TradeTags !== 'undefined' ? TradeTags.words(t) : ''] },
  OPS: { n: [['>', 'more than'], ['>=', 'at least'], ['<', 'less than'], ['<=', 'at most'], ['=', 'exactly'], ['!=', 'not']], s: [['has', 'contains'], ['not', 'does not contain'], ['is', 'is'], ['isnt', 'is not']] },
  TOD: [['0-6', 'Night', '00:00 to 06:00'], ['6-12', 'Morning', '06:00 to 12:00'], ['12-18', 'Afternoon', '12:00 to 18:00'], ['18-24', 'Evening', '18:00 to midnight']],
  st(){ if (this._st) return this._st; let o = {}; try { o = JSON.parse(localStorage.getItem(this.LKEY) || '{}') || {}; } catch(e){} const ob = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
    return (this._st = { order: Array.isArray(o.order) ? o.order.filter(id => this.SEC[id]) : [], hide: ob(o.hide), fold: ob(o.fold), size: ob(o.size), tall: ob(o.tall), rules: Array.isArray(o.rules) ? o.rules.filter(r => r && this.RF[r.k]) : [], views: ob(o.views), look: ob(o.look) }); },
  /* a picture drawn flat (Normal) or in depth (3D); the choice is kept */
  LOOK: { bub: '3d', scat: '2d' },
  look(id){ const v = this.st().look[id]; return v === '2d' || v === '3d' ? v : this.LOOK[id]; },
  lookBtns(id){ const v = this.look(id); return '<span class="tmiSegs tmiLook" role="group" aria-label="How it is drawn"><button type="button" class="tmiChip' + (v === '2d' ? ' on' : '') + '" data-i="look:' + id + '|2d" aria-pressed="' + (v === '2d') + '" title="Draw it flat">Normal</button><button type="button" class="tmiChip' + (v === '3d' ? ' on' : '') + '" data-i="look:' + id + '|3d" aria-pressed="' + (v === '3d') + '" title="Draw it in depth">3D</button></span>'; },
  keep(){ try { localStorage.setItem(this.LKEY, JSON.stringify(this._st)); } catch(e){} },
  order(){ const S = this.st(), ids = Object.keys(this.SEC), o = S.order.filter(id => ids.includes(id));
    for (const id of ids) if (!o.includes(id)){ let at = o.length; for (let j = ids.indexOf(id) + 1; j < ids.length; j++){ const p = o.indexOf(ids[j]); if (p >= 0){ at = p; break; } } o.splice(at, 0, id); } return o; },
  szOf(id){ const v = this.st().size[id]; return this.SZ.includes(v) ? v : this.SEC[id][1]; },
  span(sz, W){ if (W < 700) return 6; if (W < 1100) return sz === 'S' || sz === 'M' ? 3 : 6; return { S: 2, M: 3, L: 4, F: 6 }[sz] || 6; },
  tall(id){ return !!this.st().tall[id] && this.TALL.includes(id); },
  ruleOk(t, r){ const F = this.RF[r.k]; if (!F) return true; let v; try { v = F[2](t); } catch(e){ return true; }
    if (F[1] === 'n'){ const x = parseFloat(r.v); if (!isFinite(x)) return true; if (v == null || !isFinite(v)) return false; switch (r.op){ case '>': return v > x; case '>=': return v >= x; case '<': return v < x; case '<=': return v <= x; case '=': return Math.abs(v - x) < 1e-9; case '!=': return Math.abs(v - x) >= 1e-9; } return true; }
    const q = String(r.v == null ? '' : r.v).trim().toLowerCase(); if (!q) return true; v = String(v == null ? '' : v).toLowerCase();
    switch (r.op){ case 'not': return !v.includes(q); case 'is': return v === q; case 'isnt': return v !== q; default: return v.includes(q); } },
  hrsIn(h, v){ const m = /^(\d+)-(\d+)$/.exec(String(v || '')); if (!m) return true; const a = +m[1] % 24, b = +m[2] === 24 ? 24 : +m[2] % 24; return a < b ? h >= a && h < b : a === b ? true : (h >= a || h < b); },
  hrsLabel(v){ const p = this.TOD.find(x => x[0] === v); if (p) return p[1].toLowerCase() + ' (' + p[2] + ')'; const m = /^(\d+)-(\d+)$/.exec(String(v || '')); return m ? String(+m[1]).padStart(2, '0') + ':00 to ' + String(+m[2] % 24).padStart(2, '0') + ':00' : v; },
  sizeIn(t, v){ const [u, a, b] = String(v).split('|'), x = u === 'R' ? t.r : t.pnl; if (x == null || !isFinite(x)) return false; return (a === '' || x >= +a) && (b === '' || x < +b); },
  sizeLabel(I, v){ const [u, a, b] = String(v).split('|'), fm = x => u === 'R' ? I.sg(+x, 1, 'R') : I.sg(+x, 0); return a === '' ? 'under ' + fm(b) : b === '' ? fm(a) + ' and more' : fm(a) + ' to ' + fm(b); },
  whenLabel(){ const I = this.I, f = I.f, t = I.dayKey(Date.now()), y = I.dayKey(Date.now() - 86400000), fm = k => { const d = Clock.f(k + 'T12:00:00'); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + (d.getFullYear() !== Clock.d(Date.now()).getFullYear() ? ' ' + d.getFullYear() : ''); };
    if (f.from || f.to){ if (f.from && f.from === f.to) return f.from === t ? 'Today' : f.from === y ? 'Yesterday' : fm(f.from); return (f.from ? fm(f.from) : 'The start') + ' → ' + (f.to ? (f.to === t ? 'today' : fm(f.to)) : 'today'); }
    return f.period === 'all' || !f.period ? 'All time' : 'Last ' + f.period + ' days'; },

  /* a section: its handle, width, height, fold and hide, then its card (or one line, folded) */
  secHtml(id, inner, W){ const S = this.st(), nm = this.SEC[id][0], sz = this.szOf(id), fold = !!S.fold[id], tall = this.tall(id), E = s => this.I.esc(s), nx = this.SZ[(this.SZ.indexOf(sz) + 1) % 4];
    return '<section class="tmiSec' + (fold ? ' fold' : '') + (tall ? ' tall' : '') + '" data-sec="' + id + '" style="grid-column:span ' + this.span(sz, W) + '" aria-label="' + E(nm) + '">' +
      '<div class="tmiSecBar" role="toolbar" aria-label="' + E(nm) + ': move, size, fold, hide">' +
      '<button type="button" class="tmiSB grip" data-secgrip="' + id + '" title="Drag to move this section (or use ▦ Sections)" aria-label="Move ' + E(nm) + '">⠿</button>' +
      '<button type="button" class="tmiSB sz" data-i="sec:size|' + id + '" title="Width: ' + this.SZN[sz] + ' · press for ' + this.SZN[nx] + '" aria-label="Width of ' + E(nm) + ': ' + this.SZN[sz] + '"><i class="tmiSzI s' + sz + '"></i></button>' +
      (this.TALL.includes(id) && !fold ? '<button type="button" class="tmiSB' + (tall ? ' on' : '') + '" data-i="sec:tall|' + id + '" aria-pressed="' + tall + '" title="' + (tall ? 'Back to its usual height' : 'Taller') + '" aria-label="Taller ' + E(nm) + '">↕</button>' : '') +
      '<button type="button" class="tmiSB" data-i="sec:fold|' + id + '" aria-expanded="' + !fold + '" title="' + (fold ? 'Open it' : 'Fold it to one line') + '" aria-label="' + (fold ? 'Open ' : 'Fold ') + E(nm) + '">' + (fold ? '▸' : '▾') + '</button>' +
      '<button type="button" class="tmiSB x" data-i="sec:hide|' + id + '" title="Hide it (▦ Sections brings it back)" aria-label="Hide ' + E(nm) + '">✕</button></div>' +
      '<div class="tmiSecIn">' + (fold ? '<div class="tmiCard tmiFolded" data-i="sec:fold|' + id + '" role="button" tabindex="0" aria-label="Open ' + E(nm) + '"><h3>' + E(nm) + '<small>folded · press to open</small></h3></div>' : inner) + '</div></section>'; },
  /* the board packs its cards like bricks: each section is as many 1px rows tall as its card */
  pack(){ const b = document.getElementById('tmiBoard'); if (!b) return; for (const s of b.children){ const c = s.querySelector(':scope > .tmiSecIn'); if (c) s.style.gridRowEnd = 'span ' + Math.max(1, Math.ceil(c.getBoundingClientRect().height + 14)); } },
  watchPack(){ document.querySelectorAll('#tmiBoard .tmiSec > .tmiSecIn > .tmiCard:not(.tmiFolded) > h3').forEach(h => { h.tabIndex = 0; h.setAttribute('role', 'button'); h.setAttribute('aria-expanded', 'true'); h.title = 'Fold this section (double-click: every section)'; });
    try { if (this._ro) this._ro.disconnect(); this._ro = new ResizeObserver(() => { cancelAnimationFrame(this._pk); this._pk = requestAnimationFrame(() => this.pack()); }); document.querySelectorAll('#tmiBoard > .tmiSec > .tmiSecIn').forEach(el => this._ro.observe(el)); } catch(e){} this.pack(); },

  /* ---------- the page ---------- */
  paint(I, body, live){ this.I = I; const f = I.f, S = this.st(), W = body.clientWidth || 1200, list = I.rows(), s = I.stat(list), names = new Map(I.trades.map(t => [t.bot, t.botName]));
    const sig = [I.trades.length, JSON.stringify(f), list.length, D.menus, D.rulesOpen, D.arr, JSON.stringify(S), typeof TradeTags !== 'undefined' ? TradeTags.v || 0 : 0, W >= 1100 ? 2 : W >= 700 ? 1 : 0].join('|');
    if (sig === I._sig && document.getElementById('tmiBoard')) return; I._sig = sig; const E = I.esc.bind(I), money = f.src === 'live' ? 2 : 0;
    const chip = (k, v, label, tip) => '<button type="button" class="tmiChip' + (String(f[k]) === String(v) ? ' on' : '') + '" data-i="f:' + k + '=' + v + '"' + (tip ? ' title="' + E(tip) + '"' : '') + '>' + label + '</button>', act = k => g => 'f:' + k + '=' + g.k;
    const grp = (key, kf) => I.group(I.rows(key), kf), top = (key, kf, n) => [...grp(key, kf).values()].sort((a, b) => Math.abs(b.net) - Math.abs(a.net)).slice(0, n || 8);
    const fixed = (key, kf, order) => { const m = grp(key, kf); return order.map(k => m.get(k) || { k, n: 0, w: 0, net: 0 }).filter(g => g.n || String(f[key]) === String(g.k)); };
    const M = t => I.meta(t), x = this.more(I, list), today = I.dayKey(Date.now()), yest = I.dayKey(Date.now() - 86400000);
    /* the filters: chips, your own dates, a search, and every slice as a menu */
    const LAB = { ven: ['Platform', g => g === 'BN' ? 'Binance' : 'JustMarkets'], bot: ['Bot', g => names.get(g) || g], sym: ['Instrument', g => I.sym(g)], mkt: ['Market'], tf: ['Timeframe'], sig: ['Signal'], dir: ['Side', g => g === '1' ? 'Buys' : 'Sells'], trend: ['Trend'], reason: ['How it ended'], hold: ['Held for'], res: ['Won or lost'], hand: ['Who closed it'], dow: ['Weekday', g => I.DOW[+g]], hour: ['Hour', g => String(g).padStart(2, '0') + ':00'], hrs: ['Time of day', g => this.hrsLabel(g)], size: ['Size', g => this.sizeLabel(I, g)], tag: ['Tag', g => typeof TradeTags !== 'undefined' ? TradeTags.info(g).icon + ' ' + TradeTags.info(g).text : g], day: ['Day'], from: ['From'], to: ['To'], q: ['Search', g => '“' + g + '”'] };
    const KF = { bot: t => t.bot, sym: t => t.sym, mkt: t => M(t).mkt, tf: t => t.tf, sig: t => M(t).sig, dir: t => String(t.dir), trend: t => M(t).trend, reason: t => I.reasonOf(t), hold: t => M(t).hold, res: t => M(t).res, hand: t => M(t).closer, dow: t => String(Clock.d(t.t0).getDay()), hour: t => String(Clock.d(t.t0).getHours()), day: t => I.dayKey(t.t1) };
    const menus = D.menus ? Object.keys(KF).map(k => { const g = [...grp(k, KF[k]).values()]; if (k === 'hour') g.sort((a, b) => +a.k - +b.k); else if (k === 'dow') g.sort((a, b) => ((+a.k + 6) % 7) - ((+b.k + 6) % 7)); else if (k === 'day') g.sort((a, b) => a.k < b.k ? 1 : -1); else if (k === 'hold') g.sort((a, b) => D.HOLD.indexOf(a.k) - D.HOLD.indexOf(b.k)); else g.sort((a, b) => b.n - a.n);
      const nm = LAB[k][1] || (v => v); return '<label class="tmiSel"><span>' + LAB[k][0] + '</span><select data-if="' + k + '" aria-label="' + LAB[k][0] + '"><option value="">Any (' + g.reduce((a, q) => a + q.n, 0) + ')</option>' + g.map(q => '<option value="' + E(q.k) + '"' + (String(f[k]) === String(q.k) ? ' selected' : '') + '>' + E(nm(q.k)) + ' · ' + q.n + ' · ' + I.sg(q.net, money) + '</option>').join('') + '</select></label>'; }).join('') : '';
    const tags = Object.keys(LAB).filter(k => f[k] != null && f[k] !== '').map(k => [k, LAB[k][0] + ': ' + (LAB[k][1] ? LAB[k][1](f[k]) : f[k])]), rOn = S.rules.filter(r => r.on !== false).length;
    const isDay = k => f.from === k && f.to === k;
    let h = '<div class="tmiFilters">' + (live ? '<span class="tmiReal">REAL MONEY</span>' : '<span class="tmiSegs">' + chip('src', 'paper', 'Paper') + chip('src', 'live', 'Live') + '</span>') +
      '<span class="tmiSegs tmiVen" role="group" aria-label="Platform">' + '<button type="button" class="tmiChip' + (f.ven ? '' : ' on') + '" data-i="f:ven=" title="Trades of both platforms">Both</button>' + chip('ven', 'JM', 'JustMarkets', 'Only the trades on JustMarkets (MetaTrader, in lots)') + chip('ven', 'BN', 'Binance', 'Only the trades on Binance (spot, in coins and USDT)') + '</span>' +
      '<span class="tmiSegs"><button type="button" class="tmiChip' + (isDay(today) ? ' on' : '') + '" data-i="day2:today" aria-pressed="' + isDay(today) + '">Today</button><button type="button" class="tmiChip' + (isDay(yest) ? ' on' : '') + '" data-i="day2:yest" aria-pressed="' + isDay(yest) + '">Yesterday</button>' + chip('period', '7', '7 days') + chip('period', '30', '30 days') + chip('period', '90', '90 days') + chip('period', 'all', 'All') + '</span>' +
      '<button type="button" class="tmiWhenBtn' + (f.from || f.to ? ' set' : '') + '" data-i="when:1" aria-haspopup="dialog" title="Choose the days on a timeline or a calendar, and the hours"><i class="tmiWhenIco" aria-hidden="true"><b></b><b></b><b></b></i><span><small>WHEN</small>' + E(this.whenLabel()) + '</span></button>' +
      '<span class="tmiSegs tmiTod" role="group" aria-label="Time of day"><button type="button" class="tmiChip' + (f.hrs ? '' : ' on') + '" data-i="hrsx:1">Any time</button>' + this.TOD.map(([v, l, t]) => chip('hrs', v, l, t + ' on your clock (when the trade opened)')).join('') + '</span>' +
      '<label class="tmiSearch"><input type="search" data-iq="1" placeholder="Search anything: ethusd, manual trading bot, crypto…" value="' + E(f.q) + '" aria-label="Search the trades"></label>' +
      '<button type="button" class="tmiChip tmiMoreBtn' + (D.menus ? ' on' : '') + '" data-i="more:1" aria-expanded="' + D.menus + '">⚙ Every filter</button>' +
      '<button type="button" class="tmiChip tmiMoreBtn' + (D.rulesOpen ? ' on' : '') + '" data-i="rules:1" aria-expanded="' + D.rulesOpen + '" title="Your own rules: result, R, minutes, hour, weekday, instrument, bot, signal…">ƒ Rules' + (rOn ? ' <em class="tmiCount">' + rOn + '</em>' : '') + '</button>' +
      '<button type="button" class="tmiChip tmiMoreBtn' + (D.arr ? ' on' : '') + '" data-i="arr:1" aria-expanded="' + D.arr + '" title="Every section: show or hide, order, width, fold · and keep the whole page as a view">▦ Sections</button>' +
      tags.map(([k, l]) => '<button type="button" class="tmiTag" data-i="f:' + k + '=' + E(f[k]) + '">' + E(l) + ' ✕</button>').join('') + (tags.length ? '<button type="button" class="tmiTag clear" data-i="clear:1">Clear all</button>' : '') + '</div>' +
      (f.q ? this.suggestHtml(I, f.q, names) : '') + (D.menus ? '<div class="tmiCard tmiMenus">' + menus + '</div>' : '') + (D.rulesOpen ? this.rulesHtml(I) : '') + (D.arr ? this.arrHtml(I, live) : '');
    /* the sections */
    const pf = s.pf >= 99 ? '∞' : I.num(s.pf, 2), tradeAct = t => t ? 'trade:' + t.id : '', sigs = () => top('sig', t => M(t).sig, 12), TL = this.tall.bind(this);
    const B = {
      pic: () => '<div class="tmiStrip"><div class="tmiCard tmiTilt tmiKpi"><small>NET RESULT' + (f.src === 'paper' ? ' · PLAY MONEY' : ' · REAL MONEY') + '</small><b class="' + I.cls(s.net) + '">' + I.sg(s.net, money) + '</b><span>' + s.n + ' trades · ' + s.w + ' won · ' + (s.n - s.w) + ' lost</span></div>' +
        '<div class="tmiCard tmiTilt tmiKpi two">' + I.ring(s.wr, I.C.cy, Math.round(s.wr) + '%', 'won') + '<div><small>PROFIT FACTOR</small><b>' + pf + '</b></div></div>' +
        '<div class="tmiCard tmiTilt tmiKpi"><small>AVERAGE TRADE</small><b class="' + I.cls(s.avgR != null ? s.avgR : s.net) + '">' + (s.avgR != null ? I.sg(s.avgR, 2, 'R') : I.sg(s.n ? s.net / s.n : 0, 2)) + '</b><span>' + (s.avgR != null ? 'a trade beyond ±5R counts as ±5R' : 'money a trade') + '</span></div>' +
        '<div class="tmiCard tmiTilt tmiKpi"><small>DEEPEST DROP</small><b class="dn">' + I.sg(-s.dd, money) + '</b><span>from a high to the low after it</span></div></div>',
      more: () => '<div class="tmiStrip tmiStrip2">' + this.kpi(I, 'TODAY', x.today + (x.today === 1 ? ' trade' : ' trades'), I.cls(x.todayNet), I.sg(x.todayNet, money) + ' today', x.today ? 'day2:today' : '', 'Press: only today’s trades') +
        this.kpi(I, 'BEST TRADE', x.best ? I.sg(x.best.pnl, money) : '–', 'up', x.best ? E(I.sym(x.best.sym)) + ' · ' + new Date(x.best.t1).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '', tradeAct(x.best), 'Press: it in the Replay') +
        this.kpi(I, 'WORST TRADE', x.worst ? I.sg(x.worst.pnl, money) : '–', 'dn', x.worst ? E(I.sym(x.worst.sym)) + ' · ' + new Date(x.worst.t1).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '', tradeAct(x.worst), 'Press: it in the Replay') +
        this.kpi(I, 'WINS IN A ROW', x.bw.n || 0, 'up', x.bw.n ? 'the longest run · press: its dates' : 'none yet', x.bw.n ? 'run:' + I.dayKey(x.bw.a) + '|' + I.dayKey(x.bw.z) : '', 'Press: only the days of that run') +
        this.kpi(I, 'LOSSES IN A ROW', x.bl.n || 0, 'dn', x.bl.n ? 'the longest run · press: its dates' : 'none yet', x.bl.n ? 'run:' + I.dayKey(x.bl.a) + '|' + I.dayKey(x.bl.z) : '', 'Press: only the days of that run') +
        this.kpi(I, 'TIME IN A TRADE', list.length ? this.dur(x.avgHold) : '–', '', x.longT ? 'average · longest ' + this.dur(I.meta(x.longT).ms) : '', tradeAct(x.longT), 'Press: the longest trade in the Replay') +
        (x.invN ? this.kpi(I, 'MONEY PUT TO WORK', I.num(x.inv, 0), '', 'return ' + I.sg(s.net / x.inv * 100, 2, '%') + ' · avg ' + I.num(x.inv / x.invN, 0) + ' a trade', '', 'The full value of every position, added up') : '') +
        (x.fees ? this.kpi(I, 'FEES', I.sg(-x.fees, 2), 'dn', 'paid on these trades', '', '') : '') +
        this.kpi(I, f.src === 'live' ? 'CLOSED ANOTHER WAY' : 'CLOSED BY YOU', f.src === 'live' ? list.filter(t => M(t).closer === 'Closed another way').length : '✋ ' + x.hand.length, f.src === 'live' ? '' : I.cls(x.handNet), f.src === 'live' ? 'not at its stop or target' : (x.hand.length ? I.sg(x.handNet, money) + ' on those' : 'none closed by hand'), 'f:hand=' + (f.src === 'live' ? 'Closed another way' : 'You, at market'), 'Press: only those trades') + '</div>',
      curve: () => '<div class="tmiCard"><h3>Running result<small>red = time under an earlier high · press a point: that day · drag across: only those dates</small></h3><div class="tmiBubBox"><canvas id="tmiCurve" class="tmiCv"></canvas><div class="tmiBrush" id="tmiCBrush" hidden></div><div class="tmiTip" id="tmiCTip"></div></div></div>',
      hist: () => '<div class="tmiCard"><h3>How big the wins and losses were<small>' + (list.some(t => t.r != null) ? 'in R' : 'in money') + ' · press a bar: only those trades</small></h3><div class="tmiBubBox"><canvas id="tmiHist" class="tmiCv"></canvas><div class="tmiTip" id="tmiHTip"></div></div></div>',
      journey: () => '<div class="tmiCard tmiJourney"><h3>The journey<small>the running result as a road: a block for each <span id="tmiJUnit">trade</span> · press a block, then ▶ to open it in the Replay · Ctrl + wheel or pinch to zoom, drag to move</small></h3>' +
        '<div class="tmiJBar"><span class="tmiSegs"><button type="button" class="tmiChip' + (D.jv === '2d' ? ' on' : '') + '" data-i="jv:2d">2D</button><button type="button" class="tmiChip' + (D.jv === '3d' ? ' on' : '') + '" data-i="jv:3d">3D</button></span>' +
        '<span class="tmiSegs"><button type="button" class="tmiChip' + (D.jm === 'auto' ? ' on' : '') + '" data-i="jm:auto" title="Each trade up to 240 trades, each day above that">Auto</button><button type="button" class="tmiChip' + (D.jm === 'trade' ? ' on' : '') + '" data-i="jm:trade">Each trade</button><button type="button" class="tmiChip' + (D.jm === 'day' ? ' on' : '') + '" data-i="jm:day">Each day</button></span>' +
        '<span class="tmiSegs tmiZoom" id="tmiJZoom"><button type="button" class="tmiChip" data-i="jz:out" aria-label="Zoom out" title="Zoom out">−</button><button type="button" class="tmiChip" data-i="jz:in" aria-label="Zoom in" title="Zoom in">+</button><button type="button" class="tmiChip" data-i="jz:fit" title="The whole journey">Fit</button></span>' +
        '<button type="button" class="tmiPlay" data-i="jplay:1" id="tmiJPlay" aria-label="Walk the journey from the start">▶</button><input type="range" id="tmiJSeek" min="0" max="1" value="1" aria-label="Where the king stands"><span id="tmiJNow" class="tmiJNow"></span></div>' +
        '<div class="tmiJIn" id="tmiJIn" hidden></div><div class="tmiJBox" id="tmiJBox"><canvas id="tmiJ2" class="tmiCv"></canvas><div class="tmiTip" id="tmiJTip"></div><div class="tmiJPick" id="tmiJPick" hidden></div></div></div>',
      bub: () => '<div class="tmiCard"><h3>The signals<small>across: how often it won · up: what a trade made · size: how many trades · press a bubble</small>' + D.lookBtns('bub') + '</h3><div class="tmiBubBox"><canvas id="tmiBub" class="tmiCv"></canvas><div class="tmiTip" id="tmiBTip"></div></div></div>',
      sigbars: () => I.bars('What opened the trades', sigs(), { sel: f.sig, act: act('sig'), note: 'the signal each bot recorded' }),
      tags: () => this.tagsHtml(I, I.rows('tag'), money),
      cal: () => '<div class="tmiCard tmiCalCard"><h3>Day by day<small>a square a day, Monday at the top · green = a day in profit · press a day</small></h3>' + this.calendar(I, I.rows(['day'])) + '</div>',
      clock: () => '<div class="tmiCard"><h3>Time of day<small>a slice for each hour on your clock, when the trade opened · out = it made money, longer = more · press an hour, or drag round the dial for a stretch of hours</small></h3><div class="tmiBubBox"><canvas id="tmiClock" class="tmiCv"></canvas><div class="tmiTip" id="tmiKTip"></div></div>' +
        '<div class="tmiClockFoot"><span class="tmiSegs" role="group" aria-label="Time of day"><button type="button" class="tmiChip' + (f.hrs ? '' : ' on') + '" data-i="hrsx:1">Any</button>' + this.TOD.map(([v, l, t]) => chip('hrs', v, l, t)).join('') + '</span></div></div>',
      bot: () => I.bars('By bot', top('bot', t => t.bot, 9), { sel: f.bot, label: g => names.get(g.k) || g.k, act: act('bot') }),
      sym: () => I.bars('By instrument', top('sym', t => t.sym, 9), { sel: f.sym, label: g => I.sym(g.k), act: act('sym') }),
      mkt: () => I.bars('By market', top('mkt', t => M(t).mkt, 6), { sel: f.mkt, act: act('mkt') }),
      tf: () => I.bars('By timeframe', top('tf', t => t.tf, 6), { sel: f.tf, act: act('tf') }),
      side: () => I.bars('By side', fixed('dir', t => String(t.dir), ['1', '-1']), { sel: f.dir, label: g => g.k === '1' ? 'Buys' : 'Sells', act: act('dir') }),
      trend: () => I.bars('With or against the trend', top('trend', t => M(t).trend, 4), { sel: f.trend, act: act('trend') }),
      vs: () => live && I.versus ? I.versus() : '',
      res: () => I.bars('Won or lost', fixed('res', t => M(t).res, ['Won', 'Lost']), { sel: f.res, act: act('res') }),
      closer: () => I.bars('Who closed it', top('hand', t => M(t).closer, 3), { sel: f.hand, act: act('hand') }),
      holdb: () => I.bars('How long it ran', fixed('hold', t => M(t).hold, D.HOLD), { sel: f.hold, act: act('hold') }),
      reason: () => I.bars('By how it ended', top('reason', t => I.reasonOf(t), 7), { sel: f.reason, act: act('reason') }),
      dowb: () => I.bars('By weekday', fixed('dow', t => String(Clock.d(t.t0).getDay()), ['1', '2', '3', '4', '5', '6', '0']), { sel: f.dow, label: g => I.DOW[+g.k], act: act('dow') }),
      hourb: () => I.bars('By hour of entry', fixed('hour', t => String(Clock.d(t.t0).getHours()), [...Array(24).keys()].map(String)), { sel: f.hour, dense: true, label: g => String(g.k).padStart(2, '0') + ':00', act: act('hour') }),
      wh: () => '<div class="tmiCard"><h3>When it pays: weekday by hour<small>a bar for each hour · up = net gain, down = net loss · press a bar</small></h3>' + this.weekHours(I, I.rows(['dow', 'hour'])) + '</div>',
      scat: () => '<div class="tmiCard"><h3>How long it ran, and what it made<small>a dot a trade · across: time in the trade · up: ' + (list.some(t => t.r != null) ? 'R' : 'money') + ' · press a dot: it in the Replay</small>' + D.lookBtns('scat') + '</h3><div class="tmiBubBox"><canvas id="tmiScat" class="tmiCv"></canvas><div class="tmiTip" id="tmiSTip"></div></div></div>',
      trades: () => '<div class="tmiCard"><h3>The trades<small>newest first · press one: it in the Replay</small></h3><div class="tmiTrades tmiTrades2">' + (list.length ? list.slice().sort((a, b) => b.t1 - a.t1).slice(0, TL('trades') ? 300 : 80).map(t => { const m = M(t);
          return '<button type="button" class="tmiTr" data-i="trade:' + E(t.id) + '"><b>' + E(I.sym(t.sym)) + (typeof Venue !== 'undefined' ? Venue.tag(t.sym) : '') + '</b><i class="' + (t.dir > 0 ? 'up' : 'dn') + '">' + (t.dir > 0 ? '▲' : '▼') + '</i><span>' + E(names.get(t.bot) || t.bot) + '</span><em class="' + I.cls(t.pnl) + '">' + I.sg(t.pnl, money) + (t.r != null ? '<u>' + I.sg(t.r, 2, 'R') + '</u>' : '') + '</em><small>' + new Date(t.t1).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) + '</small><q>' + (typeof TradeTags !== 'undefined' && TradeTags.icons(t) ? '<s class="tmiTgI">' + TradeTags.icons(t) + '</s> ' : '') + E(m.sig) + ' · ' + E(t.tf || '') + ' · ' + this.dur(m.ms) + ' · ' + E(I.reasonOf(t)) + '</q></button>'; }).join('') : '<div class="tmiEmpty small">No trade matches these filters.</div>') + '</div></div>' };
    const ids = this.order().filter(id => !S.hide[id] && !(id === 'vs' && !live)), shown = [];
    h += '<div class="tmiBoard" id="tmiBoard">' + ids.map(id => { const fold = !!S.fold[id]; let inner = ''; if (!fold){ try { inner = B[id](); } catch(e){ console.warn('deep dive section', id, e); inner = '<div class="tmiCard"><h3>' + E(this.SEC[id][0]) + '</h3><div class="tmiEmpty small">This section could not be drawn.</div></div>'; } if (!inner) return ''; shown.push(id); } return this.secHtml(id, inner, W); }).join('') + '</div>' +
      (ids.length ? '' : '<div class="tmiEmpty">Every section is hidden. ▦ Sections brings them back.</div>');
    const fe = document.activeElement, fk = fe && body.contains(fe) ? ['data-rv', 'data-iq', 'data-vn'].find(a => fe.hasAttribute(a)) : null, fsel = fk ? '[' + fk + '="' + fe.getAttribute(fk) + '"]' : null, fpos = fsel && fe.selectionStart != null ? fe.selectionStart : null;
    body.innerHTML = h;
    if (fsel || this._q){ const q = body.querySelector(fsel || '[data-iq]'); if (q){ q.focus(); const n = fpos != null ? fpos : q.value.length; try { q.setSelectionRange(n, n); } catch(e){} } }
    this.list = list; const has = id => shown.includes(id);
    if (has('curve')) this.curve2(I, list); if (has('hist')) this.hist2(I, I.rows('size'));
    this.wire(I, body); if (has('journey')) this.journey(); if (has('bub')){ const g = [...grp('sig', t => M(t).sig).values()]; this.bubbles(I, g); } if (has('scat')) this.scatter(I, list); if (has('clock')) this.clock(I, I.rows(['hour', 'hrs']));
    const y = body.querySelector('.tmiYear'); if (y) y.scrollLeft = y.scrollWidth;
    this._w = body.clientWidth; this.watchPack(); if (this.wEl && !this.wEl.hidden) this.whenPaint(); },
  /* the pictures again at the new width, in the cards already on the page */
  repaintPics(){ const I = this.I; if (!I) return; const $ = id => document.getElementById(id), list = this.list || I.rows();
    try { if ($('tmiCurve')) this.curve2(I, list); if ($('tmiHist')) this.hist2(I, I.rows('size')); if ($('tmiJ2') && !$('tmiJ2').hidden) this.draw2(); if ($('tmiBub')) this.bubbles(I, [...I.group(I.rows('sig'), t => I.meta(t).sig).values()]); if ($('tmiScat')) this.scatter(I, list); if ($('tmiClock')) this.clock(I, I.rows(['hour', 'hrs'])); } catch(e){ console.warn('deep dive pictures', e); } this.pack(); },

  /* ---------- your tags: what each one's trades did ---------- */
  tagsHtml(I, list, money){ if (typeof TradeTags === 'undefined') return ''; const TG = TradeTags, f = I.f, E = I.esc.bind(I), by = new Map(); let tagged = 0;
    for (const t of list){ const ids = TG.of(t); if (ids.length) tagged++; for (const id of ids){ let g = by.get(id); if (!g) by.set(id, g = { k: id, n: 0, w: 0, net: 0 }); g.n++; if (t.pnl > 0) g.w++; g.net += t.pnl; } }
    const head = '<h3>Your tags<small>tag a trade in its notes (Trade tab, Ended list, Replay) · press a tag: only its trades</small></h3>';
    if (!by.size) return '<div class="tmiCard tmiTagCard">' + head + '<div class="tmiTagEmpty"><b>🏷</b><p>No tags on these trades yet. Open a trade’s notes and tap what fits: why you took it, the trend, which timeframes agreed, your mood, how sure you were, how you executed it. Then come back: every tag shows here with how its trades did.</p></div></div>';
    const all = [...by.values()], avg = g => g.net / g.n, two = all.filter(g => g.n >= 2), best = two.slice().sort((a, b) => avg(b) - avg(a))[0], worst = two.slice().sort((a, b) => avg(a) - avg(b))[0];
    const pick = (a, b) => { const x = by.get(a), y = by.get(b); return x && y ? [x, y] : null; }, vs = [pick('why:feel', 'why:plan'), pick('trend:with', 'trend:against'), pick('plan:kept', 'plan:broke'), pick('align:all', 'align:mixed')].filter(Boolean)[0];
    const chip = (g, lab) => { const T = TG.info(g.k); return '<button type="button" class="tmiTagHi' + (f.tag === g.k ? ' on' : '') + '" data-i="f:tag=' + E(g.k) + '" style="--c:' + T.col + '"><small>' + lab + '</small><b><i>' + T.icon + '</i>' + E(T.text) + '</b><span><em class="' + I.cls(g.net) + '">' + I.sg(avg(g), money || 2) + '</em> a trade · ' + g.n + ' trades · ' + Math.round(100 * g.w / g.n) + '% won</span></button>'; };
    let h = '<div class="tmiCard tmiTagCard">' + head + '<div class="tmiTagTop"><div class="tmiTagCount"><b>' + tagged + '</b><span>of ' + list.length + ' trades tagged</span><i style="width:' + (list.length ? Math.round(100 * tagged / list.length) : 0) + '%"></i></div>' + (best ? chip(best, 'BEST TAG') : '') + (worst && worst !== best ? chip(worst, 'WORST TAG') : '') +
      (vs ? '<div class="tmiTagVs">' + vs.map(g => { const T = TG.info(g.k); return '<button type="button" data-i="f:tag=' + E(g.k) + '" class="' + (f.tag === g.k ? 'on' : '') + '"><i>' + T.icon + '</i><span>' + E(T.text) + '</span><em class="' + I.cls(g.net) + '">' + I.sg(avg(g), money || 2) + '</em><small>' + g.n + ' · ' + Math.round(100 * g.w / g.n) + '% won</small></button>'; }).join('<b>vs</b>') + '</div>' : '') + '</div><div class="tmiTagGrid">';
    const order = ['why', 'trend', 'align', 'tf', 'mood', 'conf', 'plan', 'exec', 'mkt', 'mine'];
    for (const gk of order){ const rows = all.filter(g => g.k.split(':')[0] === gk).sort((a, b) => b.n - a.n); if (!rows.length) continue;
      h += I.bars(E(TG.GNAME[gk] || gk), rows, { sel: f.tag, act: g => 'f:tag=' + g.k, label: g => { const T = TG.info(g.k); return T.icon + ' ' + T.text; }, note: rows.reduce((a, g) => a + g.n, 0) + ' tags' }); }
    return h + '</div></div>'; },

  /* ---------- the search: everything a trade carries, as words ---------- */
  hay0: new WeakMap(),
  hay(t){ const I = this.I || Info; let h = this.hay0.get(t);
    if (!h){ const m = I.meta(t), d = Clock.d(t.t1), d0 = Clock.d(t.t0), w = [];
      w.push(t.sym, I.sym(t.sym), t.bot, t.botName, m.sig, m.mkt, t.tf, m.trend, I.reasonOf(t), t.reason, m.closer, m.hold, m.res, t.pnl > 0 ? 'win winner profit' : 'loss loser', t.dir > 0 ? 'buy long' : 'sell short', t.src === 'live' ? 'live real' : 'paper', typeof Venue !== 'undefined' ? Venue.name(t.sym) + ' ' + Venue.of(t.sym) : '', m.hand ? 'by hand manual' : '');
      w.push(d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), I.dayKey(t.t1), d0.toLocaleDateString('en-GB', { weekday: 'long' }), String(d0.getHours()).padStart(2, '0') + ':00');
      const o = t.orig || {}; for (const k of ['model', 'trigger', 'comment', 'note', 'strategy']) if (o[k]) w.push(o[k]); if (Array.isArray(t.why)) w.push(...t.why);
      h = w.filter(Boolean).join(' ').toLowerCase(); this.hay0.set(t, h); }
    /* what changes while you work: its tags and its notes */
    let x = ''; try { if (typeof TradeTags !== 'undefined') x += ' ' + TradeTags.words(t); } catch(e){} try { if (typeof TradePlus !== 'undefined') x += ' ' + TradePlus.notes(TradePlus.keyOf(t)).map(n => n.x).join(' '); } catch(e){}
    return h + x.toLowerCase(); },
  hayHas(t, q){ const h = this.hay(t); return String(q).toLowerCase().split(/\s+/).filter(Boolean).every(w => h.includes(w)); },
  /* while you type: the exact filters your words point at, with how many trades each has */
  suggestHtml(I, q, names){ const E = I.esc.bind(I), ws = String(q).toLowerCase().split(/\s+/).filter(Boolean), M = t => I.meta(t), all = I.trades.filter(t => t.src === I.f.src), out = [];
    const dims = [['sym', 'Instrument', t => t.sym, v => I.sym(v)], ['bot', 'Bot', t => t.bot, v => names.get(v) || v], ['sig', 'Signal', t => M(t).sig], ['mkt', 'Market', t => M(t).mkt], ['tf', 'Timeframe', t => t.tf], ['trend', 'Trend', t => M(t).trend], ['reason', 'How it ended', t => I.reasonOf(t)], ['hand', 'Who closed it', t => M(t).closer], ['hold', 'Held for', t => M(t).hold]];
    for (const [k, lab, kf, nm] of dims){ const g = I.group(all, kf); for (const x of g.values()){ const text = String(nm ? nm(x.k) : x.k), hs = (text + ' ' + x.k + ' ' + lab).toLowerCase(); if (ws.every(w => hs.includes(w))) out.push({ k, lab, v: x.k, text, n: x.n, net: x.net }); } }
    if (typeof TradeTags !== 'undefined'){ const by = new Map(); for (const t of all) for (const id of TradeTags.of(t)){ const g = by.get(id) || { n: 0, net: 0 }; g.n++; g.net += t.pnl; by.set(id, g); }
      for (const [id, g] of by){ const T = TradeTags.info(id); if (ws.every(w => (T.text + ' tag ' + id).toLowerCase().includes(w))) out.push({ k: 'tag', lab: 'Tag', v: id, text: T.icon + ' ' + T.text, n: g.n, net: g.net }); } }
    const hits = I.rows().length; out.sort((a, b) => b.n - a.n);
    return '<div class="tmiSuggest"><span><b>' + hits + '</b> ' + (hits === 1 ? 'trade has' : 'trades have') + ' “' + E(q) + '” somewhere' + (out.length ? ' · or use exactly:' : '') + '</span>' +
      out.slice(0, 12).map(o => '<button type="button" class="tmiSug" data-i="qpick:' + E(o.k) + '=' + E(o.v) + '" title="Only ' + E(o.lab.toLowerCase()) + ' = ' + E(o.text) + '"><small>' + E(o.lab) + '</small><b>' + E(o.text) + '</b><em class="' + I.cls(o.net) + '">' + o.n + '</em></button>').join('') + '</div>'; },

  /* ---------- your rules ---------- */
  rulesHtml(I){ const S = this.st(), E = I.esc.bind(I), V = S.views, vn = Object.keys(V);
    return '<div class="tmiCard tmiRules"><h3>Your rules<small>every rule that is on must hold for a trade to be counted · they stay until you remove them</small></h3>' +
      (S.rules.length ? S.rules.map((r, i) => { const F = this.RF[r.k] || this.RF.pnl, ops = this.OPS[F[1]];
        return '<div class="tmiRule' + (r.on === false ? ' off' : '') + '"><button type="button" class="tmiRuleOn' + (r.on === false ? '' : ' on') + '" data-i="rule:on|' + i + '" aria-pressed="' + (r.on !== false) + '" title="' + (r.on === false ? 'Switch this rule on' : 'Switch this rule off (it stays here)') + '">' + (r.on === false ? 'off' : 'on') + '</button>' +
          '<select data-rk="' + i + '" aria-label="What the rule looks at">' + Object.entries(this.RF).map(([k, d]) => '<option value="' + k + '"' + (k === r.k ? ' selected' : '') + '>' + E(d[0]) + '</option>').join('') + '</select>' +
          '<select data-ro="' + i + '" aria-label="How it compares">' + ops.map(([v, l]) => '<option value="' + E(v) + '"' + (v === r.op ? ' selected' : '') + '>' + E(l) + '</option>').join('') + '</select>' +
          '<input type="' + (F[1] === 'n' ? 'number' : 'text') + '" data-rv="' + i + '" value="' + E(r.v == null ? '' : r.v) + '" placeholder="' + (F[1] === 'n' ? 'a number' : 'words') + '" aria-label="The value"' + (F[1] === 'n' ? ' step="any"' : '') + '>' +
          '<button type="button" class="tmiRuleX" data-i="rule:del|' + i + '" aria-label="Remove this rule" title="Remove this rule">✕</button></div>'; }).join('') : '<p class="tmiRuleNone">No rule yet. A rule is a sentence: <b>Result in money</b> <b>more than</b> <b>0</b>, or <b>Instrument</b> <b>contains</b> <b>EUR</b>.</p>') +
      '<div class="tmiRuleFoot"><button type="button" class="tmiChip tmiAdd" data-i="rule:add">+ Add a rule</button>' + (S.rules.length ? '<button type="button" class="tmiChip" data-i="rule:clear">Remove every rule</button>' : '') + '</div>' +
      '<div class="tmiViews"><span>Views</span>' + (vn.length ? vn.map(n => '<span class="tmiView"><button type="button" data-i="view:use|' + E(n) + '" title="Bring back this view: its filters, dates, rules and sections">' + E(n) + '</button><button type="button" class="del" data-i="view:del|' + E(n) + '" aria-label="Forget the view ' + E(n) + '" title="Forget it">✕</button></span>').join('') : '<em>none kept yet</em>') +
      '<input type="text" data-vn="1" maxlength="28" placeholder="Name this view" aria-label="A name for the page as it is now"><button type="button" class="tmiChip" data-i="view:keep" title="Keep the filters, dates, rules and sections as they are now under this name">Keep</button></div></div>'; },

  /* ---------- every section: shown or not, its place, its width, folded or not ---------- */
  arrHtml(I, live){ const S = this.st(), E = I.esc.bind(I), ids = this.order().filter(id => !(id === 'vs' && !live));
    return '<div class="tmiCard tmiArr"><h3>Sections<small>the eye shows or hides one · ▲ ▼ or drag ⠿ to move it · the width · fold to one line · the same handles sit on each section</small></h3><div class="tmiArrList">' +
      ids.map((id, i) => { const on = !S.hide[id], sz = this.szOf(id), fold = !!S.fold[id];
        return '<div class="tmiArrRow' + (on ? '' : ' off') + '" data-arr="' + id + '"><button type="button" class="tmiArrEye" data-i="secs:eye|' + id + '" aria-pressed="' + on + '" title="' + (on ? 'Hide it' : 'Show it') + '" aria-label="' + (on ? 'Hide ' : 'Show ') + E(this.SEC[id][0]) + '">' + (on ? '●' : '○') + '</button><b>' + E(this.SEC[id][0]) + '</b>' +
          '<span class="tmiArrSz" role="group" aria-label="Width">' + this.SZ.map(z => '<button type="button" data-i="secs:size|' + id + '|' + z + '" aria-pressed="' + (z === sz) + '" class="' + (z === sz ? 'on' : '') + '" title="' + this.SZN[z] + '"><i class="tmiSzI s' + z + '"></i></button>').join('') + '</span>' +
          '<button type="button" class="tmiArrB' + (fold ? ' on' : '') + '" data-i="sec:fold|' + id + '" aria-pressed="' + fold + '" title="' + (fold ? 'Open it' : 'Fold it') + '">' + (fold ? '▸' : '▾') + '</button>' +
          '<button type="button" class="tmiArrB" data-i="secs:up|' + id + '"' + (i ? '' : ' disabled') + ' aria-label="Move ' + E(this.SEC[id][0]) + ' up">▲</button><button type="button" class="tmiArrB" data-i="secs:dn|' + id + '"' + (i < ids.length - 1 ? '' : ' disabled') + ' aria-label="Move ' + E(this.SEC[id][0]) + ' down">▼</button></div>'; }).join('') + '</div>' +
      '<div class="tmiRuleFoot"><button type="button" class="tmiChip" data-i="secs:all">Show every section</button><button type="button" class="tmiChip" data-i="secs:open">Open all</button><button type="button" class="tmiChip" data-i="secs:fold">Fold all</button><button type="button" class="tmiChip" data-i="secs:reset">The layout as it came</button></div></div>'; },

  /* everything a press on the page can ask for, beyond the filters */
  act(I, k, v, e){ const S = this.st(), re = () => { I._sig = ''; I.paint(); }, save = () => { this.keep(); re(); };
    if (k === 'sec'){ const [a, id] = v.split('|'); if (!this.SEC[id]) return true;
      if (a === 'size'){ S.size[id] = this.SZ[(this.SZ.indexOf(this.szOf(id)) + 1) % 4]; } else if (a === 'tall'){ if (S.tall[id]) delete S.tall[id]; else S.tall[id] = 1; } else if (a === 'fold'){ if (S.fold[id]) delete S.fold[id]; else S.fold[id] = 1; } else if (a === 'hide'){ S.hide[id] = 1; }
      save(); if (a !== 'hide'){ const b = document.querySelector('[data-sec="' + id + '"] [data-i="sec:' + a + '|' + id + '"]'); if (b) b.focus({ preventScroll: true }); } return true; }
    if (k === 'secs'){ const [a, id, z] = v.split('|'), o = this.order();
      if (a === 'eye'){ if (S.hide[id]) delete S.hide[id]; else S.hide[id] = 1; } else if (a === 'size' && this.SZ.includes(z)) S.size[id] = z;
      else if (a === 'up' || a === 'dn'){ const i = o.indexOf(id), j = i + (a === 'up' ? -1 : 1); if (i < 0 || j < 0 || j >= o.length) return true; o.splice(i, 1); o.splice(j, 0, id); S.order = o; }
      else if (a === 'all') S.hide = {}; else if (a === 'open') S.fold = {}; else if (a === 'fold'){ S.fold = {}; for (const x of o) S.fold[x] = 1; } else if (a === 'reset'){ S.order = []; S.hide = {}; S.fold = {}; S.size = {}; S.tall = {}; }
      save(); const b = document.querySelector('[data-i="secs:' + v + '"]'); if (b) b.focus({ preventScroll: true }); return true; }
    if (k === 'arr'){ D.arr = !D.arr; re(); return true; }
    if (k === 'rules'){ D.rulesOpen = !D.rulesOpen; re(); return true; }
    if (k === 'rule'){ const [a, i] = v.split('|');
      if (a === 'add'){ S.rules.push({ k: 'pnl', op: '>', v: '', on: true }); D.rulesOpen = true; this.keep(); re(); const el = document.querySelector('[data-rv="' + (S.rules.length - 1) + '"]'); if (el) el.focus(); return true; }
      if (a === 'on' && S.rules[+i]) S.rules[+i].on = S.rules[+i].on === false; else if (a === 'del') S.rules.splice(+i, 1); else if (a === 'clear') S.rules = []; save(); return true; }
    if (k === 'view'){ const [a, n] = [v.slice(0, v.indexOf('|') < 0 ? v.length : v.indexOf('|')), v.indexOf('|') < 0 ? '' : v.slice(v.indexOf('|') + 1)];
      if (a === 'keep'){ const inp = document.querySelector('[data-vn]'), nm = String(inp && inp.value || '').trim().slice(0, 28); if (!nm){ if (inp) inp.focus(); return true; } S.views[nm] = { f: Object.assign({}, I.f), rules: JSON.parse(JSON.stringify(S.rules)), order: this.order(), hide: Object.assign({}, S.hide), fold: Object.assign({}, S.fold), size: Object.assign({}, S.size), tall: Object.assign({}, S.tall) }; save(); return true; }
      if (a === 'use' && S.views[n]){ const w = S.views[n]; Object.assign(I.f, w.f || {}); for (const x of D.K) if (I.f[x] == null) I.f[x] = ''; S.rules = JSON.parse(JSON.stringify(w.rules || [])); S.order = (w.order || []).slice(); S.hide = Object.assign({}, w.hide); S.fold = Object.assign({}, w.fold); S.size = Object.assign({}, w.size); S.tall = Object.assign({}, w.tall); save(); return true; }
      if (a === 'del'){ delete S.views[n]; save(); return true; } return true; }
    if (k === 'day2'){ const key = I.dayKey(Date.now() - (v === 'yest' ? 86400000 : 0)); if (I.f.from === key && I.f.to === key){ I.f.from = ''; I.f.to = ''; I.f.period = 'all'; } else { I.f.from = key; I.f.to = key; I.f.period = 'custom'; I.f.day = ''; } re(); return true; }
    if (k === 'qpick'){ const j = v.indexOf('='), key = v.slice(0, j); if (this.K.includes(key)){ I.f[key] = v.slice(j + 1); I.f.q = ''; } re(); return true; }
    if (k === 'hrsx'){ I.f.hrs = ''; I.f.hour = ''; re(); return true; }
    if (k === 'day2x'){ I.f.from = v; I.f.to = v; I.f.period = 'custom'; I.f.day = ''; this._pickOn = false; re(); return true; }
    if (k === 'when'){ this.whenToggle(e && e.target.closest('[data-i]')); return true; }
    if (k === 'jz'){ this.zoomJ(v); return true; }
    if (k === 'jrp'){ this.toReplay(v); return true; }
    if (k === 'jin'){ this.jt = v; this._pickOn = false; this.journey(); return true; }
    if (k === 'jout'){ this.jt = null; this.journey(); return true; }
    if (k === 'jpx'){ this._pickOn = false; this.pick(); return true; }
    if (k === 'trade'){ this.toReplay(v); return true; }
    return false; },

  /* every day with its result: weeks across, Monday to Sunday down */
  calendar(I, list){ const by = I.group(list, t => I.dayKey(t.t1)); if (!by.size) return '<div class="tmiEmpty small">No trades in this range.</div>'; let first = Math.min(...list.map(t => t.t1)); const now = Clock.d(Date.now()); now.setHours(12, 0, 0, 0);
    first = Math.max(first, now.getTime() - 370 * 86400000); const start = Clock.d(first); start.setHours(12, 0, 0, 0); start.setDate(start.getDate() - ((start.getDay() + 6) % 7)); let max = 1e-9; for (const g of by.values()) max = Math.max(max, Math.abs(g.net));
    const weeks = Math.ceil((now - start) / (7 * 86400000)) + 1, f = I.f; let cols = '', months = '', lastM = -1;
    for (let w = 0; w < weeks; w++){ let col = ''; const d0 = Clock.f(start); d0.setDate(start.getDate() + w * 7); if (d0.getMonth() !== lastM){ lastM = d0.getMonth(); months += '<span style="grid-column:' + (w + 1) + '">' + d0.toLocaleDateString('en-GB', { month: 'short' }) + '</span>'; }
      for (let d = 0; d < 7; d++){ const day = Clock.f(d0); day.setDate(d0.getDate() + d); const k = I.dayKey(day), g = by.get(k), fut = day > now, a = g ? 0.22 + 0.78 * Math.min(1, Math.abs(g.net) / max) : 0;
        col += '<button type="button" class="tmiDay' + (fut ? ' fut' : '') + (f.day === k ? ' on' : '') + '"' + (g ? ' data-i="f:day=' + k + '" style="background:rgba(' + (g.net >= 0 ? '61,220,151' : '255,107,122') + ',' + a.toFixed(2) + ')"' : ' tabindex="-1"') + ' title="' + day.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) + (g ? ' · ' + I.sg(g.net, f.src === 'live' ? 2 : 0) + ' · ' + g.n + ' trades · ' + Math.round(100 * g.w / g.n) + '% won' : ' · no trades') + '"></button>'; }
      cols += '<div class="tmiWk">' + col + '</div>'; }
    return '<div class="tmiYear"><div class="tmiMonths" style="grid-template-columns:repeat(' + weeks + ',14px)">' + months + '</div><div class="tmiWeeks">' + cols + '</div></div>'; },
  /* weekday by hour: a row of 24 plain bars for each day */
  weekHours(I, list){ const order = [1, 2, 3, 4, 5, 6, 0], v = order.map(() => new Array(24).fill(0)), n = order.map(() => new Array(24).fill(0)); for (const t of list){ const d = Clock.d(t.t0), r = order.indexOf(d.getDay()); v[r][d.getHours()] += t.pnl; n[r][d.getHours()]++; }
    let max = 1e-9; for (const r of v) for (const x of r) max = Math.max(max, Math.abs(x)); const f = I.f;
    return '<div class="tmiWH"><div class="tmiWHh"><span></span>' + [...Array(24).keys()].map(hh => '<i>' + (hh % 3 ? '' : String(hh).padStart(2, '0')) + '</i>').join('') + '</div>' + order.map((dw, r) => '<div class="tmiWHr"><span>' + I.DOW[dw] + '</span>' + v[r].map((x, hh) => { const p = Math.abs(x) / max * 50, on = f.dow === String(dw) && f.hour === String(hh);
      return '<button type="button" class="tmiWHb' + (on ? ' on' : '') + (n[r][hh] ? '' : ' none') + '"' + (n[r][hh] ? ' data-i="wh:' + dw + '|' + hh + '"' : ' tabindex="-1"') + ' title="' + I.DOW[dw] + ' ' + String(hh).padStart(2, '0') + ':00 · ' + n[r][hh] + ' trades · net ' + I.sg(x, f.src === 'live' ? 2 : 0) + '"><u class="' + (x >= 0 ? 'up' : 'dn') + '" style="height:' + Math.max(n[r][hh] ? 3 : 0, p).toFixed(1) + '%"></u></button>'; }).join('') + '</div>').join('') + '</div>'; },

  /* ---------- the journey ---------- */
  series(I){ const s = (this.list || []).slice().sort((a, b) => a.t1 - b.t1); const byDay = this.jm === 'day' || (this.jm === 'auto' && s.length > 240); const pts = []; let cum = 0;
    if (byDay){ const m = new Map(); for (const t of s){ const k = I.dayKey(t.t1); let g = m.get(k); if (!g) m.set(k, g = { k, t: t.t1, list: [] }); g.list.push(t); }
      for (const g of m.values()){ const o = cum; let lo = cum, hi = cum; for (const t of g.list){ cum += t.pnl; lo = Math.min(lo, cum); hi = Math.max(hi, cum); } pts.push({ o, c: cum, h: hi, l: lo, t: g.t, day: g.k, n: g.list.length, net: cum - o }); } }
    else for (const t of s){ const o = cum; cum += t.pnl; pts.push({ o, c: cum, h: Math.max(o, cum), l: Math.min(o, cum), t: t.t1, trade: t, net: t.pnl }); }
    return { pts, byDay }; },
  journey(){ const I = this.I; if (!I) return; const box = document.getElementById('tmiJBox'); if (!box) return; const { pts, byDay } = this.series(I), n = pts.length, u = document.getElementById('tmiJUnit'); if (u) u.textContent = byDay ? 'day' : 'trade';
    document.querySelectorAll('[data-i^="jv:"]').forEach(b => b.classList.toggle('on', b.dataset.i === 'jv:' + this.jv)); document.querySelectorAll('[data-i^="jm:"]').forEach(b => b.classList.toggle('on', b.dataset.i === 'jm:' + this.jm));
    /* one trade left (or the one you chose with "Inside this trade"): its own candles from the entry to the exit */
    if (this.jt && !this.tradeOf(this.jt)) this.jt = null; const inT = this.jt ? this.tradeOf(this.jt) : (!byDay && n === 1 ? pts[0].trade : null); if (inT) return this.insideJ(inT); this.inbar(null); this._jtok = (this._jtok || 0) + 1;
    /* other trades than last time (a filter, a date, a rule): the old journey, its zoom, the block you pressed and the king's place go */
    const key = n + '|' + (n ? pts[0].t + '|' + pts[n - 1].t + '|' + pts[n - 1].c : '') + '|' + byDay; if (this._jk !== key){ this._jk = key; this.jz = null; this._pickOn = false; this.jcur = n - 1; }
    const seek = document.getElementById('tmiJSeek'), cv = document.getElementById('tmiJ2'); if (seek){ seek.max = String(Math.max(0, n - 1)); seek.disabled = n < 2; if (this.jcur == null || this.jcur < 0 || this.jcur > n - 1) this.jcur = n - 1; seek.value = String(Math.max(0, this.jcur)); }
    if (!n){ this.J = this.P = this.T = null; this.geo = null; cv.hidden = false; const fr = box.querySelector('#tmiJ3'); if (fr) fr.hidden = true; const { c, w } = I.fit(cv, 120); c.clearRect(0, 0, w, 120); c.fillStyle = I.C.dim; c.font = '12px Inter, sans-serif'; c.fillText('No trade matches these filters.', 14, 28); this.now(); this.pick(); return; }
    let lo = Infinity, hi = -Infinity, pk = 0, tr = 0; pts.forEach((p, i) => { lo = Math.min(lo, p.l, p.o); hi = Math.max(hi, p.h, p.o); if (p.c > pts[pk].c) pk = i; if (p.c < pts[tr].c) tr = i; });
    const span = (hi - lo) || 1, OFF = span * 3 - lo; this.J = { pts, byDay, OFF, pk, tr, lo, hi };
    const P = { o: pts.map(p => p.o + OFF), h: pts.map(p => p.h + OFF), l: pts.map(p => p.l + OFF), c: pts.map(p => p.c + OFF), t: pts.map(p => Math.round(p.t / 1000)), v: pts.map(() => 0) };
    const T = { entry: OFF, exit: P.c[n - 1], dir: 1, tp: pts[pk].c > 0 ? P.c[pk] : null, sl: pts[tr].c < 0 ? P.c[tr] : null, id: 'journey' };
    this.now();
    if (this.jv === '3d'){ cv.hidden = true; let fr = box.querySelector('#tmiJ3'); if (!fr){ fr = document.createElement('iframe'); fr.id = 'tmiJ3'; fr.title = 'The journey as a 3D scene'; fr.src = 'fantasy/scene.html?embed=1'; box.appendChild(fr); fr.addEventListener('load', () => { this._j3 = true; this._j3k = ''; this.send3(); }); this._j3 = false; } fr.hidden = false; if (this.tall('journey')) fr.style.height = '640px'; else fr.style.height = ''; this.P = P; this.T = T; this.send3(); this.pick(); return; }
    const fr = box.querySelector('#tmiJ3'); if (fr) fr.hidden = true; cv.hidden = false; this.P = P; this.T = T; this.draw2(); this.zlab(); this.pick(); },
  send3(){ const fr = document.getElementById('tmiJ3'), J = this.J; if (!fr || !this._j3 || !J || !fr.contentWindow) return;
    if (J.inside){ const T = this.T, t = J.t, B = J.pts, key = 'in|' + t.id; try { if (this._j3k !== key){ this._j3k = key; fr.contentWindow.postMessage({ fan: 'data', d: { id: key, sym: this.I.sym(t.sym), tf: t.tf || '', dir: T.dir, entry: T.entry, exit: T.exit, sl: T.sl, tp: T.tp, iE: J.iE, iX: J.iX, bars: B.map(b => [wallSec(b.t, t.sym, tfSeconds(t.tf)), b.o, b.h, b.l, b.c]), cur: this.jcur } }, location.origin); } fr.contentWindow.postMessage({ fan: 'cur', cur: this.jcur }, location.origin); } catch(e){} return; } const P = this.P, T = this.T, n = J.pts.length, pad = Math.max(0, 3 - n), n1 = n + pad, key = JSON.stringify([n, P.c[n - 1], J.byDay, this.I._sig]);
    try { if (this._j3k !== key){ this._j3k = key; fr.contentWindow.postMessage({ fan: 'data', d: { id: key, sym: this.I.f.src === 'live' ? 'Your real trades' : 'Your paper trades', tf: J.byDay ? 'day by day' : 'trade by trade', dir: 1, entry: T.entry, exit: T.exit, sl: T.sl, tp: T.tp, iE: 0, iX: n1 - 1, bars: [...Array(pad)].map((_, k) => [wallSec(P.t[0] - 60 * (pad - k)), J.OFF, J.OFF, J.OFF, J.OFF]).concat(J.pts.map((p, i) => [wallSec(P.t[i]), P.o[i], P.h[i], P.l[i], P.c[i]])), cur: this.jcur + pad, zero: J.OFF,
        labels: { tp: 'HIGHEST POINT', sl: 'DEEPEST DIP', entry: 'START', step: J.byDay ? 'DAY' : 'TRADE', won: 'AT THE HIGHEST POINT', lost: 'IN THE DEEPEST DIP', left: 'WHERE IT STANDS', unit: J.byDay ? 'days' : 'trades' } } }, location.origin); }
      fr.contentWindow.postMessage({ fan: 'cur', cur: this.jcur + pad }, location.origin); } catch(e){} },
  /* ---------- the running result, to press and to drag across ---------- */
  curve2(I, list){ const cv = document.getElementById('tmiCurve'); if (!cv) return; const H = this.tall('curve') ? 380 : 230, { c, w } = I.fit(cv, H), C = I.C; c.clearRect(0, 0, w, H);
    const s = list.slice().sort((a, b) => a.t1 - b.t1); if (!s.length){ c.fillStyle = C.dim; c.font = '12px Inter, sans-serif'; c.fillText('No trade matches these filters.', 12, 22); this.cg = null; return; }
    let cum = 0; const pts = [{ t: null, v: 0 }].concat(s.map(t => ({ t, v: cum += t.pnl }))), vs = pts.map(p => p.v), lo = Math.min(0, ...vs), hi = Math.max(0, ...vs), sp = hi - lo || 1, R = w - 70, X = i => 8 + i / (pts.length - 1) * (R - 8), Y = v => 10 + (hi - v) / sp * (H - 30), money = I.f.src === 'live' ? 2 : 0;
    c.font = '10px JetBrains Mono, monospace'; c.textBaseline = 'middle'; for (const v of [hi, 0, lo]){ const y = Math.round(Y(v)) + 0.5; c.strokeStyle = v ? C.grid : '#2A3B5C'; c.beginPath(); c.moveTo(0, y); c.lineTo(w - 58, y); c.stroke(); c.fillStyle = C.dim; c.fillText(I.sg(v, 0), w - 54, y); }
    let peak = -Infinity; c.beginPath(); for (let i = 0; i < pts.length; i++){ peak = Math.max(peak, pts[i].v); c.lineTo(X(i), Y(peak)); } for (let i = pts.length - 1; i >= 0; i--) c.lineTo(X(i), Y(pts[i].v)); c.closePath(); c.fillStyle = 'rgba(255,107,122,.16)'; c.fill();
    const last = vs[vs.length - 1], col = last >= 0 ? C.up : C.dn, g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, last >= 0 ? 'rgba(61,220,151,.22)' : 'rgba(255,107,122,.02)'); g.addColorStop(1, last >= 0 ? 'rgba(61,220,151,.02)' : 'rgba(255,107,122,.22)');
    c.beginPath(); c.moveTo(X(0), Y(0)); for (let i = 0; i < pts.length; i++) c.lineTo(X(i), Y(pts[i].v)); c.lineTo(X(pts.length - 1), Y(0)); c.closePath(); c.fillStyle = g; c.fill();
    c.beginPath(); for (let i = 0; i < pts.length; i++) i ? c.lineTo(X(i), Y(pts[i].v)) : c.moveTo(X(i), Y(pts[i].v)); c.strokeStyle = col; c.lineWidth = 2; c.lineJoin = 'round'; c.stroke(); c.fillStyle = col; c.beginPath(); c.arc(X(pts.length - 1), Y(last), 4, 0, 6.3); c.fill();
    c.fillStyle = C.dim; c.font = '10px Inter, sans-serif'; c.textBaseline = 'alphabetic'; const dl = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); c.textAlign = 'left'; c.fillText(dl(s[0].t0 || s[0].t1), 8, H - 4); c.textAlign = 'right'; c.fillText(dl(pts[pts.length - 1].t.t1), w - 62, H - 4); c.textAlign = 'left';
    this.cg = { pts, X, Y, R, H }; const tip = document.getElementById('tmiCTip'), br = document.getElementById('tmiCBrush');
    const near = x => { const g2 = this.cg; if (!g2) return -1; if (x < 0 || x > g2.R + 10) return -1; return Math.max(0, Math.min(g2.pts.length - 1, Math.round((x - 8) / (g2.R - 8) * (g2.pts.length - 1)))); };
    const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }; let drag = null;
    cv.onpointerdown = e => { if (e.button !== 0) return; const [x] = pos(e); drag = { x0: x, x1: x }; try { cv.setPointerCapture(e.pointerId); } catch(_){} };
    cv.onpointermove = e => { const [x, y] = pos(e), i = near(x), g2 = this.cg; cv.style.cursor = i >= 0 ? 'crosshair' : '';
      if (drag){ drag.x1 = x; const a = Math.min(drag.x0, x), b = Math.max(drag.x0, x); if (b - a > 5){ br.hidden = false; br.style.left = Math.max(8, a) + 'px'; br.style.width = Math.max(2, Math.min(g2.R, b) - Math.max(8, a)) + 'px'; } }
      if (i < 0){ I.tip(tip, ''); return; } const p = g2.pts[i], t = p.t; if (!t){ I.tip(tip, '<b>The start</b><span>before the first of these trades · 0</span>', x, y); return; }
      I.tip(tip, '<b>' + new Date(t.t1).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + '</b><span>' + I.esc(I.sym(t.sym)) + ' ' + (t.dir > 0 ? '▲' : '▼') + ' · <b class="' + I.cls(t.pnl) + '">' + I.sg(t.pnl, money) + '</b></span><span>running <b class="' + I.cls(p.v) + '">' + I.sg(p.v, money) + '</b></span><span>' + (drag && Math.abs(drag.x1 - drag.x0) > 5 ? 'let go: only these dates' : 'press: only this day · drag: a stretch of days') + '</span>', x, y); };
    cv.onpointerup = e => { const d = drag; drag = null; br.hidden = true; if (!d) return; const g2 = this.cg; if (!g2) return;
      if (Math.abs(d.x1 - d.x0) <= 5){ const i = near(d.x0); if (i < 1) return; const k = I.dayKey(g2.pts[i].t.t1); I.f.from = k; I.f.to = k; I.f.period = 'custom'; I.f.day = ''; }
      else { const i = near(Math.min(d.x0, d.x1)), j = near(Math.max(d.x0, d.x1)); if (i < 0 || j < 1) return; I.f.from = I.dayKey(g2.pts[Math.max(1, i)].t.t1); I.f.to = I.dayKey(g2.pts[j].t.t1); I.f.period = 'custom'; I.f.day = ''; }
      I.tip(tip, ''); I._sig = ''; I.paint(); };
    cv.onpointerleave = () => { if (!drag) I.tip(tip, ''); }; },

  /* ---------- how big the wins and losses were, a bar to press ---------- */
  hist2(I, list){ const cv = document.getElementById('tmiHist'); if (!cv) return; const H = this.tall('hist') ? 380 : 230, { c, w } = I.fit(cv, H), C = I.C, sel = I.f.size || '', money = I.f.src === 'live' ? 2 : 0; c.clearRect(0, 0, w, H); this.hg = null;
    const rs = list.filter(t => t.r != null), useR = rs.length > 0 && rs.length * 2 >= list.length; if (!list.length){ c.fillStyle = C.dim; c.font = '12px Inter, sans-serif'; c.fillText('No trade matches these filters.', 12, 22); return; }
    const B = 16; let cap = 4, U = 'R', val = t => t.r; if (!useR){ const ps = list.map(t => t.pnl).sort((a, b) => a - b); cap = Math.max(1e-9, Math.abs(ps[Math.floor(ps.length * 0.03)]), Math.abs(ps[Math.floor(ps.length * 0.97)])); U = '$'; val = t => t.pnl; }
    const step = 2 * cap / B, edge = i => -cap + i * step, rnd = v => useR ? Math.round(v * 100) / 100 : +v.toPrecision(6), bins = [...Array(B)].map((_, i) => ({ i, n: 0, net: 0, key: U + '|' + (i === 0 ? '' : rnd(edge(i))) + '|' + (i === B - 1 ? '' : rnd(edge(i + 1))) }));
    for (const t of useR ? rs : list){ const v = val(t); const i = Math.max(0, Math.min(B - 1, Math.floor((v + cap) / (2 * cap) * B))); bins[i].n++; bins[i].net += t.pnl; }
    const max = Math.max(1, ...bins.map(b => b.n)), bw = (w - 16) / B, has = bins.some(b => b.key === sel);
    for (const b of bins){ const hh = b.n / max * (H - 34), x = 8 + b.i * bw; b.x = x; b.w = bw; c.fillStyle = b.i >= B / 2 ? C.up : C.dn; c.globalAlpha = has && b.key !== sel ? 0.28 : 0.85; c.beginPath(); c.roundRect(x + 2, H - 22 - hh, bw - 4, Math.max(hh, b.n ? 2 : 0), 3); c.fill();
      if (b.key === sel){ c.globalAlpha = 1; c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke(); } } c.globalAlpha = 1;
    c.strokeStyle = '#2A3B5C'; c.beginPath(); c.moveTo(w / 2, 6); c.lineTo(w / 2, H - 20); c.stroke(); c.fillStyle = C.dim; c.font = '10px JetBrains Mono, monospace'; c.textAlign = 'center';
    if (useR) for (const r of [-4, -2, 0, 2, 4]) c.fillText((r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r) + 'R' + (Math.abs(r) === 4 ? '+' : ''), 8 + (r + 4) / 8 * (w - 16), H - 6); else for (const q of [-1, -0.5, 0, 0.5, 1]) c.fillText(I.sg(q * cap, 0), 8 + (q + 1) / 2 * (w - 16), H - 6); c.textAlign = 'left';
    this.hg = { bins }; const tip = document.getElementById('tmiHTip'), at = e => { const r = cv.getBoundingClientRect(), x = e.clientX - r.left; return bins.find(b => x >= b.x && x < b.x + b.w && b.n) || null; };
    cv.onmousemove = e => { const b = at(e), r = cv.getBoundingClientRect(); cv.style.cursor = b ? 'pointer' : ''; I.tip(tip, b ? '<b>' + I.esc(this.sizeLabel(I, b.key)) + '</b><span>' + b.n + (b.n === 1 ? ' trade' : ' trades') + ' · net <b class="' + I.cls(b.net) + '">' + I.sg(b.net, money) + '</b></span><span>' + (b.key === sel ? 'press: every size again' : 'press: only these trades') + '</span>' : '', e.clientX - r.left, e.clientY - r.top); };
    cv.onmouseleave = () => I.tip(tip, ''); cv.onclick = e => { const b = at(e); if (!b) return; I.f.size = I.f.size === b.key ? '' : b.key; I._sig = ''; I.paint(); }; },

  /* ---------- the time of day: a dial of 24 slices ---------- */
  clock(I, list){ const cv = document.getElementById('tmiClock'); if (!cv) return; const H = this.tall('clock') ? 420 : 290, { c, w } = I.fit(cv, H), C = I.C, f = I.f, money = f.src === 'live' ? 2 : 0; c.clearRect(0, 0, w, H);
    const v = new Array(24).fill(0), n = new Array(24).fill(0), wn = new Array(24).fill(0); for (const t of list){ const h = Clock.d(t.t0).getHours(); v[h] += t.pnl; n[h]++; if (t.pnl > 0) wn[h]++; }
    const cx = w / 2, cy = H / 2, R = Math.min(w / 2 - 30, H / 2 - 24), r0 = R * 0.36, max = Math.max(1e-9, ...v.map(Math.abs)), seg = Math.PI * 2 / 24, A = h => -Math.PI / 2 + h * seg;
    const pv = this._kpv, inSel = h => pv ? this.hrsIn(h, pv) : f.hour !== '' && f.hour != null ? String(h) === String(f.hour) : f.hrs ? this.hrsIn(h, f.hrs) : false, any = pv || (f.hour !== '' && f.hour != null) || !!f.hrs;
    /* the face: faint rings, the four quarters of the day */
    c.save(); c.translate(cx, cy); c.strokeStyle = C.grid; c.lineWidth = 1; for (const q of [0.5, 1]){ c.beginPath(); c.arc(0, 0, r0 + (R - r0) * q, 0, 6.3); c.stroke(); }
    const qc = ['rgba(123,143,255,.10)', 'rgba(255,215,120,.08)', 'rgba(79,216,247,.08)', 'rgba(167,139,250,.10)']; for (let q = 0; q < 4; q++){ c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, r0 - 4, A(q * 6), A(q * 6 + 6)); c.closePath(); c.fillStyle = qc[q]; c.fill(); }
    for (let h = 0; h < 24; h++){ const a0 = A(h) + 0.025, a1 = A(h + 1) - 0.025, len = n[h] ? (R - r0) * (0.14 + 0.86 * Math.abs(v[h]) / max) : (R - r0) * 0.05, up = v[h] >= 0, on = inSel(h), dim = any && !on;
      const g = c.createRadialGradient(0, 0, r0, 0, 0, r0 + len); g.addColorStop(0, up ? 'rgba(61,220,151,.35)' : 'rgba(255,107,122,.35)'); g.addColorStop(1, up ? '#3DDC97' : '#FF6B7A');
      c.globalAlpha = n[h] ? (dim ? 0.25 : 0.92) : 0.35; c.fillStyle = n[h] ? g : '#1C2840'; c.shadowColor = up ? '#3DDC97' : '#FF6B7A'; c.shadowBlur = on ? 18 : 0;
      c.beginPath(); c.arc(0, 0, r0 + len, a0, a1); c.arc(0, 0, r0, a1, a0, true); c.closePath(); c.fill(); c.shadowBlur = 0; if (on){ c.globalAlpha = 1; c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.stroke(); } }
    c.globalAlpha = 1; c.font = '10px JetBrains Mono, monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = C.dim; for (let h = 0; h < 24; h += 3){ const a = A(h); c.fillText(String(h).padStart(2, '0'), Math.cos(a) * (R + 14), Math.sin(a) * (R + 14)); }
    /* the middle: what is chosen, or the best hour */
    let best = -1; for (let h = 0; h < 24; h++) if (n[h] && (best < 0 || v[h] > v[best])) best = h; const tot = n.reduce((a, b) => a + b, 0);
    c.fillStyle = '#E6EEFF'; c.font = '600 15px Space Grotesk, sans-serif'; c.fillText(pv ? this.hrsLabel(pv).replace(/ \(.*\)$/, '') : f.hour !== '' && f.hour != null ? String(f.hour).padStart(2, '0') + ':00' : f.hrs ? this.hrsLabel(f.hrs).replace(/ \(.*\)$/, '') : '24 hours', 0, -10);
    c.font = '11px Inter, sans-serif'; c.fillStyle = C.dim; c.fillText(tot + ' trades', 0, 8); if (best >= 0){ c.fillStyle = v[best] >= 0 ? C.up : C.dn; c.fillText('best ' + String(best).padStart(2, '0') + ':00', 0, 24); } c.restore();
    this.kg = { cx, cy, R, r0, v, n, wn }; const tip = document.getElementById('tmiKTip'), hourAt = e => { const r = cv.getBoundingClientRect(), x = e.clientX - r.left - cx, y = e.clientY - r.top - cy, d = Math.hypot(x, y); if (d < r0 * 0.55 || d > R + 26) return -1; let a = Math.atan2(y, x) + Math.PI / 2; if (a < 0) a += Math.PI * 2; return Math.floor(a / seg) % 24; };
    let drag = null; const span = (a, b) => { /* the shorter way round from a to b, both included */ const fw = (b - a + 24) % 24, bw = (a - b + 24) % 24; return fw <= bw ? a + '-' + ((b + 1) % 24 === 0 ? 24 : (b + 1) % 24) : b + '-' + ((a + 1) % 24 === 0 ? 24 : (a + 1) % 24); };
    cv.onpointerdown = e => { const h = hourAt(e); if (h < 0 || e.button !== 0) return; drag = { a: h, b: h }; try { cv.setPointerCapture(e.pointerId); } catch(_){} };
    cv.onpointermove = e => { const h = hourAt(e), r = cv.getBoundingClientRect(); cv.style.cursor = h >= 0 ? 'pointer' : '';
      if (drag && h >= 0 && h !== drag.b){ drag.b = h; this._kpv = drag.a === drag.b ? null : span(drag.a, drag.b); this.clock(I, list); return; }
      I.tip(tip, h >= 0 ? '<b>' + String(h).padStart(2, '0') + ':00 – ' + String((h + 1) % 24).padStart(2, '0') + ':00</b><span>' + n[h] + (n[h] === 1 ? ' trade' : ' trades') + (n[h] ? ' · ' + Math.round(100 * wn[h] / n[h]) + '% won' : '') + '</span><span>net <b class="' + I.cls(v[h]) + '">' + I.sg(v[h], money) + '</b></span><span>press: only this hour · drag round: a stretch</span>' : '', e.clientX - r.left, e.clientY - r.top); };
    cv.onpointerup = () => { const d = drag; drag = null; this._kpv = null; if (!d) return; if (d.a === d.b){ const k = String(d.a); I.f.hour = I.f.hour === k ? '' : k; I.f.hrs = ''; } else { I.f.hrs = span(d.a, d.b); I.f.hour = ''; } I._sig = ''; I.paint(); };
    cv.onpointerleave = () => { if (!drag) I.tip(tip, ''); }; },

  /* ---------- the journey: zoom, a block to press, and the way to the Replay ---------- */
  jview(n){ let a = 0, b = n - 1; if (n > 1 && this.jz && this.jz.n === n && this.jz.k === this._jk){ a = Math.max(0, Math.min(n - 2, this.jz.a)); b = Math.max(a + 1, Math.min(n - 1, this.jz.b)); } return [a, b]; },
  zoomJ(how, fx){ const J = this.J; if (!J || J.pts.length < 2) return; const n = J.pts.length; if (how === 'fit'){ this.jz = null; } else { const [a, b] = this.jview(n), m = b - a + 1, k = how === 'in' ? 0.66 : 1.5, nm = Math.round(Math.max(4, Math.min(n, m * k))); const ctr = a + (fx == null ? 0.5 : fx) * m; let na = Math.round(ctr - (fx == null ? 0.5 : fx) * nm); na = Math.max(0, Math.min(n - nm, na)); this.jz = nm >= n ? null : { n, k: this._jk, a: na, b: na + nm - 1 }; }
    if (this.jv === '3d') return; this.draw2(); this.zlab(); },
  zlab(){ const z = document.getElementById('tmiJZoom'), J = this.J; if (!z || !J) return; const [a, b] = this.jview(J.pts.length); z.classList.toggle('on', !(a === 0 && b === J.pts.length - 1)); z.title = a === 0 && b === J.pts.length - 1 ? 'The whole journey' : 'Showing ' + (b - a + 1) + ' of ' + J.pts.length; },
  draw2(){ if (this.J && this.J.inside) return this.draw2in(); const I = this.I, J = this.J, cv = document.getElementById('tmiJ2'); if (!I || !J || !cv || cv.hidden || typeof Fantasy === 'undefined') return; const H = this.tall('journey') ? 560 : 340, { c, w } = I.fit(cv, H), P = this.P, T = this.T, n = J.pts.length, padR = 74, W = w - padR, [va, vb] = this.jview(n), m = vb - va + 1, full = va === 0 && vb === n - 1;
    const L = P.l.slice(va, vb + 1), Hh = P.h.slice(va, vb + 1), lo = Math.min(...L, ...(full ? [T.entry] : [])), hi = Math.max(...Hh, ...(full ? [T.entry] : [])), sp = (hi - lo) || 1, top = hi + sp * 0.46, bot = lo - sp * 0.12, cw = (W - 12) / m, X = i => 6 + (i - va + 0.5) * cw, Y = p => 10 + (top - p) / (top - bot) * (H - 30);
    if (!Fantasy.on) Fantasy.load(); Fantasy.load(); Fantasy.sky(c, W, H); const cur = Math.max(0, Math.min(n - 1, this.jcur == null ? n - 1 : this.jcur));
    c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip(); Fantasy.paint(c, { X, Y, a: va, b: vb, cur, end: vb, P, cw, bw: Math.max(1.5, Math.min(120, cw * 0.64)), right: W, mainH: H - 20, t: T, iE: 0, iX: n - 1, reach: { kT: T.tp ? J.pk : null, kS: T.sl ? J.tr : null }, tool: '', redraw: () => this.draw2() });
    const y0 = Math.round(Y(J.OFF)) + 0.5; if (y0 > 0 && y0 < H){ c.setLineDash([4, 4]); c.strokeStyle = 'rgba(230,238,255,.35)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, y0); c.lineTo(W, y0); c.stroke(); c.setLineDash([]); }
    if (this._pickOn && cur >= va && cur <= vb){ const x = X(cur); c.strokeStyle = 'rgba(255,215,120,.85)'; c.lineWidth = 1.5; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H - 20); c.stroke(); c.setLineDash([]); }
    c.restore(); c.font = '10px JetBrains Mono, monospace'; c.textBaseline = 'middle'; c.textAlign = 'left'; const money = I.f.src === 'live' ? 2 : 0;
    const vals = full ? [J.hi, 0, J.lo] : [hi - J.OFF, (hi + lo) / 2 - J.OFF, lo - J.OFF]; for (const v of vals){ const y = Y(v + J.OFF); if (y < 6 || y > H - 14) continue; c.fillStyle = Math.abs(v) < 1e-9 ? I.C.dim : v > 0 ? I.C.up : I.C.dn; c.fillText(I.sg(v, money), W + 8, y); }
    c.fillStyle = I.C.dim; c.font = '10px Inter, sans-serif'; c.textBaseline = 'alphabetic'; const dl = i => new Date(J.pts[i].t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); c.fillText(dl(va), 8, H - 4); c.textAlign = 'right'; c.fillText(dl(vb), W - 6, H - 4); c.textAlign = 'left';
    if (!full){ c.fillStyle = 'rgba(255,215,120,.9)'; c.font = '600 10.5px Inter, sans-serif'; c.textAlign = 'center'; c.fillText('zoomed · ' + m + ' of ' + n + ' ' + (J.byDay ? 'days' : 'trades'), W / 2, H - 4); c.textAlign = 'left'; }
    this.geo = { X, cw, W, n, va, vb }; },
  /* ---------- inside one trade: its own candles, from a little before the entry to the exit, walked like the Replay ---------- */
  /* a candle of the trade's own chart, in your clock: MT5 candles are stamped in the broker's clock, so that is
     taken off; daily and weekly candles are the broker's calendar days and show their date only */
  jWhen(s, wd){ const T = this.J && this.J.t, o = { day: 'numeric', month: 'short' }; if (wd) o.weekday = 'short';
    if (T && typeof tfSeconds === 'function' && tfSeconds(T.tf) >= 86400){ o.timeZone = 'UTC'; return new Date(s * 1000).toLocaleDateString('en-GB', o); }
    let r = s; try { if (T && typeof Autopsy !== 'undefined') r = s - (Autopsy.shift(T.sym, s) || 0); } catch(e){}
    o.hour = '2-digit'; o.minute = '2-digit'; o.hour12 = false; return new Date(r * 1000).toLocaleString('en-GB', o); },
  jt: null, jtc: {},
  tradeOf(id){ return (this.list || []).find(t => String(t.id) === String(id)) || null; },
  async loadTrade(t){ if (this.jtc[t.id]) return this.jtc[t.id]; const A = typeof Autopsy !== 'undefined' ? Autopsy : null, S = A && A.TF ? A.TF[t.tf] : 0, nm = (this.I ? this.I.sym(t.sym) : t.sym) + ' ' + (t.tf || '');
    if (!A || !S) return (this.jtc[t.id] = { err: 'The timeframe of this trade is not recorded, so its candles cannot be found. The Replay may still show it.' });
    const r0 = A.raw(t, t.t0), r1 = A.raw(t, t.t1); let bars = null; try { bars = await A.candles(t.sym, t.tf, r0 - 40 * S, r1 + 12 * S); } catch(e){}
    const tm = b => b.rawTime != null ? b.rawTime : b.time; if (!bars || !bars.length) return { err: 'No candles for ' + nm + ' came back from the broker just now. Try again in a moment, or open it in the Replay.' };
    let iE = -1, iX = -1; bars.forEach((b, i) => { if (tm(b) <= r0) iE = i; if (tm(b) <= r1) iX = i; }); if (iE < 0 || iX < iE) return { err: 'The candles of ' + nm + ' do not reach back to this trade.' };
    const a = Math.max(0, iE - 12), z = Math.min(bars.length - 1, iX + 4), B = bars.slice(a, z + 1);
    return (this.jtc[t.id] = { B: B.map(b => ({ t: tm(b), o: +b.open, h: +b.high, l: +b.low, c: +b.close })), iE: iE - a, iX: iX - a }); },
  /* draws the waiting line on the journey's canvas */
  jmsg(text){ const cv = document.getElementById('tmiJ2'), I = this.I; if (!cv || !I) return; const box = document.getElementById('tmiJBox'), fr = box && box.querySelector('#tmiJ3'); if (fr) fr.hidden = true; cv.hidden = false; const { c, w } = I.fit(cv, 120); c.clearRect(0, 0, w, 120); c.fillStyle = I.C.dim; c.font = '12px Inter, sans-serif'; c.fillText(text, 14, 28); },
  async insideJ(t){ const tok = this._jtok = (this._jtok || 0) + 1, key = 'in|' + t.id; if (this._jk !== key){ this._jk = key; this.jz = null; this._pickOn = false; this.jcur = null; }
    this.J = null; this.geo = null; if (!this.jtc[t.id]){ this.jmsg('Fetching the candles of ' + this.I.sym(t.sym) + ' ' + (t.tf || '') + '…'); this.now(); this.inbar(t); }
    const d = await this.loadTrade(t); if (tok !== this._jtok || !document.getElementById('tmiJBox')) return; this.inbar(t);
    if (d.err){ this.jmsg(d.err); this.now(); return; }
    const B = d.B, n = B.length, P = { o: B.map(b => b.o), h: B.map(b => b.h), l: B.map(b => b.l), c: B.map(b => b.c), t: B.map(b => b.t), v: B.map(() => 0) };
    let kT = null, kS = null; for (let k = d.iE + 1; k <= d.iX; k++){ if (kT == null && t.tp > 0 && (t.dir > 0 ? P.h[k] >= t.tp : P.l[k] <= t.tp)) kT = k; if (kS == null && t.sl > 0 && (t.dir > 0 ? P.l[k] <= t.sl : P.h[k] >= t.sl)) kS = k; }
    this.J = { inside: true, t, pts: B, iE: d.iE, iX: d.iX, kT, kS }; this.P = P; this.T = { entry: t.entry, exit: t.exit, dir: t.dir > 0 ? 1 : -1, sl: t.sl > 0 ? t.sl : null, tp: t.tp > 0 ? t.tp : null, id: t.id };
    if (this.jcur == null || this.jcur > n - 1) this.jcur = d.iX; const seek = document.getElementById('tmiJSeek'); if (seek){ seek.max = String(n - 1); seek.disabled = false; seek.value = String(this.jcur); }
    this.now(); const box = document.getElementById('tmiJBox'), cv = document.getElementById('tmiJ2');
    if (this.jv === '3d'){ cv.hidden = true; let fr = box.querySelector('#tmiJ3'); if (!fr){ fr = document.createElement('iframe'); fr.id = 'tmiJ3'; fr.title = 'The trade as a 3D scene'; fr.src = 'fantasy/scene.html?embed=1'; box.appendChild(fr); fr.addEventListener('load', () => { this._j3 = true; this._j3k = ''; this.send3(); }); this._j3 = false; } fr.hidden = false; fr.style.height = this.tall('journey') ? '640px' : ''; this.send3(); this.pick(); return; }
    const fr = box.querySelector('#tmiJ3'); if (fr) fr.hidden = true; cv.hidden = false; this.draw2(); this.zlab(); this.pick(); },
  /* the line above the picture while you are inside a trade: which one, back to the road, and the Replay */
  inbar(t){ const el = document.getElementById('tmiJIn'), I = this.I; if (!el) return; if (!t){ el.hidden = true; el.innerHTML = ''; return; } const E = I.esc.bind(I), money = I.f.src === 'live' ? 2 : 0, many = (this.list || []).length > 1;
    el.hidden = false; el.innerHTML = '<span><b>Inside one trade</b> ' + E(I.sym(t.sym)) + ' ' + (t.dir > 0 ? '▲ buy' : '▼ sell') + ' · ' + E(t.tf || '') + ' · ' + E(t.botName || t.bot) + ' · <b class="' + I.cls(t.pnl) + '">' + I.sg(t.pnl, money) + '</b>' + (t.r != null ? ' · ' + I.sg(t.r, 2, 'R') : '') + ' · ' + E(I.reasonOf(t)) + '</span>' +
      (many ? '<button type="button" class="tmiChip" data-i="jout:1" title="Back to every trade as a road">◀ The journey</button>' : '') + '<button type="button" class="tmiChip tmiGoRp" data-i="jrp:' + E(t.id) + '">▶ Open in the Replay</button>'; },
  draw2in(){ const I = this.I, J = this.J, cv = document.getElementById('tmiJ2'); if (!I || !J || !cv || cv.hidden || typeof Fantasy === 'undefined') return; const H = this.tall('journey') ? 560 : 340, { c, w } = I.fit(cv, H), P = this.P, T = this.T, n = J.pts.length, padR = 84, W = w - padR, [va, vb] = this.jview(n), m = vb - va + 1;
    const lv = [T.entry, T.exit, T.sl, T.tp].filter(v => v > 0), lo = Math.min(...P.l.slice(va, vb + 1), ...lv), hi = Math.max(...P.h.slice(va, vb + 1), ...lv), sp = (hi - lo) || Math.abs(hi) * 0.001 || 1, top = hi + sp * 0.42, bot = lo - sp * 0.14, cw = (W - 12) / m, X = i => 6 + (i - va + 0.5) * cw, Y = p => 10 + (top - p) / (top - bot) * (H - 30);
    Fantasy.load(); Fantasy.sky(c, W, H); const cur = Math.max(0, Math.min(n - 1, this.jcur == null ? J.iX : this.jcur));
    c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
    /* the stretch of the trade, faintly lit */
    if (J.iX >= va && J.iE <= vb){ const x0 = Math.max(0, X(J.iE) - cw / 2), x1 = Math.min(W, X(J.iX) + cw / 2), g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(255,215,120,.07)'); g.addColorStop(1, 'rgba(255,215,120,0)'); c.fillStyle = g; c.fillRect(x0, 0, x1 - x0, H - 20); }
    Fantasy.paint(c, { X, Y, a: va, b: vb, cur, end: vb, P, cw, bw: Math.max(1.5, Math.min(60, cw * 0.66)), right: W, mainH: H - 20, t: T, iE: J.iE, iX: J.iX, reach: { kT: J.kT, kS: J.kS }, tool: '', redraw: () => this.draw2() });
    c.restore(); const px = v => typeof Autopsy !== 'undefined' && Autopsy.px ? Autopsy.px(v) : String(v), lab = [[T.tp, 'target', I.C.up], [T.entry, 'entry', '#E6EEFF'], [T.exit, 'exit', T.dir * (T.exit - T.entry) >= 0 ? I.C.up : I.C.dn], [T.sl, 'stop', I.C.dn]].filter(q => q[0] > 0);
    c.font = '10px JetBrains Mono, monospace'; c.textBaseline = 'middle'; c.textAlign = 'left'; let lastY = -99; for (const [v, nm, col] of lab.sort((a, b) => Y(a[0]) - Y(b[0]))){ let y = Y(v); if (y < 8 || y > H - 14) continue; if (y - lastY < 22) y = lastY + 22; lastY = y; c.fillStyle = col; c.fillText(px(v), W + 6, y - 5); c.fillStyle = I.C.dim; c.font = '9.5px Inter, sans-serif'; c.fillText(nm, W + 6, y + 6); c.font = '10px JetBrains Mono, monospace'; }
    c.fillStyle = I.C.dim; c.font = '10px Inter, sans-serif'; c.textBaseline = 'alphabetic'; const dl = i => this.jWhen(J.pts[i].t); c.fillText(dl(va), 8, H - 4); c.textAlign = 'right'; c.fillText(dl(vb), W - 6, H - 4);
    c.textAlign = 'center'; c.fillStyle = 'rgba(255,215,120,.9)'; c.font = '600 10.5px Inter, sans-serif'; c.fillText((J.iX - J.iE + 1) + ' candles in the trade · your time' + (m < n ? ' · zoomed' : ''), W / 2, H - 4); c.textAlign = 'left';
    this.geo = { X, cw, W, n, va, vb, Y, H }; },
  /* the block you pressed: what it was, and the way into the Replay */
  pick(){ const el = document.getElementById('tmiJPick'), J = this.J, I = this.I; if (!el) return; if (!this._pickOn || !J || J.inside){ el.hidden = true; return; } const i = Math.max(0, Math.min(J.pts.length - 1, this.jcur)), p = J.pts[i], money = I.f.src === 'live' ? 2 : 0, E = I.esc.bind(I);
    el.hidden = false; el.innerHTML = (J.byDay ? '<b>' + new Date(p.t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + '</b><span>' + p.n + ' trades · <b class="' + I.cls(p.net) + '">' + I.sg(p.net, money) + '</b> · running ' + I.sg(p.c, money) + '</span><div><button type="button" class="tmiChip on" data-i="day2x:' + p.day + '">Only this day</button>'
      : '<b>' + E(I.sym(p.trade.sym)) + ' ' + (p.trade.dir > 0 ? '▲' : '▼') + ' <small>' + E(p.trade.botName || p.trade.bot) + '</small></b><span>' + E(I.meta(p.trade).sig) + ' · <b class="' + I.cls(p.net) + '">' + I.sg(p.net, money) + '</b> · running ' + I.sg(p.c, money) + '</span><div><button type="button" class="tmiChip tmiIn" data-i="jin:' + E(p.trade.id) + '" title="Its own candles, from the entry to the stop or the target">⤵ Inside this trade</button><button type="button" class="tmiChip on tmiGoRp" data-i="jrp:' + E(p.trade.id) + '">▶ Open in the Replay</button><button type="button" class="tmiChip" data-i="day2x:' + I.dayKey(p.trade.t1) + '">Only its day</button>') +
      '<button type="button" class="tmiChip" data-i="jpx:1" aria-label="Close">✕</button></div>'; },

  /* ---------- to the Replay, and back ---------- */
  scroller(){ let el = document.getElementById('tmiBody'); while (el && el !== document.body){ const cs = getComputedStyle(el); if (/(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 2) return el; el = el.parentElement; } return document.scrollingElement; },
  toReplay(id){ if (typeof Autopsy === 'undefined' || typeof Face === 'undefined') return; const sc = this.scroller(); this.ret = { room: Face.room, y: sc ? sc.scrollTop : 0, sc }; Autopsy.want = id; Face.go('autopsy'); this.backBtn(); this.backKeys(); },
  backBtn(){ let b = document.getElementById('tmiBackDeep'); if (!b){ b = document.createElement('button'); b.type = 'button'; b.id = 'tmiBackDeep'; b.className = 'tmiBackDeep'; document.body.appendChild(b); b.addEventListener('click', () => this.goBack()); }
    b.innerHTML = '<span aria-hidden="true">←</span> Back to the ' + (this.ret && this.ret.room === 'livedive' ? 'Live Dive' : 'Deep Dive'); clearInterval(this._bt);
    const tick = () => { const on = !!this.ret && typeof Face !== 'undefined' && Face.room === 'autopsy' && document.documentElement.dataset.face === 'tm'; b.hidden = !on; if (!on){ if (this.ret && Face.room !== 'autopsy') this.ret = null; if (!this.ret) clearInterval(this._bt); } };
    tick(); this._bt = setInterval(tick, 400); },
  /* the page's own Back button (and Alt+left) also takes you back to the Deep Dive while you came from it */
  backKeys(){ if (this._bk) return; this._bk = true; const mine = () => !!this.ret && typeof Face !== 'undefined' && Face.room === 'autopsy';
    document.addEventListener('click', e => { if (mine() && e.target.closest && e.target.closest('#navBack')){ e.preventDefault(); e.stopImmediatePropagation(); this.goBack(); } }, true);
    document.addEventListener('keydown', e => { if (mine() && e.altKey && e.key === 'ArrowLeft'){ e.preventDefault(); e.stopImmediatePropagation(); this.goBack(); } }, true); },
  goBack(){ const r = this.ret; if (!r) return; this.ret = null; const b = document.getElementById('tmiBackDeep'); if (b) b.hidden = true; Face.go(r.room);
    const put = k => { const sc = r.sc && r.sc.isConnected ? r.sc : this.scroller(); if (sc) sc.scrollTop = r.y; if (k < 6 && sc && Math.abs(sc.scrollTop - r.y) > 4) setTimeout(() => put(k + 1), 120); }; setTimeout(() => put(0), 120); },

  /* ---------- WHEN: the days on a timeline and a calendar of raised tiles, and the hours ---------- */
  whenToggle(btn){ if (this.wEl && !this.wEl.hidden){ this.whenClose(); return; } let el = this.wEl; if (!el){ el = this.wEl = document.createElement('div'); el.id = 'tmiWhen'; el.className = 'tmiWhen'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'When: the days and the hours'); document.body.appendChild(el);
      el.addEventListener('click', e => this.whenClick(e)); el.addEventListener('pointerover', e => { const d = e.target.closest('[data-wd]'); if (d && this.wa && !this.wb){ this.wpv = d.dataset.wd; this.whenTiles(); } });
      document.addEventListener('pointerdown', e => { if (!el.hidden && !el.contains(e.target) && !(e.target.closest && e.target.closest('.tmiWhenBtn'))) this.whenClose(); }, true);
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && !el.hidden){ this.whenClose(); const b = document.querySelector('.tmiWhenBtn'); if (b) b.focus(); } }); }
    el.hidden = false; this.wa = null; this.wb = null; this.wpv = null; const f = this.I.f; const base = f.to ? Clock.f(f.to + 'T12:00:00') : Clock.d(Date.now()); this.wm = Clock.f(base.getFullYear(), base.getMonth() - 1, 1, 12); this.whenPaint();
    const r = (btn || document.body).getBoundingClientRect(), wd = Math.min(innerWidth - 16, 640); el.style.width = wd + 'px'; el.style.left = Math.round(Math.max(8, Math.min(innerWidth - wd - 8, r.left))) + 'px'; el.style.top = Math.round(Math.min(r.bottom + 8, Math.max(8, innerHeight - el.offsetHeight - 8))) + 'px';
    const q = el.querySelector('button'); if (q) q.focus({ preventScroll: true }); },
  whenClose(){ if (this.wEl) this.wEl.hidden = true; this.wa = this.wb = this.wpv = null; },
  whenData(){ const I = this.I, all = I.trades.filter(t => t.src === I.f.src), by = I.group(all, t => I.dayKey(t.t1)); return { all, by }; },
  whenPaint(){ const el = this.wEl, I = this.I; if (!el || el.hidden || !I) return; const f = I.f, E = I.esc.bind(I), PRE = [['today', 'Today'], ['yest', 'Yesterday'], ['week', 'This week'], ['lweek', 'Last week'], ['month', 'This month'], ['lmonth', 'Last month'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['year', 'This year'], ['all', 'All time']];
    const list = I.rows(['hour', 'hrs']), money = f.src === 'live' ? 2 : 0, net = list.reduce((a, t) => a + t.pnl, 0), hv = new Array(24).fill(0), hn = new Array(24).fill(0); for (const t of list){ const h = Clock.d(t.t0).getHours(); hv[h] += t.pnl; hn[h]++; } const hm = Math.max(1, ...hn);
    el.innerHTML = '<header class="twHead"><div><small>WHEN</small><b>' + E(this.whenLabel()) + '</b><span>' + I.rows().length + ' trades in it · <b class="' + I.cls(net) + '">' + I.sg(net, money) + '</b></span></div><button type="button" class="twX" data-w="close" aria-label="Close" title="Close (Esc)">✕</button></header>' +
      '<div class="twQuick">' + PRE.map(([k, l]) => '<button type="button" class="tmiChip' + (this.preOn(k) ? ' on' : '') + '" data-wp="' + k + '">' + l + '</button>').join('') + '</div>' +
      '<div class="twSec"><h4>The timeline<small>a bar a day · the line is the running result · drag across it for a stretch of days, press for one day</small></h4><div class="twTL"><canvas id="twTL"></canvas><div class="twTLsel" id="twTLsel" hidden></div><div class="tmiTip" id="twTLtip"></div></div></div>' +
      '<div class="twSec"><h4>The calendar<small>' + (this.wa && !this.wb ? 'now press the last day' : 'press the first day, then the last · a raised tile is a day with trades, taller = bigger result') + '</small></h4><div class="twCal"><button type="button" class="twNav" data-w="prev" aria-label="Earlier months">‹</button><div class="twMonths" id="twMonths"></div><button type="button" class="twNav" data-w="next" aria-label="Later months">›</button></div></div>' +
      '<div class="twSec"><h4>The hours<small>when the trades opened, on your clock · press an hour, or a part of the day</small></h4><div class="twHrs">' + hv.map((v, h) => { const on = f.hour !== '' && f.hour != null ? String(f.hour) === String(h) : f.hrs ? this.hrsIn(h, f.hrs) : false;
        return '<button type="button" class="twH' + (on ? ' on' : '') + (hn[h] ? '' : ' none') + '" data-wh="' + h + '" title="' + String(h).padStart(2, '0') + ':00 · ' + hn[h] + ' trades · ' + I.sg(v, money) + '"><i class="' + (v >= 0 ? 'up' : 'dn') + '" style="height:' + (hn[h] ? 14 + 86 * hn[h] / hm : 4).toFixed(0) + '%"></i><span>' + (h % 3 ? '' : String(h).padStart(2, '0')) + '</span></button>'; }).join('') + '</div>' +
      '<div class="twQuick"><button type="button" class="tmiChip' + (f.hrs || (f.hour !== '' && f.hour != null) ? '' : ' on') + '" data-wt="">Any time</button>' + this.TOD.map(([v, l, t]) => '<button type="button" class="tmiChip' + (f.hrs === v ? ' on' : '') + '" data-wt="' + v + '" title="' + t + '">' + l + '</button>').join('') + '</div></div>' +
      '<footer class="twFoot"><button type="button" class="tmiChip" data-wp="all">Clear the dates</button><button type="button" class="tmiChip on" data-w="close">Done</button></footer>';
    this.whenTiles(); this.whenTL(); },
  preOn(k){ const I = this.I, f = I.f; if (k === '7' || k === '30' || k === '90') return !f.from && !f.to && f.period === k; if (k === 'all') return !f.from && !f.to && f.period === 'all'; const r = this.preRange(k); return !!r && f.from === r[0] && f.to === r[1]; },
  preRange(k){ const I = this.I, key = d => I.dayKey(d), d0 = Clock.d(Date.now()); d0.setHours(12, 0, 0, 0); const add = (d, n) => { const x = Clock.f(d); x.setDate(x.getDate() + n); return x; }, mon = d => add(d, -((d.getDay() + 6) % 7));
    switch (k){ case 'today': return [key(d0), key(d0)]; case 'yest': return [key(add(d0, -1)), key(add(d0, -1))]; case 'week': return [key(mon(d0)), key(d0)]; case 'lweek': { const m = add(mon(d0), -7); return [key(m), key(add(m, 6))]; }
      case 'month': return [key(Clock.f(d0.getFullYear(), d0.getMonth(), 1, 12)), key(d0)]; case 'lmonth': return [key(Clock.f(d0.getFullYear(), d0.getMonth() - 1, 1, 12)), key(Clock.f(d0.getFullYear(), d0.getMonth(), 0, 12))]; case 'year': return [key(Clock.f(d0.getFullYear(), 0, 1, 12)), key(d0)]; } return null; },
  setRange(a, b){ const I = this.I; if (a > b) [a, b] = [b, a]; I.f.from = a; I.f.to = b; I.f.period = 'custom'; I.f.day = ''; I._sig = ''; I.paint(); this.whenPaint(); },
  whenClick(e){ const I = this.I, t = e.target.closest('button'); if (!t || !I) return; const f = I.f;
    if (t.dataset.w === 'close') return this.whenClose(); if (t.dataset.w === 'prev' || t.dataset.w === 'next'){ this.wm = Clock.f(this.wm.getFullYear(), this.wm.getMonth() + (t.dataset.w === 'prev' ? -1 : 1), 1, 12); return this.whenTiles(); }
    if (t.dataset.wp){ const k = t.dataset.wp; if (k === '7' || k === '30' || k === '90' || k === 'all'){ f.from = ''; f.to = ''; f.day = ''; f.period = k; I._sig = ''; I.paint(); return this.whenPaint(); } const r = this.preRange(k); if (r) this.setRange(r[0], r[1]); return; }
    if (t.dataset.wd){ const k = t.dataset.wd; if (!this.wa || this.wb){ this.wa = k; this.wb = null; this.wpv = k; this.whenPaint(); const n = this.wEl.querySelector('[data-wd="' + k + '"]'); if (n) n.focus({ preventScroll: true }); return; } this.wb = k; const a = this.wa; this.wa = this.wb = this.wpv = null; this.setRange(a, k); return; }
    if (t.dataset.wh != null && t.dataset.wh !== undefined && t.hasAttribute('data-wh')){ const k = t.dataset.wh; f.hour = String(f.hour) === k ? '' : k; f.hrs = ''; I._sig = ''; I.paint(); return this.whenPaint(); }
    if (t.hasAttribute('data-wt')){ f.hrs = t.dataset.wt; f.hour = ''; I._sig = ''; I.paint(); return this.whenPaint(); } },
  /* two months of raised tiles: a day with trades stands up from the board, as tall as its result is big */
  whenTiles(){ const box = document.getElementById('twMonths'), I = this.I; if (!box || !I) return; const f = I.f, { by } = this.whenData(); let mx = 1e-9; for (const g of by.values()) mx = Math.max(mx, Math.abs(g.net)); const today = I.dayKey(Date.now()), money = f.src === 'live' ? 2 : 0;
    const a0 = this.wa || f.from, b0 = this.wa ? (this.wb || this.wpv || this.wa) : f.to, lo = a0 && b0 ? (a0 < b0 ? a0 : b0) : a0 || '', hi = a0 && b0 ? (a0 < b0 ? b0 : a0) : b0 || '';
    let h = ''; for (let k = 0; k < 2; k++){ const m0 = Clock.f(this.wm.getFullYear(), this.wm.getMonth() + k, 1, 12), days = new Date(m0.getFullYear(), m0.getMonth() + 1, 0).getDate(), lead = (m0.getDay() + 6) % 7;
      let g = '<div class="twMonth"><b>' + m0.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) + '</b><div class="twDow">' + ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(x => '<i>' + x + '</i>').join('') + '</div><div class="twGrid">' + '<i></i>'.repeat(lead);
      for (let d = 1; d <= days; d++){ const dt = Clock.f(m0.getFullYear(), m0.getMonth(), d, 12), key = I.dayKey(dt), q = by.get(key), fut = key > today, inR = lo && hi && key >= lo && key <= hi, ht = q ? 3 + Math.round(9 * Math.min(1, Math.abs(q.net) / mx)) : 0;
        g += '<button type="button" class="twD' + (q ? (q.net >= 0 ? ' up' : ' dn') : '') + (fut ? ' fut' : '') + (inR ? ' in' : '') + (key === lo || key === hi ? ' end' : '') + (key === today ? ' now' : '') + '" data-wd="' + key + '" style="--h:' + ht + 'px"' + (fut ? ' disabled' : '') + ' title="' + dt.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) + (q ? ' · ' + q.n + ' trades · ' + I.sg(q.net, money) : ' · no trades') + '" aria-label="' + dt.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + (q ? ', ' + q.n + ' trades' : '') + '"><span>' + d + '</span></button>'; }
      h += g + '</div></div>'; }
    box.innerHTML = h; },
  /* every day from the first trade: a bar for its result and the running line over them; drag across for a stretch */
  whenTL(){ const cv = document.getElementById('twTL'), I = this.I; if (!cv || !I) return; const H = 112, { c, w } = I.fit(cv, H), f = I.f, { all, by } = this.whenData(), C = I.C, money = f.src === 'live' ? 2 : 0; c.clearRect(0, 0, w, H);
    if (!all.length){ c.fillStyle = C.dim; c.font = '12px Inter, sans-serif'; c.fillText('No trades yet.', 10, 24); return; }
    const t0 = Clock.d(Math.max(Math.min(...all.map(t => t.t1)), Date.now() - 400 * 86400000)); t0.setHours(12, 0, 0, 0); const nd = Math.max(2, Math.round((Date.now() - t0.getTime()) / 86400000) + 1), days = [];
    let cum = 0, mx = 1e-9, lo = 0, hi = 0; for (let i = 0; i < nd; i++){ const d = Clock.f(t0); d.setDate(t0.getDate() + i); const k = I.dayKey(d), g = by.get(k); cum += g ? g.net : 0; days.push({ k, g, cum }); if (g) mx = Math.max(mx, Math.abs(g.net)); lo = Math.min(lo, cum); hi = Math.max(hi, cum); }
    const L = 6, R = w - 6, bw = (R - L) / nd, X = i => L + i * bw, mid = H / 2 + 6;
    const sa = f.from || (f.to ? days[0].k : ''), sb = f.to || (f.from ? days[nd - 1].k : ''); if (sa){ const ia = days.findIndex(d => d.k >= sa), ib = (() => { let j = -1; days.forEach((d, i) => { if (d.k <= sb) j = i; }); return j; })(); if (ia >= 0 && ib >= ia){ c.fillStyle = 'rgba(79,216,247,.12)'; c.fillRect(X(ia), 0, (ib - ia + 1) * bw, H - 14); c.strokeStyle = 'rgba(79,216,247,.7)'; c.lineWidth = 1; c.strokeRect(X(ia) + 0.5, 0.5, (ib - ia + 1) * bw - 1, H - 15); } }
    c.strokeStyle = '#2A3B5C'; c.beginPath(); c.moveTo(L, mid + 0.5); c.lineTo(R, mid + 0.5); c.stroke();
    days.forEach((d, i) => { if (!d.g) return; const hh = Math.max(2, Math.abs(d.g.net) / mx * (H / 2 - 18)); c.fillStyle = d.g.net >= 0 ? C.up : C.dn; c.globalAlpha = 0.8; c.fillRect(X(i) + bw * 0.12, d.g.net >= 0 ? mid - hh : mid, Math.max(1, bw * 0.76), hh); }); c.globalAlpha = 1;
    const sp = (hi - lo) || 1, Y = v => 8 + (hi - v) / sp * (H - 30); c.beginPath(); days.forEach((d, i) => i ? c.lineTo(X(i) + bw / 2, Y(d.cum)) : c.moveTo(X(i) + bw / 2, Y(d.cum))); c.strokeStyle = '#FFD778'; c.lineWidth = 1.6; c.shadowColor = '#FFD778'; c.shadowBlur = 6; c.stroke(); c.shadowBlur = 0;
    c.fillStyle = C.dim; c.font = '10px Inter, sans-serif'; c.textBaseline = 'alphabetic'; let lm = -1; days.forEach((d, i) => { const m = +d.k.slice(5, 7); if (m !== lm && i > 0 && (i * bw > 26)){ lm = m; c.fillText(Clock.f(d.k + 'T12:00:00').toLocaleDateString('en-GB', { month: 'short' }), X(i) + 2, H - 2); } else if (i === 0) lm = m; });
    const tip = document.getElementById('twTLtip'), sel = document.getElementById('twTLsel'), at = e => { const r = cv.getBoundingClientRect(); return Math.max(0, Math.min(nd - 1, Math.floor((e.clientX - r.left - L) / bw))); }; let drag = null;
    cv.onpointerdown = e => { if (e.button !== 0) return; drag = { a: at(e), b: at(e) }; try { cv.setPointerCapture(e.pointerId); } catch(_){} };
    cv.onpointermove = e => { const i = at(e), d = days[i], r = cv.getBoundingClientRect(); if (drag){ drag.b = i; const a = Math.min(drag.a, i), b = Math.max(drag.a, i); sel.hidden = false; sel.style.left = X(a) + 'px'; sel.style.width = Math.max(2, (b - a + 1) * bw) + 'px'; }
      I.tip(tip, '<b>' + Clock.f(d.k + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) + '</b><span>' + (d.g ? d.g.n + ' trades · <b class="' + I.cls(d.g.net) + '">' + I.sg(d.g.net, money) + '</b>' : 'no trades') + '</span><span>running ' + I.sg(d.cum, money) + '</span>', e.clientX - r.left, e.clientY - r.top); };
    cv.onpointerup = () => { const d = drag; drag = null; sel.hidden = true; if (!d) return; const a = days[Math.min(d.a, d.b)].k, b = days[Math.max(d.a, d.b)].k; this.setRange(a, b); };
    cv.onpointerleave = () => { if (!drag) I.tip(tip, ''); }; },
  now(){ const J = this.J, el = document.getElementById('tmiJNow'); if (!el) return; if (!J){ el.textContent = ''; return; } const p = J.pts[Math.max(0, Math.min(J.pts.length - 1, this.jcur))]; if (!p) return; const money = this.I.f.src === 'live' ? 2 : 0;
    if (J.inside){ const i = Math.max(0, Math.min(J.pts.length - 1, this.jcur)), T = this.T, ch = (p.c - T.entry) / T.entry * 100 * T.dir, rk = T.sl ? (p.c - T.entry) * T.dir / Math.abs(T.entry - T.sl) : null, px = v => typeof Autopsy !== 'undefined' && Autopsy.px ? Autopsy.px(v) : String(v);
      el.innerHTML = (i < J.iE ? 'before the entry' : i > J.iX ? 'after the exit' : 'candle ' + (i - J.iE + 1) + ' of ' + (J.iX - J.iE + 1)) + ' · ' + px(p.c) + (i >= J.iE ? ' · <b class="' + this.I.cls(ch) + '">' + this.I.sg(ch, 2, '%') + '</b>' + (rk != null ? ' · ' + this.I.sg(rk, 2, 'R') : '') + ' from the entry' : ''); return; }
    el.innerHTML = (J.byDay ? new Date(p.t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + ' · ' + p.n + ' trades' : this.I.esc(this.I.sym(p.trade.sym)) + ' · ' + new Date(p.t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })) + ' · <b class="' + this.I.cls(p.net) + '">' + this.I.sg(p.net, money) + '</b> · running <b class="' + this.I.cls(p.c) + '">' + this.I.sg(p.c, money) + '</b>'; },
  redraw(){ if (document.getElementById('tmiJ2')) this.draw2(); },
  setCur(v){ this.jcur = v; const s = document.getElementById('tmiJSeek'); if (s) s.value = String(v); this.now(); if (this._pickOn) this.pick(); if (this.jv === '3d') this.send3(); else this.draw2(); },
  playJ(){ const J = this.J, b = document.getElementById('tmiJPlay'); if (!J) return; if (this.play){ cancelAnimationFrame(this.play); this.play = 0; if (b) b.textContent = '▶'; return; } const n = J.pts.length; let i = this.jcur >= (J.inside ? J.iX : n - 1) ? (J.inside ? J.iE : 0) : this.jcur, last = 0; if (b) b.textContent = '❚❚'; const step = Math.max(110, Math.min(600, 9000 / n));
    const go = ts => { if (!document.getElementById('tmiJSeek')){ this.play = 0; return; } if (ts - last >= step){ last = ts; this.setCur(i); i++; if (i > n - 1){ this.play = 0; if (b) b.textContent = '▶'; return; } } this.play = requestAnimationFrame(go); }; this.play = requestAnimationFrame(go); },

  /* ---------- the map of signals ---------- */
  bubbles(I, groups){ const cv = document.getElementById('tmiBub'); if (!cv) return; const H = 300, { c, w } = I.fit(cv, H); c.clearRect(0, 0, w, H); const G = groups.filter(g => g.n > 0);
    if (!G.length){ c.fillStyle = I.C.dim; c.font = '12px Inter, sans-serif'; c.fillText('No signal recorded on these trades.', 14, 26); return; }
    const avg = G.map(g => g.net / g.n), aMax = Math.max(1e-9, ...avg.map(Math.abs)), nMax = Math.max(...G.map(g => g.n)), L = 46, R = w - 16, T = 14, B = H - 30, pd = 34, X = wr => L + pd + wr / 100 * (R - L - 2 * pd), Y = a => T + pd * 0.8 + (1 - (a / aMax + 1) / 2) * (B - T - pd * 1.6);   /* room inside the edges, so a bubble at 0% or 100% is drawn whole */
    c.strokeStyle = I.C.grid; c.lineWidth = 1; c.font = '10px JetBrains Mono, monospace'; c.fillStyle = I.C.dim; c.textBaseline = 'middle';
    for (const q of [0, 25, 50, 75, 100]){ const x = Math.round(X(q)) + 0.5; c.beginPath(); c.moveTo(x, T); c.lineTo(x, B); c.stroke(); c.textAlign = 'center'; c.fillText(q + '%', x, B + 12); }
    const y0 = Math.round(Y(0)) + 0.5; c.strokeStyle = '#2A3B5C'; c.beginPath(); c.moveTo(L, y0); c.lineTo(R, y0); c.stroke(); c.textAlign = 'right'; c.fillText(I.sg(aMax, 0), L - 6, Y(aMax)); c.fillText('0', L - 6, y0); c.fillText(I.sg(-aMax, 0), L - 6, Y(-aMax));
    c.textAlign = 'center'; c.fillText('won  →', (L + R) / 2, H - 4);
    const dots = G.map((g, i) => ({ g, x: X(100 * g.w / g.n), y: Y(avg[i]), r: 7 + Math.sqrt(g.n / nMax) * 26 })).sort((a, b) => b.r - a.r), sel = I.f.sig;
    const flat = this.look('bub') === '2d';
    if (flat) for (const d of dots){ const up = d.g.net >= 0, col = up ? '#3DDC97' : '#FF6B7A', on = sel === d.g.k; c.globalAlpha = sel && !on ? 0.3 : 1; c.beginPath(); c.arc(d.x, d.y, d.r, 0, 6.3); c.fillStyle = up ? 'rgba(61,220,151,.28)' : 'rgba(255,107,122,.28)'; c.fill(); c.strokeStyle = on ? '#fff' : col; c.lineWidth = on ? 2 : 1.5; c.stroke(); c.globalAlpha = 1; }
    else for (const d of dots){ const up = d.g.net >= 0, gr = c.createRadialGradient(d.x - d.r * 0.35, d.y - d.r * 0.4, d.r * 0.1, d.x, d.y, d.r); gr.addColorStop(0, up ? '#B8FFE0' : '#FFD0D6'); gr.addColorStop(0.45, up ? '#3DDC97' : '#FF6B7A'); gr.addColorStop(1, up ? '#0E5C3C' : '#6E1826');
      c.globalAlpha = sel && sel !== d.g.k ? 0.3 : 0.92; c.fillStyle = gr; c.shadowColor = up ? '#3DDC97' : '#FF6B7A'; c.shadowBlur = sel === d.g.k ? 22 : 10; c.beginPath(); c.arc(d.x, d.y, d.r, 0, 6.3); c.fill(); c.shadowBlur = 0; if (sel === d.g.k){ c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke(); } c.globalAlpha = 1; }
    c.font = '600 10.5px Inter, sans-serif'; c.textAlign = 'center'; for (const d of dots.slice(0, 7)){ const s = String(d.g.k).slice(0, 22), hw = c.measureText(s).width / 2, tx = Math.max(hw + 4, Math.min(w - hw - 4, d.x)), ty = Math.max(12, d.y - d.r - 7); c.lineWidth = 3; c.strokeStyle = 'rgba(6,10,18,.85)'; c.strokeText(s, tx, ty); c.fillStyle = '#E6EEFF'; c.fillText(s, tx, ty); }
    this.bdots = dots; cv.onmousemove = e => { const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, d = this.bdots.slice().reverse().find(q => (q.x - x) ** 2 + (q.y - y) ** 2 <= q.r * q.r); cv.style.cursor = d ? 'pointer' : '';
      I.tip(document.getElementById('tmiBTip'), d ? '<b>' + I.esc(d.g.k) + '</b><span>' + d.g.n + ' trades · ' + Math.round(100 * d.g.w / d.g.n) + '% won</span><span class="' + I.cls(d.g.net) + '">net ' + I.sg(d.g.net, 0) + ' · ' + I.sg(d.g.net / d.g.n, 2) + ' a trade</span>' : '', x, y); };
    cv.onmouseleave = () => I.tip(document.getElementById('tmiBTip'), '');
    cv.onclick = e => { const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, d = this.bdots.slice().reverse().find(q => (q.x - x) ** 2 + (q.y - y) ** 2 <= q.r * q.r); if (!d) return; I.f.sig = I.f.sig === d.g.k ? '' : d.g.k; I._sig = ''; I.paint(); }; },
  /* time in the trade against its result: a dot a trade */
  scatter(I, list){ const cv = document.getElementById('tmiScat'); if (!cv) return; const H = 260, { c, w } = I.fit(cv, H); c.clearRect(0, 0, w, H); if (!list.length){ c.fillStyle = I.C.dim; c.font = '12px Inter, sans-serif'; c.fillText('No trade matches these filters.', 14, 26); return; }
    const useR = list.some(t => t.r != null), val = t => useR ? Math.max(-5, Math.min(5, t.r == null ? 0 : t.r)) : t.pnl, vs = list.map(val), vMax = Math.max(1e-9, ...vs.map(Math.abs)), mins = list.map(t => Math.max(1, I.meta(t).ms / 60000)), lMax = Math.log10(Math.max(10, ...mins)), L = 46, R = w - 12, T = 12, B = H - 26;
    const X = m => L + Math.log10(m) / lMax * (R - L), Y = v => T + (1 - (v / vMax + 1) / 2) * (B - T); c.font = '10px JetBrains Mono, monospace'; c.fillStyle = I.C.dim; c.textBaseline = 'middle'; c.strokeStyle = I.C.grid;
    for (const [m, l] of [[1, '1m'], [15, '15m'], [60, '1h'], [240, '4h'], [1440, '1d'], [10080, '1w']]){ if (Math.log10(m) > lMax) continue; const x = Math.round(X(m)) + 0.5; c.beginPath(); c.moveTo(x, T); c.lineTo(x, B); c.stroke(); c.textAlign = 'center'; c.fillText(l, x, B + 12); }
    const y0 = Math.round(Y(0)) + 0.5; c.strokeStyle = '#2A3B5C'; c.beginPath(); c.moveTo(L, y0); c.lineTo(R, y0); c.stroke(); c.textAlign = 'right'; c.fillText((useR ? '+' + vMax.toFixed(0) + 'R' : I.sg(vMax, 0)), L - 6, T + 4); c.fillText(useR ? '−' + vMax.toFixed(0) + 'R' : I.sg(-vMax, 0), L - 6, B - 4);
    const dots = list.map((t, i) => ({ t, x: X(mins[i]), y: Y(vs[i]) }));
    if (this.look('scat') === '3d'){ const rr = list.length > 400 ? 4.2 : 5.6;   /* each trade a lit ball with its shadow on the floor below it */
      c.fillStyle = 'rgba(0,0,0,.35)'; for (const d of dots){ c.beginPath(); c.ellipse(d.x + 2, d.y + rr + 1.5, rr * 0.9, rr * 0.32, 0, 0, 6.3); c.fill(); }
      for (const d of dots.slice().sort((a, b) => a.y - b.y)){ const up = d.t.pnl > 0, g = c.createRadialGradient(d.x - rr * 0.35, d.y - rr * 0.4, rr * 0.1, d.x, d.y, rr); g.addColorStop(0, up ? '#C8FFE6' : '#FFD6DB'); g.addColorStop(0.5, up ? '#3DDC97' : '#FF6B7A'); g.addColorStop(1, up ? '#0E5C3C' : '#6E1826');
        c.fillStyle = g; c.shadowColor = up ? 'rgba(61,220,151,.6)' : 'rgba(255,107,122,.6)'; c.shadowBlur = 6; c.beginPath(); c.arc(d.x, d.y, rr, 0, 6.3); c.fill(); } c.shadowBlur = 0; }
    else for (const d of dots){ const up = d.t.pnl > 0; c.fillStyle = up ? 'rgba(61,220,151,.75)' : 'rgba(255,107,122,.75)'; c.beginPath(); c.arc(d.x, d.y, 3.6, 0, 6.3); c.fill(); }
    this.sdots = dots; cv.onmousemove = e => { const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let best = null, bd = 64; for (const d of this.sdots){ const q = (d.x - x) ** 2 + (d.y - y) ** 2; if (q < bd){ bd = q; best = d; } } cv.style.cursor = best ? 'pointer' : ''; this._sdot = best;
      I.tip(document.getElementById('tmiSTip'), best ? '<b>' + I.esc(I.sym(best.t.sym)) + ' ' + (best.t.dir > 0 ? '▲' : '▼') + '</b><span>' + I.esc(best.t.botName || best.t.bot) + '</span><span>' + this.dur(I.meta(best.t).ms) + ' · <b class="' + I.cls(best.t.pnl) + '">' + I.sg(best.t.pnl, I.f.src === 'live' ? 2 : 0) + (best.t.r != null ? ' · ' + I.sg(best.t.r, 2, 'R') : '') + '</b></span>' : '', x, y); };
    cv.onmouseleave = () => { this._sdot = null; I.tip(document.getElementById('tmiSTip'), ''); }; cv.onclick = () => { if (this._sdot) this.toReplay(this._sdot.t.id); }; },

  /* the menus, the dates, the search, the rules, dragging a section, the journey's slider, zoom and blocks */
  wire(I, body){ const host = I.host; if (host && !host._dpw){ host._dpw = true;
      host.addEventListener('change', e => { const el = e.target; if (el.closest('[data-if]')){ const k = el.dataset.if; I.f[k] = el.value; if (k === 'from' || k === 'to') I.f.period = I.f.from || I.f.to ? 'custom' : 'all'; I._sig = ''; I.paint(); return; }
        const S = this.st(); if (el.hasAttribute('data-rk')){ const r = S.rules[+el.dataset.rk]; if (r){ const was = (this.RF[r.k] || [])[1]; r.k = el.value; const now = (this.RF[r.k] || [])[1]; if (was !== now){ r.op = now === 'n' ? '>' : 'has'; r.v = ''; } this.keep(); I._sig = ''; I.paint(); } return; }
        if (el.hasAttribute('data-ro')){ const r = S.rules[+el.dataset.ro]; if (r){ r.op = el.value; this.keep(); I._sig = ''; I.paint(); } } });
      host.addEventListener('input', e => { if (e.target.matches('[data-iq]')){ clearTimeout(this._qt); const v = e.target.value; this._qt = setTimeout(() => { this._q = true; I.f.q = v.trim(); I._sig = ''; I.paint(); setTimeout(() => { this._q = false; }, 50); }, 280); }
        else if (e.target.matches('[data-rv]')){ const r = this.st().rules[+e.target.dataset.rv]; if (!r) return; r.v = e.target.value; this.keep(); clearTimeout(this._rt); this._rt = setTimeout(() => { I._sig = ''; I.paint(); }, 380); }
        else if (e.target.id === 'tmiJSeek'){ if (this.play){ cancelAnimationFrame(this.play); this.play = 0; const b = document.getElementById('tmiJPlay'); if (b) b.textContent = '▶'; } this.setCur(+e.target.value); } });
      /* one click on a section's title folds it; a double-click folds every section, or opens them all again */
      const title = e => { const h = e.target.closest && e.target.closest('.tmiSec > .tmiSecIn > .tmiCard:not(.tmiFolded) > h3');   /* a folded card opens by its own press */ if (!h || e.target.closest('button, a, input, select, textarea, label')) return null; return h; };
      host.addEventListener('click', e => { const h = title(e); if (!h) return; const id = h.closest('.tmiSec').dataset.sec; clearTimeout(this._ft); this._ft = setTimeout(() => this.act(I, 'sec', 'fold|' + id), 220); });
      host.addEventListener('dblclick', e => { const h = title(e); if (!h) return; clearTimeout(this._ft); e.preventDefault(); const S = this.st(), shown = this.order().filter(id => !S.hide[id]), open = shown.some(id => !S.fold[id]); this.act(I, 'secs', open ? 'fold' : 'open'); });
      host.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.tmiFolded[data-i], .tmiSec > .tmiSecIn > .tmiCard:not(.tmiFolded) > h3')){ e.preventDefault(); if (e.target.matches('h3')){ const id = e.target.closest('.tmiSec').dataset.sec; this.act(I, 'sec', 'fold|' + id); } else e.target.click(); } if (e.key === 'Enter' && e.target.matches('[data-vn]')){ e.preventDefault(); const k = host.querySelector('[data-i="view:keep"]'); if (k) k.click(); } });
      host.addEventListener('click', e => { const b = e.target.closest('[data-i^="wh:"]'); if (!b) return; e.stopPropagation(); const [dw, hh] = b.dataset.i.slice(3).split('|'); const same = I.f.dow === dw && I.f.hour === hh; I.f.dow = same ? '' : dw; I.f.hour = same ? '' : hh; I._sig = ''; I.paint(); }, true);
      /* a section is dragged by its ⠿ handle and dropped before or after another */
      host.addEventListener('pointerdown', e => { const g = e.target.closest('[data-secgrip]'); if (!g) return; const s = g.closest('.tmiSec'); if (s) s.draggable = true; });
      host.addEventListener('dragstart', e => { const s = e.target.closest && e.target.closest('.tmiSec[draggable="true"]'); if (!s) return; this._dg = s.dataset.sec; s.classList.add('dragging'); try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', s.dataset.sec); } catch(_){} });
      host.addEventListener('dragover', e => { if (!this._dg) return; const s = e.target.closest && e.target.closest('.tmiSec'); host.querySelectorAll('.tmiSec.dropA, .tmiSec.dropB').forEach(x => x.classList.remove('dropA', 'dropB')); if (!s || s.dataset.sec === this._dg) return; e.preventDefault(); const r = s.getBoundingClientRect(), after = (e.clientX - r.left) / r.width + (e.clientY - r.top) / r.height > 1; s.classList.add(after ? 'dropA' : 'dropB'); this._dt = [s.dataset.sec, after]; });
      host.addEventListener('drop', e => { if (!this._dg || !this._dt) return; e.preventDefault(); const [to, after] = this._dt, id = this._dg, o = this.order(); o.splice(o.indexOf(id), 1); o.splice(o.indexOf(to) + (after ? 1 : 0), 0, id); this.st().order = o; this.keep(); this._dg = null; this._dt = null; I._sig = ''; I.paint(); });
      host.addEventListener('pointerup', () => { if (!this._dg) host.querySelectorAll('.tmiSec[draggable="true"]').forEach(x => { x.draggable = false; }); });
      host.addEventListener('dragend', () => { this._dg = null; this._dt = null; host.querySelectorAll('.tmiSec').forEach(x => { x.draggable = false; x.classList.remove('dragging', 'dropA', 'dropB'); }); }); }
    const cv = document.getElementById('tmiJ2'); if (!cv) return; const at = x => { const g = this.geo; if (!g || x < 6 || x > g.W) return -1; return Math.max(g.va, Math.min(g.vb, g.va + Math.floor((x - 6) / g.cw))); }, px = e => e.clientX - cv.getBoundingClientRect().left;
    let pan = null;
    cv.onpointerdown = e => { if (e.button !== 0) return; this._jfocus = true; const g = this.geo; pan = { x: e.clientX, a: g ? g.va : 0, b: g ? g.vb : 0, moved: false }; try { cv.setPointerCapture(e.pointerId); } catch(_){} };
    cv.onpointermove = e => { const J = this.J, r = cv.getBoundingClientRect();
      if (pan && J){ const g = this.geo, dx = e.clientX - pan.x; if (Math.abs(dx) > 4) pan.moved = true; if (pan.moved && g && !(pan.a === 0 && pan.b === J.pts.length - 1)){ const n = J.pts.length, m = pan.b - pan.a + 1, sh = Math.round(-dx / g.cw); let a = Math.max(0, Math.min(n - m, pan.a + sh)); this.jz = { n, k: this._jk, a, b: a + m - 1 }; this.draw2(); } cv.style.cursor = pan.moved ? 'grabbing' : 'pointer'; I.tip(document.getElementById('tmiJTip'), ''); return; }
      const i = at(px(e)); cv.style.cursor = i >= 0 ? 'pointer' : ''; if (i < 0 || !J){ I.tip(document.getElementById('tmiJTip'), ''); return; } const p = J.pts[i], money = I.f.src === 'live' ? 2 : 0;
      if (J.inside){ const T = this.T, ch = (p.c - T.entry) / T.entry * 100 * T.dir, fx = v => typeof Autopsy !== 'undefined' && Autopsy.px ? Autopsy.px(v) : String(v);
        I.tip(document.getElementById('tmiJTip'), '<b>' + this.jWhen(p.t, true) + '</b><span>open ' + fx(p.o) + ' · high ' + fx(p.h) + '</span><span>low ' + fx(p.l) + ' · close ' + fx(p.c) + '</span><span>' + (i < J.iE ? 'before the entry' : i > J.iX ? 'after the exit' : 'candle ' + (i - J.iE + 1) + ' of the trade · <b class="' + I.cls(ch) + '">' + I.sg(ch, 2, '%') + '</b>') + '</span><span>press: the king walks here</span>', e.clientX - r.left, e.clientY - r.top); return; }
      I.tip(document.getElementById('tmiJTip'), J.byDay ? '<b>' + new Date(p.t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) + '</b><span>' + p.n + ' trades · <b class="' + I.cls(p.net) + '">' + I.sg(p.net, money) + '</b></span><span>running ' + I.sg(p.c, money) + ' · press: this day</span>'
        : '<b>' + I.esc(I.sym(p.trade.sym)) + ' ' + (p.trade.dir > 0 ? '▲' : '▼') + '</b><span>' + I.esc(p.trade.botName || p.trade.bot) + ' · ' + I.esc(I.meta(p.trade).sig) + '</span><span><b class="' + I.cls(p.net) + '">' + I.sg(p.net, money) + '</b> · running ' + I.sg(p.c, money) + '</span><span>press: the king walks here · ▶ opens it in the Replay</span>', e.clientX - r.left, e.clientY - r.top); };
    cv.onpointerup = e => { const p = pan; pan = null; cv.style.cursor = ''; if (!p || p.moved) return; const i = at(px(e)); if (i < 0 || !this.J) return; if (this.J.inside){ this.setCur(i); return; } this._pickOn = true; this.setCur(i); this.pick(); };
    cv.onpointerleave = () => { this._jfocus = false; if (!pan) I.tip(document.getElementById('tmiJTip'), ''); };
    cv.addEventListener('wheel', e => { if (!(e.ctrlKey || this._jfocus) || !this.geo) return; e.preventDefault(); const g = this.geo, fx = Math.max(0, Math.min(1, (px(e) - 6) / (g.W - 12))); this.zoomJ(e.deltaY < 0 ? 'in' : 'out', fx); }, { passive: false });
    cv.addEventListener('dblclick', e => { e.preventDefault(); const g = this.geo; if (!g) return; this.zoomJ('in', Math.max(0, Math.min(1, (px(e) - 6) / (g.W - 12)))); }); },
};
window.DeepPlus = D;
(function start(n){ if (D.init() || n > 60) return; setTimeout(() => start(n + 1), 250); })(0);
/* many parts of the page send a resize now and then without anything changing size: only a real change of width
   is acted on, and then the pictures are redrawn where they are (the page is built again only when the columns change) */
addEventListener('resize', () => { clearTimeout(D._rz); D._rz = setTimeout(() => { const body = document.getElementById('tmiBody'); if (!document.getElementById('tmiBoard') || !D.I || !body) return; const w = body.clientWidth; if (!w || Math.abs(w - (D._w || 0)) < 4) return; D._w = w; D.I.paint(); if (document.getElementById('tmiBoard')) D.repaintPics(); }, 220); });
})();
