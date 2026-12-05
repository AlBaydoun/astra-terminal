/* ASTRA · which platform a market belongs to, and Binance's own rules for PAPER trades.
   JM = JustMarkets (MetaTrader 5, through the MT5 bridge). BN = Binance Spot (the USDT pairs).
   For paper trades on a Binance pair it uses Binance's figures instead of the JustMarkets crypto estimate:
   - the fee: your account's own taker fee when the read-only Binance link knows it, otherwise
     Binance's standard Spot fee of 0.1% per side;
   - the order rules Binance publishes for each pair (exchangeInfo): the quantity step, the smallest
     and largest quantity and the smallest order value. A size is rounded DOWN to the step, never up,
     and a trade under the minimum is refused with the reason, as Binance itself would refuse it.
   It only wraps BROKER.costsFor and BotEngine.size/shrink/partialFill at runtime: broker.js and
   engine.js are untouched. It never sends, changes or cancels an order anywhere, adds no storage
   key, and reads only Binance's public order rules. Spot cannot sell what you don't own: a paper
   SELL on a Binance pair is still allowed, and it is labelled as something Spot couldn't do live. */
const Venue = {
  FEE_PCT: 0.1,          // Binance Spot standard taker fee, % per side
  SPREAD_PCT: 0.02,      // only when there is no live bid and ask: a cautious figure for the big pairs
  rules: new Map(),      // sym -> { ok, step, minQty, maxQty, minNotional, maxNotional, status, t } | { err, t } | { pending }
  _fee: null,            // the last taker fee the link reported, in % (memory only)
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },

  /* ---------- which platform ---------- */
  of(sym){ const s = String(sym || ''); if (!s) return '';
    try { if (typeof BROKER !== 'undefined' && BROKER.is && BROKER.is(s)) return 'JM'; } catch(e){}
    try { if (typeof Feed !== 'undefined' && Feed.bridgeHas && Feed.bridgeHas(s)) return 'JM'; } catch(e){}
    return /USDT$/.test(s) ? 'BN' : ''; },
  name(sym){ const v = this.of(sym); return v === 'BN' ? 'Binance' : v === 'JM' ? 'JustMarkets' : 'Other'; },
  tag(sym){ const v = this.of(sym); if (!v) return '';
    return '<i class="vnTag ' + v.toLowerCase() + '" title="' + (v === 'BN' ? 'Binance Spot' : 'JustMarkets · MetaTrader 5') + '">' + v + '</i>'; },

  /* ---------- Binance's fee ---------- */
  fee(){ try { const c = typeof BinanceLink !== 'undefined' && BinanceLink.bal && BinanceLink.bal.commission, t = c ? parseFloat(c.taker) : NaN;
      if (Number.isFinite(t) && t >= 0 && t < 0.01) this._fee = +(t * 100).toFixed(4); } catch(e){}
    return this._fee != null ? { pct: this._fee, src: 'your Binance account’s fee' } : { pct: this.FEE_PCT, src: 'Binance’s standard Spot fee' }; },

  /* ---------- Binance's order rules for a pair ---------- */
  floor(q, step){ if (!(step > 0)) return q; const d = Math.max(0, Math.min(12, Math.round(-Math.log10(step)))); return +(Math.floor(q / step + 1e-9) * step).toFixed(d); },
  parse(s){ const f = {}; (s.filters || []).forEach(x => { f[x.filterType] = x; }); const n = v => { const x = parseFloat(v); return Number.isFinite(x) && x > 0 ? x : 0; };
    const lot = f.LOT_SIZE || {}, mlot = f.MARKET_LOT_SIZE || {}, nt = f.NOTIONAL || null, mn = f.MIN_NOTIONAL || null;
    const maxQ = [n(lot.maxQty), n(mlot.maxQty)].filter(v => v > 0);
    return { ok: true, step: n(lot.stepSize), minQty: Math.max(n(lot.minQty), n(mlot.minQty)), maxQty: maxQ.length ? Math.min(...maxQ) : 0,
      minNotional: nt ? (nt.applyMinToMarket === false ? 0 : n(nt.minNotional)) : mn && mn.applyToMarket !== false ? n(mn.minNotional) : 0,
      maxNotional: nt && nt.applyMaxToMarket !== false ? n(nt.maxNotional) : 0, status: s.status || '', t: Date.now() }; },
  store(list){ (list || []).forEach(s => { if (s && s.symbol) this.rules.set(s.symbol, this.parse(s)); }); },
  async fetchRules(syms){ if (typeof API === 'undefined' || !API.fetchJSON) throw new Error('no market data');
    const q = syms.length === 1 ? 'symbol=' + encodeURIComponent(syms[0]) : 'symbols=' + encodeURIComponent(JSON.stringify(syms));
    const j = await API.fetchJSON('/api/v3/exchangeInfo?' + q); this.store(j && j.symbols); },
  load(sym){ const k = this.rules.get(sym); if (k && (k.pending || k.loading)) return;
    if (k && k.ok) k.loading = true; else this.rules.set(sym, { pending: true, t: Date.now() });
    this.fetchRules([sym]).then(() => { const r = this.rules.get(sym); if (!r || !r.ok || r.loading) this.rules.set(sym, Object.assign({}, r && r.ok ? r : { err: 'Binance does not list it', t: Date.now() }, { loading: false })); })
      .catch(e => { const r = this.rules.get(sym); if (r && r.ok){ r.loading = false; return; } this.rules.set(sym, { err: /disabled|cancelled/i.test(e && e.message) ? 'Binance prices are turned off' : /HTTP 400/.test(e && e.message) ? 'Binance does not list this pair' : 'no answer from Binance', t: Date.now() }); }); },
  /* the rules now (asks for them when missing, failed a minute ago, or six hours old) */
  rule(sym){ const k = this.rules.get(sym), now = Date.now();
    if (!k || (k.err && now - k.t > 60000) || (k.ok && now - k.t > 6 * 3600e3)) this.load(sym);
    return this.rules.get(sym); },
  /* the whole Binance list in one go, so a bot's first signal on a pair doesn't wait */
  prefetch(){ try { if (typeof MarketSources === 'undefined' || !MarketSources.binanceOn()) return;
      const now = Date.now(), want = new Set((typeof STORE !== 'undefined' && STORE.universe) || []);
      if (typeof STORE !== 'undefined' && STORE.symbol && this.of(STORE.symbol) === 'BN') want.add(STORE.symbol);
      const miss = [...want].filter(s => this.of(s) === 'BN' && !/[^A-Z0-9]/.test(s)).filter(s => { const k = this.rules.get(s); return !k || (k.err && now - k.t > 60000) || (k.ok && now - k.t > 6 * 3600e3); });
      if (!miss.length || this._pre) return; this._pre = true;
      const parts = []; for (let i = 0; i < miss.length; i += 100) parts.push(miss.slice(i, i + 100));
      Promise.all(parts.map(p => this.fetchRules(p).catch(() => {}))).finally(() => { this._pre = false; });
    } catch(e){} },

  /* ---------- the paper rules applied to a size ---------- */
  money(v){ return '$' + (v >= 100 ? Math.round(v).toLocaleString('en-US') : (+v).toFixed(2)); },
  num(v){ return String(+(+v).toPrecision(8)); },
  base(sym){ return String(sym || '').replace(/USDT$/, ''); },
  fit(r, sig, replay){
    const sym = sig.sym, k = this.rule(sym), B = this.base(sym);
    if (!k || !k.ok){ if (replay) return r;
      return { ok: false, reason: k && k.err ? 'Binance’s order rules for ' + B + ' could not be loaded (' + k.err + '). Paper trades on Binance follow them, so this waits until they load.' : 'Loading Binance’s order rules for ' + B + ' (size step and minimum order). Try again in a moment.' }; }
    if (k.status && k.status !== 'TRADING' && !replay) return { ok: false, reason: 'Binance has ' + B + ' paused (' + k.status + '): it takes no orders right now' };
    let qty = this.floor(r.qty, k.step);
    if (k.maxQty > 0 && qty > k.maxQty) qty = this.floor(k.maxQty, k.step);
    if (k.maxNotional > 0 && qty * r.fill > k.maxNotional) qty = this.floor(k.maxNotional / r.fill, k.step);
    const typed = sig.requestedQty != null, fix = typed ? ' Type a larger amount, or leave the size empty for automatic sizing.' : (sig.manual ? ' Raise Risk per trade or Total position value in Manual trading rules.' : ' This bot’s risk budget is too small for Binance’s minimum order on this pair.');
    if (k.minQty > 0 && qty < k.minQty - 1e-12) return { ok: false, reason: 'Binance’s smallest order for ' + B + ' is ' + this.num(k.minQty) + ' ' + B + ' (about ' + this.money(k.minQty * r.fill) + '). This one would be ' + this.num(qty) + '.' + fix };
    if (k.minNotional > 0 && qty * r.fill < k.minNotional - 1e-9) return { ok: false, reason: 'Binance needs an order worth at least ' + this.money(k.minNotional) + ' on ' + B + '. This one would be worth ' + this.money(qty * r.fill) + '.' + fix };
    if (!(qty > 0)) return { ok: false, reason: 'The size rounds to nothing at Binance’s step of ' + this.num(k.step) + ' ' + B };
    const f = qty / r.qty, out = Object.assign({}, r, { qty, riskCash: r.riskCash * f, notional: r.notional * f, venue: 'BN', bnRules: { sym, step: k.step, minQty: k.minQty, minNotional: k.minNotional }, spotShort: sig.dir < 0 });
    if (r.riskMult > 1 && r.riskMultAsked > 0 && r.riskLimit > 0){ const base = r.riskLimit / r.riskMultAsked; out.riskMult = Math.max(1, Math.min(r.riskMultAsked, out.riskCash / base)); }
    return out; },

  /* ---------- wrapping (runtime only) ---------- */
  wrap(){ let n = 0;
    if (typeof BROKER !== 'undefined' && BROKER.costsFor && !BROKER.costsFor._vn){ const o = BROKER.costsFor, V = this;
      BROKER.costsFor = function(sym, live){ const c = o.apply(this, arguments); if (V.of(sym) !== 'BN' || !c) return c;
        const own = c.source === 'your override', f = V.fee();
        return Object.assign({}, c, { spreadPct: own ? c.spreadPct : (live != null && live > 0 ? live : V.SPREAD_PCT), commissionPct: f.pct,
          source: (own ? 'your override' : live != null && live > 0 ? 'live from Binance' : 'Binance estimate') + ' · fee ' + f.pct + '% (' + f.src + ')', venue: 'BN' }); };
      BROKER.costsFor._vn = true; n++; }
    if (typeof BotEngine !== 'undefined' && BotEngine.size && !BotEngine.size._vn){ const V = this, os = BotEngine.size, sh = BotEngine.shrink, pf = BotEngine.partialFill;
      const replay = (E, l) => !!(E.replays && E.replays.has && E.replays.has(l));
      BotEngine.size = function(ledger, R, sig){ const r = os.apply(this, arguments);
        if (!r || !r.ok || r.spec || !sig || V.of(sig.sym) !== 'BN') return r; return V.fit(r, sig, replay(this, ledger)); };
      BotEngine.size._vn = true;
      if (sh) BotEngine.shrink = function(gate, m){ const r = sh.apply(this, arguments); if (!r || !r.ok || !gate || !gate.bnRules) return r;
        const k = gate.bnRules, qty = V.floor(r.qty, k.step), B = V.base(k.sym || gate.sym || '');
        if (k.minQty > 0 && qty < k.minQty - 1e-12 || k.minNotional > 0 && qty * gate.fill < k.minNotional - 1e-9 || !(qty > 0)) return { ok: false, reason: 'Reduced size is below Binance’s minimum order' + (B ? ' for ' + B : '') };
        const f = qty / gate.qty; return Object.assign({}, r, { qty, riskCash: gate.riskCash * f, notional: gate.notional * f }); };
      if (pf) BotEngine.partialFill = function(ledger, cfg, pos, fraction, price){
        if (pos && V.of(pos.sym) === 'BN' && !replay(this, ledger) && fraction > 0 && fraction < 1 && pos.qty > 0){ const k = V.rule(pos.sym);
          if (k && k.ok){ const q = V.floor(pos.qty * fraction, k.step);
            if (!(q > 0) || (k.minQty > 0 && q < k.minQty - 1e-12) || (k.minNotional > 0 && price > 0 && q * price < k.minNotional - 1e-9)) return { ok: false, reason: 'This part is below Binance’s minimum order for ' + V.base(pos.sym) };
            fraction = q / pos.qty; } }
        return pf.call(this, ledger, cfg, pos, fraction, price); };
      n++; }
    return n; },

  /* ---------- the JM / BN tags ---------- */
  paintSym(){ const b = document.getElementById('symBtnName'); if (!b) return; const sym = typeof STORE !== 'undefined' ? STORE.symbol : '', v = this.of(sym);
    let t = document.getElementById('symVenue'); if (!t){ t = document.createElement('i'); t.id = 'symVenue'; b.insertAdjacentElement('afterend', t); }
    const cls = 'vnTag ' + (v ? v.toLowerCase() : 'none'); if (t.className !== cls) t.className = cls; if (t.textContent !== v) t.textContent = v;
    t.title = v === 'BN' ? 'Binance Spot · paper here uses Binance’s fee and order rules' : v === 'JM' ? 'JustMarkets · MetaTrader 5' : ''; },
  paintList(host){ host.querySelectorAll('.srow[data-sym]').forEach(r => { if (r.querySelector('.vnTag')) return; const v = this.of(r.dataset.sym), n = r.querySelector('.sname b');
    if (v && n) n.insertAdjacentHTML('afterend', this.tag(r.dataset.sym)); }); },
  /* the paper rules for one pair, in words (Settings and the trade pad) */
  say(sym){ const f = this.fee(), k = sym ? this.rules.get(sym) : null, B = this.base(sym);
    return 'fee ' + f.pct + '% each way (' + f.src + ')' + (k && k.ok ? ' · size steps of ' + this.num(k.step) + ' ' + B + (k.minNotional ? ' · smallest order ' + this.money(k.minNotional) : '') : ''); },
  settingsHtml(){ const on = typeof MarketSources !== 'undefined' && MarketSources.binanceOn(), f = this.fee(), n = [...this.rules.values()].filter(k => k.ok).length;
    return '<div class="vnSet"><h4><i class="vnTag bn">BN</i> Paper trading on Binance</h4>' +
      '<p>Paper trades on a Binance pair are booked the way Binance Spot would fill them: <b>' + f.pct + '% fee each way</b> (' + this.esc(f.src) + '), the size rounded down to Binance’s step for that pair, and refused under Binance’s smallest order. Rules loaded for ' + n + ' pair' + (n === 1 ? '' : 's') + '.</p>' +
      '<p>Spot cannot sell a coin you don’t own, so a paper SELL on a Binance pair is a short that Binance Spot would not allow live. It stays allowed in paper and is marked as such.</p>' +
      (on ? '<p class="vnOk">✓ Binance prices are on, so paper trading on Binance pairs works.</p>'
        : '<p class="vnOff">Binance prices are <b>off</b> in Market sources, so Binance pairs can be viewed only through the link and paper trading on them is blocked.</p><button type="button" class="crBtn go" data-bnset="prices">Turn Binance prices on</button>') + '</div>'; },

  init(){ this.wrap(); if (this._on) return; this._on = true;
    document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-bnset="prices"]'); if (!b || typeof MarketSources === 'undefined') return;
      e.preventDefault(); b.disabled = true; Promise.resolve(MarketSources.setBinance(true)).finally(() => { try { if (typeof BinanceLink !== 'undefined') BinanceLink.repaintSettings(); } catch(e){} }); });
    const list = document.getElementById('symList'); if (list) new MutationObserver(() => this.paintList(list)).observe(list, { childList: true });
    let last = null; setInterval(() => { this.wrap(); const s = typeof STORE !== 'undefined' ? STORE.symbol : ''; if (s !== last){ last = s; this.paintSym(); if (this.of(s) === 'BN') this.rule(s); } }, 700);
    setTimeout(() => this.prefetch(), 4000); setInterval(() => this.prefetch(), 60000); this.paintSym(); },
};
if (document.readyState !== 'loading') Venue.init(); else document.addEventListener('DOMContentLoaded', () => Venue.init());
