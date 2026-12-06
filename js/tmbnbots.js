/* ASTRA · ONE bot on Binance's TESTNET (step 5 of adding Binance). Play money only.
   You pick one bot in the testnet ticket and press Start. From then on, each time that bot opens a PAPER
   trade that the Live map sends to Binance (the bot set to Binance or Both, a crypto BUY with a Binance
   pair), the same trade is placed on the testnet through the testnet link: a market buy for the paper
   trade's own USDT value (its coins x its entry, the size the paper engine gave it for the bot's risk),
   never more than your cap or the link's ceiling, with the paper trade's stop and target carried over as
   percentages of the testnet price, so the testnet risk in USDT is the paper risk (smaller when capped)
   (testnet prices are not the real ones), protected right away by one OCO sell. When the paper trade
   closes, the testnet position is closed too: only what this bot bought is sold, and nothing at all if
   its stop or target already filled on the testnet.
   Gates: the link's own (testnet only, session code, buy only, ceiling, stop + target required), plus
   here: one bot at a time, one position per pair, a daily count, and everything stops on a page reload
   (bot choice and code live in memory only; no storage key). It only watches BotEngine.open/close
   (pure pass-through wrappers) and never touches the paper trade or the JustMarkets live desk. */
'use strict';
const BnBots = window.BnBots = {
  on: false, bot: '', usdt: 0, maxDay: 10,      // usdt: the most one testnet trade may spend (0 = the link's ceiling) day: '', n: 0,
  pos: new Map(),       // 'botId:paperPosId' -> { sym, qty, listId, paper, at }
  log: [],              // the last 60 things it did or skipped, newest first
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  T(){ return typeof BnTestnet !== 'undefined' ? BnTestnet : null; },
  ready(){ const T = this.T(), h = T && T.h; return !!(h && h.linked && !h.locked && T.code.length === 6); },
  note(kind, text, sym){ this.log.unshift({ at: Date.now(), kind, text, sym: sym || '' }); if (this.log.length > 60) this.log.length = 60; this.paint(); },
  today(){ try { return new Date().toLocaleDateString('en-CA'); } catch(e){ return new Date().toISOString().slice(0, 10); } },
  name(id){ const b = typeof BOT_BY_ID !== 'undefined' && BOT_BY_ID[id]; return b ? b.name : id; },
  replay(L){ try { return !!(BotEngine.replays && BotEngine.replays.has(L)); } catch(e){ return false; } },

  /* ---------- start / stop (memory only) ---------- */
  start(bot, usdt, maxDay){ const T = this.T(); if (!bot) return this.note('skip', 'Pick a bot first.');
    if (!this.ready()) return this.note('skip', 'Type the session code from the testnet window first.');
    const ceil = (T.h && T.h.maxUsdt) || 0, u = String(usdt).trim() === '' ? ceil : +usdt, m = Math.round(+maxDay); if (!(u >= 5) || u > ceil) return this.note('skip', 'The cap must be at least 5 USDT and at most the link’s ceiling of ' + T.num(ceil) + ' USDT.');
    this.bot = bot; this.usdt = u; this.maxDay = m > 0 ? Math.min(m, 100) : 10; this.on = true;
    const v = typeof LiveMap !== 'undefined' ? (LiveMap.map().bots[bot] || 'JM') : 'JM';
    this.note('start', this.name(bot) + ' may now trade on the testnet: sized like its paper trades, at most ' + T.num(u) + ' USDT a trade and ' + this.maxDay + ' a day.' + (v === 'BN' || v === 'both' ? '' : ' Its Live map choice is ' + (LiveMap.NAMES[v] || v) + ', so nothing will go to Binance until you set it to Binance or Both.'));
    if (typeof toast === 'function') toast('TESTNET: ' + this.name(bot) + ' started (play money)', 'ok'); },
  stop(why){ if (!this.on) return; this.on = false; this.note('stop', 'Stopped' + (why ? ': ' + why : '') + '. Open testnet positions keep their stop and target; they are still closed when their paper trades close.'); },

  /* ---------- a paper trade opened ---------- */
  async opened(L, sig, pos){ if (!this.on || !L || L.id !== this.bot || !pos || this.replay(L)) return;
    const T = this.T(), M = typeof LiveMap !== 'undefined' ? LiveMap : null, base = M ? M.label(pos.sym) : pos.sym;
    const r = M ? M.route(L.id, pos.sym, pos.dir) : { would: 'JM' };
    if (r.would !== 'BN') return this.note('skip', base + (pos.dir > 0 ? ' buy' : ' sell') + ': not for Binance (' + (r.why || 'the Live map says ' + (M ? M.NAMES[r.venue] : r.venue)) + ').', pos.sym);
    if (!this.ready()) return this.note('skip', base + ': the testnet link is not ready or the session code is missing.', pos.sym);
    const d = this.today(); if (d !== this.day){ this.day = d; this.n = 0; }
    if (this.n >= this.maxDay) return this.note('skip', base + ': today’s limit of ' + this.maxDay + ' testnet trades is reached.', pos.sym);
    if ([...this.pos.values()].some(p => p.sym === r.target)) return this.note('skip', base + ': already holding a testnet position on ' + r.target + '.', pos.sym);
    if (!(pos.sl > 0 && pos.sl < pos.entry)) return this.note('skip', base + ': the paper trade has no stop below its entry.', pos.sym);
    if (!(pos.tp > pos.entry)) return this.note('skip', base + ': the paper trade has no target, and the testnet link needs one.', pos.sym);
    const stopPct = (pos.entry - pos.sl) / pos.entry, tgtPct = (pos.tp - pos.entry) / pos.entry, key = L.id + ':' + pos.id;
    /* the paper trade's own size, in USDT: what it would spend on Binance */
    const paperUsdt = Math.abs(+pos.qty || 0) * (+pos.entry || 0), cap = Math.min(this.usdt || Infinity, (T.h && T.h.maxUsdt) || 0);
    const amt = Math.floor(Math.min(paperUsdt, cap) * 100) / 100, capped = paperUsdt > cap + 0.005;
    if (!(amt >= 5)) return this.note('skip', base + ': the paper trade is ' + T.num(paperUsdt) + ' USDT, under the 5 USDT Binance needs.', pos.sym);
    const sized = 'paper trade ' + T.num(paperUsdt) + ' USDT' + (capped ? ', capped at ' + T.num(cap) + ' so the risk is ' + T.num(amt * stopPct) + ' instead of ' + T.num(paperUsdt * stopPct) + ' USDT' : ', risk ' + T.num(amt * stopPct) + ' USDT');
    this.n++; this.pos.set(key, { sym: r.target, qty: 0, listId: null, paper: pos.sym, at: Date.now(), pending: true });
    try {
      const rule = await T.get('/rules?symbol=' + encodeURIComponent(r.target)); const px = rule.price, tk = rule.tick > 0 ? rule.tick : 1e-8, dg = Math.max(0, Math.min(10, Math.round(-Math.log10(tk)))), rd = v => +(Math.round(v / tk) * tk).toFixed(dg);
      const res = await T.post('/order', { code: T.code, symbol: r.target, side: 'BUY', usdt: amt, stop: rd(px * (1 - stopPct)), target: rd(px * (1 + tgtPct)), tag: String(L.id).replace(/[^A-Za-z0-9_]/g, '').slice(0, 12) });
      const was = this.pos.get(key); this.pos.set(key, { sym: r.target, qty: res.protectedQty || res.qty, listId: res.protected ? res.orderListId : null, paper: pos.sym, at: Date.now(), closeAfter: !!(was && was.closeAfter) });
      this.note(res.protected ? 'buy' : 'warn', 'BOUGHT ' + T.num(res.qty) + ' ' + base + ' on the testnet for ' + T.num(res.spent) + ' USDT (' + sized + ')' + (res.protected ? ' · stop ' + T.num(res.stop) + ' · target ' + T.num(res.target) : ' · NOT protected: ' + (res.protectWhy || '')), pos.sym);
    } catch(e){ this.pos.delete(key); this.note('fail', base + ': not placed. ' + (e.message || e), pos.sym); if (e.code === 'bad_code' || e.code === 'locked'){ this.stop('the link refused the session code'); T.refused(e); } }
    const now = this.pos.get(key); if (now && now.closeAfter){ now.closeAfter = false; await this.closed(L, pos, 'it closed while being placed'); }
    T.load().then(() => T.paintHold()); },

  /* ---------- the paper trade closed ---------- */
  async closed(L, pos, reason){ if (!L || !pos) return; const key = L.id + ':' + pos.id, p = this.pos.get(key); if (!p) return;
    const T = this.T(), base = typeof LiveMap !== 'undefined' ? LiveMap.label(p.sym) : p.sym;
    if (p.pending){ p.closeAfter = true; return; }
    this.pos.delete(key);
    if (!this.ready()) return this.note('warn', base + ': the paper trade closed (' + (reason || '') + '), but the testnet link is not ready, so the testnet position stays with its own stop and target.', p.sym);
    try { const res = await T.post('/close-position', { code: T.code, symbol: p.sym, qty: p.qty, orderListId: p.listId, tag: String(L.id).replace(/[^A-Za-z0-9_]/g, '').slice(0, 12) });
      this.note(res.sold > 0 ? 'close' : 'info', base + ': paper trade closed (' + (reason || 'exit') + ') → ' + (res.sold > 0 ? 'sold ' + T.num(res.sold) + ' on the testnet for ' + T.num(res.got) + ' USDT.' : (res.message || 'nothing to sell.')), p.sym);
    } catch(e){ this.note('fail', base + ': closing on the testnet failed: ' + (e.message || e) + ' Its stop and target are still there.', p.sym); }
    T.load().then(() => T.paintHold()); },

  /* ---------- watching the paper engine (pure pass-through) ---------- */
  wrap(){ if (typeof BotEngine === 'undefined' || !BotEngine.open || BotEngine.open._bnb) return false; const B = this, o = BotEngine.open, c = BotEngine.close;
    BotEngine.open = function(L, cfg, sig){ const pos = o.apply(this, arguments); if (pos && B.on) { try { B.opened(L, sig, pos); } catch(e){} } return pos; };
    BotEngine.open._bnb = true;
    BotEngine.close = function(L, cfg, pos, price, reason){ const r = c.apply(this, arguments); if (r && L && B.pos.size) { try { B.closed(L, pos, reason); } catch(e){} } return r; };
    return true; },

  /* ---------- in the testnet ticket ---------- */
  html(){ const E = s => this.esc(s), T = this.T(), M = typeof LiveMap !== 'undefined' ? LiveMap : null, list = M ? M.bots() : [];
    const vn = id => M ? (M.map().bots[id] || 'JM') : 'JM', opts = list.map(b => '<option value="' + E(b.id) + '"' + (b.id === this.bot ? ' selected' : '') + '>' + E(b.name || b.id) + (vn(b.id) === 'BN' || vn(b.id) === 'both' ? ' · ' + M.NAMES[vn(b.id)] : '') + '</option>').join('');
    let h = '<h4>A bot on the testnet <small>' + (this.on ? '<b class="bnbOn">RUNNING</b> · ' + E(this.name(this.bot)) + ' · sized like its paper trades, at most ' + T.num(this.usdt) + ' USDT a trade · ' + this.n + ' of ' + this.maxDay + ' today' : 'one bot at a time · stops on reload') + '</small></h4>';
    h += this.on ? '<div class="bnbRow"><button type="button" class="crBtn bnbStop" data-bt="bnb-stop">Stop this bot on the testnet</button><span class="bnDim">' + this.pos.size + ' testnet position' + (this.pos.size === 1 ? '' : 's') + ' it opened</span></div>'
      : '<div class="bnbRow"><label><span>Bot</span><select data-bbf="bot"><option value="">Choose a bot…</option>' + opts + '</select></label><label><span>At most USDT a trade</span><input data-bbf="usdt" type="number" min="5" step="1" value="' + E(this.usdt || (T.h && T.h.maxUsdt) || '') + '"></label><label><span>Most a day</span><input data-bbf="max" type="number" min="1" max="100" step="1" value="' + E(this.maxDay) + '"></label><button type="button" class="crBtn go" data-bt="bnb-start">Start</button></div>' +
        '<p class="bntNote">It copies this bot’s paper trades that the <b>Live map</b> sends to Binance (set the bot to Binance or Both there): crypto buys only. Each one spends what its paper trade is worth in USDT (the size the bot’s risk gave it), never more than your cap or the link’s ceiling; a capped trade risks less. Stop and target are carried over as percentages. When the paper trade closes, the testnet one is closed too.</p>';
    if (this.log.length) h += '<ul class="bnbLog">' + this.log.slice(0, 12).map(x => '<li class="' + x.kind + '"><time>' + new Date(x.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) + '</time>' + E(x.text) + '</li>').join('') + '</ul>';
    return h; },
  paint(){ const p = this.T() && this.T().panel(), el = p && p.querySelector('.bntBot'); if (!el) return; const a = document.activeElement; if (a && el.contains(a) && a.matches('select, input')) return; el.innerHTML = this.html(); },
  click(e){ const b = e.target.closest && e.target.closest('button[data-bt^="bnb-"]'); if (!b) return; const w = b.closest('.bntBot');
    if (b.dataset.bt === 'bnb-stop') return this.stop('by you');
    const f = k => w.querySelector('[data-bbf="' + k + '"]'); this.start(f('bot').value, f('usdt').value, f('max').value); },
  init(){ if (this._on) return; this._on = true; document.addEventListener('click', e => this.click(e));
    let n = 0; const t = setInterval(() => { if (this.wrap() || ++n > 120) clearInterval(t); }, 500);
    /* the link locked or vanished: stop sending */
    setInterval(() => { const h = this.T() && this.T().h; if (this.on && (!h || h.locked)) this.stop(!h ? 'the testnet link stopped answering' : 'the link locked trading'); }, 5000); },
};
if (document.readyState !== 'loading') BnBots.init(); else document.addEventListener('DOMContentLoaded', () => BnBots.init());
