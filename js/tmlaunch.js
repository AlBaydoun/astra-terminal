/* ASTRA — Settings → Start & links: open MetaTrader and every link from one panel.
   It asks ASTRA's own server (server/launch.cjs) to open a FIXED list of programs: the same start
   files as the desktop icons, each in its own window. Nothing here types LIVE, a key or a session
   code, arms a bot or sends an order: every real-money gate stays in its window and in ASTRA.
   The desktop icons keep working as a backup. */
const Launch = {
  st: null, at: 0, busy: '', msg: '', msgOk: true, ask: '', askAt: 0, swap: false, fast: 0, _t: null,
  ROWS: [
    ['mt5', '1', 'MetaTrader 5', 'the JustMarkets terminal', s => s.mt5],
    ['bridge', '2', 'MetaTrader link · paper', 'read-only: prices and the account, cannot trade', s => s.bridge === 'paper' || s.bridge === 'live'],
    ['bridgeLive', '2', 'MetaTrader link · REAL money', 'closes the paper link by itself · you type LIVE in its red window', s => s.bridge === 'live', 1],
    ['bnRead', '3', 'Binance account link', 'read-only: balances, orders, fills', s => s.bnRead],
    ['bnTest', '4', 'Binance testnet link', 'play money · remembers its key', s => s.bnTest],
    ['bnLive', '5', 'Binance link · REAL money', 'remembers its key, encrypted for your Windows user', s => s.bnLive, 1],
  ],
  base(){ return typeof Feed !== 'undefined' && typeof Feed.apiBase === 'string' ? Feed.apiBase : ''; },
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); },

  async refresh(){
    try { const r = await fetch(this.base() + '/api/launch/status', { cache: 'no-store' });
      this.st = r.status === 404 ? { missing: true } : r.ok ? await r.json() : { down: true }; }
    catch(e){ this.st = { down: true }; }
    if (!this.auto && this.st && this.st.ok) try { const r = await fetch(this.base() + '/api/launch/auto', { cache: 'no-store' }); if (r.ok) this.auto = await r.json(); } catch(e){}
    this.at = Date.now(); this.paint();
  },
  /* after a click, look every 1.5 s for half a minute so the lights follow the windows opening */
  hurry(){ this.fast = Date.now() + 30000; clearInterval(this._t);
    this._t = setInterval(() => { if (Date.now() > this.fast || !document.getElementById('crRunBody')){ clearInterval(this._t); return; } this.refresh(); }, 1500); },

  bnOn(){ try { return typeof BnSwitch === 'undefined' || BnSwitch.on(); } catch(e){ return true; } },
  BN: ['bnRead', 'bnTest', 'bnLive'],
  async open(id, sure, swapped){
    if (this.busy) return;
    if (this.BN.includes(id) && !this.bnOn()){ this.msg = 'Binance is switched off in Settings → Markets, so its links stay closed. Switch it on there first.'; this.msgOk = false; this.paint(); return; }
    /* the start-everything script reads the switch from ASTRA's server: make sure it has the latest */
    if ((id === 'allPaper' || id === 'allReal') && typeof BnSwitch !== 'undefined') try { await BnSwitch.syncServer(); } catch(e){}
    if (!sure && (id === 'allReal' || id === 'bnLive' || id === 'bridgeLive' || id === 'restart') && (this.ask !== id || Date.now() - this.askAt > 6000)){
      this.ask = id; this.askAt = Date.now(); this.paint(); setTimeout(() => { if (this.ask === id){ this.ask = ''; this.paint(); } }, 6000); return; }
    if (id === 'restart'){ if (!this.canRestart()) return; this.ask = ''; this.busy = id; this.msg = 'ASTRA is restarting. It is back in a few seconds.'; this.msgOk = true; this.paint();
      const no = 'This copy of ASTRA was started before the Restart button existed, so it cannot restart itself. Close ASTRA and open it again yourself this once; after that the button works.';
      const fail = why => { if (this.busy !== 'restart') return; this.busy = ''; this.msg = why; this.msgOk = false; this.paint(); };
      setTimeout(() => { let p; try { p = window.astraDesktop.restart(); } catch(e){ return fail(no); }
        Promise.resolve(p).then(ok => { if (ok === false) fail('ASTRA refused the restart from this page.'); }, () => fail(no)); }, 400);
      setTimeout(() => fail('ASTRA has not restarted after 20 seconds. Close it and open it again yourself.'), 20000); return; }
    /* real money: the read-only MetaTrader link closes by itself first (both use the same connection) */
    if (id === 'allReal' && !swapped && this.st && (this.st.bridge === 'paper' || this.st.bridge === 'starting')){ this.ask = ''; return this.swapThen('allReal'); }
    this.ask = ''; this.busy = id; this.msg = ''; this.paint();
    let j = null;
    try { const r = await fetch(this.base() + '/api/launch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) });
      j = r.status === 404 ? { ok: false, why: 'Restart ASTRA once: its server does not have this part yet.' } : await r.json(); }
    catch(e){ j = { ok: false, why: 'ASTRA’s server did not answer.' }; }
    this.busy = '';
    if (j && j.needSwap && !swapped){ this.paint(); return this.swapThen(id); }
    if (j && j.needSwap){ this.swap = true; this.msg = ''; }
    else { this.swap = id === 'swap' && !(j && j.ok); this.msgOk = !!(j && j.ok); this.msg = j ? (j.ok ? this.say(id, j) : j.why || 'It did not open.') : 'It did not open.'; }
    if (swapped && id !== 'swap' && j && j.ok) this.msg = 'Closed the read-only MetaTrader link. ' + this.msg;
    if (id === 'swap' && j && j.ok) return this.open('bridgeLive', true, true);   /* the user already pressed for the real-money link */
    this.paint(); this.hurry(); this.refresh();
  },
  async swapThen(next){
    this.busy = next; this.swap = false; this.msg = 'Closing the read-only MetaTrader link first, so the real-money one can start…'; this.msgOk = true; this.paint();
    let j = null;
    try { const r = await fetch(this.base() + '/api/launch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'swap' }) }); j = await r.json(); }
    catch(e){ j = { ok: false, why: 'ASTRA’s server did not answer.' }; }
    this.busy = '';
    if (!j || !j.ok){ this.swap = true; this.msg = (j && j.why) || 'The read-only MetaTrader link did not close.'; this.msgOk = false; this.paint(); return; }
    return this.open(next, true, true);
  },
  say(id, j){ const d = String(j.did || ''); const first = d.charAt(0).toUpperCase() + d.slice(1);
    if (j.already) return first + '.';
    if (id === 'allPaper' || id === 'allReal') return first + '. A window lists each step as it opens them.';
    if (id === 'bridgeLive') return first + '. Type LIVE in its red window.';
    if (id === 'bnLive') return first + '. The first time, type your Binance trading key in its window; after that it remembers it.';
    return first + '.'; },

  /* which links open by themselves when ASTRA starts (kept by ASTRA's server, so the desktop app can read it before any page loads) */
  async toggleAuto(id){ if (!this.auto || this._autoBusy) return; const on = new Set(this.auto.on || []); on.has(id) ? on.delete(id) : on.add(id); this._autoBusy = 1;
    try { const r = await fetch(this.base() + '/api/launch/auto', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ on: [...on] }) }); const j = await r.json(); if (j.ok) this.auto = Object.assign({}, this.auto, { on: j.on }); else { this.msg = j.why || 'It was not saved.'; this.msgOk = false; } }
    catch(e){ this.msg = 'ASTRA’s server did not answer, so it was not saved.'; this.msgOk = false; }
    this._autoBusy = 0; this.paint(); },
  canRestart(){ return !!(window.astraDesktop && typeof window.astraDesktop.restart === 'function'); },
  sig(){ const s = this.st || {}; return JSON.stringify([s.mt5, s.mt5Installed, s.bridge, s.bnRead, s.bnTest, s.bnLive, s.usable, s.missing, s.down, this.busy, this.msg, this.ask, this.swap, this.auto && this.auto.on, this.bnOn()]); },
  paint(el){ el = el || document.getElementById('crRunBody'); if (!el) return;
    if (Date.now() - this.at > 4000 && !this._ref){ this._ref = 1; this.refresh().finally(() => { this._ref = 0; }); }
    const sig = this.sig(); if (el.dataset.sig === sig) return; el.dataset.sig = sig; el.innerHTML = this.html(); },

  html(){ const s = this.st;
    const btn = (id, label, cls) => { const b = this.busy === id, a = this.ask === id;
      return '<button type="button" class="crBtn ' + (cls || '') + (a ? ' lrAsk' : '') + '" data-ln="' + id + '"' + (this.busy ? ' disabled' : '') + '>' + (b ? (id === 'restart' ? 'Restarting…' : 'Opening…') : a ? (id === 'restart' ? 'Press again to restart' : 'Press again to open') : label) + '</button>'; };
    const again = this.canRestart() ? '<div class="lrAgain">' + btn('restart', 'Restart ASTRA', 'go') + '</div>' : '';
    if (!s) return '<div class="lrNote">Looking at what is running…</div>';
    if (s.missing) return '<div class="lrNote am">Restart ASTRA once to switch this panel on: its server was started before this part was added. Until then the desktop icons do the same.</div>' + again;
    if (s.down) return '<div class="lrNote am">ASTRA’s server did not answer, so nothing can be opened from here. The desktop icons still work.</div>' + again;
    if (!s.usable) return '<div class="lrNote">Programs open from here only when ASTRA runs on this Windows PC. Use the desktop icons.</div>';
    const bn = this.bnOn(), paper = [s.mt5, s.bridge === 'paper' || s.bridge === 'live', bn && s.bnRead, bn && s.bnTest].filter(Boolean).length, real = [s.bridge === 'live', bn && s.bnLive].filter(Boolean).length, shared = s.mt5 && (s.bnRead || !bn);
    const pOf = bn ? 4 : 2, rOf = bn ? 2 : 1;
    /* paper: the four programs paper trading uses. Real money: only its own two links; "ready" also needs MetaTrader 5 and the Binance account link, which both share */
    const ready = (n, of, what, cls, full, note, tip) => '<div class="lrCount ' + cls + (full ? ' full' : '') + '" title="' + tip + '"><b>' + n + '<small>/' + of + '</small></b><span>' + what + (full ? ' · ready' : note ? ' · ' + note : '') + '</span></div>';
    const bridge = { off: 'not running', starting: 'window open, not answering yet', paper: 'running · read-only', live: 'running · REAL money (trading on)' }[s.bridge] || '';
    let h = '<div class="lrTop">' +
      '<div class="lrAll"><b>Start everything</b><small>Opens what is missing, in order, and skips what already runs. A window lists each step.</small>' +
        '<div class="lrAllBtns">' + btn('allPaper', 'Start all · paper', 'go') + btn('allReal', 'Start all · REAL money', 'dn') + '</div></div>' +
      ready(paper, pOf, 'paper', 'pp', paper === pOf, '', bn ? 'Counts MetaTrader 5, the MetaTrader link (paper), the Binance account link and the Binance testnet link' : 'Counts MetaTrader 5 and the MetaTrader link (paper). Binance is switched off') +
      ready(real, rOf, 'real money', 'rm', real === rOf && shared, real === rOf && !shared ? 'needs ' + (!s.mt5 ? 'MetaTrader 5' : 'the account link') : '', bn ? 'Counts the two real-money links: MetaTrader link (REAL money) and Binance link (REAL money). Ready also needs MetaTrader 5 and the Binance account link running' : 'Counts the MetaTrader link (REAL money). Ready also needs MetaTrader 5. Binance is switched off') + '</div>';
    const row = r => { const off = !bn && this.BN.includes(r[0]), up = !!r[4](s), real = r[5];
      let sub = r[3];
      if (off) return '<div class="lrRow lrOff' + (real ? ' real' : '') + '"><i class="lrDot"></i><span class="lrStep">' + r[1] + '</span><div class="lrName"><b>' + r[2] + '</b><small>' + (up ? 'still running from before: close its window if you no longer need it' : 'Binance is switched off in Settings → Markets') + '</small></div><span class="lrOffTag">Binance off</span></div>';
      if (r[0] === 'bridge' || r[0] === 'bridgeLive') sub += ' · <em>' + bridge + '</em>';
      if (r[0] === 'mt5' && !s.mt5Installed) sub = 'not found where ASTRA expects it: open it yourself';
      const starting = (r[0] === 'bridge' || r[0] === 'bridgeLive') && s.bridge === 'starting';
      return '<div class="lrRow' + (up ? ' up' : '') + (real ? ' real' : '') + (starting ? ' wait' : '') + '"><i class="lrDot"></i><span class="lrStep">' + r[1] + '</span>' +
        '<div class="lrName"><b>' + r[2] + '</b><small>' + sub + '</small></div>' +
        (up ? '<span class="lrOn">' + (real ? 'LIVE · real money' : 'running') + '</span>' : btn(r[0], 'Open', real ? 'am' : '')) + '</div>'; };
    /* paper and read-only links first, then the real-money ones together in their own frame */
    h += '<div class="lrList"><div class="lrGroup"><span>Paper &amp; reading</span><small>the numbers match the desktop icons</small></div>' + this.ROWS.filter(r => !r[5]).map(row).join('') +
      '<div class="lrRow up lrAstra"><i class="lrDot"></i><span class="lrStep">6</span><div class="lrName"><b>ASTRA Terminal</b><small>' +
        (this.canRestart() ? 'this program · Restart closes and reopens it; the bots pause for those few seconds' : 'this program · it can be restarted from here in the desktop app') + '</small></div>' +
        '<span class="lrOn">running</span>' + (this.canRestart() ? btn('restart', 'Restart', '') : '') + '</div>' +
      '<div class="lrReal"><div class="lrGroup real"><span>Real money</span><small>each opens only when you press it, twice</small></div>' + this.ROWS.filter(r => r[5]).map(row).join('') + '</div></div>';
    if (this.auto && Array.isArray(this.auto.ids)){ const on = new Set(this.auto.on || []), nm = { bridge: 'MetaTrader link · paper', bnRead: 'Binance account link', bnTest: 'Binance testnet link' };
      h += '<div class="lrAuto"><div><b>When ASTRA opens</b><small>The lit ones open by themselves, each in its own window; what already runs is skipped. Real-money links never open by themselves.' + (bn ? '' : ' Binance is switched off, so its links stay closed.') + '</small></div><div class="lrAutoBtns">' +
        this.auto.ids.map(id => { const dead = !bn && this.BN.includes(id), lit = on.has(id) && !dead;
          return '<button type="button" class="lrChip' + (lit ? ' on' : '') + (dead ? ' dead' : '') + '" data-lnauto="' + id + '" aria-pressed="' + lit + '"' + (dead ? ' disabled' : '') + ' title="' + (dead ? 'Binance is switched off in Settings → Markets' : on.has(id) ? 'Press so it no longer opens by itself' : 'Press so it opens by itself when ASTRA starts') + '"><i></i>' + (nm[id] || id) + '</button>'; }).join('') + '</div></div>'; }
    if (this.swap) h += '<div class="lrSwap"><span>The read-only MetaTrader link is running. The real-money one uses the same connection, so the read-only one closes first.</span>' + btn('swap', 'Close it and open the real-money link', 'am') + '</div>';
    if (this.msg) h += '<div class="lrMsg ' + (this.msgOk ? 'ok' : 'am') + '">' + this.esc(this.msg) + '</div>';
    h += '<div class="lrNote">Still yours, as always: type <b>LIVE</b> in the red MetaTrader window, and type each Binance window’s six-digit <b>session code</b> into ASTRA (Binance → its ticket). The code changes every start. The desktop icons do the same as this panel.</div>';
    return h; },

  click(e){ const a = e.target.closest('[data-lnauto]'); if (a){ e.preventDefault(); if (!a.disabled) this.toggleAuto(a.dataset.lnauto); return; }
    const b = e.target.closest('[data-ln]'); if (!b || b.disabled) return; e.preventDefault();
    const id = b.dataset.ln; this.open(id); },
  init(){ document.addEventListener('click', e => this.click(e)); },
};
Launch.init();
