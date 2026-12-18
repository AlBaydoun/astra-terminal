/* ASTRA · new look — OPEN: a tab of the right side panel that shows every trade, the way the
   Bot Studio's "Open now" card does: the market, buy or sell, the result so far, and a bar with
   the price between the stop and the target.

     Paper / Live      whose trades: the paper bots' (and your paper ticket's), or the real ones
                       (MetaTrader and Binance, as ASTRA already reads them).
     Open / History    the trades running now, or the ones that have ended (today, 7 or 30 days, all).
     Bot · Signal      two lists of what is there to choose from, with how many trades each has.
     Search            one small bar: a bot, a signal or a market.
     Sort · Group      newest, best, worst, nearest the target or the stop, market or bot A–Z;
                       grouped by bot or by signal, each group folding open with a press.
     A card            pressed, it folds open in the same look: entry, price now, stop, target, size,
                       risk, how long it has run, the signal and the bot, and buttons to its chart
                       (and, for an ended trade, its replay).

   READ ONLY. Nothing here opens, closes or changes a trade, paper or real. The Trade tab, with the
   ticket and its own open-trade cards, stays as it is. */
'use strict';
const OpenBoard = window.OpenBoard = {
  $: id => document.getElementById(id),
  KEY: 'astra_openboard',
  st: { kind: 'paper', view: 'open', bot: '', sig: '', qb: '', qs: '', sort: 'new', group: '', period: '7' },
  unfold: new Set(), groups: new Set(), _sig: '',
  NOSIG: 'Not recorded',
  ICON: '<svg class="wsIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="6" rx="2"/><rect x="3" y="14" width="18" height="6" rx="2"/><path d="M7 7h4M7 17h6"/><circle cx="17" cy="7" r="1.2" fill="currentColor"/><circle cx="18" cy="17" r="1.2" fill="currentColor"/></svg>',
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  on(){ return document.documentElement.dataset.face === 'tm'; },
  num(v, d){ return v == null || !isFinite(v) ? '–' : Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); },
  sg(v, d){ if (v == null || !isFinite(v)) return '–'; const z = Math.abs(v) < 0.5 * Math.pow(10, -d); return (z ? '' : v > 0 ? '+' : '−') + this.num(Math.abs(v), d); },
  px(v){ if (!(v > 0)) return '–'; const d = v >= 1000 ? 2 : v >= 10 ? 3 : v >= 1 ? 4 : 5; return this.num(v, d); },
  cls(v){ return v > 0 ? 'up' : v < 0 ? 'dn' : ''; },
  sym(s){ try { return typeof BotStudio !== 'undefined' && BotStudio.sym ? BotStudio.sym(s) : String(s || '').replace(/\.(m|s|std)$/i, ''); } catch(e){ return String(s || ''); } },
  dur(ms){ if (!(ms > 0)) return '–'; const m = ms / 60000; return m < 90 ? Math.round(m) + ' min' : m < 2160 ? (m / 60).toFixed(m < 600 ? 1 : 0) + ' h' : (m / 1440).toFixed(1) + ' days'; },
  ago(t){ return t ? this.dur(Date.now() - t) + ' ago' : '–'; },
  when(t){ return t ? new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–'; },
  botName(id, fb){ try { const b = typeof BOT_BY_ID !== 'undefined' && BOT_BY_ID[id]; if (b && typeof TmSettings !== 'undefined') return TmSettings.name(b); } catch(e){} return fb || id || 'by hand'; },
  sigOf(o, bot, name){ try { if (typeof TradePlus !== 'undefined' && TradePlus.sigOf) return TradePlus.sigOf(o, bot, name); } catch(e){} const s = String((o && (o.trigger || o.model)) || '').trim(); return s || this.NOSIG; },
  load(){ try { Object.assign(this.st, JSON.parse(localStorage.getItem(this.KEY) || '{}') || {}); } catch(e){} this.st.qb = this.st.qs = ''; delete this.st.q; },
  save(){ try { const { qb, qs, q, ...keep } = this.st; localStorage.setItem(this.KEY, JSON.stringify(keep)); } catch(e){} },

  /* ---------------- the trades ---------------- */
  openPaper(){ const out = []; try { for (const b of BOTS){ if (Bots.isPage && Bots.isPage(b)) continue; const L = Bots.ledgers[b.id]; for (const p of (L && L.open) || []){ const name = this.botName(b.id, b.name), slI = p.slInit || p.sl;
      out.push({ key: 'p:' + b.id + ':' + p.id, src: 'paper', bot: b.id, botName: b.id === 'manual' ? 'your paper trade' : name, sym: p.sym, tf: p.tf || '', dir: p.dir > 0 ? 1 : -1, entry: p.entry, sl: p.sl, slInit: slI, tp: p.tp, last: p.last || p.entry, pnl: p.unreal || 0,
        t0: p.entryTime, size: p.lots ? p.lots + ' lots' : p.qty ? this.num(p.qty, p.qty < 10 ? 4 : 2) : '–', risk: p.riskCash, score: p.score, sig: this.sigOf(p, b.id, name), dp: 0 }); } } } catch(e){} return out; },
  openLive(){ const out = []; let orders = []; try { orders = (Live.loadBook().orders || []); } catch(e){}
    try { if (typeof LiveDesk !== 'undefined' && LiveDesk.chartRows) for (const r of LiveDesk.chartRows()){ const p = r.p || {}, raw = r.raw || {}, id = String(r.ticket != null ? r.ticket : p.id), o = orders.find(x => x && String(x.ticket) === id) || null, bid = r.bot === 'live' || !r.bot ? 'untagged' : r.bot; let lv = null; try { lv = LiveDesk.liveOf(r); } catch(e){}
        out.push({ key: 'l:' + id, src: 'live', venue: 'MetaTrader', bot: bid, botName: bid === 'untagged' ? 'by hand / untagged' : this.botName(bid, r.botName), sym: p.sym || raw.symbol, tf: p.tf || (o && o.tf) || '', dir: (p.dir || (raw.type === 'buy' ? 1 : -1)) > 0 ? 1 : -1, entry: p.entry || raw.price_open, sl: p.sl || raw.sl, slInit: (o && o.sl) || p.sl || raw.sl, tp: p.tp || raw.tp, last: (lv && lv.px) || raw.price_current, pnl: lv ? lv.unreal : (raw.profit || 0) + (raw.swap || 0),
          t0: p.entryTime || (raw.time ? raw.time * 1000 : 0), size: raw.volume ? raw.volume + ' lots' : p.qty ? String(p.qty) : '–', risk: null, sig: this.sigOf(o, bid, r.botName), dp: 2 }); } } catch(e){}
    try { if (typeof BnLive !== 'undefined' && BnLive.openRows) for (const p of BnLive.openRows() || []) out.push({ key: 'b:' + (p.ticket || p.symbol), src: 'live', venue: 'Binance', bot: p.bot || 'bnticket', botName: p.bot === 'bnticket' || !p.bot ? 'Binance ticket' : this.botName(p.bot, p.bot), sym: p.symbol, tf: '', dir: p.type === 'buy' ? 1 : -1, entry: p.price_open, sl: p.sl, slInit: p.sl, tp: p.tp, last: p.price_current, pnl: p.profit || 0, t0: (p.time || 0) * 1000, size: p.volume ? String(p.volume) : '–', risk: null, sig: this.sigOf(p, p.bot, p.bot), dp: 2 }); } catch(e){}
    return out; },
  ended(){ const A = (typeof Autopsy !== 'undefined' && Autopsy.trades) || [], since = this.st.period === 'all' ? 0 : this.st.period === 'day' ? new Date().setHours(0, 0, 0, 0) : Date.now() - (+this.st.period) * 86400000;
    if (typeof Autopsy !== 'undefined' && !this._collecting && Date.now() - (this._colAt || 0) > 60000){ this._collecting = true; this._colAt = Date.now(); Promise.resolve(Autopsy.collect()).catch(() => {}).finally(() => { this._collecting = false; this._sig = ''; this.paint(); }); }
    return A.filter(t => t.src === this.st.kind && t.t1 >= since).map(t => ({ key: 'h:' + t.id, id: t.id, hist: true, src: t.src, bot: t.bot, botName: t.bot === 'manual' ? 'your paper trade' : t.botName || t.bot, sym: t.sym, tf: t.tf || '', dir: t.dir, entry: t.entry, exit: t.exit, sl: t.sl, slInit: t.sl, tp: t.tp, last: t.exit, pnl: t.pnl || 0, r: t.r, t0: t.t0, t1: t.t1, why: t.reason || '', sig: this.sigOf(t.orig, t.bot, t.botName), dp: t.src === 'live' ? 2 : 0 })); },
  rows(){ return this.st.view === 'history' ? this.ended() : this.st.kind === 'live' ? this.openLive() : this.openPaper(); },
  /* how far along: −1 at the stop, 0 at entry, +1 at the target */
  prog(r){ if (!(r.sl > 0) || !(r.tp > 0)) return 0; const d = (r.last - r.entry) * r.dir; return Math.max(-1, Math.min(1, d >= 0 ? d / Math.abs(r.tp - r.entry || 1) : d / Math.abs(r.entry - r.sl || 1))); },
  rNow(r){ if (r.r != null && isFinite(r.r)) return r.r; const one = Math.abs(r.entry - (r.slInit || r.sl)); return one > 0 && r.last > 0 ? (r.last - r.entry) * r.dir / one : null; },
  /* the two search bars work as on the Trade tab: one finds bots, one finds signals */
  qOf(k){ return String(this.st[k] || '').trim().toLowerCase(); },
  botHit(r){ const q = this.qOf('qb'); return !q || (String(r.botName) + ' ' + r.bot).toLowerCase().includes(q); },
  sigHit(r){ const q = this.qOf('qs'); return !q || String(r.sig).toLowerCase().includes(q); },
  match(r){ return (!this.st.bot || r.bot === this.st.bot) && (!this.st.sig || r.sig === this.st.sig) && this.botHit(r) && this.sigHit(r); },
  sorted(L){ const s = this.st.sort, a = L.slice(), t = r => r.hist ? r.t1 : r.t0 || 0;
    if (s === 'old') a.sort((x, y) => t(x) - t(y)); else if (s === 'best') a.sort((x, y) => y.pnl - x.pnl); else if (s === 'worst') a.sort((x, y) => x.pnl - y.pnl);
    else if (s === 'tp') a.sort((x, y) => this.prog(y) - this.prog(x)); else if (s === 'sl') a.sort((x, y) => this.prog(x) - this.prog(y));
    else if (s === 'sym') a.sort((x, y) => this.sym(x.sym).localeCompare(this.sym(y.sym))); else if (s === 'bot') a.sort((x, y) => String(x.botName).localeCompare(String(y.botName)));
    else a.sort((x, y) => t(y) - t(x)); return a; },

  /* ---------------- drawing ---------------- */
  track(r){ const lo = Math.min(r.sl, r.tp), hi = Math.max(r.sl, r.tp); if (typeof Info !== 'undefined' && r.sl > 0 && r.tp > 0) return Info.track(lo, hi, r.last || r.entry, r.entry, r.dir); return '<div class="pgWarn">' + (r.sl > 0 ? 'no target set' : r.tp > 0 ? 'no stop set' : 'no stop or target set') + '</div>'; },
  head(r){ return '<div><b>' + this.esc(this.sym(r.sym)) + '</b><i class="' + (r.dir > 0 ? 'up' : 'dn') + '">' + (r.dir > 0 ? '▲ buy' : '▼ sell') + '</i><em class="' + this.cls(r.pnl) + '">' + this.sg(r.pnl, r.dp) + '</em></div>' + this.track(r) +
      '<span>' + (r.src === 'live' ? '<u>REAL</u> ' : '') + this.esc(r.botName) + (r.tf ? ' · ' + this.esc(r.tf) : '') + (r.hist ? ' · ended ' + this.ago(r.t1) : r.t0 ? ' · ' + this.dur(Date.now() - r.t0) : '') + '<i class="onbChev" aria-hidden="true">▾</i></span>'; },
  more(r){ const R = this.rNow(r), kv = (k, v, c) => '<div><small>' + k + '</small><b' + (c ? ' class="' + c + '"' : '') + '>' + v + '</b></div>', dist = (a, b) => a > 0 && b > 0 ? this.num(Math.abs(a - b) / b * 100, 2) + '%' : '–';
    const g = r.hist
      ? kv('Entry', this.px(r.entry)) + kv('Exit', this.px(r.exit)) + kv('Stop', this.px(r.sl)) + kv('Target', this.px(r.tp)) + kv('Result', this.sg(r.pnl, r.dp), this.cls(r.pnl)) + kv('In R', R == null ? '–' : this.sg(R, 2) + 'R', this.cls(R)) + kv('Held', this.dur(r.t1 - r.t0)) + kv('Ended by', this.esc(this.why(r))) + kv('Opened', this.when(r.t0)) + kv('Closed', this.when(r.t1))
      : kv('Entry', this.px(r.entry)) + kv('Now', this.px(r.last)) + kv('Stop', this.px(r.sl)) + kv('Target', this.px(r.tp)) + kv('Result so far', this.sg(r.pnl, r.dp), this.cls(r.pnl)) + kv('In R', R == null ? '–' : this.sg(R, 2) + 'R', this.cls(R)) + kv('To the stop', dist(r.last, r.sl)) + kv('To the target', dist(r.tp, r.last)) + kv('Size', this.esc(r.size)) + kv('Risk at the stop', r.risk > 0 ? this.num(r.risk, 0) : '–') + kv('Running for', this.dur(Date.now() - r.t0)) + kv('Opened', this.when(r.t0));
    return '<div class="onbGrid">' + g + '</div><div class="onbWho"><span><small>SIGNAL</small><b>' + this.esc(r.sig) + '</b></span><span><small>' + (r.src === 'live' ? (r.venue ? this.esc(r.venue).toUpperCase() + ' · ' : '') + 'BOT' : 'BOT') + '</small><b>' + this.esc(r.botName) + '</b></span></div>' +
      '<div class="onbAct"><button type="button" data-obgo="chart:' + this.esc(r.sym) + '">Its chart ↗</button>' + (r.hist ? '<button type="button" data-obgo="trade:' + this.esc(r.id) + '">Replay it ↗</button>' : '') + (r.src === 'paper' && r.bot && r.bot !== 'manual' ? '<button type="button" data-obgo="bot:' + this.esc(r.bot) + '">The bot ↗</button>' : '') + '</div>'; },
  why(r){ try { if (typeof Info !== 'undefined' && Info.reasonOf) return Info.reasonOf(r); } catch(e){} return r.why || '–'; },
  card(r){ const o = this.unfold.has(r.key); return '<div class="onbCard' + (o ? ' open' : '') + '" data-obk="' + this.esc(r.key) + '"><button type="button" class="suPos onbHead' + (r.src === 'live' ? ' real' : '') + '" data-obt="' + this.esc(r.key) + '" aria-expanded="' + o + '">' + this.head(r) + '</button>' + (o ? '<div class="onbMore">' + this.more(r) + '</div>' : '') + '</div>'; },
  opts(list, cur, all){ return '<option value="">' + all + '</option>' + list.map(([v, l, n]) => '<option value="' + this.esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + this.esc(l) + ' (' + n + ')</option>').join('') + (cur && !list.some(x => x[0] === cur) ? '<option value="' + this.esc(cur) + '" selected>' + this.esc(cur) + ' (0)</option>' : ''); },

  build(){ const p = this.$('tab-tsopen'); if (!p) return;
    p.innerHTML = '<div class="onbWrap"><div class="onbTop"><b>Open now</b><em id="onbSum"></em></div>' +
      '<div class="onbRow"><span class="trSeg" role="group" aria-label="Paper or live trades"><button type="button" data-obs="kind:paper">Paper</button><button type="button" data-obs="kind:live">Live</button></span><span class="trSeg" role="group" aria-label="Open or ended trades"><button type="button" data-obs="view:open">Open</button><button type="button" data-obs="view:history">History</button></span>' +
        '<select id="onbPeriod" aria-label="Which ended trades"><option value="day">Today</option><option value="1">Last day</option><option value="7">7 days</option><option value="30">30 days</option><option value="all">All</option></select></div>' +
      '<div class="tpFFind onbFind"><label><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><input id="onbQb" type="search" placeholder="Search bots…" autocomplete="off" spellcheck="false" aria-label="Search the bots"></label><label><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><input id="onbQs" type="search" placeholder="Search signals…" autocomplete="off" spellcheck="false" aria-label="Search the signals"></label></div>' +
      '<div class="onbRow onbPick"><label><small>BOT</small><select id="onbBot"></select></label><label><small>SIGNAL</small><select id="onbSigSel"></select></label></div>' +
      '<div class="onbRow onbPick"><label><small>SORT</small><select id="onbSort"></select></label><label><small>GROUP</small><select id="onbGroup"><option value="">No groups</option><option value="bot">By bot</option><option value="sig">By signal</option><option value="sym">By market</option></select></label><button type="button" id="onbReset" title="Every bot, every signal, no search" hidden>✕ Clear</button></div>' +
      '<div id="onbList" class="onbList"></div><p class="onbFoot">Read only: nothing here opens, closes or changes a trade. Closing and changing are on the Trade tab and the desks.</p></div>';
    p.addEventListener('click', e => this.click(e));
    p.addEventListener('change', e => { const t = e.target, k = { onbBot: 'bot', onbSigSel: 'sig', onbSort: 'sort', onbGroup: 'group', onbPeriod: 'period' }[t.id]; if (!k) return; this.st[k] = t.value; if (k === 'bot') this.st.sig = ''; this.save(); this._sig = ''; this.paint(); });
    for (const [id, k] of [['onbQb', 'qb'], ['onbQs', 'qs']]){ const q = this.$(id); q.addEventListener('input', () => { this.st[k] = q.value; this._sig = ''; this.paint(); });
      q.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape' && q.value){ q.value = ''; q.dispatchEvent(new Event('input')); } }); } },
  click(e){ const s = e.target.closest('[data-obs]'), t = e.target.closest('[data-obt]'), g = e.target.closest('[data-obg]'), go = e.target.closest('[data-obgo]');
    if (s){ const [k, v] = s.dataset.obs.split(':'); if (this.st[k] !== v){ this.st[k] = v; this.st.bot = this.st.sig = ''; this.unfold.clear(); this.save(); this._sig = ''; this.paint(); } return; }
    if (e.target.id === 'onbReset' || e.target.id === 'onbReset2'){ this.st.bot = this.st.sig = this.st.qb = this.st.qs = ''; this.$('onbQb').value = this.$('onbQs').value = ''; this.save(); this._sig = ''; this.paint(); return; }
    if (go){ const [k, ...rest] = go.dataset.obgo.split(':'), v = rest.join(':'); this.go(k, v); return; }
    if (g){ const k = g.dataset.obg; if (this.groups.has(k)) this.groups.delete(k); else this.groups.add(k); this._sig = ''; this.paint(); return; }
    if (t){ const k = t.dataset.obt; if (this.unfold.has(k)) this.unfold.delete(k); else this.unfold.add(k); this._sig = ''; this.paint(); } },
  /* only views: a chart, a replay, a bot's studio */
  go(k, v){ try {
    if (k === 'chart'){ if (typeof Face !== 'undefined' && document.documentElement.dataset.tmroom !== 'chart') Face.go('chart'); if (typeof WorkspaceUI !== 'undefined' && WorkspaceUI.openChart) WorkspaceUI.openChart(v); else if (typeof App !== 'undefined' && App.setSymbol) App.setSymbol(v); }
    else if (k === 'trade' && typeof Autopsy !== 'undefined'){ Autopsy.want = v; Face.go('autopsy'); }
    else if (k === 'bot' && typeof BotStudio !== 'undefined'){ Face.go('bots'); setTimeout(() => { try { BotStudio.pick(v); } catch(e){} }, 120); } } catch(e){ console.warn('open board', e); } },

  paint(){ const host = this.$('onbList'); if (!host || !this.visible()) return;
    const all = this.rows(), hist = this.st.view === 'history';
    /* the lists show what there is: bots of this side, then the signals of the chosen bot */
    const bots = new Map(), sigs = new Map(); for (const r of all){ if (!this.botHit(r)) continue; const b = bots.get(r.bot) || [r.bot, r.botName, 0]; b[2]++; bots.set(r.bot, b); if ((!this.st.bot || r.bot === this.st.bot) && this.sigHit(r)){ const s = sigs.get(r.sig) || [r.sig, r.sig, 0]; s[2]++; sigs.set(r.sig, s); } }
    const B = [...bots.values()].sort((a, b) => String(a[1]).localeCompare(String(b[1]))), S = [...sigs.values()].sort((a, b) => (a[0] === this.NOSIG) - (b[0] === this.NOSIG) || String(a[1]).localeCompare(String(b[1])));
    const sorts = hist ? [['new', 'Newest first'], ['old', 'Oldest first'], ['best', 'Best result'], ['worst', 'Worst result'], ['sym', 'Market A–Z'], ['bot', 'Bot A–Z']] : [['new', 'Newest first'], ['old', 'Oldest first'], ['best', 'Best result'], ['worst', 'Worst result'], ['tp', 'Nearest its target'], ['sl', 'Nearest its stop'], ['sym', 'Market A–Z'], ['bot', 'Bot A–Z']];
    if (!sorts.some(x => x[0] === this.st.sort)) this.st.sort = 'new';
    const set = (id, html) => { const el = this.$(id); if (el && el._h !== html){ el._h = html; el.innerHTML = html; } };
    set('onbBot', this.opts(B, this.st.bot, 'All bots (' + B.reduce((a, b) => a + b[2], 0) + ')')); set('onbSigSel', this.opts(S, this.st.sig, 'All signals')); set('onbSort', sorts.map(([v, l]) => '<option value="' + v + '"' + (v === this.st.sort ? ' selected' : '') + '>' + l + '</option>').join(''));
    this.$('onbGroup').value = this.st.group; this.$('onbPeriod').value = this.st.period; this.$('onbPeriod').hidden = !hist;
    this.$('tab-tsopen').querySelectorAll('[data-obs]').forEach(b => { const [k, v] = b.dataset.obs.split(':'), on = this.st[k] === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    this.$('onbReset').hidden = !(this.st.bot || this.st.sig || this.qOf('qb') || this.qOf('qs'));
    const L = this.sorted(all.filter(r => this.match(r))), net = L.reduce((a, r) => a + r.pnl, 0), up = L.filter(r => r.pnl > 0).length, dp = this.st.kind === 'live' ? 2 : 0;
    const sum = !all.length ? '' : (L.length !== all.length ? L.length + ' of ' + all.length : String(L.length)) + (hist ? ' ended · ' + (L.length ? Math.round(up / L.length * 100) : 0) + '% won · net ' : ' open · ') + '<span class="' + this.cls(net) + '">' + this.sg(net, dp) + '</span>' + (hist ? '' : ' floating');
    let html;
    if (!all.length) html = '<div class="suEmpty">' + (hist ? 'No ' + this.st.kind + ' trade ended in this time.' + (this._collecting ? ' Reading them…' : '') : this.st.kind === 'live' ? 'No real trade is open' + (typeof Feed !== 'undefined' && !Feed.bridge ? ' (MetaTrader is not linked).' : '.') : 'No paper trade is open.') + '</div>';
    else if (!L.length) html = '<div class="suEmpty">No trade matches. <button type="button" id="onbReset2" class="onbLink">Show them all</button></div>';
    else if (this.st.group){ const key = r => this.st.group === 'bot' ? r.botName : this.st.group === 'sig' ? r.sig : this.sym(r.sym), G = new Map(); for (const r of L){ const k = key(r); (G.get(k) || G.set(k, []).get(k)).push(r); }
      const many = L.length > 6; html = [...G.entries()].map(([k, rs]) => { const gk = this.st.group + ':' + k, open = many ? this.groups.has(gk) : !this.groups.has(gk), n = rs.reduce((a, r) => a + r.pnl, 0);
        return '<section class="onbGrp' + (open ? ' open' : '') + '"><button type="button" class="onbGrpH" data-obg="' + this.esc(gk) + '" aria-expanded="' + open + '"><i aria-hidden="true">▸</i><b>' + this.esc(k) + '</b><span>' + rs.length + '</span><em class="' + this.cls(n) + '">' + this.sg(n, dp) + '</em></button>' + (open ? '<div class="onbCards">' + rs.map(r => this.card(r)).join('') + '</div>' : '') + '</section>'; }).join(''); }
    else html = '<div class="onbCards">' + L.map(r => this.card(r)).join('') + '</div>';
    const s = this.$('onbSum'); if (s && s._h !== sum){ s._h = sum; s.innerHTML = sum; }
    const lay = this.st.group + '|' + [...this.groups].join(',') + '|' + [...this.unfold].join(',') + '|' + (L.length ? L.map(r => r.key).join(',') : html);
    if (host._lay === lay && host._h !== html){ host._h = html; const by = new Map(L.map(r => [r.key, r])); host.querySelectorAll('.onbCard').forEach(c => { const r = by.get(c.dataset.obk); if (!r) return; const h = c.querySelector('.onbHead'), hh = this.head(r); if (h && h._h !== hh){ h._h = hh; h.innerHTML = hh; } const m = c.querySelector('.onbMore'); if (m){ const mm = this.more(r); if (m._h !== mm){ m._h = mm; m.innerHTML = mm; } } });
      if (this.st.group) host.querySelectorAll('.onbGrpH').forEach(g => { const k = g.dataset.obg.slice(this.st.group.length + 1), rs = L.filter(r => (this.st.group === 'bot' ? r.botName : this.st.group === 'sig' ? r.sig : this.sym(r.sym)) === k), n = rs.reduce((a, r) => a + r.pnl, 0), em = g.querySelector('em'); if (em){ em.className = this.cls(n); em.textContent = this.sg(n, dp); } }); }
    else if (host._h !== html){ const top = host.scrollTop; host._h = html; host._lay = lay; host.innerHTML = html; host.scrollTop = top; }
  },

  visible(){ const p = this.$('tab-tsopen'); return !!p && p.classList.contains('active') && p.offsetParent !== null; },
  show(){ const st = this.$('sideTabs'), b = st && st.querySelector('[data-tab="tsopen"]'); if (!b) return;
    st.querySelectorAll('button[data-tab]').forEach(x => x.classList.toggle('active', x === b)); document.querySelectorAll('#sidebar .sidePanel').forEach(p => p.classList.toggle('active', p.id === 'tab-tsopen'));
    try { if (typeof Face !== 'undefined') Face.sideNames(); } catch(e){} this._sig = ''; this.paint(); },
  init(){ const st = this.$('sideTabs'), body = document.querySelector('#sidebar .sideBody'); if (!st || !body || this.$('tab-tsopen')) return !!this.$('tab-tsopen'); if (typeof Bots === 'undefined' || typeof BOTS === 'undefined') return false;
    this.load();
    const b = document.createElement('button'); b.type = 'button'; b.dataset.tab = 'tsopen'; b.className = 'tsOnlyFace'; b.title = 'Open now: every open trade, paper or live, and their history'; b.innerHTML = this.ICON + '<span>OPEN</span>';
    const tr = st.querySelector('[data-tab="tstrade"]'); st.insertBefore(b, tr ? tr.nextSibling : st.children[1] || null);
    b.addEventListener('click', () => this.show());
    const p = document.createElement('div'); p.id = 'tab-tsopen'; p.className = 'sidePanel tsOnlyFace'; body.appendChild(p); this.build();
    st.addEventListener('click', e => { const t = e.target.closest && e.target.closest('button[data-tab]'); if (t && t.dataset.tab !== 'tsopen') p.classList.remove('active'); });
    /* its name and picture, beside the other tabs' */
    try { if (typeof SideLook !== 'undefined'){ SideLook.NAME.tsopen = 'Open'; const I = SideLook.icons(); I.tsopen = SideLook.svg('tsopen', '', '<rect x="2.6" y="3.4" width="18.8" height="7.2" rx="2.2" fill="#2FB8E6"/><rect x="2.6" y="13.4" width="18.8" height="7.2" rx="2.2" fill="#7B5CF0"/><rect x="5.2" y="6.2" width="7" height="1.6" rx=".8" fill="#E9F8FF"/><rect x="5.2" y="16.2" width="9" height="1.6" rx=".8" fill="#EFE9FF"/><circle cx="17.6" cy="7" r="1.7" fill="#5BF0AE"/><circle cx="18.2" cy="17" r="1.7" fill="#FF8C98"/>'); if (SideLook.dress) SideLook.dress(); } } catch(e){}
    try { if (typeof Face !== 'undefined' && Face.SIDE) Face.SIDE.tsopen = 'Open now: every trade, paper or live'; } catch(e){}
    setInterval(() => { if (!this.visible()) return; const ae = document.activeElement; if (ae && ae.tagName === 'SELECT' && this.$('tab-tsopen').contains(ae)) return; this.paint(); }, 2000);
    return true; },
};
document.addEventListener('DOMContentLoaded', () => { let n = 0; const t = setInterval(() => { if (OpenBoard.init() || ++n > 40) clearInterval(t); }, 500); });
