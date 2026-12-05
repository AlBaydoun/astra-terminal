/* ASTRA · Binance trades handed to the readers of real trades.

   Classic's Live Deep Dive, its scorecard and board (LiveDive.data), Trade Replay and Info (Autopsy)
   were built on MetaTrader's deals: lots, a value per point per lot, a broker comment. A Binance spot
   buy is none of that: it is a number of coins bought for USDT, sold by its stop, its target, the desk
   or by hand. Here each closed Binance position becomes one whole trade in the same shape, with:
     lots = qty = coins · pv = USDT -> account currency (so coins × price move × pv = the result)
     venue 'BN', unit 'coin', usdt { cost, proceeds, net } kept in USDT as Binance counts them
   The figures come from the merged live book (BnLive): what the Binance link read, or what was
   stored when it last answered. Read only; nothing is sent from here. */
const BnDive = {
  B(){ return typeof BnLive !== 'undefined' ? BnLive : null; },
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  num(v){ const M = this.B(); return M ? M.num(+v) : String(v); },
  book(){ try { if (typeof Live === 'undefined') return null; return Live.loadBook(); } catch(e){ return null; } },
  rows(){ const b = this.book(); return { open: ((b && b.open) || []).filter(p => p.venue === 'BN'), closed: ((b && b.closed) || []).filter(t => t.venue === 'BN'), orders: (b && b.orders) || [] }; },
  ordersBy(list){ const m = {}; for (const o of list) if (o && o.venue === 'BN' && o.sent && o.ok && o.ticket) m[String(o.ticket)] = o; return m; },
  botName(id){ return id === 'bnticket' ? 'Binance live ticket (you)' : null; },
  origin(o, bot){ return o ? (o.desk ? 'desk' : 'armed') : bot === 'bnticket' ? 'ticket' : '?'; },
  /* how it ended: the Binance book says by what; a market close is matched with the desk's note */
  howClosed(c, audit){
    const by = c.by || '', moved = (c.moves || 0) > 0;
    if (by === 'target') return { reason: 'target hit' };
    if (by === 'stop') return { reason: moved ? (c.net > 0 ? 'stop hit after it was moved into profit' : 'stop hit (after it was moved)') : 'stop hit' };
    if (by === 'unprotected') return { reason: 'sold back at once: Binance refused its stop and target', closedBy: { via: 'the Binance link' } };
    if (by === 'outside') return { reason: 'closed on Binance outside ASTRA', closedBy: { via: 'Binance' } };
    const re = new RegExp('^Binance ' + String(c.symbol).replace(/[^A-Z0-9]/gi, '') + ' closed at the market(?: — (.+?))?(?: · |$)');
    for (const a of audit || []){ if (a.t && c.openedAt && a.t < c.openedAt) break; if (a.t && c.time && a.t > c.time + 120000) continue;
      const m = re.exec(a.text || ''); if (!m) continue; const why = (m[1] || '').trim();
      return /by hand|from the chart/i.test(why) || !why ? { reason: 'closed by operator', closedBy: { via: /chart/i.test(why) ? 'the chart' : 'the live desk' } } : { reason: 'desk rule: ' + why }; }
    return { reason: 'closed by operator', closedBy: { via: 'the Binance live ticket' } };
  },
  trades(){
    const R = this.rows(), O = this.ordersBy(R.orders), audit = (typeof Live !== 'undefined' && Live.load().audit) || [];
    return R.closed.filter(c => c.net != null && c.qty > 0).map(c => {
      const o = O[String(c.ticket)], fx = c.fxRate || 1, bot = (o && o.bot) || c.bot || '?';
      const sl0 = (o && o.sl > 0 ? o.sl : c.stop0) || null, tp0 = (o && o.tp > 0 ? o.tp : c.target0) || null;      /* as sent, before the desk moved them */
      const risk = sl0 > 0 && c.entry > 0 ? Math.abs(c.entry - sl0) * c.qty * fx : 0;
      const t = { live: true, venue: 'BN', unit: 'coin', coin: c.coin, ticket: String(c.ticket), bot, botName: (o && o.botName) || this.botName(bot), sym: (o && o.sym) || c.symbol, broker: c.symbol, dir: 1,
        qty: c.qty, lots: c.qty, entry: c.entry, exit: c.price || null, entryTime: c.openedAt || c.time, exitTime: c.time, sl: sl0, tp: tp0,
        tf: (o && o.tf) || '?', model: (o && o.model) || '', trigger: (o && o.trigger) || undefined, origin: this.origin(o, bot),
        pnl: +(+c.net).toFixed(2), fees: 0, pv: fx, risk: +risk.toFixed(2), r: risk > 0 ? +(c.net / risk).toFixed(2) : NaN, touched: (c.moves || 0) > 0,
        deals: [], entryDeal: null, order: o || null, closeComment: c.by || '', partial: false,
        commission: 0, swap: 0, fee: 0, gross: +(+c.net).toFixed(2), spread: null, spreadSrc: 'none', spreadCost: null, slip: null, slipCost: null,
        usdt: { cost: c.cost, proceeds: c.proceeds, net: c.netUsdt }, by: c.by, moves: c.moves || 0 };
      Object.assign(t, this.howClosed(c, audit)); if (t.closedBy){ t.closedBy.sl = sl0; t.closedBy.tp = tp0; }
      return t; }); },
  open(){ const R = this.rows(), O = this.ordersBy(R.orders);
    return R.open.map(p => { const o = O[String(p.ticket)], bot = (o && o.bot) || p.bot || '?';
      return { live: true, venue: 'BN', unit: 'coin', coin: p.coin, ticket: String(p.ticket), bot, sym: (o && o.sym) || p.symbol, broker: p.symbol, dir: 1, lots: p.qty, qty: p.qty,
        entry: p.price_open, entryTime: (p.time || 0) * 1000, tf: (o && o.tf) || '?', origin: this.origin(o, bot), floating: p.profit || 0, sl: p.sl, tp: p.tp, usdt: { cost: p.cost, value: p.value }, stale: !!p.stale }; }); },
  sig(){ const R = this.rows(); return R.open.map(p => p.ticket + ':' + p.profit + ':' + p.sl).join(',') + '|' + R.closed.map(t => t.ticket + ':' + t.net).join(','); },
  quotes(){ const M = this.B(), q = {}; if (!M) return q; for (const [s, px] of Object.entries(M.px || {})) if (px > 0) q[s] = { symbol: s, bid: px, ask: px, last: px }; return q; },

  /* ---------- Classic's Live Deep Dive (and so its scorecard and board) ---------- */
  wrapDive(){ if (typeof LiveDive === 'undefined' || !LiveDive.build || LiveDive.build._bn) return false; const D = LiveDive, Z = this;
    const b0 = D.build;
    D.build = function(raw){ const out = b0.apply(this, arguments);
      try { const seen = new Set((out.trades || []).map(t => t.ticket)); for (const t of Z.trades()) if (!seen.has(t.ticket)) out.trades.push(t);
        const so = new Set((out.open || []).map(p => p.ticket)); for (const p of Z.open()) if (!so.has(p.ticket)) out.open.push(p); } catch(e){}
      return out; }; D.build._bn = true;
    const r0 = D.refresh;
    D.refresh = async function(){ const res = await r0.apply(this, arguments);
      try { const bn = Z.rows(); if (!bn.open.length && !bn.closed.length) return res;
        if (!this.data){ this.data = Object.assign(this.build({ magic: (typeof Live !== 'undefined' && Live.bridge && Live.bridge.magic) || 20260902, open: [], deals: [], entries: [] }),
          { at: Date.now(), from: 'binance', sig: '', account: null, quotes: {}, todayDeals: [], allOpen: [], currency: Z.B() ? Z.B().acctCur() : '' }); this.dirty = true; }
        Object.assign(this.data.quotes = this.data.quotes || {}, Z.quotes());
        const s = Z.sig(); if (this._bnSig !== s){ this._bnSig = s;      /* Binance moved since MetaTrader was read: its rows again */
          this.data.trades = (this.data.trades || []).filter(t => t.venue !== 'BN').concat(Z.trades()); this.data.open = (this.data.open || []).filter(p => p.venue !== 'BN').concat(Z.open());
          this.dirty = true; if (typeof Bots !== 'undefined' && Bots.active === this.PAGE) Bots.render(); } } catch(e){}
      return res; };
    /* the venue as a slice of its own, and names for the Binance ticket */
    try { const dim = id => D.DIMS.find(d => d.id === id), bd = dim('bot'), od = dim('origin');
      if (bd){ const n0 = bd.name; bd.name = v => Z.botName(v) || n0(v); }
      if (od){ const n0 = od.name; od.name = v => v === 'ticket' ? 'Binance live ticket (you)' : n0(v); }
      if (!dim('venue')) D.DIMS.splice(2, 0, { id: 'venue', label: 'Platform', of: t => t.venue === 'BN' ? 'BN' : 'JM', name: v => v === 'BN' ? 'Binance · spot, in coins and USDT' : 'JustMarkets · MetaTrader, in lots', order: ['JM', 'BN'] }); } catch(e){}
    /* one real trade in full: a Binance one reads in coins and USDT, with no MetaTrader deals */
    const h0 = D.hero;
    D.hero = function(rows, st, open){ if (!(rows && rows.length === 1 && rows[0].venue === 'BN') || typeof Explorer === 'undefined') return h0.apply(this, arguments);
      return Explorer.hero.call(this, rows, st, open) + Z.heroBN(this, rows[0]); };
    /* the account section is MetaTrader's account; Binance is its own account, shown under it */
    const a0 = D.accountSec;
    D.accountSec = function(){ return a0.apply(this, arguments) + Z.accountBN(); };
    return true; },
  heroBN(D, t){ const E = s => this.esc(s), f = (k, v) => `<div><dt>${E(k)}</dt><dd>${v == null || v === '' ? '<span class="dim2">not known</span>' : v}</dd></div>`;
    const px = v => v != null && Number.isFinite(+v) && +v > 0 ? fmtPrice(+v) : null, cur = (D.data && (D.data.currency || (D.data.account && D.data.account.currency))) || '';
    const c = v => fmtNum(v) + (cur ? ' ' + E(cur) : ''), u = t.usdt || {}, coin = t.coin || String(t.broker || '').replace(/USDT$/, '');
    const box = (label, v, sub, cls) => `<div class="lvMoneyBox"><span>${E(label)}</span><b class="${cls || ''}">${v}</b><small>${sub}</small></div>`;
    const pctOf = u.cost > 0 && u.net != null ? u.net / u.cost * 100 : null;
    return `<div class="lvDiveTrade bnDiveTrade">
      <h4>Binance spot · BUY ${E(this.num(t.qty))} ${E(coin)} · ${E(t.broker)} <i class="bnVenueTag">Binance</i></h4>
      <div class="lvMoney">
        ${box('Bought for', u.cost > 0 ? E(this.num(u.cost)) + ' USDT' : '—', `${E(this.num(t.qty))} ${E(coin)} at ${px(t.entry) || '—'} · fee included`)}
        ${box('Your own money held for it', u.cost > 0 ? E(this.num(u.cost)) + ' USDT' : '—', 'all of it: spot has no leverage and no lots')}
        ${box('Could have lost at the stop', t.risk > 0 ? c(t.risk) : '—', t.risk > 0 ? 'if the stop it was sent with had been hit' : 'no stop recorded')}
        ${box('It made', (t.pnl >= 0 ? '+' : '−') + c(Math.abs(t.pnl)), u.net != null ? `${u.net >= 0 ? '+' : '−'}${E(this.num(Math.abs(u.net)))} USDT${pctOf != null ? ' · ' + (pctOf >= 0 ? '+' : '') + pctOf.toFixed(2) + '% of what it cost' : ''}` : '', t.pnl >= 0 ? 'up' : 'down')}
      </div>
      <dl class="liveDiveFields">
        ${f('Bot', E(D.dim('bot').name(t.bot)))}${f('Who sent it', E(D.dim('origin').name(t.origin)))}${f('Timeframe', t.tf !== '?' ? E(t.tf) : '')}${f('Signal', E(t.model))}
        ${f('Opened', new Date(t.entryTime).toLocaleString())}${f('Closed', new Date(t.exitTime).toLocaleString())}${f('Entry price (average fill)', px(t.entry))}${f('Exit price', px(t.exit))}
        ${f('Stop sent with the order', px(t.sl))}${f('Target sent with the order', px(t.tp))}${f('Risk at the stop', t.risk > 0 ? fmtNum(t.risk) : '')}${f('Result in R', Number.isFinite(t.r) ? (t.r >= 0 ? '+' : '') + t.r.toFixed(2) + 'R' : '')}
        ${f('How it ended', E(t.reason))}${f('Stop moved by the desk', t.moves ? t.moves + '×' : 'never')}${f('Held for', E(D.fmtDur(t.exitTime - t.entryTime)))}${f('Session opened in', E(D.dim('session').name(D.sessionOf(t.entryTime))))}
        ${f('Sold for', u.proceeds > 0 ? E(this.num(u.proceeds)) + ' USDT' : '')}${f('Result in USDT', u.net != null ? (u.net >= 0 ? '+' : '') + E(this.num(u.net)) + ' USDT' : '')}${f('In ' + (cur || 'the account currency'), (t.pnl >= 0 ? '+' : '') + fmtNum(t.pnl) + (t.pv && t.pv !== 1 ? ' <span class="dim2">at ' + (+t.pv).toFixed(4) + ' per USDT</span>' : ''))}${f('Ticket', '#' + E(t.ticket) + ' <span class="dim2">(ASTRA’s number for this Binance buy)</span>')}
      </dl>
      <p class="dim2">A Binance spot buy has no lots, swap or MetaTrader deals: it is the coins bought, the USDT paid (Binance’s fee included) and the USDT the sale brought.</p>
      ${D.rowExtra(t)}
      <p><button class="bMini" data-exreplay="${E(t.bot)}|${t.entryTime}|${t.exitTime || 0}|${E(t.sym)}">▷ Replay this real trade</button> <button class="bMini" data-lvdchart="${E(t.sym)}">Open the ${E(baseAsset(t.sym))} chart ↗</button></p>
    </div>`; },
  accountBN(){ const M = this.B(); if (!M) return ''; const R = this.rows(); if (!R.open.length && !R.closed.length && !(M.h && M.h.linked)) return '';
    const free = M.usdtFree ? M.usdtFree() : 0, val = R.open.reduce((a, p) => a + (p.value || 0), 0), fl = R.open.reduce((a, p) => a + (p.profitUsdt || 0), 0);
    const day = typeof Live !== 'undefined' && Live.dayOfTs ? Live.dayOfTs(Date.now()) : '', today = R.closed.filter(t => t.day === day), net = today.reduce((a, t) => a + (t.netUsdt || 0), 0);
    const s = v => (v >= 0 ? '+' : '−') + this.num(Math.abs(v)), E = x => this.esc(x);
    return `<div class="lvAcct bnAcct"><div class="lvAcctRow head"><span><i class="bnVenueTag">Binance</i> spot account <span class="dim2">${M.fresh && M.fresh() ? 'read just now' : 'last known figures'}</span></span><span class="dim2">USDT free ${E(this.num(free))}</span><b>${E(this.num(free + val))} USDT</b></div>
      ${R.open.map(p => `<div class="lvAcctRow"><span>BUY ${E(this.num(p.qty))} ${E(p.coin)} · ${E(this.num(p.value))} USDT · still open</span><span class="dim2">${E(String(p.comment || '').replace(/^ASTRA\s*/, ''))}</span><b class="${p.profitUsdt >= 0 ? 'up' : 'down'}">${s(p.profitUsdt || 0)} USDT</b></div>`).join('')}
      <div class="lvAcctRow"><span class="dim2">${today.length} Binance trade${today.length === 1 ? '' : 's'} closed today${R.open.length ? ' · open ' + s(fl) + ' USDT' : ''}</span><span></span><b class="${net >= 0 ? 'up' : 'down'}">${s(net)} USDT</b></div></div>`; },

  /* ---------- the scorecard (LiveScore) and the board (LiveBoard) ----------
     A Binance spot buy has no leverage: all of what it cost is your own money (margin = value),
     and its size is coins, not lots. Their own code is left as it is; this works on what they return. */
  coinOf(ticket){ const d = typeof LiveDive !== 'undefined' && LiveDive.data, k = String(ticket);
    const t = d && ((d.trades || []).find(x => x.ticket === k) || (d.open || []).find(x => x.ticket === k));
    return t && t.venue === 'BN' ? t : null; },
  /* "0.00199 lots · #-888465504771" -> "0.00199 BTC · Binance spot · #-888465504771" (Binance tickets are the negative ones) */
  fixLots(h){ return typeof h !== 'string' ? h : h.replace(/([0-9][0-9.e+-]*) lots? · #(-\d+)/g, (m, q, tk) => { const t = this.coinOf(tk);
      return t ? this.num(+t.qty) + ' ' + (t.coin || String(t.broker || '').replace(/USDT$/, '')) + ' · Binance spot, no leverage · #' + tk : m; }); },
  wrapScore(){ const Z = this; let done = 0;
    if (typeof LiveScore !== 'undefined' && LiveScore.stake && !LiveScore.stake._bn){ const L = LiveScore, s0 = L.stake;
      L.stake = function(t){ const k = s0.apply(this, arguments); if (t && t.venue === 'BN') k.margin = k.value; return k; }; L.stake._bn = true;
      for (const fn of ['tradeRows', 'view']) if (typeof L[fn] === 'function'){ const f0 = L[fn]; L[fn] = function(){ return Z.fixLots(f0.apply(this, arguments)); }; }
      const v0 = L.view; L.view = function(){ const h = v0.apply(this, arguments), d = typeof LiveDive !== 'undefined' && LiveDive.data;
        const bn = d && ((d.trades || []).some(t => t.venue === 'BN') || (d.open || []).some(p => p.venue === 'BN'));
        return bn && typeof h === 'string' ? h.replace('<b>At risk</b> — what hitting the stop would have cost.</p>', '<b>At risk</b> — what hitting the stop would have cost. <b>Binance</b> trades are spot: put to work = the USDT the coins cost, and all of it is your own money, so their margin is that full amount (no lots, no leverage).</p>') : h; };
      /* open positions: the board's own sum divides every value by MetaTrader's leverage, a Binance row is counted in full */
      const o0 = L.openNow; L.openNow = function(){ const d = typeof LiveDive !== 'undefined' && LiveDive.data, open = (d && d.open) || [];
        if (!open.some(p => p.venue === 'BN')) return o0.apply(this, arguments);
        return Z.fixLots(Z.openNow(this, open)); };
      done++; }
    if (typeof LiveBoard !== 'undefined' && LiveBoard.cellDetail && !LiveBoard.cellDetail._bn){ const c0 = LiveBoard.cellDetail;
      LiveBoard.cellDetail = function(){ return Z.fixLots(c0.apply(this, arguments)); }; LiveBoard.cellDetail._bn = true; done++; }
    return done === 2; },
  openNow(L, open){ const lev = L.leverage(), E = s => this.esc(s); let tv = 0, tm = 0, tr = 0, tf = 0;
    const rows = open.map(p => { const bn = p.venue === 'BN', pv = bn ? (this.B() ? this.B().fx().rate : 1) : LiveDive.pointValue(p.sym, p.broker);
      const value = pv > 0 && p.entry > 0 ? Math.abs(p.lots * pv * p.entry) : 0, margin = bn ? value : lev > 0 ? value / lev : 0, risk = pv > 0 && p.sl > 0 ? Math.abs(p.entry - p.sl) * p.lots * pv : 0;
      tv += value; tm += margin; tr += risk; tf += p.floating || 0;
      return `<div class="lscTr" title="${E(p.lots + ' lot' + (p.lots === 1 ? '' : 's') + ' · #' + p.ticket)}"><span class="dim2">${new Date(p.entryTime).toLocaleString([], { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
        <span><b class="${p.dir > 0 ? 'up' : 'down'}">${p.dir > 0 ? 'BUY' : 'SELL'}</b> ${E(baseAsset(p.sym))}${bn ? ' <i class="bnVenueTag">Binance</i>' : ''} <small class="dim2">${E(L.groupName('bot', p.bot))}</small></span>
        <span><b>${L.amt(value)}</b></span><span class="dim2">${margin > 0 ? fmtNum(margin) : '—'}</span>
        <span>${risk > 0 ? fmtNum(risk) : '<i class="down">no stop</i>'}</span>
        <span><b class="${p.floating >= 0 ? 'up' : 'down'}">${L.money(p.floating || 0)}</b></span><span></span><span></span></div>`; }).join('');
    return `<div class="lscOpen"><h4>Money working right now · ${open.length} open position${open.length === 1 ? '' : 's'}</h4>
      ${L.TR_HEAD.replace('Closed', 'Opened').replace('<span>Result</span>', '<span>Open result</span>')}
      ${rows}
      <div class="lscTr total"><span>Together</span><span></span><span><b>${L.amt(tv)}</b></span><span>${tm > 0 ? fmtNum(tm) : '—'}</span><span>${L.amt(tr)}</span><span><b class="${tf >= 0 ? 'up' : 'down'}">${L.money(tf)}</b></span><span></span><span></span></div></div>`; },

  /* ---------- Trade Replay and Info: Autopsy's list of closed trades ---------- */
  wrapAutopsy(){ if (typeof Autopsy === 'undefined' || !Autopsy.collect || Autopsy.collect._bn) return false; const A = Autopsy, Z = this, c0 = A.collect;
    A.collect = async function(){ const out = await c0.apply(this, arguments);
      try { const list = Array.isArray(out) ? out : (this.trades || []), ids = new Set(list.map(t => t.id));
        for (const t of Z.trades()){ const id = 'l:' + t.ticket; if (ids.has(id)) continue;
          list.push({ id, src: 'live', venue: 'BN', unit: 'coin', bot: t.bot, botName: t.botName || (typeof BOT_BY_ID !== 'undefined' && BOT_BY_ID[t.bot] && typeof WorkspaceUI !== 'undefined' ? WorkspaceUI.name(BOT_BY_ID[t.bot]) : t.bot),
            sym: t.sym, tf: t.tf !== '?' ? t.tf : '15m', dir: 1, entry: t.entry, exit: t.exit, t0: t.entryTime, t1: t.exitTime, sl: t.sl, tp: t.tp, pnl: t.pnl, r: Number.isFinite(t.r) ? t.r : null,
            reason: /^target/.test(t.reason) ? 'target reached' : /^stop/.test(t.reason) ? 'stop-loss' : t.reason, why: [t.model, 'Binance spot · ' + Z.num(t.qty) + ' ' + t.coin].filter(Boolean), orig: t }); }
        list.sort((a, b) => b.t1 - a.t1); this.trades = list; return list; } catch(e){ return out; } };
    A.collect._bn = true; return true; },

  init(){ if (this._on) return; this._on = true; let n = 0;
    const all = () => { const a = this.wrapDive() || (typeof LiveDive !== 'undefined' && LiveDive.build._bn), b = this.wrapAutopsy() || (typeof Autopsy !== 'undefined' && Autopsy.collect._bn), c = this.wrapScore() || (typeof LiveScore !== 'undefined' && LiveScore.stake._bn && typeof LiveBoard !== 'undefined' && LiveBoard.cellDetail._bn); return a && b && c; };
    if (!all()){ const w = setInterval(() => { if (all() || ++n > 120) clearInterval(w); }, 500); } },
};
if (document.readyState !== 'loading') BnDive.init(); else document.addEventListener('DOMContentLoaded', () => BnDive.init());
