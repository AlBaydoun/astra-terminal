/* ASTRA · the live map: which platform trades each bot live.
   Per bot: Off, JustMarkets (JM), Binance (BN) or Both (crypto BUY signals that have a Binance Spot
   pair go to Binance, every other signal to JustMarkets); every bot starts on JustMarkets, which is
   what happens today. Optional exceptions per bot AND instrument, with one switch that turns them all
   on or off (they stay saved when off). An exception wins over the bot's own choice.
   Two modes, chosen in Settings → Live map (saved as `enforce` in astra_live_map, off by default):
   - WATCHING: a pure pass-through around Live.submit (same arguments, result and errors); it only
     writes down what the map WOULD have done next to what really happened.
   - IN FORCE (the user's choice, 2026-12-06): a decision the map sends to Binance goes to BnLive
     (js/tmbnlive.js, the live Binance link, with the live desk's own gates and settings); one the
     map skips (Off, or a sell on Binance-only) is refused and written down; everything for
     JustMarkets goes to Live.submit exactly as before. It never arms a bot or changes a limit.
   Approved storage (2026-12-05): astra_live_map (the choices) and astra_live_map_log (the last 200). */
const LiveMap = {
  KEY: 'astra_live_map', LKEY: 'astra_live_map_log', MAX: 200,
  NAMES: { off: 'Off', JM: 'JustMarkets', BN: 'Binance', both: 'Both' },
  VENUES: ['off', 'JM', 'BN', 'both'],
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  get(k, d){ try { return typeof lsGet === 'function' ? lsGet(k, d) : JSON.parse(localStorage.getItem(k)) || d; } catch(e){ return d; } },
  put(k, v){ try { if (typeof lsSet === 'function') return lsSet(k, v); localStorage.setItem(k, JSON.stringify(v)); return true; } catch(e){ return false; } },

  /* ---------- the saved choices ---------- */
  map(){ if (this._m) return this._m; const o = this.get(this.KEY, null) || {}, ok = v => this.VENUES.includes(v);
    const bots = {}; Object.entries(o.bots || {}).forEach(([id, v]) => { if (ok(v)) bots[id] = v; });
    const rows = (Array.isArray(o.inst && o.inst.rows) ? o.inst.rows : []).filter(r => r && r.bot && r.sym && ok(r.venue)).slice(0, 300);
    return (this._m = { v: 1, bots, inst: { on: !!(o.inst && o.inst.on), rows }, enforce: !!o.enforce }); },
  save(m){ this._m = m; if (!this.put(this.KEY, m) && typeof toast === 'function') toast('The live map could not be saved', 'error'); this.repaint(); },
  setBot(id, v){ const m = this.map(); if (v === 'JM') delete m.bots[id]; else m.bots[id] = v; this.save(m); },
  /* every bot in the list (or in the current search) at once */
  setAll(v){ if (!this.VENUES.includes(v)) return; const m = this.map(), q = (this._q || '').toLowerCase();
    this.bots().filter(b => !q || String(b.name || b.id).toLowerCase().includes(q) || String(b.id).toLowerCase().includes(q)).forEach(b => { if (v === 'JM') delete m.bots[b.id]; else m.bots[b.id] = v; }); this.save(m); },
  setInstOn(on){ const m = this.map(); m.inst.on = !!on; this.save(m); },
  enforced(){ return !!this.map().enforce; },
  setEnforce(on){ const m = this.map(); m.enforce = !!on; this.save(m); this._armE = false; if (typeof Live !== 'undefined' && Live.audit) Live.audit('live-map', on ? 'Live map put IN FORCE: Binance-routed trades go to the Binance live link, Off is enforced' : 'Live map back to WATCHING: every trade goes to JustMarkets as before'); },
  addRow(bot, sym, venue){ const m = this.map(); m.inst.rows = m.inst.rows.filter(r => !(r.bot === bot && this.same(r.sym, sym))); m.inst.rows.push({ bot, sym, venue, at: Date.now() }); this.save(m); },
  delRow(i){ const m = this.map(); m.inst.rows.splice(i, 1); this.save(m); },

  /* ---------- instruments on both platforms ---------- */
  base(s){ return String(s || '').replace(/\.[A-Za-z]{1,4}$/, '').toUpperCase(); },
  item(sym){ if (typeof BROKER === 'undefined' || !BROKER.map) return null; const b = this.base(sym);
    return BROKER.map[sym] || Object.values(BROKER.map).find(i => this.base(i.sym) === b) || null; },
  pairOf(sym){ const v = typeof Venue !== 'undefined' ? Venue.of(sym) : ''; if (v === 'BN' || (!v && /USDT$/.test(sym))) return sym;
    const i = this.item(sym); return i && /USDT$/.test(i.feed || '') ? i.feed : null; },
  jmOf(sym){ const v = typeof Venue !== 'undefined' ? Venue.of(sym) : ''; if (v === 'JM') return sym;
    if (typeof BROKER === 'undefined' || !BROKER.map) return null; const i = Object.values(BROKER.map).find(x => x.feed === sym); return i ? i.sym : null; },
  same(a, b){ if (a === b) return true; if (this.base(a) === this.base(b)) return true; const p = this.pairOf(a); return !!p && p === this.pairOf(b); },
  label(sym){ const b = typeof baseAsset === 'function' ? baseAsset(sym) : sym; return this.base(b).replace(/USDT$/, ''); },

  /* ---------- where would this signal go? ---------- */
  route(botId, sym, dir){ const m = this.map(); let venue = m.bots[botId] || 'JM', source = m.bots[botId] ? 'bot' : 'default';
    if (m.inst.on){ const r = m.inst.rows.find(x => x.bot === botId && this.same(x.sym, sym)); if (r){ venue = r.venue; source = 'exception'; } }
    const out = { venue, source };
    if (venue === 'off') return Object.assign(out, { would: 'skip', why: 'the map says Off for this ' + (source === 'exception' ? 'bot on this instrument' : 'bot') });
    if (venue === 'JM'){ const t = this.jmOf(sym); return t ? Object.assign(out, { would: 'JM', target: t }) : Object.assign(out, { would: 'skip', why: 'JustMarkets has no instrument for ' + this.label(sym) }); }
    const p = this.pairOf(sym);
    if (venue === 'both'){ if (p && dir > 0) return Object.assign(out, { would: 'BN', target: p, why: 'a crypto buy: Binance' });
      const t = this.jmOf(sym); if (t) return Object.assign(out, { would: 'JM', target: t, why: p ? 'a crypto sell: Binance Spot can’t short, so JustMarkets' : 'not crypto: JustMarkets' });
      return Object.assign(out, { would: 'skip', why: 'JustMarkets has no instrument for ' + this.label(sym) + (p ? ' and Binance Spot can’t sell short' : '') }); }
    if (!p) return Object.assign(out, { would: 'skip', why: 'Binance has no Spot pair for ' + this.label(sym) + ' (Binance is crypto only)' });
    if (dir < 0) return Object.assign(out, { would: 'skip', target: p, why: 'Binance Spot can’t sell short' });
    return Object.assign(out, { would: 'BN', target: p }); },

  /* ---------- the dry-run log ---------- */
  log(){ if (!this._log){ const a = this.get(this.LKEY, []); this._log = Array.isArray(a) ? a.slice(0, this.MAX) : []; } return this._log; },
  keepLog(){ clearTimeout(this._lt); this._lt = setTimeout(() => { this.put(this.LKEY, this.log().slice(0, this.MAX)); }, 2000); },
  happened(res, err){ if (err) return { k: 'err', t: 'error: ' + ((err && err.message) || err) };
    if (!res) return { k: 'none', t: 'no answer' };
    if (res.mapSkip) return { k: 'skipped', t: 'not sent: the map says ' + (res.reason || 'skip') };
    const V = res.venue === 'BN' ? 'Binance' : 'JustMarkets';
    if (res.shadow) return { k: 'shadow', v: res.venue || 'JM', t: 'recorded in SHADOW for ' + V + ' (nothing sent)' };
    if (res.result) return res.ok ? { k: 'sent', v: res.venue || 'JM', t: 'sent to ' + V } : { k: 'fail', v: res.venue || 'JM', t: 'sent to ' + V + ', refused there' };
    if (res.venue === 'BN' && !res.ok) return { k: 'refused', v: 'BN', t: 'not sent to Binance: ' + (res.reason || '?') };
    return res.ok ? { k: 'ok', t: 'passed the live desk' } : { k: 'refused', t: 'the live desk refused: ' + (res.reason || '?') }; },
  note(bot, sig, r, res, err){ const h = this.happened(res, err), went = h.k === 'shadow' || h.k === 'sent' || h.k === 'fail' || h.k === 'ok';
    const e = { at: Date.now(), bot: bot.id, botName: bot.name || bot.id, sym: sig.sym, dir: sig.dir > 0 ? 1 : -1, tf: sig.tf || '',
      venue: r.venue, source: r.source, would: r.would, target: r.target || '', why: r.why || '', did: h.t, didK: h.k,
      differs: h.k === 'skipped' ? false : went ? r.would !== (h.v || 'JM') : r.would !== 'skip' && h.k === 'refused' ? null : false };
    const L = this.log(); L.unshift(e); if (L.length > this.MAX) L.length = this.MAX; this.keepLog(); this.repaint(); },
  clearLog(){ this._log = []; this.put(this.LKEY, []); this.repaint(); },

  /* ---------- watching the live desk (pure pass-through) ---------- */
  wrap(){ if (typeof Live === 'undefined' || !Live.submit || Live.submit._lm) return false; Live.submit = this.make(Live.submit); return true; },
  /* the map says no: written down like any refused live decision (the desk counts it once per bot and pair) */
  skip(bot, sig, r){ const why = 'the live map says ' + (r.why || 'skip');
    try { if (typeof Live !== 'undefined'){ Live.load(); const desk = typeof LiveDesk !== 'undefined' && !!(Live.state.armed[bot.id] || {}).desk;
      if (desk) LiveDesk.saw(bot, sig);
      Live.record({ bot: bot.id, botName: bot.name, sym: sig.sym, dir: sig.dir, sent: false, refused: why, at: Date.now() });
      if (desk) LiveDesk.refused(bot, sig, why, 'map', false); } } catch(e){}
    return { ok: false, reason: r.why || 'skip', mapSkip: true }; },
  /* the watcher around a submit function: calls it unchanged (or, in force, routes it) and returns its promise */
  make(o){ const M = this;
    const w = function(bot, sig){ let r = null; try { if (bot && sig) r = M.route(bot.id, sig.sym, sig.dir); } catch(e){}
      let p;
      if (r && M.enforced() && r.would === 'BN' && typeof BnLive !== 'undefined' && BnLive.submit) p = BnLive.submit(bot, sig, r);
      else if (r && M.enforced() && r.would === 'skip') p = Promise.resolve(M.skip(bot, sig, r));
      else if (r && M.enforced() && typeof BnLive !== 'undefined' && BnLive.holds && BnLive.holds(sig.sym)) p = Promise.resolve(M.skip(bot, sig, Object.assign({}, r, { why: 'the same coin is already live on Binance (' + BnLive.holds(sig.sym).symbol + ')' })));
      else p = o.apply(this, arguments);
      if (r) Promise.resolve(p).then(res => { try { M.note(bot, sig, r, res, null); } catch(e){} }, err => { try { M.note(bot, sig, r, null, err); } catch(e){} });
      return p; };
    w._lm = true; w._orig = o; return w; },

  /* ---------- Settings → Live map ---------- */
  bots(){ const list = typeof BOTS !== 'undefined' ? BOTS : [], S = typeof TmSettings !== 'undefined' && TmSettings.strategy ? b => TmSettings.strategy(b) : b => !!b && !b.manual && !b.liveManual;
    return list.filter(b => S(b) && !(typeof Bots !== 'undefined' && Bots.disabled && Bots.disabled(b.id))); },
  armed(id){ try { return typeof Live !== 'undefined' && Live.armedEntry ? Live.armedEntry(id) : null; } catch(e){ return null; } },
  sig(){ const m = this.map(), L = this.log(); return JSON.stringify([m, L.length, L[0] && L[0].at, this.bots().length, this.bots().map(b => { const a = this.armed(b.id); return a ? a.mode : ''; }).join(''), this._q || '', !!this._armE]); },
  when(t){ try { return new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch(e){ return ''; } },
  tag(v){ if (v === 'both') return '<i class="vnTag jm">JM</i><i class="vnTag bn lmPlus">BN</i>'; return v === 'off' ? '<i class="lmOff">OFF</i>' : '<i class="vnTag ' + v.toLowerCase() + '">' + v + '</i>'; },
  html(){ const E = s => this.esc(s), m = this.map(), list = this.bots(), q = (this._q || '').toLowerCase();
    const seg = (key, cur) => '<span class="lmSeg" role="group">' + this.VENUES.map(v => '<button type="button" data-lm="' + E(key) + '|' + v + '" aria-pressed="' + (cur === v) + '" class="' + (cur === v ? 'on ' : '') + 'lm' + v + '">' + this.NAMES[v] + '</button>').join('') + '</span>';
    const nOff = list.filter(b => m.bots[b.id] === 'off').length, nBn = list.filter(b => m.bots[b.id] === 'BN').length, nBoth = list.filter(b => m.bots[b.id] === 'both').length;
    let h = '<div class="lmWrap">' + (m.enforce ? '<div class="lmForce on"><p><b>IN FORCE.</b> Trades the map sends to <b>Binance</b> go to the Binance live link (real money for bots in LIVE, a written note for bots in SHADOW), with the live desk’s own limits and your risk per trade. <b>Off</b> and skipped trades are not sent. Everything for JustMarkets goes exactly as before.</p><button type="button" class="crBtn" data-lm="enforce|off">Back to watching only</button></div>' : '<div class="lmForce"><p class="lmDry"><b>WATCHING ONLY.</b> The map changes nothing yet: the live desk sends everything to JustMarkets as before, and <b>Off</b> is not enforced. It writes down what it <i>would</i> have done, below.</p><button type="button" class="crBtn go' + (this._armE ? ' lmArm' : '') + '" data-lm="enforce|on">' + (this._armE ? 'Press again: Binance trades become real for LIVE bots' : 'Put the map in force') + '</button></div>') + '' +
      '<div class="lmSum"><span><b>' + list.length + '</b> bots</span><span><b>' + (list.length - nOff - nBn - nBoth) + '</b> on ' + this.tag('JM') + '</span><span><b>' + nBn + '</b> on ' + this.tag('BN') + '</span><span><b>' + nBoth + '</b> on both ' + this.tag('both') + '</span><span><b>' + nOff + '</b> ' + this.tag('off') + '</span>' +
      '<input type="search" class="lmFind" data-lmq placeholder="Find a bot…" value="' + E(this._q || '') + '"></div>' +
      '<div class="lmAll"><span>Every bot' + (q ? ' in this search' : '') + ':</span>' + this.VENUES.map(v => '<button type="button" class="crBtn" data-lm="all|' + v + '">' + (v === 'both' ? 'Both platforms' : v === 'off' ? 'Off' : this.NAMES[v] + ' only') + '</button>').join('') + '</div><div class="lmBots">';
    list.filter(b => !q || String(b.name || b.id).toLowerCase().includes(q) || String(b.id).toLowerCase().includes(q)).forEach(b => { const cur = m.bots[b.id] || 'JM', a = this.armed(b.id);
      const st = a ? (a.mode === 'live' ? '<u class="lmLive">LIVE</u>' : '<u class="lmShadow">SHADOW</u>') : '<u class="lmNo">not armed</u>';
      const hint = cur === 'both' ? 'crypto buys → Binance, everything else → JustMarkets' : cur === 'BN' ? 'crypto buys only; everything else would be skipped' : cur === 'off' ? 'would never trade live' : 'as today';
      h += '<div class="lmBot"><div><b>' + E(b.name || b.id) + '</b>' + st + '<small>' + E(hint) + '</small></div>' + seg('bot:' + b.id, cur) + '</div>'; });
    h += '</div>';
    /* exceptions */
    const opts = list.map(b => '<option value="' + E(b.id) + '">' + E(b.name || b.id) + '</option>').join('');
    const inst = [...new Set([...(typeof BROKER !== 'undefined' && BROKER.LIST ? BROKER.LIST.map(x => x[0]) : []), ...((typeof STORE !== 'undefined' && STORE.universe) || []).slice(0, 400)])];
    h += '<div class="lmInst ' + (m.inst.on ? 'on' : '') + '"><header><h4>Exceptions per instrument</h4><button type="button" class="lmSwitch" data-lm="inst|' + (m.inst.on ? 'off' : 'on') + '" aria-pressed="' + m.inst.on + '"><i></i>' + (m.inst.on ? 'On' : 'Off') + '</button></header>' +
      '<p>' + (m.inst.on ? 'On: an exception below wins over its bot’s choice.' : 'Off: the exceptions below are kept but ignored; every bot follows its own choice.') + ' Bitcoin as a JustMarkets CFD and as the Binance pair count as the same instrument.</p>';
    if (m.inst.rows.length) h += '<div class="lmRows">' + m.inst.rows.map((r, i) => { const b = (typeof BOT_BY_ID !== 'undefined' && BOT_BY_ID[r.bot]) || null, rt = this.route(r.bot, r.sym, 1);
      return '<div class="lmRow"><b>' + E(b ? b.name : r.bot) + '</b><span>' + E(this.label(r.sym)) + (typeof Venue !== 'undefined' ? Venue.tag(r.sym) : '') + '</span><span>→ ' + this.tag(r.venue) + '</span><small>' + E(r.venue === 'both' ? (this.pairOf(r.sym) ? 'buys → Binance, sells → JustMarkets' : 'not on Binance: all to JustMarkets') + (m.inst.on ? '' : ' · kept, not in use') : r.venue === 'BN' && !this.pairOf(r.sym) ? 'Binance has no pair for it: would be skipped' : r.venue === 'JM' && !this.jmOf(r.sym) ? 'JustMarkets has no such instrument: would be skipped' : m.inst.on ? 'in use' : 'kept, not in use') + '</small><button type="button" class="lmX" data-lm="del|' + i + '" aria-label="Remove this exception">✕</button></div>'; }).join('') + '</div>';
    h += '<div class="lmAdd"><select data-lmf="bot" aria-label="Bot">' + opts + '</select><input data-lmf="sym" list="lmSyms" placeholder="Instrument, e.g. BTCUSD.m or ETHUSDT" aria-label="Instrument"><datalist id="lmSyms">' + inst.map(s => '<option value="' + E(s) + '">').join('') + '</datalist>' +
      '<select data-lmf="venue" aria-label="Platform"><option value="JM">JustMarkets</option><option value="BN">Binance</option><option value="both">Both</option><option value="off">Off</option></select><button type="button" class="crBtn go" data-lm="add|1">Add exception</button></div></div>';
    /* the dry-run log */
    const L = this.log(), diff = L.filter(e => e.differs).length;
    h += '<div class="lmLog"><header><h4>' + (m.enforce ? 'What the map did' : 'What the map would have done') + '</h4><span>' + L.length + ' decision' + (L.length === 1 ? '' : 's') + ' · <b>' + diff + '</b> would have gone differently</span>' + (L.length ? '<button type="button" class="crBtn" data-lm="clear|1">Clear the list</button>' : '') + '</header>';
    if (!L.length) h += '<p class="lmEmpty">Nothing yet. Each time an armed bot (shadow or live) brings a trade to the live desk, it appears here.</p>';
    else h += '<table class="lmTbl"><thead><tr><th>When</th><th>Bot</th><th>Trade</th><th>Map says</th><th>Would</th><th>What really happened</th></tr></thead><tbody>' + L.slice(0, 40).map(e =>
      '<tr class="' + (e.differs ? 'diff' : '') + '"><td>' + E(this.when(e.at)) + '</td><td>' + E(e.botName) + '</td><td>' + E(this.label(e.sym)) + ' <i class="' + (e.dir > 0 ? 'up' : 'dn') + '">' + (e.dir > 0 ? '▲ buy' : '▼ sell') + '</i>' + (e.tf ? ' · ' + E(e.tf) : '') + '</td><td>' + this.tag(e.venue) + (e.source === 'exception' ? ' <small>exception</small>' : '') + '</td><td>' +
      (e.would === 'skip' ? 'skip: ' + E(e.why) : 'send to ' + this.NAMES[e.would] + (e.target ? ' as ' + E(e.target) : '') + (e.venue === 'both' && e.why ? ' <small>(' + E(e.why) + ')</small>' : '')) + '</td><td>' + E(e.did) + '</td></tr>').join('') + '</tbody></table>';
    return h + '</div></div>'; },
  repaint(){ try { if (typeof TmSettings !== 'undefined' && TmSettings.paintMap) TmSettings.paintMap(); } catch(e){} },
  click(e){ const b = e.target.closest && e.target.closest('button[data-lm]'); if (!b) return; e.preventDefault(); const [k, v] = b.dataset.lm.split('|'), M = this;
    if (k.startsWith('bot:')) return this.setBot(k.slice(4), v);
    if (k === 'inst') return this.setInstOn(v === 'on');
    if (k === 'enforce'){ if (v === 'off') return this.setEnforce(false);
      if (!this._armE){ this._armE = true; clearTimeout(this._ae); this._ae = setTimeout(() => { this._armE = false; this.repaint(); }, 6000); return this.repaint(); }
      return this.setEnforce(true); }
    if (k === 'all') return this.setAll(v);
    if (k === 'del') return this.delRow(+v);
    if (k === 'clear') return this.clearLog();
    if (k === 'add'){ const w = b.closest('.lmAdd'), f = n => w.querySelector('[data-lmf="' + n + '"]'), bot = f('bot').value, sym = f('sym').value.trim().toUpperCase().replace(/\.(M|S|STD)$/, s => s.toLowerCase()), venue = f('venue').value;
      const known = sym && ((typeof Venue !== 'undefined' && Venue.of(sym)) || M.item(sym) || ((typeof STORE !== 'undefined' && STORE.universe) || []).includes(sym));
      if (!bot || !known){ if (typeof toast === 'function') toast(sym ? sym + ' is not an instrument ASTRA knows' : 'Type an instrument first', 'warn'); return; }
      this.addRow(bot, sym, venue); } },
  init(){ this.wrap(); if (this._on) return; this._on = true;
    document.addEventListener('click', e => this.click(e));
    document.addEventListener('input', e => { const t = e.target; if (!t || !t.matches || !t.matches('[data-lmq]')) return; this._q = t.value; clearTimeout(this._qt); this._qt = setTimeout(() => { this.repaint(); const n = document.querySelector('[data-lmq]'); if (n){ n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250); });
    let n = 0; const t = setInterval(() => { if (this.wrap() || ++n > 120) clearInterval(t); }, 500); },
};
if (document.readyState !== 'loading') LiveMap.init(); else document.addEventListener('DOMContentLoaded', () => LiveMap.init());
