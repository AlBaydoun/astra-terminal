/* ASTRA · new look — the trade pad: BUY and SELL, big, over the chart.

   A key (Enter by default; it can be changed in the shortcuts list) brings up a large pad over the chart:
   the market, whether it is open now, Paper or Live, two big buttons with the prices they would trade at
   and the spread between them, and your preset stop, target and size. B and S press the buttons, P and L
   switch the account, Esc (or the key again) puts the pad away.

     Paper  BUY or SELL places the paper trade at once, at the market price, with the stop and target set
            from your percentages (Bots.manualMarketOpen, the Manual Trading Bot's own entry with every one
            of its checks: risk, size, budgets). You change stop and target afterwards as usual. A small
            button opens the paper ticket in the side panel instead, filled in, for when there is time.
            (The user asked for this one press on 2026-11-29; it places PAPER trades only.)
     Live   BUY or SELL puts the LIVE trading bot's own ticket in the side panel, filled in with the market,
            the side, your lots, and the stop and target from your percentages. Nothing is sent: its bridge,
            session code, arming, typed confirmation, Calculate and Confirm all still come first.
   No button of the pad has the focus when it opens, so a second press of the key never presses BUY or SELL.
   This file never sends a real order, arms anything or changes a limit. */
'use strict';
const TradePad = window.TradePad = {
  CKEY: 'astra_pad_cfg',
  $(id){ return document.getElementById(id); },
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  on(){ return document.documentElement.dataset.face === 'tm'; },
  say(t, k){ if (typeof toast === 'function') toast(t, k || 'info'); },
  /* your preset: stop and target in % of the price, and the size in lots (empty: the ticket's own sizing) */
  cfg(){ let o = {}; try { o = JSON.parse(localStorage.getItem(this.CKEY) || '{}') || {}; } catch(e){} const n = (v, d) => { const x = parseFloat(v); return Number.isFinite(x) && x >= 0 ? x : d; };
    return { sl: n(o.sl, 1.5), tp: n(o.tp, 0.3), lots: n(o.lots, 0) }; },
  setCfg(k, v){ const c = this.cfg(), x = parseFloat(v); c[k] = Number.isFinite(x) && x >= 0 ? x : 0; try { localStorage.setItem(this.CKEY, JSON.stringify(c)); } catch(e){} this.sayLine(); },
  shown(){ const el = this.$('tpPad'); return !!(el && !el.hidden); },
  toggle(){ if (this.shown()) this.close(); else this.open(); },
  open(){ if (!this.on() || typeof TradePlus === 'undefined') return; if (typeof Face !== 'undefined' && Face.room !== 'chart'){ Face.go('chart'); setTimeout(() => this.open(), 230); return; }
    let el = this.$('tpPad'); if (!el){ el = document.createElement('div'); el.id = 'tpPad'; el.className = 'tsOnlyFace'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'false'); el.setAttribute('aria-label', 'Trade pad: buy or sell this market'); el.tabIndex = -1; document.body.appendChild(el);
      el.addEventListener('click', e => this.click(e)); el.addEventListener('input', e => { const t = e.target; if (t.dataset && t.dataset.pdc) this.setCfg(t.dataset.pdc, t.value); });
      document.addEventListener('keydown', e => this.key(e), true); addEventListener('resize', () => { if (this.shown()) this.place(); }); }
    this._back = document.activeElement; el.hidden = false; this.paint(); this.place(); el.focus({ preventScroll: true });
    clearInterval(this._t); this._t = setInterval(() => { if (!this.shown()) return clearInterval(this._t); if (typeof Face !== 'undefined' && Face.room !== 'chart') return this.close(); this.prices(); }, 250); },
  close(){ const el = this.$('tpPad'); if (el) el.hidden = true; clearInterval(this._t); const b = this._back; this._back = null; try { if (b && b.isConnected && b.focus) b.focus({ preventScroll: true }); } catch(e){} },
  /* over the chart, in its middle (over the whole window when the chart is too small for it) */
  place(){ const el = this.$('tpPad'), w = this.$('mainWrap'); if (!el) return; let r = w && w.offsetParent !== null ? w.getBoundingClientRect() : null; if (!r || r.width < 600 || r.height < 380) r = { left: 0, top: 0, width: innerWidth, height: innerHeight };   /* a small chart: the whole window */
    el.style.left = Math.round(r.left) + 'px'; el.style.top = Math.round(r.top) + 'px'; el.style.width = Math.round(r.width) + 'px'; el.style.height = Math.round(r.height) + 'px'; },
  px(v){ return typeof TradePlus !== 'undefined' && TradePlus.px ? TradePlus.px(v) : (isFinite(v) ? String(v) : '–'); },
  quote(){ const q = (typeof STORE !== 'undefined' && STORE.tickers && STORE.tickers.get(STORE.symbol)) || {}, ask = +(q.ask || q.last || q.price), bid = +(q.bid || q.last || q.price); return { ask, bid }; },
  live(){ return typeof TradePlus !== 'undefined' && TradePlus.mode() === 'live'; },
  paint(){ const el = this.$('tpPad'); if (!el) return; const sym = typeof STORE !== 'undefined' ? STORE.symbol : '', base = String(sym || '').replace(/\.(s|m|std)$/i, ''), live = this.live(), E = s => this.esc(s), C = this.cfg();
    let M = null; try { if (typeof SidePanels !== 'undefined' && SidePanels.mkt) M = SidePanels.mkt(Date.now()); } catch(e){}
    const st = !M ? '' : M.unknown ? '<u class="pdSt">HOURS ?</u>' : M.open ? '<u class="pdSt on">OPEN</u>' : '<u class="pdSt off">CLOSED' + (M.next ? ' · opens ' + E(SidePanels.when(M.next)) : '') + '</u>';
    const num = (k, label, v, step, hint) => '<label class="pdCfgF"><span>' + label + '</span><input type="number" min="0" step="' + step + '" inputmode="decimal" data-pdc="' + k + '" value="' + (v > 0 ? v : '') + '" placeholder="' + hint + '" aria-label="' + label + '"></label>';
    el.classList.toggle('live', live); el.innerHTML = '<div class="pdCard" role="document">' +
      '<header class="pdHead"><div><small>TRADE PAD</small><b>' + E(base || 'No market') + '</b>' + (typeof Venue !== 'undefined' ? Venue.tag(sym) : '') + (M ? '<span>' + (M.icon || '') + ' ' + E(M.name) + '</span>' : '') + st + '</div><button type="button" class="pdX" data-pd="close" aria-label="Close the trade pad" title="Close (Esc)">✕</button></header>' +
      '<div class="pdMode" role="group" aria-label="Which account"><button type="button" data-pdm="paper" aria-pressed="' + !live + '" class="' + (live ? '' : 'on') + '"><b>Paper</b><small>play money · places at once</small></button><button type="button" data-pdm="live" aria-pressed="' + live + '" class="' + (live ? 'on' : '') + '"><b>Live</b><small>real account · ticket in the side panel</small></button></div>' +
      '<div class="pdBtns"><button type="button" class="pdB sell" data-pd="sell" aria-label="' + (live ? 'Live ticket to sell ' : 'Sell now, paper, ') + E(base) + '"><small>SELL</small><b id="pdBid">–</b><em>' + (live ? 'live ticket' : 'at market now') + '</em><kbd>S</kbd></button><div class="pdSpread"><small>spread</small><b id="pdSp">–</b></div><button type="button" class="pdB buy" data-pd="buy" aria-label="' + (live ? 'Live ticket to buy ' : 'Buy now, paper, ') + E(base) + '"><small>BUY</small><b id="pdAsk">–</b><em>' + (live ? 'live ticket' : 'at market now') + '</em><kbd>B</kbd></button></div>' +
      '<div class="pdCfg">' + num('sl', 'Stop %', C.sl, '0.05', 'auto') + num('tp', 'Target %', C.tp, '0.05', 'none') + num('lots', 'Lots', C.lots, '0.01', 'usual size') + '</div>' +
      '<p class="pdSay" id="pdSay"></p>' +
      (live ? '' : '<div class="pdSide"><span>Set it up first instead:</span><button type="button" data-pd="tbuy">Buy ticket in the side panel ↗</button><button type="button" data-pd="tsell">Sell ticket ↗</button></div>') +
      '<p class="pdKeys"><kbd>B</kbd> buy · <kbd>S</kbd> sell · <kbd>P</kbd> paper · <kbd>L</kbd> live · <kbd>Esc</kbd> close</p></div>';
    this.sayLine(); this.prices(); },
  /* what the next press does, in words, with your numbers */
  sayLine(){ const el = this.$('pdSay'); if (!el) return; const C = this.cfg(), live = this.live(), base = String((typeof STORE !== 'undefined' && STORE.symbol) || '').replace(/\.(s|m|std)$/i, ''), E = s => this.esc(s);
    const lv = (C.sl > 0 ? 'stop ' + C.sl + '%' : 'the automatic stop') + ' and ' + (C.tp > 0 ? 'target ' + C.tp + '%' : 'no target') + ' from the price', sz = C.lots > 0 ? C.lots + ' lots' : 'the ticket’s usual size';
    el.innerHTML = live ? '<b>REAL ACCOUNT.</b> BUY or SELL puts the LIVE ticket for ' + E(base) + ' in the side panel, filled in: ' + E(sz) + ', ' + E(lv) + '. Nothing is sent from here: its own checks and Confirm come first.'
      : 'BUY or SELL <b class="pdNow">places a paper trade now</b> on ' + E(base) + ' at the market price: ' + E(sz) + ', ' + E(lv) + '. Change them afterwards on the chart or in its card.' + this.bnLine(); },
  /* on a Binance pair: Binance's fee and order rules, and that Spot can't sell short */
  bnLine(){ const sym = typeof STORE !== 'undefined' ? STORE.symbol : ''; if (typeof Venue === 'undefined' || Venue.of(sym) !== 'BN') return '';
    return '<span class="pdBn"><i class="vnTag bn">BN</i> Binance Spot rules: ' + this.esc(Venue.say(sym)) + '. <b>SELL</b> here is a paper-only short: Binance Spot can’t sell a coin you don’t own.</span>'; },
  prices(){ const a = this.$('pdAsk'), b = this.$('pdBid'), s = this.$('pdSp'); if (!a || !b) return; const { ask, bid } = this.quote(), ta = isFinite(ask) && ask > 0 ? this.px(ask) : '–', tb = isFinite(bid) && bid > 0 ? this.px(bid) : '–';
    if (a.textContent !== ta) a.textContent = ta; if (b.textContent !== tb) b.textContent = tb;
    if (s){ const sp = ask > 0 && bid > 0 ? ask - bid : NaN, t = isFinite(sp) ? this.px(sp) + (ask > 0 ? ' · ' + (sp / ask * 100).toFixed(3) + '%' : '') : '–'; if (s.textContent !== t) s.textContent = t; }
    const sym = typeof STORE !== 'undefined' ? STORE.symbol : ''; if (sym !== this._sym){ this._sym = sym; if (!(document.activeElement && document.activeElement.dataset && document.activeElement.dataset.pdc)) this.paint(); } },
  mode(m){ if (typeof TradePlus === 'undefined') return; TradePlus.put(TradePlus.MKEY, m); try { TradePlus.paintTop(); } catch(e){} this.paint(); const b = this.$('tpPad') && this.$('tpPad').querySelector('[data-pdm="' + m + '"]'); if (b) b.focus({ preventScroll: true }); },
  /* stop and target as prices, from the price the side trades at and your percentages, rounded as the broker quotes */
  levels(dir){ const C = this.cfg(), { ask, bid } = this.quote(), p = dir > 0 ? ask : bid; if (!(p > 0)) return null; let d = null; try { const sp = Feed.specFor && Feed.specFor(STORE.symbol); if (sp && Number.isFinite(sp.digits)) d = sp.digits; } catch(e){}
    if (d == null){ const m = String(p).split('.')[1]; d = Math.min(8, Math.max(2, m ? m.length : 2)); } const r = v => +v.toFixed(d);
    return { price: p, sl: C.sl > 0 ? r(p * (1 - dir * C.sl / 100)) : null, tp: C.tp > 0 ? r(p * (1 + dir * C.tp / 100)) : null, lots: C.lots > 0 ? C.lots : null }; },
  go(dir){ if (this.live()) return this.goLive(dir); return this.goPaper(dir); },
  /* Paper: the Manual Trading Bot's own market entry, with your numbers instead of the ticket's boxes */
  async goPaper(dir){ if (this._busy) return; const B = typeof Bots !== 'undefined' ? Bots : null; if (!B || !B.manualMarketOpen){ this.say('The paper desk is not ready yet.', 'warn'); return; }
    const L = this.levels(dir), base = String(STORE.symbol || '').replace(/\.(s|m|std)$/i, ''); if (!L){ this.say('No live price for ' + base + ' right now, so nothing was placed.', 'warn'); return; }
    let sym = STORE.symbol; try { if (B.resolveSymbol) sym = B.resolveSymbol(STORE.symbol) || STORE.symbol; } catch(e){}
    this._busy = true; this.close();
    try { await B.manualMarketOpen({ sym, dir, sl: L.sl, tp: L.tp, tf: STORE.tf, note: 'Trade pad', lots: L.lots || NaN, amt: NaN, amtMode: B.amtMode }); }
    catch(e){ this.say('The paper trade could not be placed: ' + (e && e.message || e), 'warn'); }
    finally { this._busy = false; } try { if (B.render) B.render(); } catch(e){} try { Draw.redraw(); } catch(e){} },
  /* Live: the LIVE trading bot's ticket in the side panel, filled in; you send it there, after its checks */
  goLive(dir){ const L = this.levels(dir) || {}; this.close(); const sym = STORE.symbol, tf = STORE.tf;
    if (typeof SideTrade !== 'undefined' && SideTrade.liveTicket){ if (SideTrade.liveTicket(sym, dir, tf, { lots: L.lots, sl: L.sl, tp: L.tp })) return; }
    try { TradePlus.live(sym, dir); } catch(e){ console.warn('trade pad', e); } },
  /* Paper, set up first: the ticket in the side panel with your numbers in its boxes */
  ticket(dir){ const L = this.levels(dir) || {}; this.close(); if (typeof SideTrade === 'undefined' || !SideTrade.ticket){ try { TradePlus.go(dir); } catch(e){} return; }
    SideTrade.ticket(STORE.symbol, dir, STORE.tf); setTimeout(() => { const host = this.$('tsTradeHost'); if (!host) return; const put = (id, v) => { const el = host.querySelector('#' + id); if (el && v != null && v > 0){ el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); } };
      put('mbQty', L.lots); put('mbSl', L.sl); put('mbTp', L.tp); try { Bots.manualCalc(); } catch(e){} }, 80); },
  click(e){ const m = e.target.closest('[data-pdm]'), b = e.target.closest('[data-pd]'); if (m) return this.mode(m.dataset.pdm); if (!b){ if (e.target === this.$('tpPad')) this.close(); return; }
    const a = b.dataset.pd; if (a === 'close') this.close(); else if (a === 'buy') this.go(1); else if (a === 'sell') this.go(-1); else if (a === 'tbuy') this.ticket(1); else if (a === 'tsell') this.ticket(-1); },
  key(e){ if (!this.shown() || e.ctrlKey || e.altKey || e.metaKey) return; const k = e.key, tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'){ if (k === 'Escape' && this.$('tpPad').contains(e.target)){ e.preventDefault(); e.stopImmediatePropagation(); this.close(); } return; }
    const act = k === 'Escape' ? () => this.close() : /^[bB]$/.test(k) ? () => this.go(1) : /^[sS]$/.test(k) ? () => this.go(-1) : /^[pP]$/.test(k) ? () => this.mode('paper') : /^[lL]$/.test(k) ? () => this.mode('live') : null;
    if (!act) return; if (e.repeat){ e.preventDefault(); e.stopImmediatePropagation(); return; } e.preventDefault(); e.stopImmediatePropagation(); act(); },
};
