/* ASTRA · paper bots trade Binance the way Binance trades.

   A bot set to Binance (or Both) in Settings → Live map sends its crypto buys to Binance Spot when it
   trades for real. Its PAPER trades now follow the same route, so the paper record is what the bot
   would have done there:
     - a crypto buy the map sends to Binance is a spot buy: sized in coins (no lots, no contract, no
       leverage), rounded to the coin's step, at least 5 USDT, charged Binance's 0.1% per side, and
       valued USDT -> account currency;
     - a trade Binance cannot take (a sell on Spot, a market Binance doesn't list) is refused for a bot
       that trades only on Binance, as it would be live;
     - JustMarkets trades (and bots left on JustMarkets) are untouched.
   The position and its closed record carry venue 'BN', unit 'coin', coin and pair, so every view
   shows "0.002 BTC" rather than lots. Only the paper engine is wrapped; nothing is sent anywhere. */
const BnPaper = {
  FEE: 0.001,               // Binance Spot: 0.1% of the value, each side
  MIN_USDT: 5,              // Binance's smallest order
  ctx: 0,                   // > 0 while the engine works on a Binance trade (its fee is Binance's)
  num(v){ return typeof BnLive !== 'undefined' ? BnLive.num(+v) : String(+(+v).toPrecision(6)); },
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  isBn(p){ return !!(p && (p.venue === 'BN' || (p.meta && p.meta.venue === 'BN'))); },
  coinOf(p){ return (p && (p.coin || (p.meta && p.meta.coin))) || (p && String(p.pair || p.sym || '').replace(/USDT$/, '').replace(/USD(\.[A-Za-z]{1,4})?$/, '')) || ''; },
  sizeText(p){ return this.num(p.qty) + ' ' + this.coinOf(p); },
  /* where the Live map sends this bot's trade (its own choice or an exception for this instrument) */
  route(botId, sym, dir){ try { if (typeof LiveMap === 'undefined' || !botId || !sym) return null; return LiveMap.route(botId, sym, dir); } catch(e){ return null; } },
  rate(){ try { return typeof BnLive !== 'undefined' ? BnLive.fx() : { rate: 1, known: true, cur: 'USD' }; } catch(e){ return { rate: 1, known: false, cur: '' }; } },
  /* the coin's step on Binance, from its price: BTC 0.00001, ETH 0.0001, SOL 0.001 … at most 1 */
  step(px){ return px > 0 ? Math.min(1, Math.pow(10, -Math.ceil(Math.log10(px)))) : 1e-8; },
  floor(q, st){ return +(Math.floor(q / st + 1e-9) * st).toFixed(10); },
  /* run fn as if the symbol had no MetaTrader contract (Binance has none): no lots, no contract size */
  specless(sym, fn){ const F = typeof Feed !== 'undefined' ? Feed : null, B = typeof BROKER !== 'undefined' ? BROKER : null;
    const s0 = F && F.specFor, h0 = F && F.bridgeHas, b0 = B && B.is;
    if (F){ if (s0) F.specFor = function(x){ return x === sym ? null : s0.apply(this, arguments); }; if (h0) F.bridgeHas = function(x){ return x === sym ? false : h0.apply(this, arguments); }; }
    if (B && b0) B.is = function(x){ return x === sym ? false : b0.apply(this, arguments); };
    this.ctx++;
    try { return fn(); } finally { this.ctx--; if (F){ if (s0) F.specFor = s0; if (h0) F.bridgeHas = h0; } if (B && b0) B.is = b0; } },

  wrapEngine(){ if (typeof BotEngine === 'undefined' || !BotEngine.check || BotEngine.check._bnp) return false; const E = BotEngine, Z = this;
    const cf = E.commissionFrac;
    E.commissionFrac = function(){ return Z.ctx > 0 ? Z.FEE : cf.apply(this, arguments); };
    /* the gate and the size: a Binance spot buy, or a refusal a Binance-only bot would get live */
    const ck = E.check;
    E.check = function(ledger, cfg, sig, quote){ const r = Z.route(ledger && ledger.id, sig && sig.sym, sig && sig.dir);
      if (!r || !sig) return ck.apply(this, arguments);
      if (r.would === 'skip' && r.venue === 'BN') return { ok: false, reason: 'Binance only (Live map): ' + (r.why || 'Binance cannot take this trade') };
      if (r.would !== 'BN') return ck.apply(this, arguments);
      const F = Z.rate(), rate = F.rate > 0 ? F.rate : 1, s2 = sig.requestedQty != null ? Object.assign({}, sig, { requestedQty: sig.requestedQty * rate }) : sig;
      const g = Z.specless(sig.sym, () => ck.call(this, ledger, cfg, s2, quote));
      if (!g || !g.ok) return g;
      const st = Z.step(g.fill), q0 = g.qty / rate, q = Z.floor(q0, st), k = q0 > 0 ? q / q0 : 0, usdt = q * g.fill;
      if (!(q > 0) || usdt < Z.MIN_USDT) return { ok: false, reason: 'On Binance this buy would be ' + Z.num(q) + ' ' + Z.coinOf({ pair: r.target }) + ' (' + Z.num(usdt) + ' USDT): below Binance’s smallest order of ' + Z.MIN_USDT + ' USDT' };
      return Object.assign({}, g, { qty: q, lots: null, spec: null, riskCash: g.riskCash * k, notional: g.notional * k,
        fx: { profit: rate, loss: rate, currency: F.cur, from: 'USDT', via: 'binance' }, venue: 'BN', pair: r.target, usdt }); };
    E.check._bnp = true;
    /* open: the fee in is Binance's, and the position says where it trades */
    const op = E.open;
    E.open = function(ledger, cfg, sig){ const r = Z.route(ledger && ledger.id, sig && sig.sym, sig && sig.dir);
      if (!r || r.would !== 'BN') return op.apply(this, arguments);
      const a = arguments, pos = Z.specless(sig.sym, () => op.apply(this, a));
      if (pos){ const coin = Z.coinOf({ pair: r.target });
        Object.assign(pos, { venue: 'BN', unit: 'coin', coin, pair: r.target, lots: null });
        pos.meta = Object.assign({}, pos.meta || {}, { venue: 'BN', unit: 'coin', coin, pair: r.target });
        const d = ledger.decisions && ledger.decisions[0];
        if (d && d.kind === 'entry' && typeof d.text === 'string') d.text = d.text.replace(/ · size ([^·]+?) · /, ' · size ' + Z.sizeText(pos) + ' on Binance (' + Z.num(pos.qty * pos.entry) + ' USDT) · '); }
      return pos; };
    /* close, a partial exit and the risk still open: Binance's fee, no lot steps */
    const withPos = (name, at) => { const f0 = E[name]; if (!f0) return;
      E[name] = function(){ const pos = arguments[at]; if (!Z.isBn(pos)) return f0.apply(this, arguments); const a = arguments; return Z.specless(pos.sym, () => f0.apply(this, a)); }; };
    withPos('partialFill', 2); withPos('remainingRisk', 0);
    const cl = E.close;
    E.close = function(ledger, cfg, pos){ if (!Z.isBn(pos)) return cl.apply(this, arguments); const a = arguments;
      const res = Z.specless(pos.sym, () => cl.apply(this, a));
      const rec = ledger && ledger.closed && ledger.closed[0];
      if (rec && rec.id === pos.id && rec.entryTime === pos.entryTime) Object.assign(rec, { venue: 'BN', unit: 'coin', coin: Z.coinOf(pos), pair: pos.pair || (pos.meta && pos.meta.pair), lots: null });
      return res; };
    return true; },

  /* ---------- the views that print a size ---------- */
  wrapViews(){ const Z = this; let n = 0;
    /* a bot's own page: "0.002 @ 60,000" -> "0.002 BTC @ 60,000 Binance" */
    if (typeof Bots !== 'undefined' && Bots.openView && !Bots.openView._bnp){ const o0 = Bots.openView;
      Bots.openView = function(id, L){ let h = o0.apply(this, arguments); try { for (const p of ((L && L.open) || []).filter(x => Z.isBn(x))){
          const a = '<span>' + (+p.qty.toPrecision(4)) + ' @ ' + fmtPrice(p.entry) + '</span>';
          h = h.split(a).join('<span>' + Z.esc(Z.sizeText(p)) + ' @ ' + fmtPrice(p.entry) + ' <i class="bnVenueTag">Binance</i></span>'); } } catch(e){}
        return h; }; Bots.openView._bnp = true; n++; }
    /* the manual trade's size preview: "0.002 units" -> "0.002 BTC" (and "· Binance spot" when the map sends it there) */
    if (typeof Bots !== 'undefined' && Bots.manualCalc && !Bots.manualCalc._bnp){ const m0 = Bots.manualCalc;
      Bots.manualCalc = function(){ const res = m0.apply(this, arguments); try { Z.fixPreview(); } catch(e){} return res; }; Bots.manualCalc._bnp = true; }
    /* the trade analysis card: "0.002 units" -> "0.002 BTC · Binance spot" */
    if (typeof TradeAnalysis !== 'undefined' && TradeAnalysis.tradeDetail && !TradeAnalysis.tradeDetail._bnp){ const t0 = TradeAnalysis.tradeDetail;
      TradeAnalysis.tradeDetail = function(x){ const h = t0.apply(this, arguments), t = x && (x.t || x.trade || x);
        return Z.isBn(t) && typeof h === 'string' ? h.replace(/( units)(<|\s*<)/, ' ' + Z.esc(Z.coinOf(t)) + ' · Binance spot$2') : h; }; TradeAnalysis.tradeDetail._bnp = true; n++; }
    /* the paper Deep Dive: a Platform slice, like the live one */
    if (typeof Explorer !== 'undefined' && Array.isArray(Explorer.DIMS) && !Explorer.DIMS.some(d => d.id === 'venue')){
      Explorer.DIMS.splice(Math.min(2, Explorer.DIMS.length), 0, { id: 'venue', label: 'Platform', of: t => Z.isBn(t) ? 'BN' : 'JM', name: v => v === 'BN' ? 'Binance · spot, in coins and USDT' : 'JustMarkets · in lots', order: ['JM', 'BN'] }); n++; }
    return n >= 3; },

  /* what one unit of a symbol without a MetaTrader contract is: the coin of a crypto pair, else the asset itself */
  unitOf(sym){ try { const p = typeof LiveMap !== 'undefined' && LiveMap.pairOf ? LiveMap.pairOf(sym) : null; if (p) return p.replace(/USDT$/, ''); } catch(e){}
    return null; },
  fixPreview(){ const host = document.getElementById('mbCalc'); if (!host) return; const btn = document.getElementById('mbSym');
    const sym = (typeof Bots !== 'undefined' && Bots.resolveSymbol && Bots.resolveSymbol(btn ? btn.dataset.val : '')) || (typeof STORE !== 'undefined' ? STORE.symbol : '');
    if (!sym) return; const r = this.route('manual', sym, typeof Bots !== 'undefined' ? Bots.manualSide : 1), bn = !!(r && r.would === 'BN'), unit = this.unitOf(sym);
    if (!unit) return;
    const say = txt => txt.replace(/([0-9][0-9.e+-]*) units\b/g, (m, q) => q + ' ' + unit + (bn ? ' · Binance spot' : ''));
    for (const c of host.querySelectorAll('.mbCell')){ const l = c.querySelector('label'), b = c.querySelector('b'); if (!l || !b) continue; const k = l.textContent.trim();
      if ((k === 'Size' || k === 'Auto-fit') && / units\b/.test(b.textContent)) b.textContent = say(b.textContent);
      if (bn && k === 'Estimated broker margin') b.textContent = 'none on Binance spot: the whole amount is your own money'; } },

  /* The one-off fee corrections (Bots.repriceFees, HistoryFix) price every trade by
     its symbol alone, with the JustMarkets commission. A Binance trade paid
     Binance's 0.1% a side, so it keeps that fee: while repriceFees runs, Binance
     records carry a marked symbol that the commission lookup answers with FEE; the
     mark is taken off again before anything is left saved. HistoryFix leaves
     Binance trades alone (no commission of theirs was ever wrong). */
  TAG: '⁣bn',
  wrapFeeTools(){ const Z = this; let n = 0;
    if (typeof Bots !== 'undefined' && Bots.repriceFees){ if (!Bots.repriceFees._bnp){ const r0 = Bots.repriceFees;
      Bots.repriceFees = function(opts){ return Z.feeRun(this, r0, arguments, opts); }; Bots.repriceFees._bnp = true; } n++; }
    if (typeof HistoryFix !== 'undefined' && HistoryFix.fixTrade){ if (!HistoryFix.fixTrade._bnp){ const f0 = HistoryFix.fixTrade;
      HistoryFix.fixTrade = function(t){ return Z.isBn(t) ? null : f0.apply(this, arguments); }; HistoryFix.fixTrade._bnp = true; } n++; }
    return n === 2; },
  feeRun(self, fn, args, opts){ const Z = this, T = this.TAG, E = BotEngine, cf = E.commissionFrac, tagged = [], dry = !!(opts && opts.dryRun);
    const strip = s => typeof s === 'string' && s.endsWith(T) ? s.slice(0, -T.length) : s;
    const recs = L => [...((L && L.closed) || []), ...((L && L.open) || [])];
    const bots = (typeof BOTS !== 'undefined' ? BOTS : []).filter(b => !(self.isPage && self.isPage(b)));
    for (const b of bots) for (const r of recs(self.ledgers && self.ledgers[b.id]))
      if (Z.isBn(r) && typeof r.sym === 'string' && !r.sym.endsWith(T)){ r.sym += T; tagged.push(r); }
    if (!tagged.length) return fn.apply(self, args);
    E.commissionFrac = function(sym){ return typeof sym === 'string' && sym.endsWith(T) ? Z.FEE : cf.apply(this, arguments); };
    try { return fn.apply(self, args); }
    finally { E.commissionFrac = cf; for (const r of tagged) r.sym = strip(r.sym);
      if (!dry){
        for (const b of bots){ const L = self.ledgers && self.ledgers[b.id]; if (L && recs(L).some(r => Z.isBn(r))) try { E.save(b.id, L); } catch(e){} }
        try { const bk = lsGet('astra_feefix_backup', null);
          if (bk && bk.ledgers){ for (const L of Object.values(bk.ledgers)) for (const r of recs(L)) r.sym = strip(r.sym); lsSet('astra_feefix_backup', bk); } } catch(e){} } } },
  init(){ if (this._on) return; this._on = true; let n = 0;
    const all = () => { const a = this.wrapEngine() || (typeof BotEngine !== 'undefined' && BotEngine.check._bnp); const b = this.wrapViews(); const c = this.wrapFeeTools(); return a && b && c; };
    if (!all()){ const w = setInterval(() => { if (all() || ++n > 120) clearInterval(w); }, 500); } },
};
if (document.readyState !== 'loading') BnPaper.init(); else document.addEventListener('DOMContentLoaded', () => BnPaper.init());
