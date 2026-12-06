/* ASTRA · one switch for Binance, and where symbol search looks.
   The switch IS MarketSources' own Binance setting (astra_market_sources_v1), the same one Market
   settings in the Classic page changes, so there is only ever one. When it is OFF, everywhere:
   - no Binance pairs, prices or sockets (MarketSources already does this);
   - no NEW Binance order: the Live map sends nothing to Binance (a "both" bot falls back to JustMarkets),
     the testnet bots stop, and an order to the testnet or real-money link is refused here before it
     leaves the page. Closing or protecting what is already open still works;
   - the Binance links don't open: not from Start & links, not from the start-everything icons, not
     when ASTRA starts (the flag is copied to the server's launch-auto.json);
   - the Binance pill hides and the account link is no longer asked every 20 seconds.
   Records, history and open positions stay, each with its BN badge.
   Search scope (astra_search_scope = all | JM | BN) is the default for symbol search and the palette;
   the search window has its own chips to change it for one search.
   It only wraps other modules at runtime. It never sends, changes or cancels an order. */
const BnSwitch = {
  SCOPE_KEY: 'astra_search_scope',
  cur: null,          // the scope inside the open search window
  _last: null,        // the last state the side effects were applied for
  _ask: 0,            // when "switch off" was pressed once
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  on(){ try { return typeof MarketSources === 'undefined' || MarketSources.binanceOn(); } catch(e){ return true; } },
  jmOn(){ try { return typeof MarketSources !== 'undefined' && MarketSources.brokerOn(); } catch(e){ return false; } },
  WHY: 'Binance is switched off in Settings → Markets',

  /* ---------- search scope ---------- */
  scopeDefault(){ try { const v = localStorage.getItem(this.SCOPE_KEY); return v === 'JM' || v === 'BN' ? v : 'all'; } catch(e){ return 'all'; } },
  setScopeDefault(v){ v = v === 'JM' || v === 'BN' ? v : 'all'; try { localStorage.setItem(this.SCOPE_KEY, v); } catch(e){} this.cur = v; this.repaint(); },
  venue(sym){ try { if (typeof Venue !== 'undefined') return Venue.of(sym); } catch(e){} return /USDT$/.test(String(sym || '')) ? 'BN' : 'JM'; },
  fits(sym, scope){ return !scope || scope === 'all' || this.venue(sym) === scope; },
  counts(){ let jm = 0, bn = 0; try { jm = MarketSources.brokerList().length; } catch(e){} try { bn = this.on() && typeof STORE !== 'undefined' ? (STORE.universe || []).length : 0; } catch(e){} return { jm, bn }; },
  scopeName(v){ return v === 'JM' ? 'JustMarkets only' : v === 'BN' ? 'Binance only' : 'Both markets'; },

  /* the chips above the search list */
  chips(){ const box = document.querySelector('#symModal .mBody'), list = document.getElementById('symList'); if (!box || !list) return;
    let c = document.getElementById('symScope'); if (!c){ c = document.createElement('div'); c.id = 'symScope'; c.className = 'symScope'; box.insertBefore(c, list);
      c.addEventListener('click', e => { const b = e.target.closest('[data-scope]'); if (!b) return; this.cur = b.dataset.scope; const i = document.getElementById('symInput'); SymbolSearch.render(i ? i.value : ''); if (i) i.focus(); }); }
    const sc = this.cur || this.scopeDefault(), n = this.counts(), on = this.on();
    const chip = (v, label, tag, sub) => '<button type="button" class="ssChip' + (sc === v ? ' on' : '') + (v === 'BN' && !on ? ' dead' : '') + '" data-scope="' + v + '" aria-pressed="' + (sc === v) + '">' + tag + '<b>' + label + '</b><small>' + sub + '</small></button>';
    c.innerHTML = '<span class="ssLbl">Search in</span>' +
      chip('all', 'Both', '', (n.jm + n.bn) + ' instruments') +
      chip('JM', 'JustMarkets', '<i class="vnTag jm">JM</i>', this.jmOn() ? n.jm + ' instruments' : 'waiting for MT5') +
      chip('BN', 'Binance', '<i class="vnTag bn">BN</i>', on ? n.bn + ' pairs' : 'switched off') +
      (sc !== this.scopeDefault() ? '<span class="ssNote">just for this search · the default is ' + this.scopeName(this.scopeDefault()).toLowerCase() + '</span>' : '');
    /* say why nothing is there, and offer the way out */
    if (list.querySelector('.srow')) return;
    let empty = list.querySelector('.empty'); if (!empty){ empty = document.createElement('div'); empty.className = 'empty'; empty.textContent = 'Nothing found.'; list.appendChild(empty); }
    if (sc === 'BN' && !on) empty.innerHTML = '<b>Binance is switched off.</b><br>Switch it on in Settings → Markets to search the Binance pairs.';
    else if (sc !== 'all') empty.innerHTML = 'Nothing found in ' + (sc === 'JM' ? 'JustMarkets' : 'Binance') + '.<br><button type="button" class="bMini" data-scope="all">Search both markets</button>';
    const b = empty.querySelector('[data-scope]'); if (b) b.addEventListener('click', () => { this.cur = 'all'; const i = document.getElementById('symInput'); SymbolSearch.render(i ? i.value : ''); }); },

  wrapSearch(){ if (typeof SymbolSearch === 'undefined') return false; if (SymbolSearch._bnsw) return true; SymbolSearch._bnsw = true;
    const S = SymbolSearch, me = this, open = S.open, render = S.render;
    S.open = function(){ me.cur = me.scopeDefault(); return open.apply(this, arguments); };
    S.render = function(q){ const MS = typeof MarketSources !== 'undefined' ? MarketSources : null, sc = me.cur || me.scopeDefault(); let list0 = null;
      if (MS && sc !== 'all'){ list0 = MS.list; MS.list = function(){ return list0.call(this).filter(s => me.fits(s, sc)); }; }
      try { return render.apply(this, arguments); } finally { if (list0) MS.list = list0; try { me.chips(); } catch(e){} try { me.kbMark(0, false); } catch(e){} } };
    return true; },

  /* the keyboard in the search window: ↑ ↓ move through the results, Enter opens the lit one.
     It listens before the search box's own Enter (which always took the first row). */
  kb: -1,
  rows(){ return [...document.querySelectorAll('#symList .srow')]; },
  kbMark(i, scroll){ const rows = this.rows(); if (!rows.length){ this.kb = -1; return; }
    this.kb = Math.max(0, Math.min(rows.length - 1, i));
    rows.forEach((r, j) => { const on = j === this.kb; r.classList.toggle('kbOn', on); r.setAttribute('aria-selected', on ? 'true' : 'false'); });
    if (scroll) rows[this.kb].scrollIntoView({ block: 'nearest' }); },
  kbKey(e){ if (!e.target || e.target.id !== 'symInput' || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
    const rows = this.rows(); if (!rows.length) return;
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key];
    if (step){ e.preventDefault(); const at = this.kb < 0 ? 0 : this.kb; this.kbMark(step === 1 && at === rows.length - 1 ? 0 : step === -1 && at === 0 ? rows.length - 1 : at + step, true); return; }
    if (e.key === 'Enter'){ const r = rows[this.kb < 0 ? 0 : Math.min(this.kb, rows.length - 1)]; if (!r) return;
      e.preventDefault(); e.stopImmediatePropagation(); App.hideModal('symModal'); SymbolSearch.cb(r.dataset.sym); } },
  kbInit(){ if (this._kbOn) return; this._kbOn = true;
    document.addEventListener('keydown', e => this.kbKey(e), true);
    document.addEventListener('mousemove', e => { const r = e.target.closest && e.target.closest('#symList .srow'); if (!r || r.classList.contains('kbOn')) return; const i = this.rows().indexOf(r); if (i >= 0) this.kbMark(i, false); }); },

  /* the palette (Ctrl+K): instruments of both markets, each with its badge, in the default scope */
  wrapPalette(){ if (typeof Face === 'undefined' || !Face.items) return false; if (Face._bnsw) return true; Face._bnsw = true;
    const me = this, items = Face.items, fill = Face.palFill;
    Face.items = function(){ const out = items.apply(this, arguments), sc = me.scopeDefault(), seen = new Set();
      const open = s => () => { this.go('chart'); typeof WorkspaceUI !== 'undefined' ? WorkspaceUI.openChart(s) : App.setSymbol(s); };
      const res = out.filter(x => { if (!x.sym) return true; if (seen.has(x.label)) return false; seen.add(x.label); x.hint = 'Instrument · JustMarkets'; return me.fits(x.label, sc) || me.venue(x.label) === ''; });
      if (me.on() && sc !== 'JM') try { for (const s of (typeof STORE !== 'undefined' && STORE.universe) || []) if (!seen.has(s)){ seen.add(s); res.push({ label: s, hint: 'Instrument · Binance', sym: true, run: open(s) }); } } catch(e){}
      return res; };
    if (fill) Face.palFill = function(){ const r = fill.apply(this, arguments);
      try { document.querySelectorAll('#tmPalList [data-i]').forEach(b => { const x = (this._shown || [])[+b.dataset.i], sp = b.querySelector('span'); if (x && x.sym && sp && !sp.querySelector('.vnTag') && typeof Venue !== 'undefined') sp.insertAdjacentHTML('beforeend', Venue.tag(x.label)); }); } catch(e){}
      return r; };
    return true; },

  /* ---------- OFF: nothing new goes to Binance ---------- */
  wrapMap(){ if (typeof LiveMap === 'undefined' || !LiveMap.route) return false; if (LiveMap._bnsw) return true; LiveMap._bnsw = true;
    const me = this, route = LiveMap.route;
    LiveMap.route = function(botId, sym){ const r = route.apply(this, arguments); if (!r || r.would !== 'BN' || me.on()) return r;
      if (r.venue === 'both'){ let t = null; try { t = this.jmOf(sym); } catch(e){} if (t) return Object.assign({}, r, { would: 'JM', target: t, why: me.WHY + ', so JustMarkets' }); }
      return Object.assign({}, r, { would: 'skip', target: undefined, why: me.WHY }); };
    return true; },
  guardFetch(){ if (window._bnswFetch || typeof window.fetch !== 'function') return; window._bnswFetch = true; const f = window.fetch, me = this;
    window.fetch = function(input, init){ try { const url = typeof input === 'string' ? input : (input && input.url) || '', m = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
        if (m === 'POST' && !me.on() && /^https?:\/\/(127\.0\.0\.1|localhost):(8646|8647)\/order(\?|$)/.test(url))
          return Promise.resolve(new Response(JSON.stringify({ ok: false, error: 'binance_off', message: me.WHY + '. Nothing was sent.' }), { status: 409, headers: { 'Content-Type': 'application/json' } }));
      } catch(e){}
      return f.apply(window, arguments); }; },
  wrapBots(){ if (typeof BnBots === 'undefined' || !BnBots.start) return false; if (BnBots._bnsw) return true; BnBots._bnsw = true;
    const me = this, start = BnBots.start;
    BnBots.start = function(){ if (!me.on()) return this.note ? this.note('skip', me.WHY + '. Switch it on there first.') : undefined; return start.apply(this, arguments); };
    return true; },
  wrapLink(){ if (typeof BinanceLink === 'undefined' || !BinanceLink.poll) return false; if (BinanceLink._bnsw) return true; BinanceLink._bnsw = true;
    const me = this, B = BinanceLink, poll = B.poll, html = B.settingsHtml, sig = B.sig;
    B.poll = function(){ if (!me.on()) return Promise.resolve(); return poll.apply(this, arguments); };
    if (html) B.settingsHtml = function(){ const h = html.apply(this, arguments); return me.on() ? h : '<div class="bnOffBar"><i class="vnTag bn">BN</i><div><b>Binance is switched off</b><span>No pairs, no prices, no new orders and no links. What is shown below is the last thing ASTRA heard. Closing what is still open keeps working.</span></div><button type="button" class="crBtn go" data-mk="goto">Markets</button></div>' + h; };
    if (sig) B.sig = function(){ return sig.apply(this, arguments) + (me.on() ? '' : '|off'); };
    return true; },

  /* ---------- tell the server, so the links don't open by themselves ---------- */
  async syncServer(){ if (location.protocol === 'file:') return; const on = this.on();
    try { const r = await fetch('/api/launch/auto', { cache: 'no-store' }); if (!r.ok) return; const j = await r.json(); if (j && j.binance === on) return;
      await fetch('/api/launch/auto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ binance: on }) });
      if (typeof Launch !== 'undefined' && Launch.auto) Launch.auto.binance = on;
    } catch(e){} },

  /* the switch changed (here, in Market settings, or in another window) */
  ready(){ return typeof MarketSources === 'undefined' || MarketSources.ready === true; },
  changed(){ if (!this.ready()) return; const on = this.on(); document.documentElement.classList.toggle('bnOff', !on);
    if (on !== this._last){ const first = this._last === null; this._last = on;
      if (!on) try { if (typeof BnBots !== 'undefined' && BnBots.on) BnBots.stop('Binance was switched off in Settings'); } catch(e){}
      if (!first || !on) this.syncServer();
      if (on && !first) try { typeof BinanceLink !== 'undefined' && BinanceLink.poll && BinanceLink.poll(true); } catch(e){} }
    this.repaint(); },
  repaint(){ try { const el = document.getElementById('crMkBody'); if (el) this.paint(el); } catch(e){}
    try { if (typeof Launch !== 'undefined' && document.getElementById('crRunBody')) Launch.paint(document.getElementById('crRunBody')); } catch(e){}
    try { if (typeof BinanceLink !== 'undefined' && BinanceLink.repaintSettings) BinanceLink.repaintSettings(); } catch(e){}
    try { const i = document.getElementById('symInput'); if (document.getElementById('symModal')?.classList.contains('show')) SymbolSearch.render(i ? i.value : ''); } catch(e){} },
  wrapSources(){ if (typeof MarketSources === 'undefined' || !MarketSources.apply) return false; if (MarketSources._bnsw) return true; MarketSources._bnsw = true;
    const me = this, apply = MarketSources.apply;
    MarketSources.apply = function(){ const r = apply.apply(this, arguments); try { me.changed(); } catch(e){} if (r && r.then) r.then(() => me.repaint(), () => me.repaint()); return r; };
    return true; },

  async set(on){ if (typeof MarketSources === 'undefined') return; this._ask = 0;
    if (!!on === this.on()) return this.repaint();
    await MarketSources.setBinance(!!on);
    if (typeof toast === 'function') toast(on ? 'Binance is on: pairs, prices and the Binance links are back' : 'Binance is off everywhere. Open Binance positions can still be closed', on ? 'ok' : 'warn'); },

  /* ---------- Settings → Markets ---------- */
  places(){ const on = this.on(); let bots = false; try { bots = typeof BnBots !== 'undefined' && !!BnBots.on; } catch(e){}
    return [
      ['Pairs and prices', on ? 'Binance pairs stream in watchlists, screener, heatmap and the ticker' : 'hidden, no Binance connection at all'],
      ['Symbol search and Ctrl+K', on ? 'Binance pairs found, with their BN badge' : 'only JustMarkets instruments'],
      ['Bots on Binance', on ? 'the Live map can send a bot to Binance' : 'nothing new to Binance; a bot set to both goes to JustMarkets'],
      ['Testnet bots', on ? (bots ? 'running' : 'ready, start them in Settings → Binance') : 'stopped, and cannot start'],
      ['Real-money Binance orders', on ? 'only through the typed ticket, as always' : 'refused before they leave ASTRA'],
      ['Links on this PC', on ? 'open from Start & links and when ASTRA starts' : 'not opened, not even by the start-everything icons'],
      ['Account pill', on ? 'shown next to JustMarkets' : 'hidden'],
    ]; },
  paint(el){ const on = this.on(), jm = this.jmOn(), n = this.counts(), sc = this.scopeDefault(), asking = this._ask && Date.now() - this._ask < 6000;
    const ln = this.lineState(), sig = JSON.stringify([on, jm, n, sc, asking, ln]); if (el.dataset.sig === sig) return; el.dataset.sig = sig;
    const seg = (v, label, tag) => '<button type="button" class="mkSeg' + (sc === v ? ' on' : '') + (v === 'BN' && !on ? ' dead' : '') + '" data-mk="scope:' + v + '" aria-pressed="' + (sc === v) + '">' + tag + '<b>' + label + '</b></button>';
    el.innerHTML =
      '<div class="mkVenues">' +
        '<div class="mkVenue jm' + (jm ? ' up' : '') + '"><i class="vnTag jm">JM</i><div><b>JustMarkets</b><span>' + (jm ? n.jm + ' instruments from your MetaTrader 5 account' : 'waiting for the MetaTrader link') + '</span></div><em>' + (jm ? 'connected' : 'not connected') + '</em></div>' +
        '<div class="mkVenue bn' + (on ? ' up' : ' off') + '"><i class="vnTag bn">BN</i><div><b>Binance</b><span>' + (on ? n.bn + ' Spot pairs · testnet and real money through their links' : 'switched off everywhere in ASTRA') + '</span></div>' +
          '<button type="button" class="mkSwitch' + (on ? ' on' : '') + (asking ? ' ask' : '') + '" data-mk="bn" role="switch" aria-checked="' + on + '" title="' + (on ? 'Switch Binance off everywhere' : 'Switch Binance on') + '"><i></i><span>' + (asking ? 'Press again: OFF' : on ? 'ON' : 'OFF') + '</span></button></div>' +
      '</div>' +
      (asking ? '<p class="mkAsk">Press the switch again within 6 seconds to switch Binance off everywhere. Open Binance positions keep their stop and target and can still be closed.</p>' : '') +
      '<div class="mkScope"><div><b>Search looks in</b><span>The default for symbol search and Ctrl+K. Every pair keeps its badge.</span></div><div class="mkSegs">' +
        seg('all', 'Both', '') + seg('JM', 'JustMarkets', '<i class="vnTag jm">JM</i>') + seg('BN', 'Binance', '<i class="vnTag bn">BN</i>') + '</div></div>' +
      (sc === 'BN' && !on ? '<p class="mkAsk soft">Search is set to Binance only, but Binance is off, so search finds nothing until you switch it on or pick another market.</p>' : '') +
      this.lineHtml(ln, on) +
      '<div class="mkPlaces"><div class="mkPlacesHead">What the Binance switch controls</div>' + this.places().map(p => '<div class="mkPlace' + (on ? ' on' : '') + '"><i></i><b>' + p[0] + '</b><span>' + p[1] + '</span></div>').join('') + '</div>' +
      '<p class="mkFoot">The same switch as Market settings in the Classic look. Trades, history and the Binance key stay saved while it is off.</p>'; },
  lineState(){ if (typeof Strip === 'undefined' || !Strip.cfg) return null; const c = Strip.cfg(); let n = 0; try { n = Strip.on() && Strip.el ? Strip.el.querySelectorAll('.tsChip').length : 0; } catch(e){}
    return { on: Strip.on(), scope: c.scope, bn: c.bn, jm: Strip.brokers ? Strip.brokers().length : 0, bnN: Strip.binance ? Strip.binance().length : 0 }; },
  lineHtml(ln, bnOn){ if (!ln) return '';
    const seg = (v, label, tag) => '<button type="button" class="mkSeg' + (ln.scope === v ? ' on' : '') + (v === 'BN' && !bnOn ? ' dead' : '') + '" data-mk="line:' + v + '" aria-pressed="' + (ln.scope === v) + '">' + tag + '<b>' + label + '</b></button>';
    const num = v => '<button type="button" class="mkSeg' + (ln.bn === v ? ' on' : '') + (ln.scope === 'JM' || !bnOn ? ' dead' : '') + '" data-mk="lineN:' + v + '" aria-pressed="' + (ln.bn === v) + '"><b>' + v + '</b></button>';
    return '<div class="mkLine' + (ln.on ? '' : ' off') + '">' +
      '<div class="mkScope"><div><b>Market line</b><span>' + (ln.on ? 'The scrolling prices under the top bar: ' + ln.jm + ' JustMarkets' + (ln.bnN ? ' + ' + ln.bnN + ' Binance' : '') + ' pairs, each tagged JM or BN.' : 'Hidden. Switch it on to see the scrolling prices under the top bar again.') + '</span></div>' +
        '<button type="button" class="mkSwitch' + (ln.on ? ' on' : '') + '" data-mk="line" role="switch" aria-checked="' + ln.on + '" title="' + (ln.on ? 'Hide the market line' : 'Show the market line') + '"><i></i><span>' + (ln.on ? 'ON' : 'OFF') + '</span></button></div>' +
      '<div class="mkScope"><div><b>Shows</b><span>Which market the line scrolls through.</span></div><div class="mkSegs">' + seg('both', 'Both', '') + seg('JM', 'JustMarkets', '<i class="vnTag jm">JM</i>') + seg('BN', 'Binance', '<i class="vnTag bn">BN</i>') + '</div></div>' +
      '<div class="mkScope"><div><b>Binance pairs</b><span>' + (bnOn ? 'The biggest by 24-hour volume.' : 'Binance is switched off, so the line shows JustMarkets only.') + '</span></div><div class="mkSegs">' + [20, 40, 80, 150].map(num).join('') + '</div></div>' +
    '</div>'; },
  click(e){ const b = e.target.closest && e.target.closest('[data-mk]'); if (!b) return; e.preventDefault(); const v = b.dataset.mk;
    if (v === 'bn'){ if (!this.on()) return this.set(true); if (this._ask && Date.now() - this._ask < 6000) return this.set(false); this._ask = Date.now(); this.repaint(); clearTimeout(this._askT); this._askT = setTimeout(() => this.repaint(), 6100); return; }
    if (v.startsWith('scope:')) return this.setScopeDefault(v.slice(6));
    if (v === 'line' && typeof Strip !== 'undefined'){ Strip.setOn(!Strip.on()); return this.repaint(); }
    if (v.startsWith('line:') && typeof Strip !== 'undefined'){ Strip.setCfg({ scope: v.slice(5) }); return this.repaint(); }
    if (v.startsWith('lineN:') && typeof Strip !== 'undefined'){ Strip.setCfg({ bn: +v.slice(6) }); return this.repaint(); }
    if (v === 'goto'){ const s = document.getElementById('crMk'); if (s && typeof TmSettings !== 'undefined'){ if (TmSettings.folded().has('crMk')) TmSettings.secAct('fold', 'crMk'); TmSettings.scrollTo(TmSettings.host, s); TmSettings.mark && TmSettings.mark('crMk'); } } },

  init(){ if (this._on) return; this._on = true; this.guardFetch(); this.kbInit(); document.addEventListener('click', e => this.click(e));
    let n = 0; const t = setInterval(() => { const all = [this.wrapSources(), this.wrapSearch(), this.wrapPalette(), this.wrapMap(), this.wrapBots(), this.wrapLink()].every(Boolean);
      if ((all && this.ready()) || ++n > 240){ clearInterval(t); this.changed(); } }, 250);
    this.wrapSources(); this.wrapSearch(); this.wrapLink(); },
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => BnSwitch.init()); else BnSwitch.init();
