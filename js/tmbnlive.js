/* ASTRA · Binance LIVE (step 6 of adding Binance, the user's yes 2026-12-06). REAL MONEY, Spot only.
   It talks to the live link on this PC (START-BINANCE-LIVE.bat, http://127.0.0.1:8647). That link holds
   the key (trading on, withdrawals off), checks a six-digit session code on every order, buys only USDT
   pairs, protects every buy at once with one OCO sell (stop + target; if Binance refuses it, the coins
   are sold straight back), and has a backstop per order.
   Two ways in, both chosen by the user:
     1. the live ticket (Settings → Binance): you place each order yourself, with the session code only;
        the amount is prefilled from your LIVE risk per trade and you can change it.
     2. the live desk's bots: when the Live map is IN FORCE and sends a trade to Binance, LiveMap calls
        BnLive.submit instead of the MetaTrader bridge. The same gates as a JustMarkets trade apply:
        armed, SHADOW or LIVE, the kill switch, the bot's markets, the desk's choices, signal filters,
        trading hours, a stop and a target; plus, counted across both platforms, the open-position
        limit and the daily loss limit. Size: your LIVE risk per trade (the desk's, or the live caps')
        as a share of the free USDT on Binance, divided by the stop distance. Stop and target are
        carried over as percentages of the entry. SHADOW writes the order down and sends nothing.
   The code is remembered under CODE_KEY (no astra_ prefix, so js/sync.js never copies it), tied to that
   run of the link, and dropped when the link restarts or refuses it. Nothing else is stored here: the
   positions and their results live in the link's own book (astra-data/binance-live-book.json). */
