/* ASTRA · Binance TESTNET ticket (step 4 of adding Binance). Play money on Binance's test exchange.
   It talks to the testnet link on this PC (START-BINANCE-TESTNET.bat, http://127.0.0.1:8646), which can
   only reach testnet.binance.vision. You place every order yourself, with three gates:
     1. the session code the link prints in its window (remembered on this PC under CODE_KEY, tied to that
        run of the link: a restarted link has a new code, so the old one is dropped; never synced),
     2. the link's own checks: spot BUY only, a stop below and a target above, a ceiling per order.
   Right after a buy, the link protects it with one OCO sell (target + stop). "Close" sells what you hold
   of that coin at market after cancelling its open orders, and needs two presses.
   CODE_KEY has no astra_ prefix on purpose: js/sync.js only copies astra_* keys, so the code stays on this PC. */
'use strict';
const BnTestnet = window.BnTestnet = {
  URL: 'http://127.0.0.1:8646',
  CODE_KEY: 'tmBnTestnetCode',
  h: null, bal: null, ord: null, code: '', last: null, busy: false, arm: '', rule: null,
  mine: new Map(),      // pair -> [{ qty, listId }] (one per buy): what THIS ticket bought, so Close sells only that (memory only)
  f: { sym: '', usdt: 20, stop: 2, target: 3 },
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  num(v, d){ if (!Number.isFinite(v)) return '—'; const a = Math.abs(v); return a >= 1000 ? v.toLocaleString('en-US', { maximumFractionDigits: d == null ? 2 : d }) : a >= 1 ? v.toLocaleString('en-US', { maximumFractionDigits: 4 }) : v.toLocaleString('en-US', { maximumSignificantDigits: 6 }); },
  async get(path){ const r = await fetch(this.URL + path, { cache: 'no-store', signal: AbortSignal.timeout(8000) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.message || ('the testnet link answered ' + r.status)); return j; },
  async post(path, body){ const r = await fetch(this.URL + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store', signal: AbortSignal.timeout(25000) });
    const j = await r.json().catch(() => ({})); if (!r.ok) { const e = new Error(j.message || ('the testnet link answered ' + r.status)); e.code = j.error; throw e; } return j; },

  /* ---------- status ---------- */
  async poll(again){ try { this.h = await this.get('/health' + (again ? '?recheck=1' : '')); } catch(e){ this.h = null; }
    this.recall();
    if (this.h && this.h.linked && this.panel()){ await this.load(); } this.paint(); this.repaintSettings(); },
  async load(){ try { this.bal = await this.get('/balances'); } catch(e){ this.bal = null; } try { this.ord = await this.get('/orders'); } catch(e){ this.ord = null; } },
  /* the code is remembered per run of the link (its start time + process id) */
  run(){ const h = this.h; return h && h.startedAt ? h.startedAt + ':' + (h.pid || 0) : ''; },
  recall(){ const run = this.run(); if (!run) return; let s = null; try { s = JSON.parse(localStorage.getItem(this.CODE_KEY) || 'null'); } catch(e){}
    if (!s) return; if (s.run !== run || this.h.locked){ this.forget(); return; } if (!this.code && /^\d{6}$/.test(s.code || '')) this.code = s.code; },
  remember(){ const run = this.run(); if (!run || this.code.length !== 6) return; try { localStorage.setItem(this.CODE_KEY, JSON.stringify({ code: this.code, run })); } catch(e){} },
  forget(){ try { localStorage.removeItem(this.CODE_KEY); } catch(e){} },
  refused(e){ if (e.code === 'bad_code' || e.code === 'locked'){ this.forget(); this.code = ''; this.poll(); } },
  sig(){ const h = this.h; return JSON.stringify([!!h, h && h.linked, h && h.locked, h && h.maxUsdt, h && h.message]); },
  repaintSettings(){ try { if (typeof BinanceLink !== 'undefined') BinanceLink.repaintSettings(); } catch(e){} },

  /* ---------- which pair ---------- */
  chartPair(){ const s = typeof STORE !== 'undefined' ? STORE.symbol : ''; if (/^[A-Z0-9]{2,16}USDT$/.test(s || '')) return s;
    try { if (typeof LiveMap !== 'undefined'){ const p = LiveMap.pairOf(s); if (p) return p; } } catch(e){} return 'BTCUSDT'; },
  coin(sym){ return String(sym || '').replace(/USDT$/, ''); },
  async loadRule(){ const s = this.f.sym; if (!/^[A-Z0-9]{2,16}USDT$/.test(s) || !(this.h && this.h.linked)){ this.rule = null; return; }
    try { const r = await this.get('/rules?symbol=' + encodeURIComponent(s)); if (this.f.sym === s){ this.rule = r; this.paintTicket(); } } catch(e){ if (this.f.sym === s){ this.rule = { err: e.message }; this.paintTicket(); } } },
  levels(){ const r = this.rule; if (!r || !(r.price > 0)) return null; const t = r.tick > 0 ? r.tick : 1e-8, d = Math.max(0, Math.min(10, Math.round(-Math.log10(t)))), rd = v => +(Math.round(v / t) * t).toFixed(d);
    return { price: r.price, stop: rd(r.price * (1 - this.f.stop / 100)), target: rd(r.price * (1 + this.f.target / 100)), d }; },

  /* ---------- the panel ---------- */
  panel(){ return document.getElementById('bntPanel'); },
  toggle(){ if (this.panel()) this.close(); else this.open(); },
  close(){ const p = this.panel(); if (p) p.remove(); clearInterval(this._t); },
  open(){ if (this.panel()) return; const p = document.createElement('div'); p.id = 'bntPanel'; p.className = 'autoSrPanel bnPanel bntPanel'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Binance testnet ticket, play money');
    p.style.left = Math.max(8, Math.round(innerWidth / 2 - 290)) + 'px'; p.style.top = '84px';
    p.innerHTML = '<b>Binance TESTNET · play money</b><div class="bntBody"></div>'; document.body.appendChild(p);
    if (!this.f.sym) this.f.sym = this.chartPair();
    p.addEventListener('click', e => this.click(e)); p.addEventListener('input', e => this.input(e));
    this.paint(); this.poll(); this.loadRule(); clearInterval(this._t); this._t = setInterval(() => { if (!this.panel()) return clearInterval(this._t); this.poll(); }, 15000); },
  paint(){ const p = this.panel(); if (!p) return; const b = p.querySelector('.bntBody'); if (!b) return; const h = this.h, E = s => this.esc(s);
    const steps = '<ol class="bnSteps"><li>Make a testnet key on <b>testnet.binance.vision</b> (log in with GitHub, “Generate HMAC_SHA256 Key”). A real Binance key does not work there, and a testnet key cannot touch your real account.</li><li>Double-click <b>START-BINANCE-TESTNET.bat</b> in the ASTRA folder and type the key and secret into its window. It keeps them only while that window is open.</li><li>Type the six-digit <b>session code</b> the window shows into the box below.</li></ol>';
    if (!h){ b.innerHTML = '<p class="bntWarn">The testnet link is not running.</p>' + steps + '<div class="bntFoot"><button type="button" class="crBtn" data-bt="recheck">Check again</button><button type="button" class="crBtn" data-bt="site">Open testnet.binance.vision ↗</button></div>'; return; }
    if (!h.linked){ b.innerHTML = '<p class="bntWarn">The testnet link is running, but no key works yet: ' + E(h.message || '') + '</p>' + steps + '<div class="bntFoot"><button type="button" class="crBtn" data-bt="recheck">Check again</button></div>'; return; }
    let html = (h.stand_in ? '<p class="bntWarn">Connected to a STAND-IN exchange on this PC (tests).</p>' : '') + (h.locked ? '<p class="bntBad"><b>Trading is locked</b> after 5 wrong session codes. Close the testnet window and start it again for a new code.</p>' : '') +
      '<div class="bntCode"><label><span>Session code</span><input type="password" inputmode="numeric" autocomplete="off" maxlength="6" data-bf="code" value="' + E(this.code) + '" placeholder="6 digits from the window"></label><small>Remembered on this PC until the testnet window closes; a new window means a new code. Ceiling: ' + this.num(h.maxUsdt) + ' USDT per order.</small></div>' +
      '<div class="bntTicket"></div><div class="bntHold"></div><div class="bntBot"></div>';
    b.innerHTML = html; this.paintTicket(); this.paintHold(); if (typeof BnBots !== 'undefined') BnBots.paint(); },
  paintTicket(){ const p = this.panel(), el = p && p.querySelector('.bntTicket'); if (!el) return; const E = s => this.esc(s), f = this.f, L = this.levels(), c = this.coin(f.sym), h = this.h || {};
    const ready = L && f.usdt > 0 && f.usdt <= (h.maxUsdt || 0) && this.code.length === 6 && !h.locked && !this.busy;
    const field = (k, label, v, extra) => '<label><span>' + label + '</span><input data-bf="' + k + '" value="' + E(v) + '" ' + (extra || '') + '></label>';
    el.innerHTML = '<div class="bntRow">' + field('sym', 'Pair', f.sym, 'spellcheck="false" autocomplete="off" list="bntPairs"') + field('usdt', 'Amount (USDT)', f.usdt, 'type="number" min="1" step="1" inputmode="decimal"') + field('stop', 'Stop % below', f.stop, 'type="number" min="0.2" step="0.1" inputmode="decimal"') + field('target', 'Target % above', f.target, 'type="number" min="0.2" step="0.1" inputmode="decimal"') + '</div>' +
      '<datalist id="bntPairs">' + ['BTCUSDT', 'ETHUSDT', 'BNBUSDT', 'SOLUSDT', 'XRPUSDT', 'LTCUSDT', 'ADAUSDT', 'DOGEUSDT'].map(s => '<option value="' + s + '">').join('') + '</datalist>' +
      '<div class="bntLv">' + (this.rule && this.rule.err ? '<span class="bntBadT">' + E(this.rule.err) + '</span>' : L ? '<span>Price now <b>' + this.num(L.price, L.d) + '</b></span><span class="dn">Stop <b>' + this.num(L.stop, L.d) + '</b></span><span class="up">Target <b>' + this.num(L.target, L.d) + '</b></span><span>Risk about <b>' + this.num(f.usdt * f.stop / 100) + ' USDT</b></span>' : '<span>Reading the testnet price…</span>') + '</div>' +
      '<div class="bntGo"><button type="button" class="bntBuy" data-bt="buy" ' + (ready ? '' : 'disabled') + '>' + (this.busy ? 'Sending…' : 'BUY ' + E(c) + ' on the testnet') + '</button></div>' +
      '<p class="bntNote">Spot buys only. Right after it fills, the link places one sell order holding your target and your stop. Testnet prices and fills are Binance’s test market, not the real one.</p>' +
      (this.last ? '<div class="bntLast ' + (this.last.ok ? (this.last.warn ? 'warn' : 'ok') : 'bad') + '">' + this.last.html + '</div>' : ''); },
  paintHold(){ const p = this.panel(), el = p && p.querySelector('.bntHold'); if (!el) return; const E = s => this.esc(s), rows = (this.bal && this.bal.rows) || [], ord = (this.ord && this.ord.rows) || [];
    const usdt = rows.find(r => r.asset === 'USDT'), coins = rows.filter(r => r.asset !== 'USDT');
    let h = '<h4>Testnet account <small>' + (usdt ? this.num(usdt.free) + ' USDT free' : '') + '</small><button type="button" class="crBtn" data-bt="refresh">Refresh</button></h4>';
    h += coins.length ? '<table class="bnTbl"><thead><tr><th>Coin</th><th>Free</th><th>In orders</th><th></th></tr></thead><tbody>' + coins.map(r => { const sym = r.asset + 'USDT', armed = this.arm === sym, mm = this.mine.get(sym), m = mm && mm.length ? { qty: mm.reduce((a, x) => a + x.qty, 0) } : null;
      const label = m ? (armed ? 'Press again: sell my ' + this.num(m.qty) + ' ' + E(r.asset) : 'Close mine (' + this.num(m.qty) + ')') : (armed ? 'Press again: sell ALL ' + E(r.asset) + ' at market' : 'Sell all');
      return '<tr><td><b>' + E(r.asset) + '</b></td><td>' + this.num(r.free) + '</td><td>' + this.num(r.locked) + '</td><td><button type="button" class="bntClose' + (armed ? ' armed' : '') + '" data-bt="close:' + E(sym) + '"' + (this.busy || (this.h && this.h.locked) ? ' disabled' : '') + ' title="' + (m ? 'Cancels the stop and target of what you bought here and sells only that' : 'Cancels this pair’s open orders and sells every free ' + E(r.asset) + ', including coins the testnet gave you') + '">' + label + '</button></td></tr>'; }).join('') + '</tbody></table>' : '<p class="bnDim">No coins held besides USDT.</p>';
    if (ord.length) h += '<h4>Open orders</h4><table class="bnTbl"><thead><tr><th>Pair</th><th>Type</th><th>Price</th><th>Stop</th><th>Qty</th></tr></thead><tbody>' + ord.map(o => '<tr><td>' + E(o.symbol) + '</td><td>' + E(o.type === 'LIMIT_MAKER' ? 'target' : o.type === 'STOP_LOSS_LIMIT' ? 'stop' : o.type) + '</td><td>' + this.num(+o.price) + '</td><td>' + (+o.stopPrice > 0 ? this.num(+o.stopPrice) : '—') + '</td><td>' + this.num(+o.origQty) + '</td></tr>').join('') + '</tbody></table>';
    el.innerHTML = h; },
  input(e){ const t = e.target, k = t.dataset && t.dataset.bf; if (!k) return;
    if (k === 'code'){ this.code = t.value.replace(/\D/g, '').slice(0, 6); if (t.value !== this.code) t.value = this.code; if (this.code.length === 6) this.remember(); else if (!this.code) this.forget(); return this.refreshButton(); }
    if (k === 'sym'){ this.f.sym = t.value.trim().toUpperCase(); this.rule = null; clearTimeout(this._rt); this._rt = setTimeout(() => this.loadRule(), 400); return this.keepFocus(t, () => this.paintTicket()); }
    const v = parseFloat(t.value); this.f[k] = Number.isFinite(v) && v > 0 ? v : 0; this.keepFocus(t, () => this.paintTicket()); },
  keepFocus(t, fn){ const k = t.dataset.bf, pos = t.selectionStart; fn(); const n = this.panel() && this.panel().querySelector('[data-bf="' + k + '"]'); if (n){ n.focus(); try { if (pos != null) n.setSelectionRange(pos, pos); } catch(e){} } },
  refreshButton(){ const p = this.panel(), b = p && p.querySelector('[data-bt="buy"]'); if (!b) return; const f = this.f, h = this.h || {}, L = this.levels();
    b.disabled = !(L && f.usdt > 0 && f.usdt <= (h.maxUsdt || 0) && this.code.length === 6 && !h.locked && !this.busy); },
  click(e){ const b = e.target.closest && e.target.closest('button[data-bt]'); if (!b) return; const v = b.dataset.bt;
    if (v === 'recheck') return this.poll(true);
    if (v === 'site'){ window.open('https://testnet.binance.vision/', '_blank', 'noopener'); return; }
    if (v === 'refresh'){ this.load().then(() => this.paintHold()); this.loadRule(); return; }
    if (v === 'buy') return this.buy();
    if (v.startsWith('close:')){ const sym = v.slice(6); if (this.arm !== sym){ this.arm = sym; clearTimeout(this._at); this._at = setTimeout(() => { this.arm = ''; this.paintHold(); }, 6000); return this.paintHold(); } this.arm = ''; return this.closePair(sym); } },
  say(ok, html, warn){ this.last = { ok, html, warn }; this.paintTicket(); },
  async buy(){ const f = this.f, L = this.levels(), c = this.coin(f.sym); if (!L || this.busy) return;
    this.busy = true; this.paintTicket();
    try { const r = await this.post('/order', { code: this.code, symbol: f.sym, side: 'BUY', usdt: f.usdt, stop: L.stop, target: L.target });
      this.mine.set(r.symbol, (this.mine.get(r.symbol) || []).concat([{ qty: r.protectedQty || r.qty, listId: r.protected ? r.orderListId : null }]));
      this.say(true, '<b>Bought ' + this.num(r.qty) + ' ' + this.esc(c) + '</b> for ' + this.num(r.spent) + ' USDT (average ' + this.num(r.avgPrice) + ').' + (r.protected ? ' Protected: stop ' + this.num(r.stop) + ', target ' + this.num(r.target) + '.' : ' <b>NOT protected:</b> ' + this.esc(r.protectWhy || '')), !r.protected);
      if (typeof toast === 'function') toast('TESTNET: bought ' + c + (r.protected ? ' with stop and target' : ', but without its stop'), r.protected ? 'ok' : 'warn');
    } catch(e){ this.say(false, '<b>Not placed.</b> ' + this.esc(e.message)); this.refused(e); }
    this.busy = false; await this.load(); this.paintTicket(); this.paintHold(); this.loadRule(); },
  async closePair(sym){ if (this.busy) return; this.busy = true; this.paintHold();
    const m = this.mine.get(sym);
    if (m && m.length){ try { let sold = 0, got = 0, msg = '';
        for (const one of m){ const x = await this.post('/close-position', { code: this.code, symbol: sym, qty: one.qty, orderListId: one.listId }); sold += x.sold || 0; got += x.got || 0; if (x.message) msg = x.message; }
        this.mine.delete(sym); this.say(true, sold > 0 ? '<b>Closed yours:</b> sold ' + this.num(sold) + ' ' + this.esc(this.coin(sym)) + ' for ' + this.num(got) + ' USDT.' : this.esc(msg || 'Nothing left to sell.'));
      } catch(e){ this.say(false, '<b>Not closed.</b> ' + this.esc(e.message)); this.refused(e); }
      this.busy = false; await this.load(); this.paintHold(); return; }
    try { const r = await this.post('/close', { code: this.code, symbol: sym });
      this.say(true, r.sold > 0 ? '<b>Closed ' + this.esc(this.coin(sym)) + ':</b> sold ' + this.num(r.sold) + ' for ' + this.num(r.got) + ' USDT' + (r.cancelled ? ', ' + r.cancelled + ' open order' + (r.cancelled === 1 ? '' : 's') + ' cancelled' : '') + '.' : this.esc(r.message || 'Nothing to sell.') + (r.cancelled ? ' ' + r.cancelled + ' open order(s) cancelled.' : ''));
      if (typeof toast === 'function') toast('TESTNET: ' + this.coin(sym) + ' closed', 'ok');
    } catch(e){ this.say(false, '<b>Not closed.</b> ' + this.esc(e.message)); this.refused(e); }
    this.busy = false; await this.load(); this.paintHold(); },

  /* ---------- Settings → Binance ---------- */
  settingsHtml(){ const h = this.h, s = !h ? 'Not running' : !h.linked ? 'Running, no working key' : h.locked ? 'Locked (wrong codes)' : 'Ready · ceiling ' + this.num(h.maxUsdt) + ' USDT';
    return '<div class="vnSet bntSet"><h4><i class="bntBadge">TESTNET</i> Trading on Binance’s test exchange (play money)</h4>' +
      '<p><b>' + this.esc(s) + '.</b> A separate link, START-BINANCE-TESTNET.bat, places spot buys with a stop and a target on testnet.binance.vision only. It cannot reach the real exchange. You place each order yourself with the session code the link shows in its window (typed once per run of the link), or let one bot copy its Binance buys there from the ticket.</p>' +
      '<button type="button" class="crBtn go" data-bnset="testnet">Open the testnet ticket</button></div>'; },
  init(){ if (this._on) return; this._on = true; this.poll(); setInterval(() => { if (!this.panel()) this.poll(); }, 60000); },
};
if (document.readyState !== 'loading') BnTestnet.init(); else document.addEventListener('DOMContentLoaded', () => BnTestnet.init());
