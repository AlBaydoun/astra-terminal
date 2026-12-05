/* ASTRA — your Binance account, read only (step 1 of adding Binance).

   A second account card in the top bar, beside the JustMarkets one: what you hold on Binance, valued in USDT.
   Press it for a panel with three lists: your coins, your open orders, and your latest fills.
   It reads from the Binance link on this PC (START-BINANCE-LINK.bat, http://127.0.0.1:8645), which itself only reads
   from Binance. This file sends GET requests to that link and nothing else: it cannot place, change or cancel an
   order, and it saves nothing. */
'use strict';
const BinanceLink = window.BinanceLink = {
  URL: 'http://127.0.0.1:8645',
  h: null, bal: null, ord: null, fills: null, tab: 'bal', busy: {}, err: {},
  async get(path){ const r = await fetch(this.URL + path, { cache: 'no-store', signal: AbortSignal.timeout(path === '/trades' ? 20000 : 6000) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.message || ('the link answered ' + r.status)); return j; },
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  amt(v){ if (!Number.isFinite(v)) return '—'; const a = Math.abs(v); return a >= 1000 ? v.toLocaleString(undefined, { maximumFractionDigits: 2 }) : a >= 1 ? v.toLocaleString(undefined, { maximumFractionDigits: 4 }) : v.toLocaleString(undefined, { maximumSignificantDigits: 6 }); },
  usd(v){ return Number.isFinite(v) ? (typeof fmtNum === 'function' ? fmtNum(v) : v.toFixed(2)) : '—'; },
  when(ms){ if (!ms) return ''; const d = new Date(ms); return d.toLocaleDateString(undefined, { day: '2-digit', month: 'short' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); },

  /* ---------- the card in the top bar ---------- */
  pill(){ let p = document.getElementById('bnPill'); if (p) return p; const jm = document.getElementById('acctPill'); if (!jm) return null;
    p = document.createElement('button'); p.type = 'button'; p.id = 'bnPill'; p.className = 'acctPill bnPill folded off';   /* small, like the folded JustMarkets card: the details are in its panel */
    p.innerHTML = '<span class="apHead"><i class="apDot"></i><span class="apName">BINANCE</span><small class="apLogin">READ ONLY</small></span><span class="apMain"><b class="apBal">—</b><small class="apCur">USDT</small></span><span class="apRow"><span>Coins <b class="bnCoins">—</b></span><span>Orders <b class="bnOrd">—</b></span><span class="apGo">Details ↗</span></span>';
    jm.after(p); p.addEventListener('click', e => { e.stopPropagation(); this.toggle(); }); return p; },
  paintPill(){ const p = this.pill(); if (!p) return; const h = this.h, on = !!(h && h.linked), b = this.bal;
    p.classList.toggle('off', !on); p.classList.toggle('bnIdle', !h);
    p.querySelector('.apLogin').textContent = !h ? 'NOT RUNNING' : !on ? 'NO KEY' : h.testnet ? 'TESTNET' : 'READ ONLY';
    p.querySelector('.apBal').textContent = on && b ? this.usd(b.total) : '—';
    p.querySelector('.bnCoins').textContent = on && b ? b.rows.length : '—';
    p.querySelector('.bnOrd').textContent = on && this.ord ? this.ord.rows.length : '—';
    p.title = !h ? 'The Binance link is not running — start START-BINANCE-LINK.bat to see your Binance account here (read only)'
      : !on ? 'The Binance link is running but has no usable key: ' + (h.message || h.reason) + ' — press for details'
      : 'Your Binance account, read only: about ' + this.usd(b && b.total) + ' USDT in ' + (b ? b.rows.length : 0) + ' coins — press for balances, open orders and fills'; },

  /* ---------- reading ---------- */
  async poll(again){ let h = null; try { h = await this.get('/health' + (again ? '?recheck=1' : '')); } catch(e){ h = null; }
    this.h = h && h.venue === 'binance' ? h : null;
    if (this.h && this.h.linked){ await this.load('bal'); if (!this.ord || Date.now() - this.ord.asof > 30000) await this.load('ord'); }
    else { this.bal = null; this.ord = null; }
    this.paintPill(); if (this.panelEl()) this.paintPanel(); this.repaintSettings(); },
  async load(which){ if (this.busy[which]) return; this.busy[which] = true; this.err[which] = '';
    try { if (which === 'bal') this.bal = await this.get('/balances'); else if (which === 'ord') this.ord = await this.get('/orders'); else this.fills = await this.get('/trades?limit=300'); }
    catch(e){ this.err[which] = e.message || String(e); }
    this.busy[which] = false; },

  /* ---------- the panel ---------- */
  panelEl(){ return document.getElementById('bnPanel'); },
  toggle(){ const p = this.panelEl(); if (p){ p.remove(); return; } this.open(); },
  open(){ const p = document.createElement('div'); p.id = 'bnPanel'; p.className = 'autoSrPanel bnPanel'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Binance account, read only');
    const pill = this.pill(), r = pill ? pill.getBoundingClientRect() : { left: innerWidth - 560, bottom: 60 };
    p.style.left = Math.max(8, Math.min(innerWidth - 548, r.left - 120)) + 'px'; p.style.top = (r.bottom + 8) + 'px';
    p.innerHTML = '<b>Binance · read only</b><div class="bnBody"></div>'; document.body.appendChild(p);
    p.addEventListener('click', e => { const t = e.target.closest('[data-bn]'); if (!t) return; const v = t.dataset.bn;
      if (v === 'refresh'){ this.refresh(); return; } this.tab = v; this.paintPanel(); if (v === 'fills' && !this.fills) this.refresh(); });
    this.paintPanel(); if (this.h && this.h.linked) this.refresh(); },
  async refresh(){ const t = this.tab === 'fills' ? 'fills' : this.tab; this.paintPanel(true); await this.load(t); if (t !== 'ord') await this.load('ord'); this.paintPill(); this.paintPanel(); },
  paintPanel(loading){ const p = this.panelEl(); if (!p) return; const body = p.querySelector('.bnBody'); if (!body) return; const h = this.h;
    if (!h || !h.linked){ body.innerHTML = this.setupHtml(h); return; }
    const k = h.key || {}, tabs = [['bal', 'Coins', this.bal ? this.bal.rows.length : ''], ['ord', 'Open orders', this.ord ? this.ord.rows.length : ''], ['fills', 'Fills', this.fills ? this.fills.rows.length : '']];
    let html = '<div class="bnKey">' + this.flag(true, 'Read only — this link cannot trade') + this.flag(!k.withdrawals, k.withdrawals ? 'Key can withdraw!' : 'No withdrawals') + this.flag(!!k.ipRestrict, k.ipRestrict ? 'IP-locked' : 'Not IP-locked', !k.ipRestrict) + (k.trading ? this.flag(false, 'Key allows trading', true) : '') + (h.testnet ? this.flag(true, 'Testnet') : '') + '</div>';
    html += '<div class="bnTabs" role="tablist">' + tabs.map(([id, w, n]) => '<button type="button" role="tab" aria-selected="' + (this.tab === id) + '" class="' + (this.tab === id ? 'on' : '') + '" data-bn="' + id + '">' + w + (n !== '' ? ' <i>' + n + '</i>' : '') + '</button>').join('') + '<button type="button" class="bnRef" data-bn="refresh" title="Read again from Binance">' + (loading ? '…' : '↻') + '</button></div>';
    const key = this.tab === 'fills' ? 'fills' : this.tab, data = this[key === 'bal' ? 'bal' : key === 'ord' ? 'ord' : 'fills'];
    if (this.err[key]) html += '<p class="bnErr">' + this.esc(this.err[key]) + '</p>';
    if (!data) html += '<p class="bnDim">' + (this.busy[key] || loading ? 'Reading from Binance…' : 'Nothing read yet.') + '</p>';
    else if (key === 'bal') html += this.balHtml(data); else if (key === 'ord') html += this.ordHtml(data); else html += this.fillHtml(data);
    body.innerHTML = html; },
  flag(ok, w, warn){ return '<span class="bnFlag ' + (ok ? 'ok' : warn ? 'warn' : 'bad') + '">' + (ok ? '✓ ' : '! ') + this.esc(w) + '</span>'; },
  balHtml(d){ if (!d.rows.length) return '<p class="bnDim">No coins on this Binance account.</p>';
    return '<div class="bnSum">About <b>' + this.usd(d.total) + ' USDT</b> · valued at Binance prices · ' + this.esc(this.when(d.asof)) + '</div><table class="bnTbl"><thead><tr><th>Coin</th><th>Amount</th><th>In orders</th><th>Value USDT</th></tr></thead><tbody>' +
      d.rows.map(r => '<tr><td><b>' + this.esc(r.asset) + '</b></td><td>' + this.amt(r.total) + '</td><td class="' + (r.locked ? '' : 'bnDim') + '">' + (r.locked ? this.amt(r.locked) : '—') + '</td><td>' + (r.value == null ? '<span class="bnDim">no price</span>' : this.usd(r.value)) + '</td></tr>').join('') + '</tbody></table>'; },
  ordHtml(d){ if (!d.rows.length) return '<p class="bnDim">No open orders on Binance.</p>';
    return '<table class="bnTbl"><thead><tr><th>Pair</th><th>Side</th><th>Type</th><th>Price</th><th>Amount</th><th>Placed</th></tr></thead><tbody>' +
      d.rows.map(r => '<tr><td><b>' + this.esc(r.symbol) + '</b></td><td class="' + (r.side === 'BUY' ? 'up' : 'dn') + '">' + r.side + '</td><td>' + this.esc(r.type.replace(/_/g, ' ').toLowerCase()) + (r.listId > -1 ? ' <span class="bnDim">OCO</span>' : '') + '</td><td>' + (r.price ? this.amt(r.price) : r.stopPrice ? 'stop ' + this.amt(r.stopPrice) : 'market') + '</td><td>' + this.amt(r.qty) + (r.filled ? ' <span class="bnDim">(' + this.amt(r.filled) + ' filled)</span>' : '') + '</td><td class="bnDim">' + this.esc(this.when(r.time)) + '</td></tr>').join('') + '</tbody></table>'; },
  fillHtml(d){ let h = '';
    if (d.failed && d.failed.length) h += '<p class="bnErr">Could not read ' + d.failed.map(f => this.esc(f.symbol)).join(', ') + ': ' + this.esc(d.failed[0].message) + '</p>';
    if (!d.rows.length) return h + '<p class="bnDim">' + (d.pairs.length ? 'No fills on ' + d.pairs.length + ' pair' + (d.pairs.length > 1 ? 's' : '') + ' read.' : 'No pairs to read yet: the link reads fills on every pair you hold or have an open order on, and remembers them.') + '</p>';
    return h + '<div class="bnSum">Latest ' + d.rows.length + ' fills on ' + d.pairs.length + ' pair' + (d.pairs.length > 1 ? 's' : '') + '</div><table class="bnTbl"><thead><tr><th>When</th><th>Pair</th><th>Side</th><th>Price</th><th>Amount</th><th>Total</th><th>Fee</th></tr></thead><tbody>' +
      d.rows.map(r => '<tr><td class="bnDim">' + this.esc(this.when(r.time)) + '</td><td><b>' + this.esc(r.symbol) + '</b></td><td class="' + (r.side === 'BUY' ? 'up' : 'dn') + '">' + r.side + '</td><td>' + this.amt(r.price) + '</td><td>' + this.amt(r.qty) + '</td><td>' + this.amt(r.quoteQty) + '</td><td class="bnDim">' + this.amt(r.commission) + ' ' + this.esc(r.commissionAsset) + '</td></tr>').join('') + '</tbody></table>'; },
  setupHtml(h){ const why = !h ? '<p>The Binance link is <b>not running</b> on this PC.</p>' : '<p class="bnErr">' + this.esc(h.message || 'The link has no usable key.') + '</p>';
    return why + '<ol class="bnSteps"><li>On <b>binance.com → Account → API Management</b>, create an API key. Tick only <b>Enable Reading</b>. Leave <b>Enable Withdrawals</b> off — the link refuses a key that can withdraw. Restrict it to your own IP address.</li>' +
      '<li>Double-click <b>START-BINANCE-LINK.bat</b> in the ASTRA folder. The first time, it asks for the key and its secret in its own window and checks them with Binance.</li>' +
      '<li>The key is kept in your user folder (<code>astra-data</code>), never in the ASTRA folder, so it can never go to GitHub. Keep the window open while you use ASTRA.</li></ol>' +
      '<p class="bnDim">The link only reads. It cannot place, change or cancel an order, or move money. Prices and charts of Binance pairs work without it.</p>'; },

  /* ---------- Settings → Binance ---------- */
  sig(){ const h = this.h; return JSON.stringify([!!h, h && h.linked, h && h.reason, h && h.keySource, h && h.key, this.bal && Math.round(this.bal.total), this.bal && this.bal.rows.length, this.ord && this.ord.rows.length, this._checking, typeof Venue !== 'undefined' ? Venue.settingsHtml() : '', typeof BnTestnet !== 'undefined' ? BnTestnet.sig() : '', typeof BnLive !== 'undefined' ? BnLive.sig() : '', typeof LiveMap !== 'undefined' && LiveMap.enforced ? LiveMap.enforced() : '']); },
  settingsHtml(){ const h = this.h, on = !!(h && h.linked), k = (h && h.key) || {}, b = this.bal;
    const node = (cls, ico, t, v, sub, btn) => '<div class="crNode ' + cls + '"><div class="ico">' + ico + '</div><div><small>' + t + '</small><b>' + v + '</b><span>' + sub + '</span></div>' + (btn || '') + '</div>';
    const keyV = !h ? 'Link not running' : on ? 'Working' : h.reason === 'unsafe_key' ? 'Refused: can move money' : h.reason === 'refused' ? 'Refused by Binance' : 'No key yet';
    const keySub = !h ? 'start START-BINANCE-LINK.bat first' : on ? [k.withdrawals ? 'can withdraw!' : 'no withdrawals', k.ipRestrict ? 'IP-locked' : 'not IP-locked', k.trading ? 'key allows trading (the link never trades)' : 'reading only'].join(' · ') + (h.keySource === 'env' ? ' · from the ASTRA_BINANCE_KEY setting' : '') : this.esc(h.message || 'enter it below');
    let html = '<div class="crFlow"><span class="crPipe ' + (on ? 'on' : '') + '"></span>' +
      node(h ? 'ok' : 'bad', '⛓', 'BINANCE LINK', h ? 'Running' : 'Not running', h ? 'answers on this computer only · read only' : 'double-click START-BINANCE-LINK.bat in the ASTRA folder') +
      node(on ? 'ok' : h ? 'mid' : 'bad', '⚿', 'KEY', keyV, keySub, h && h.keySource !== 'env' ? '<button type="button" class="crBtn go" data-bnset="key">' + (on ? 'Change the key' : 'Enter the key') + '</button>' : '') +
      node(on && b ? 'ok' : 'mid', '◈', 'ACCOUNT', on && b ? 'About ' + this.usd(b.total) + ' USDT' : '–', on && b ? b.rows.length + ' coins · ' + (this.ord ? this.ord.rows.length : 0) + ' open orders' : 'shown once the key works', on ? '<button type="button" class="crBtn" data-bnset="panel">Open the details</button>' : '') + '</div>';
    html += '<div class="bnSetFoot"><button type="button" class="crBtn" data-bnset="check">' + (this._checking ? 'Checking…' : 'Check again now') + '</button>' +
      '<p><b>How the key is kept safe.</b> “Enter the key” opens a small form served by the Binance link itself, not by this page, so nothing else running in ASTRA can see what you type. It loads nothing from the internet. The link checks the key with Binance, refuses one that can withdraw or transfer money, and keeps it in your user folder (<code>astra-data</code>) — never in ASTRA, the browser, cloud sync or the ASTRA folder, so it can never go to GitHub. The secret is never shown again. Make the key with only <b>Enable Reading</b> ticked and restrict it to your IP address.</p>' +
      '<p class="bnDim">For live trading on Binance later, the trading key will be entered only in the link’s own window, the way MetaTrader trading needs its own window and code.</p></div>';
    if (typeof Venue !== 'undefined') html += Venue.settingsHtml();
    if (typeof BnLive !== 'undefined') html += BnLive.settingsHtml();
    if (typeof BnTestnet !== 'undefined') html += BnTestnet.settingsHtml();
    return html; },
  async checkNow(){ this._checking = true; this.repaintSettings(); await this.poll(true); this._checking = false; this.repaintSettings(); },
  repaintSettings(){ try { if (typeof TmSettings !== 'undefined' && TmSettings.paintBn) TmSettings.paintBn(); } catch(e){} },
  keyForm(){ const w = window.open(this.URL + '/key', 'astraBinanceKey', 'width=540,height=720'); if (!w && typeof toast === 'function') toast('Your browser blocked the key window: open ' + this.URL + '/key yourself', 'warn');
    /* look again a few times while the form is open, so Settings and the card follow as soon as it says Saved */
    let n = 0; clearInterval(this._kt); this._kt = setInterval(() => { this.poll().then(() => this.repaintSettings()); if (++n > 20 || (this.h && this.h.linked && n > 1)) clearInterval(this._kt); }, 6000); },

  init(){ if (this._on) return; if (!document.getElementById('acctPill')) return; this._on = true; this.pill(); this.poll();
    setInterval(() => { if (!document.hidden) this.poll(); }, 20000);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && this.panelEl()) this.panelEl().remove(); });
    document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-bnset]'); if (!b) return; e.preventDefault(); const v = b.dataset.bnset;
      if (v === 'key') this.keyForm(); else if (v === 'check') this.checkNow(); else if (v === 'panel'){ if (!this.panelEl()) this.open(); } else if (v === 'testnet' && typeof BnTestnet !== 'undefined') BnTestnet.open(); else if (v === 'live' && typeof BnLive !== 'undefined') BnLive.open(); }); },
};
if (document.readyState !== 'loading') BinanceLink.init(); else document.addEventListener('DOMContentLoaded', () => BinanceLink.init());