'use strict';
const BnLive = window.BnLive = {
  URL: 'http://127.0.0.1:8647',
  CODE_KEY: 'tmBnLiveCode',
  h: null, bal: null, book: null, code: '', last: null, busy: false, arm: '', rule: null, px: {},
  f: { sym: '', usdt: 0, stop: 2, target: 3, typed: false },
  T(){ return typeof BnTestnet !== 'undefined' ? BnTestnet : null; },
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  num(v, d){ const T = this.T(); return T ? T.num(v, d) : (Number.isFinite(v) ? String(+v.toFixed(4)) : '—'); },
  async get(path){ const r = await fetch(this.URL + path, { cache: 'no-store', signal: AbortSignal.timeout(8000) }); const j = await r.json().catch(() => ({})); if (!r.ok){ const e = new Error(j.message || ('the Binance live link answered ' + r.status)); e.code = j.error; throw e; } return j; },
  async post(path, body){ const r = await fetch(this.URL + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store', signal: AbortSignal.timeout(25000) });
    const j = await r.json().catch(() => ({})); if (!r.ok){ const e = new Error(j.message || ('the Binance live link answered ' + r.status)); e.code = j.error; throw e; } return j; },

  /* ---------- status and the remembered code ---------- */
  async poll(again){ try { this.h = await this.get('/health' + (again ? '?recheck=1' : '')); } catch(e){ this.h = null; }
    this.recall(); if (this.h && this.h.linked && this.panel()) await this.load(); this.paint(); this.repaintSettings(); return this.h; },
  async load(){ try { this.bal = await this.get('/balances'); } catch(e){ this.bal = null; } try { this.book = await this.get('/book'); } catch(e){ this.book = null; } await this.prices(); },
  async prices(){ const pairs = [...new Set(((this.book && this.book.open) || []).map(p => p.symbol))];
    for (const s of pairs){ try { const r = await this.get('/rules?symbol=' + encodeURIComponent(s)); this.px[s] = r.price; } catch(e){} } },
  ready(){ const h = this.h; return !!(h && h.linked && !h.locked && this.code.length === 6); },
  run(){ const h = this.h; return h && h.startedAt ? h.startedAt + ':' + (h.pid || 0) : ''; },
  recall(){ const run = this.run(); if (!run) return; let s = null; try { s = JSON.parse(localStorage.getItem(this.CODE_KEY) || 'null'); } catch(e){}
    if (!s) return; if (s.run !== run || this.h.locked){ this.forget(); return; } if (!this.code && /^\d{6}$/.test(s.code || '')) this.code = s.code; },
  remember(){ const run = this.run(); if (!run || this.code.length !== 6) return; try { localStorage.setItem(this.CODE_KEY, JSON.stringify({ code: this.code, run })); } catch(e){} },
  forget(){ try { localStorage.removeItem(this.CODE_KEY); } catch(e){} },
  refused(e){ if (e && (e.code === 'bad_code' || e.code === 'locked')){ this.forget(); this.code = ''; this.poll(); } },
  sig(){ const h = this.h; return JSON.stringify([!!h, h && h.linked, h && h.locked, h && h.maxUsdt, h && h.message, h && h.ipLocked]); },
  repaintSettings(){ try { if (typeof BinanceLink !== 'undefined') BinanceLink.repaintSettings(); } catch(e){} },
  usdtFree(){ const r = this.bal && (this.bal.rows || []).find(x => x.asset === 'USDT'); return r ? r.free : 0; },

  /* ---------- your LIVE risk per trade ---------- */
  riskPct(bot){ try { if (typeof Live === 'undefined') return 0; Live.load(); const a = bot && Live.state.armed[bot.id];
      if (typeof LiveDesk !== 'undefined' && (a ? a.desk : LiveDesk.isOn())){ const S = LiveDesk.load(); if (S && S.riskPct > 0) return { pct: +S.riskPct, from: 'the live desk' }; }
      return { pct: +Live.state.caps.riskPct || 0, from: 'the live caps' }; } catch(e){ return { pct: 0, from: '' }; } },
  /* the amount to buy so that the stop loses your risk per trade of the free USDT */
  sizeFor(stopFrac, bot){ const rp = this.riskPct(bot), free = this.usdtFree(), risk = free * (rp.pct || 0) / 100;
    if (!(stopFrac > 0)) return { ok: false, why: 'the stop distance is zero' };
    let usdt = risk / stopFrac; const cap = Math.min(free * 0.98, (this.h && this.h.maxUsdt) || Infinity), capped = usdt > cap; usdt = Math.floor(Math.min(usdt, cap) * 100) / 100;
    return { ok: usdt > 0, usdt, risk: +(usdt * stopFrac).toFixed(2), pct: rp.pct, from: rp.from, free, capped, why: usdt > 0 ? '' : 'there is no free USDT on Binance' }; },

  /* ---------- the bots: called by LiveMap when the map is in force and says Binance ---------- */
  async submit(bot, sig, route){
    if (typeof Live === 'undefined') return { ok: false, reason: 'the live desk is not loaded', venue: 'BN' };
    Live.load(); const a = Live.state.armed[bot.id], desk = typeof LiveDesk !== 'undefined' && !!(a || {}).desk;
    if (desk) LiveDesk.saw(bot, sig);
    const base = { bot: bot.id, botName: bot.name, sym: sig.sym, dir: sig.dir, venue: 'BN', pair: route.target, at: Date.now(), tf: sig.tf, model: sig.model,
                   trigger: typeof SignalFilter !== 'undefined' ? SignalFilter.name(sig) : undefined };
    let g; try { g = await this.gate(bot, sig, route, a, desk); } catch(e){ g = { ok: false, reason: 'the Binance live link did not answer (' + (e.message || e) + ')' }; }
    if (!g.ok){ Live.record(Object.assign({}, base, { sent: false, refused: g.reason }));
      if (desk) LiveDesk.refused(bot, sig, g.reason, g.stage || 'binance', g.quiet);
      return { ok: false, reason: g.reason, venue: 'BN' }; }
    const coin = route.target.replace(/USDT$/, ''), what = 'BUY ' + coin + ' for ' + this.num(g.usdt) + ' USDT on Binance · stop ' + this.num(g.stop) + ' · target ' + this.num(g.target) + ' · risk ' + this.num(g.risk) + ' USDT';
    if (g.mode !== 'live'){
      Live.record(Object.assign({}, base, { usdt: g.usdt, entry: g.px, sl: g.stop, tp: g.target, sent: false, shadow: true, desk }));
      Live.audit('shadow-order', bot.name + ' would ' + what, { pair: route.target, usdt: g.usdt });
      if (desk){ LiveDesk.sent(bot, sig, false, 0); LiveDesk.note('shadow', 'SHADOW · ' + bot.name + ' would ' + what); }
      return { ok: true, shadow: true, venue: 'BN' };
    }
    let j = null, err = null;
    try { j = await this.post('/order', { code: this.code, symbol: route.target, side: 'BUY', usdt: g.usdt, stop: g.stop, target: g.target, tag: String(bot.id).replace(/[^A-Za-z0-9_]/g, '').slice(0, 12) }); }
    catch(e){ err = e; this.refused(e); }
    const ok = !!(j && j.ok && j.protected);
    Live.record(Object.assign({}, base, { usdt: g.usdt, entry: j ? j.avgPrice : g.px, sl: g.stop, tp: g.target, sent: true, ok, desk, qty: j ? j.qty : 0,
      ticket: j ? 'bn:' + j.orderId : null, brokerSaid: err ? err.message : (j && !j.protected ? 'not protected: ' + (j.protectWhy || '') + (j.unwound ? ' (sold back)' : '') : '') }));
    if (ok){ Live.audit('order', bot.name + ' BUY ' + coin + ' on Binance — ' + this.num(j.qty) + ' for ' + this.num(j.spent) + ' USDT, stop ' + this.num(j.stop) + ', target ' + this.num(j.target), j);
      if (typeof toast === 'function') toast('LIVE Binance BUY ' + coin + ' — ' + this.num(j.spent) + ' USDT, protected', 'ok');
      if (desk){ LiveDesk.sent(bot, sig, true, 0); LiveDesk.note('order', 'REAL · BINANCE · ' + bot.name + ' bought ' + this.num(j.qty) + ' ' + coin + ' for ' + this.num(j.spent) + ' USDT at ' + this.num(j.avgPrice) + ' · stop ' + this.num(j.stop) + ' · target ' + this.num(j.target)); } }
    else { const why = err ? err.message : (j && j.protectWhy) || 'no answer';
      Live.audit('order-failed', bot.name + ' BUY ' + coin + ' on Binance — ' + (j && !j.protected ? 'bought but NOT protected: ' + why + (j.unwound ? '; sold straight back' : '') : 'refused: ' + why), j || null);
      if (typeof toast === 'function') toast('Binance live order ' + (j && !j.protected ? (j.unwound ? 'bought then sold back (no stop allowed)' : 'NOT protected — check Binance') : 'refused: ' + why), 'warn');
      if (desk) LiveDesk.note('order-failed', 'REAL order on Binance ' + (j && !j.protected ? (j.unwound ? 'bought and sold straight back: ' : 'bought WITHOUT its stop: ') : 'refused: ') + bot.name + ' ' + coin + ' — ' + why); }
    if (this.panel()) this.load().then(() => this.paintHold());
    return { ok, result: j || { error: err && err.code, message: err && err.message }, venue: 'BN' };
  },

  /* the same gates as a JustMarkets trade, plus Binance's own; counted across both platforms */
  async gate(bot, sig, route, a, desk){
    const C = Live.state.caps;
    if (!a) return { ok: false, reason: 'not armed' };
    if (Live.state.killedAt) return { ok: false, reason: 'live trading was stopped: ' + Live.state.killReason };
    if (!(sig.dir > 0)) return { ok: false, reason: 'Binance Spot can’t sell short' };
    if (typeof Bots !== 'undefined' && Bots.refuses){ const no = Bots.refuses(bot.id, sig.sym); if (no) return { ok: false, reason: no, stage: 'markets' }; }
    let dg = null; if (desk){ dg = LiveDesk.gate(bot, sig); if (!dg.ok) return { ok: false, reason: dg.why, stage: 'desk', quiet: !!dg.quiet }; }
    if (typeof SignalFilter !== 'undefined'){ const sf = SignalFilter.allows(bot.id, sig, 'live'); if (!sf.ok) return { ok: false, reason: sf.why, stage: 'signal' }; }
    if (!desk && !C.instruments.includes(sig.sym)) return { ok: false, reason: (typeof baseAsset === 'function' ? baseAsset(sig.sym) : sig.sym) + ' is not on the allowed list' };
    const now = Live.hhmm();
    if (C.sessionFrom <= C.sessionTo ? (now < C.sessionFrom || now > C.sessionTo) : (now < C.sessionFrom && now > C.sessionTo))
      return { ok: false, reason: 'outside the trading hours ' + C.sessionFrom + '–' + C.sessionTo };
    const sl = dg ? dg.sl : sig.sl, tp = dg ? dg.tp : (sig.tp || 0), e0 = sig.entry;
    if (!(sl > 0) || !(sl < e0)) return { ok: false, reason: 'no valid stop-loss below the entry' };
    if (!(tp > e0)) return { ok: false, reason: 'A target is required for unattended trades; set one in Exit rules.' };
    /* the link: fresh, linked, unlocked, and for LIVE the code */
    await this.poll();
    if (!this.h) return { ok: false, reason: 'the Binance live link is not running (START-BINANCE-LIVE.bat)' };
    if (!this.h.linked) return { ok: false, reason: 'the Binance live link has no working key: ' + (this.h.message || '') };
    if (this.h.locked) return { ok: false, reason: 'the Binance live link is locked after wrong session codes' };
    if (a.mode === 'live' && this.code.length !== 6) return { ok: false, reason: 'type the Binance live session code in the Binance live ticket first' };
    await this.load(); if (!this.bal || !this.book) return { ok: false, reason: 'the Binance balance or positions could not be read' };
    const open = this.book.open || [];
    if (open.some(p => p.symbol === route.target)) return { ok: false, reason: 'already live in ' + route.target + ' on Binance' };
    if (desk){ const S = LiveDesk.load(), n = LiveDesk.deskPositions().length + open.length;
      if (n >= S.maxOpen) return { ok: false, reason: 'the desk already holds ' + n + ' real positions across JustMarkets and Binance (its limit is ' + S.maxOpen + ')' };
      const pool = LiveDesk.budget(), day = LiveDesk.dayPnl() + (this.book.todayNet || 0);
      if (pool > 0 && day < -(pool * S.maxDailyLossPct / 100)) return { ok: false, reason: 'today’s loss across both platforms has reached the desk’s daily stop of ' + S.maxDailyLossPct + '%' };
    } else {
      Live.loadBook(); const n = Live.book.open.length + open.length;
      if (n >= C.maxOpen) return { ok: false, reason: 'already holding ' + n + ' live positions across JustMarkets and Binance (limit ' + C.maxOpen + ')' };
      const bal = Live.bridge.balance || Live.state.startBalance || 0, day = Live.dayPnl() + (this.book.todayNet || 0);
      if (bal > 0 && day < -(bal * C.maxDailyLossPct / 100)) return { ok: false, reason: 'daily loss limit of ' + C.maxDailyLossPct + '% reached (both platforms)' };
    }
    /* size and levels on Binance's own price */
    let rule; try { rule = await this.get('/rules?symbol=' + encodeURIComponent(route.target)); } catch(e){ return { ok: false, reason: e.message }; }
    const stopFrac = (e0 - sl) / e0, tgtFrac = (tp - e0) / e0, px = rule.price, tk = rule.tick > 0 ? rule.tick : 1e-8, dg2 = Math.max(0, Math.min(10, Math.round(-Math.log10(tk)))), rd = v => +(Math.round(v / tk) * tk).toFixed(dg2);
    if (!(stopFrac > 0.0005 && stopFrac < 0.5)) return { ok: false, reason: 'the stop is ' + (stopFrac * 100).toFixed(2) + '% away; Binance needs it between 0.05% and 50%' };
    const z = this.sizeFor(stopFrac, bot); if (!z.ok) return { ok: false, reason: z.why };
    if (!(z.pct > 0)) return { ok: false, reason: 'no risk per trade is set in LIVE' };
    if (rule.minNotional && z.usdt < rule.minNotional) return { ok: false, reason: 'your risk per trade (' + z.pct + '% of ' + this.num(z.free) + ' USDT, stop ' + (stopFrac * 100).toFixed(2) + '% away) buys only ' + this.num(z.usdt) + ' USDT; Binance needs at least ' + this.num(rule.minNotional) };
    return { ok: true, mode: a.mode, usdt: z.usdt, risk: z.risk, px, stop: rd(px * (1 - stopFrac)), target: rd(px * (1 + tgtFrac)) };
  },

  /* ---------- the live ticket ---------- */
  panel(){ return document.getElementById('bnlPanel'); },
  toggle(){ if (this.panel()) this.close(); else this.open(); },
  close(){ const p = this.panel(); if (p) p.remove(); clearInterval(this._t); },
  open(){ if (this.panel()) return; const p = document.createElement('div'); p.id = 'bnlPanel'; p.className = 'autoSrPanel bnPanel bntPanel bnlPanel'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Binance live ticket, real money');
    p.style.left = Math.max(8, Math.round(innerWidth / 2 - 290)) + 'px'; p.style.top = '84px';
    p.innerHTML = '<b>Binance LIVE · real money</b><div class="bntBody"></div>'; document.body.appendChild(p);
    const T = this.T(); if (!this.f.sym) this.f.sym = T ? T.chartPair() : 'BTCUSDT';
    p.addEventListener('click', e => this.click(e)); p.addEventListener('input', e => this.input(e));
    this.paint(); this.poll().then(() => this.loadRule()); clearInterval(this._t); this._t = setInterval(() => { if (!this.panel()) return clearInterval(this._t); this.poll(); }, 15000); },
  async loadRule(){ const s = this.f.sym; if (!/^[A-Z0-9]{2,16}USDT$/.test(s) || !(this.h && this.h.linked)){ this.rule = null; return this.paintTicket(); }
    try { const r = await this.get('/rules?symbol=' + encodeURIComponent(s)); if (this.f.sym === s){ this.rule = r; this.paintTicket(); } } catch(e){ if (this.f.sym === s){ this.rule = { err: e.message }; this.paintTicket(); } } },
  levels(){ const r = this.rule; if (!r || !(r.price > 0)) return null; const t = r.tick > 0 ? r.tick : 1e-8, d = Math.max(0, Math.min(10, Math.round(-Math.log10(t)))), rd = v => +(Math.round(v / t) * t).toFixed(d);
    return { price: r.price, stop: rd(r.price * (1 - this.f.stop / 100)), target: rd(r.price * (1 + this.f.target / 100)) }; },
  paint(){ const p = this.panel(); if (!p) return; const b = p.querySelector('.bntBody'); if (!b) return; const h = this.h, E = s => this.esc(s);
    const steps = '<ol class="bnSteps"><li>On Binance, make an API key with only <b>Enable Reading</b> and <b>Enable Spot &amp; Margin Trading</b> ticked. Never tick withdrawals or transfers: the link refuses such a key. Restrict it to your IP address.</li><li>Double-click <b>START-BINANCE-LIVE.bat</b> in the ASTRA folder and type the key and secret into its window.</li><li>Type the six-digit session code it shows below. Closing that window stops all Binance trading from ASTRA.</li></ol>';
    if (!h){ b.innerHTML = '<p class="bntWarn">The Binance live link is not running.</p>' + steps + '<div class="bntFoot"><button type="button" class="crBtn" data-bl="recheck">Check again</button></div>'; return; }
    if (!h.linked){ b.innerHTML = '<p class="bntWarn">The live link is running, but no key works yet: ' + E(h.message || '') + '</p>' + steps + '<div class="bntFoot"><button type="button" class="crBtn" data-bl="recheck">Check again</button></div>'; return; }
    b.innerHTML = (h.stand_in ? '<p class="bntWarn">Connected to a STAND-IN exchange on this PC (tests).</p>' : '<p class="bnlReal">REAL MONEY · your Binance Spot account</p>') +
      (h.ipLocked ? '' : '<p class="bntWarn">The key is not locked to an IP address. Lock it on Binance (API Management) for safety.</p>') +
      (h.locked ? '<p class="bntBad"><b>Trading is locked</b> after 5 wrong session codes. Close the live link window and start it again for a new code.</p>' : '') +
      '<div class="bntCode"><label><span>Session code</span><input type="password" inputmode="numeric" autocomplete="off" maxlength="6" data-blf="code" value="' + E(this.code) + '" placeholder="6 digits from the window"></label><small>Remembered on this PC until the live window closes. Backstop: ' + this.num(h.maxUsdt) + ' USDT per order.</small></div>' +
      '<div class="bntTicket"></div><div class="bntHold"></div>';
    this.paintTicket(); this.paintHold(); },
  paintTicket(){ const p = this.panel(), el = p && p.querySelector('.bntTicket'); if (!el) return; const f = this.f, h = this.h || {}, L = this.levels(), E = s => this.esc(s);
    const z = L ? this.sizeFor(f.stop / 100) : null; if (z && z.ok && !f.typed) f.usdt = z.usdt;
    const ready = L && f.usdt > 0 && f.usdt <= (h.maxUsdt || 0) && this.code.length === 6 && !h.locked && !this.busy;
    const field = (k, label, v, extra) => '<label><span>' + label + '</span><input data-blf="' + k + '" value="' + E(v) + '" ' + (extra || '') + '></label>';
    let html = '<div class="bntRow">' + field('sym', 'Pair', f.sym, 'maxlength="20" autocomplete="off" spellcheck="false"') + field('usdt', 'Amount (USDT)', f.usdt, 'inputmode="decimal"') + field('stop', 'Stop % below', f.stop, 'inputmode="decimal"') + field('target', 'Target % above', f.target, 'inputmode="decimal"') + '</div>';
    if (this.rule && this.rule.err) html += '<p class="bntBad">' + E(this.rule.err) + '</p>';
    else if (L) html += '<p class="bntLv"><span>Price now <b>' + this.num(L.price) + '</b></span><span class="dn">Stop <b>' + this.num(L.stop) + '</b></span><span class="up">Target <b>' + this.num(L.target) + '</b></span><span>Risk about <b>' + this.num(f.usdt * f.stop / 100) + ' USDT</b></span></p>' +
      (z && z.pct > 0 ? '<p class="bnlRisk">Your LIVE risk per trade (' + E(z.from) + '): <b>' + z.pct + '%</b> of ' + this.num(z.free) + ' free USDT = ' + this.num(z.free * z.pct / 100) + ' USDT if the stop is hit → <b>' + this.num(z.usdt) + ' USDT</b>' + (z.capped ? ' (capped by what is free)' : '') + (f.typed ? ' · <button type="button" class="crLink" data-bl="suggest">use it</button>' : '') + '</p>' : '');
    html += '<div class="bntGo"><button type="button" class="bntBuy bnlBuy" data-bl="buy" ' + (ready ? '' : 'disabled') + '>' + (this.busy ? 'Working…' : 'BUY ' + E(f.sym.replace(/USDT$/, '') || '—') + ' · real money') + '</button></div>';
    html += '<small class="bntNote">Spot buys only. The link protects each buy at once with one sell order holding your stop and target; if Binance refuses it, the coins are sold straight back.</small>';
    if (this.last) html += '<p class="bntLast ' + (this.last.ok ? (this.last.warn ? 'warn' : 'ok') : 'bad') + '">' + this.last.html + '</p>';
    el.innerHTML = html; },
  paintHold(){ const p = this.panel(), el = p && p.querySelector('.bntHold'); if (!el) return; const E = s => this.esc(s), B = this.book;
    let h = '<h4>Open on Binance <small>(placed from ASTRA)</small><button type="button" class="crBtn" data-bl="refresh">Refresh</button></h4>';
    if (!B){ el.innerHTML = h + '<p class="bntNote">Positions could not be read.</p>'; return; }
    h += '<p class="bnlDay">Free USDT <b>' + this.num(this.usdtFree()) + '</b> · Today <b class="' + ((B.todayNet || 0) >= 0 ? 'up' : 'dn') + '">' + this.num(B.todayNet || 0) + ' USDT</b> · All closed <b class="' + ((B.totalNet || 0) >= 0 ? 'up' : 'dn') + '">' + this.num(B.totalNet || 0) + ' USDT</b></p>';
    if (!(B.open || []).length) h += '<p class="bntNote">Nothing open.</p>';
    else h += '<table class="bnTbl"><thead><tr><th>Pair</th><th>By</th><th>Qty</th><th>Cost</th><th>Now</th><th>Stop / target</th><th></th></tr></thead><tbody>' + B.open.map(o => { const now = this.px[o.symbol] ? o.qty * this.px[o.symbol] : null, armed = this.arm === String(o.listId);
      return '<tr><td>' + E(o.symbol) + '</td><td>' + E(o.bot ? ((typeof BOT_BY_ID !== 'undefined' && BOT_BY_ID[o.bot] && BOT_BY_ID[o.bot].name) || o.bot) : 'ticket') + '</td><td>' + this.num(o.qty) + '</td><td>' + this.num(o.cost) + '</td><td class="' + (now == null ? '' : now >= o.cost ? 'up' : 'dn') + '">' + (now == null ? '—' : this.num(now)) + '</td><td>' + this.num(o.stop) + ' / ' + this.num(o.target) + '</td><td><button type="button" class="bntClose' + (armed ? ' armed' : '') + '" data-bl="close:' + E(o.listId) + '" ' + (this.code.length === 6 && !this.busy ? '' : 'disabled') + '>' + (armed ? 'Press again to sell' : 'Close') + '</button></td></tr>'; }).join('') + '</tbody></table>';
    el.innerHTML = h; },
  input(e){ const t = e.target, k = t.dataset && t.dataset.blf; if (!k) return;
    if (k === 'code'){ this.code = t.value.replace(/\D/g, '').slice(0, 6); if (t.value !== this.code) t.value = this.code; if (this.code.length === 6) this.remember(); else if (!this.code) this.forget(); this.refreshButton(); return this.paintHold(); }
    if (k === 'sym'){ this.f.sym = t.value.trim().toUpperCase(); this.rule = null; clearTimeout(this._rt); this._rt = setTimeout(() => this.loadRule(), 400); return this.keepFocus(t, () => this.paintTicket()); }
    const v = parseFloat(t.value); this.f[k] = Number.isFinite(v) && v > 0 ? v : 0; if (k === 'usdt') this.f.typed = true; this.keepFocus(t, () => this.paintTicket()); },
  keepFocus(t, fn){ const k = t.dataset.blf, pos = t.selectionStart; fn(); const n = this.panel() && this.panel().querySelector('[data-blf="' + k + '"]'); if (n){ n.focus(); try { if (pos != null) n.setSelectionRange(pos, pos); } catch(e){} } },
  refreshButton(){ const p = this.panel(), b = p && p.querySelector('[data-bl="buy"]'); if (!b) return; const f = this.f, h = this.h || {}, L = this.levels();
    b.disabled = !(L && f.usdt > 0 && f.usdt <= (h.maxUsdt || 0) && this.code.length === 6 && !h.locked && !this.busy); },
  say(ok, html, warn){ this.last = { ok, html, warn }; this.paintTicket(); },
  click(e){ const b = e.target.closest && e.target.closest('button[data-bl]'); if (!b) return; const v = b.dataset.bl;
    if (v === 'recheck') return this.poll(true);
    if (v === 'refresh'){ this.load().then(() => this.paintHold()); this.loadRule(); return; }
    if (v === 'suggest'){ this.f.typed = false; return this.paintTicket(); }
    if (v === 'buy') return this.buy();
    if (v.startsWith('close:')){ const id = v.slice(6); if (this.arm !== id){ this.arm = id; clearTimeout(this._at); this._at = setTimeout(() => { this.arm = ''; this.paintHold(); }, 6000); return this.paintHold(); } this.arm = ''; return this.closeOne(id); } },
  async buy(){ const f = this.f, L = this.levels(), c = f.sym.replace(/USDT$/, ''); if (!L || this.busy) return;
    this.busy = true; this.paintTicket();
    try { const r = await this.post('/order', { code: this.code, symbol: f.sym, side: 'BUY', usdt: f.usdt, stop: L.stop, target: L.target, tag: 'ticket' });
      if (typeof Live !== 'undefined' && Live.audit) Live.audit(r.protected ? 'order' : 'order-failed', 'Binance ticket BUY ' + c + ' — ' + this.num(r.qty) + ' for ' + this.num(r.spent) + ' USDT' + (r.protected ? ', stop ' + this.num(r.stop) + ', target ' + this.num(r.target) : ', NOT protected: ' + (r.protectWhy || '') + (r.unwound ? '; sold straight back' : '')), r);
      this.say(true, r.protected ? '<b>Bought ' + this.num(r.qty) + ' ' + this.esc(c) + '</b> for ' + this.num(r.spent) + ' USDT (average ' + this.num(r.avgPrice) + '). Protected: stop ' + this.num(r.stop) + ', target ' + this.num(r.target) + '.'
        : '<b>Bought, but NOT protected:</b> ' + this.esc(r.protectWhy || '') + (r.unwound ? '. The coins were sold straight back (' + this.num(r.gotBack) + ' USDT).' : '.'), !r.protected);
      if (typeof toast === 'function') toast('LIVE Binance: bought ' + c + (r.protected ? ' with stop and target' : (r.unwound ? ', sold straight back (no stop allowed)' : ' WITHOUT its stop')), r.protected ? 'ok' : 'warn');
    } catch(e){ this.say(false, '<b>Not placed.</b> ' + this.esc(e.message)); this.refused(e); }
    this.busy = false; await this.load(); this.paintTicket(); this.paintHold(); this.loadRule(); },
  async closeOne(listId){ const o = ((this.book && this.book.open) || []).find(x => String(x.listId) === String(listId)); if (!o || this.busy) return;
    this.busy = true; this.paintHold();
    try { const x = await this.post('/close-position', { code: this.code, symbol: o.symbol, qty: o.qty, orderListId: o.listId, tag: o.bot || 'ticket' });
      if (typeof Live !== 'undefined' && Live.audit) Live.audit('close', 'Binance ' + o.symbol + ' closed from the ticket — ' + (x.sold > 0 ? 'sold ' + this.num(x.sold) + ' for ' + this.num(x.got) + ' USDT' : (x.message || 'nothing to sell')), x);
      this.say(true, x.sold > 0 ? '<b>Closed:</b> sold ' + this.num(x.sold) + ' ' + this.esc(o.symbol.replace(/USDT$/, '')) + ' for ' + this.num(x.got) + ' USDT.' : this.esc(x.message || 'Nothing left to sell.'));
      if (typeof toast === 'function') toast('LIVE Binance: ' + o.symbol + ' closed', 'ok');
    } catch(e){ this.say(false, '<b>Not closed.</b> ' + this.esc(e.message)); this.refused(e); }
    this.busy = false; await this.load(); this.paintTicket(); this.paintHold(); },

  /* ---------- Settings → Binance ---------- */
  settingsHtml(){ const h = this.h, s = !h ? 'Not running' : !h.linked ? 'Running, no working key' : h.locked ? 'Locked (wrong codes)' : 'Ready' + (h.stand_in ? ' (stand-in)' : '') + ' · backstop ' + this.num(h.maxUsdt) + ' USDT per order';
    const inForce = typeof LiveMap !== 'undefined' && LiveMap.enforced && LiveMap.enforced();
    return '<div class="vnSet bnlSet"><h4><i class="bnlBadge">LIVE</i> Trading on your real Binance account</h4>' +
      '<p><b>' + this.esc(s) + '.</b> START-BINANCE-LIVE.bat places spot buys with a stop and a target on your Binance account (real money). You place orders from the live ticket with its session code; bots in LIVE trade there only when the <b>Live map</b> is in force (' + (inForce ? 'it is' : 'it is not yet') + ') and sends them to Binance.</p>' +
      '<button type="button" class="crBtn go bnlOpen" data-bnset="live">Open the live ticket</button></div>'; },
  init(){ if (this._on) return; this._on = true; this.poll(); setInterval(() => { if (!this.panel()) this.poll(); }, 60000); },
};
if (document.readyState !== 'loading') BnLive.init(); else document.addEventListener('DOMContentLoaded', () => BnLive.init());
