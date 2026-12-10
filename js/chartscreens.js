/* ASTRA Terminal — chart screens: as many charts on the desk as you want.

   A "screen" is not a copy of the chart, it IS the chart. Each screen loads this
   same page with ?panel=chart&tile=<id>, so it brings the whole apparatus with
   it: the drawing tools down the left, every indicator in the catalogue, the
   price rail, the position lines, the buy and sell buttons, the right-click
   menu, replay, alerts — everything the main chart can do, because it is the
   same code running again.

   What each screen keeps to itself: its instrument, its timeframe, its
   indicators, its candle type, its pane layout (see PER_CHART_KEYS in
   config.js). What stays shared on purpose: drawings per instrument, open
   positions, alerts, the watchlist and the theme — a trendline drawn on a screen
   is the same trendline the main chart shows.

   A brand-new screen starts as a copy of whatever the main chart shows and goes
   its own way from the first change you make to it.

   This one file is both halves: Screens (the desk, in the main window) and
   ScreenTile (the small amount a screen needs to know about its parent). */

/* the timeframe as its pill writes it (1H, not 1h) */
const tfName = tf => { const b = document.querySelector('#tfPills [data-tf="' + tf + '"]'); return b ? b.textContent.trim() : String(tf || ''); };

/* One crosshair for the whole desk: a mouse move on any chart puts the crosshair of every other chart on the same
   moment (the candle of that moment on its own timeframe). Used on both sides: the desk and each screen. */
const Cross = {
  hover: false, raf: 0, last: null,
  watch(send){
    /* the whole chart box, labels and markers included: they lie over the chart, beside it in the page */
    const el = document.getElementById('mainWrap') || document.getElementById('mainChart');
    if (!el || typeof Chart === 'undefined' || !Chart.main || this._on) return !!this._on; this._on = true;
    el.addEventListener('mouseenter', () => { this.hover = true; });
    el.addEventListener('mouseleave', () => { this.hover = false; this.queue(send, null); });
    /* only the mouse's own moves travel: a crosshair placed here from another chart is not sent back */
    Chart.main.subscribeCrosshairMove(p => { if (!this.hover) return; this.queue(send, p && p.time != null ? p.time : null); });
    return true;
  },
  queue(send, t){ this.last = t; if (this.raf) return; this.raf = requestAnimationFrame(() => { this.raf = 0; send(this.last); }); },
  show(t){
    try {
      const c = typeof Chart !== 'undefined' && Chart.main, s = c && Chart.priceSeries;
      if (!c || !s || !c.setCrosshairPosition || this.hover) return;
      const raw = Chart.raw || [];
      if (t == null || !raw.length || t < raw[0].time){ c.clearCrosshairPosition(); return; }
      let lo = 0, hi = raw.length - 1;
      while (lo < hi){ const mid = (lo + hi + 1) >> 1; if (raw[mid].time <= t) lo = mid; else hi = mid - 1; }
      c.setCrosshairPosition(raw[lo].close, raw[lo].time, s);
    } catch(e){}
  },
};

const Screens = {
  MAX: 16,                       // a hard stop, so a stuck keypress cannot open 500
  list: [],                      // [{ id, sym, tf, follow, link }]
  frames: {},                    // id -> iframe
  maxId: null,                   // which screen is blown up, if any
  /* the chart the search, the watchlist and the ticker strip open on: 'main' or a screen's id */
  active: 'main',
  /* which screens have Only chart on, as each screen reports it */
  bares: {},
  /* link colours, as on other trading desks: charts of one colour show one market. Cyan is the main chart's. */
  LINK_ORDER: ['', 'c', 'a', 'v'],
  LINK_NAME: { '': 'own', c: 'main', a: 'A', v: 'B' },
  sync: { cross: true, tf: false },

  /* ---------------- boot ---------------- */

  init(){
    if (TILE_ID || (typeof Popout !== 'undefined' && Popout.isChild())) return; // never inside a screen
    this.grid = document.getElementById('chartGrid');
    if (!this.grid) return;
    this.list = this.load();
    this.sync = Object.assign({ cross: true, tf: false }, lsGet('astra_desk_sync', {}) || {});
    { const a = localStorage.getItem('astra_desk_active'); this.active = a && this.list.some(s => s.id === a) ? a : 'main'; }
    this.buildControls();
    this.buildMainHead();
    BUS.on('symbol', sym => this.pushSymbol(sym || STORE.symbol));
    window.addEventListener('message', e => this.onTileMessage(e));
    this.hookKeys();
    this.hookPickers(0);
    this.hookCross(0);
    this.render();
  },

  load(){
    const saved = lsGet('astra_screens', null);
    /* a screen saved before link colours: "follow" was the cyan link */
    if (Array.isArray(saved)) return saved.slice(0, this.MAX).filter(s => s && s.id)
      .map(s => Object.assign(s, { link: this.LINK_ORDER.includes(s.link) ? s.link : (s.follow ? 'c' : '') }));
    /* first run after the update: carry over the old split layout so the desk
       looks the way he left it, just with real charts in the cells */
    const n = Math.max(0, (parseInt(localStorage.getItem('astra_layout'), 10) || 1) - 1);
    const minis = lsGet('astra_minis', []);
    const out = [];
    for (let i = 0; i < n; i++){
      const m = minis[i] || {};
      out.push({ id: this.newId(), sym: m.sym || STORE.symbol, tf: m.tf || STORE.tf, follow: false, link: '' });
    }
    /* the old split layout has been carried over; forget it, or every start
       would build the old mini charts again just to throw them away */
    localStorage.setItem('astra_layout', '1');
    return out;
  },
  save(){ lsSet('astra_screens', this.list); },
  newId(){
    let id;
    do { id = Math.random().toString(36).slice(2, 7); } while (this.frames[id]);
    return id;
  },

  /* ---------------- the controls in the top bar ---------------- */

  buildControls(){
    const seg = document.getElementById('layoutSeg');
    if (!seg) return;
    /* rebuilding the segment also drops the old layout listeners, so the
       1 / 2 / 4 buttons now mean "1, 2 or 4 real charts" */
    seg.innerHTML =
      `<button data-n="1" title="One chart">` +
      `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="16" rx="2"/></svg></button>` +
      `<button data-n="2" title="Two charts side by side">` +
      `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="8" height="16" rx="1"/><rect x="13" y="4" width="8" height="16" rx="1"/></svg></button>` +
      `<button data-n="4" title="Four charts">` +
      `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="8" height="7" rx="1"/><rect x="13" y="4" width="8" height="7" rx="1"/><rect x="3" y="13" width="8" height="7" rx="1"/><rect x="13" y="13" width="8" height="7" rx="1"/></svg></button>` +
      `<span class="lsSep"></span>` +
      `<button data-screens="less" title="One chart fewer">−</button>` +
      `<b id="lsCount" title="Charts on the desk">1</b>` +
      `<button data-screens="more" title="Add another full chart">+</button>`;
    seg.querySelectorAll('[data-n]').forEach(b =>
      b.addEventListener('click', () => this.setCount(parseInt(b.dataset.n, 10))));
    seg.querySelector('[data-screens="more"]').addEventListener('click', () => this.add());
    seg.querySelector('[data-screens="less"]').addEventListener('click', () => this.removeLast());
  },

  markCount(){
    const total = this.list.length + 1;
    const el = document.getElementById('lsCount');
    if (el) el.textContent = total;
    document.querySelectorAll('#layoutSeg [data-n]').forEach(b =>
      b.classList.toggle('active', parseInt(b.dataset.n, 10) === total));
  },

  /* ---------------- adding and removing ---------------- */

  setCount(total){
    total = Math.max(1, Math.min(this.MAX + 1, total));
    while (this.list.length > total - 1) this.forget(this.list.pop());
    while (this.list.length < total - 1)
      this.list.push({ id: this.newId(), sym: STORE.symbol, tf: STORE.tf, follow: false, link: '' });
    this.maxId = null;
    this.save();
    this.render();
  },

  add(){
    if (this.list.length >= this.MAX)
      return toast('That is ' + (this.MAX + 1) + ' charts — as many as one window can hold sensibly. Use a second window for more.', 'warn');
    const s = { id: this.newId(), sym: STORE.symbol, tf: STORE.tf, follow: false, link: '' };
    this.list.push(s);
    this.save();
    this.render();
    /* the chart just added is the one the next search opens on */
    this.setActive(s.id);
  },

  removeLast(){
    if (!this.list.length) return toast('Only the main chart is open', 'info');
    this.remove(this.list[this.list.length - 1].id);
  },

  /* a closed screen must not leave its settings behind: one saved indicator set
     is around 20 KB, and browser storage is small */
  forget(s){
    if (!s) return;
    const tail = '::t' + s.id;
    for (let i = localStorage.length - 1; i >= 0; i--){
      const k = localStorage.key(i);
      if (k && k.endsWith(tail)) localStorage.removeItem(k);
    }
  },

  remove(id){
    const i = this.list.findIndex(s => s.id === id);
    if (i < 0) return;
    this.forget(this.list[i]);
    this.list.splice(i, 1);
    if (this.maxId === id) this.maxId = null;
    if (this.active === id) this.setActive('main');
    this.save();
    this.render();
  },

  /* ---------------- drawing the desk ---------------- */

  render(){
    /* the old split charts and the new screens never share the grid */
    if (typeof Multi !== 'undefined' && Multi.layout > 1) Multi.setLayout(1);

    const keep = new Set(this.list.map(s => s.id));
    for (const id of Object.keys(this.frames)){
      if (keep.has(id)) continue;
      const cell = this.frames[id].closest('.screenCell');
      if (cell) cell.remove();
      delete this.frames[id];
    }
    for (const s of this.list) if (!this.frames[s.id]) this.createCell(s);

    /* order in the grid follows the saved order */
    for (const s of this.list){
      const cell = this.frames[s.id].closest('.screenCell');
      if (cell) this.grid.appendChild(cell);
    }

    const total = this.list.length + 1;
    const cols = Math.ceil(Math.sqrt(total));
    const rows = Math.ceil(total / cols);
    this.grid.className = 'layout-screens';
    this.grid.style.gridTemplateColumns = 'repeat(' + cols + ', minmax(0, 1fr))';
    this.grid.style.gridTemplateRows = total > 1 ? 'repeat(' + rows + ', minmax(0, 1fr))' : '';
    this.grid.classList.toggle('cellMax', !!this.maxId);
    for (const s of this.list){
      const cell = this.frames[s.id].closest('.screenCell');
      if (cell) cell.classList.toggle('gridMax', this.maxId === s.id);
    }
    const area = document.getElementById('chartArea');
    if (area) area.classList.toggle('gridMax', this.maxId === 'main');
    this.markCount();
    this.paintHeads();
    /* the chart library measures itself on resize */
    setTimeout(() => window.dispatchEvent(new Event('resize')), 60);
  },

  createCell(s){
    const el = document.createElement('div');
    el.className = 'screenCell';
    el.dataset.screen = s.id;
    el.innerHTML =
      `<div class="screenHead dkHead" title="Press anywhere on this chart to make it the active one: the search, the watchlist and the ticker strip then open on it. Double-click this bar to give it the whole desk.">` +
      `<span class="dkNum"></span>` +
      `<b class="screenSym">${esc(s.sym)}</b>` +
      `<span class="screenTf">${esc(tfName(s.tf))}</span>` +
      `<button type="button" class="dkLink" data-act="link"></button>` +
      `<em class="dkAct">active</em>` +
      `<span class="screenGrow"></span>` +
      `<button type="button" class="dkBare" data-act="bare" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/><path d="M10 8v8M14 10v4"/></svg><span>only chart</span></button>` +
      `<button type="button" data-act="main" title="Show this market on the main chart: the two charts swap markets">⇱</button>` +
      `<button type="button" data-act="pop" title="This chart in its own window, for a second monitor (Ctrl+F1 inside it)">⧉</button>` +
      `<button type="button" data-act="max" title="Give this chart the whole desk (or double-click this bar); again to come back">⛶</button>` +
      `<button type="button" data-act="close" title="Close this chart">×</button>` +
      `</div>` +
      `<iframe class="screenFrame" title="Chart ${esc(s.id)}" src="${this.urlFor(s)}"></iframe>`;
    this.grid.appendChild(el);
    this.frames[s.id] = el.querySelector('iframe');

    const head = el.querySelector('.screenHead');
    head.addEventListener('pointerdown', () => this.setActive(s.id));
    head.addEventListener('click', e => {
      const b = e.target.closest('button[data-act]'); if (!b) return;
      const act = b.dataset.act;
      if (act === 'max'){ this.maxId = this.maxId === s.id ? null : s.id; this.render(); }
      if (act === 'close') this.remove(s.id);
      if (act === 'pop') this.popOut(s.id);
      if (act === 'main') this.toMain(s);
      if (act === 'link') this.linkMenu(s, b);
      /* the chart's own Only chart button (beside Clean in its tool column), pressed from here */
      if (act === 'bare'){ this.setActive(s.id); this.tell(s.id, { astra: 'bare' }); }
    });
    head.addEventListener('dblclick', e => { if (e.target.closest('button')) return; this.maxId = this.maxId === s.id ? null : s.id; this.render(); });
    this.frames[s.id].addEventListener('load', () => {
      this.tell(s.id, { astra: 'hello', id: s.id, follow: s.follow });
    });
  },

  urlFor(s){
    return location.pathname + '?panel=chart&tile=' + encodeURIComponent(s.id) +
      '&symbol=' + encodeURIComponent(s.sym) + '&tf=' + encodeURIComponent(s.tf);
  },

  /* ---------------- talking to the screens ---------------- */

  tell(id, msg){
    const f = this.frames[id];
    if (!f || !f.contentWindow) return;
    try { f.contentWindow.postMessage(msg, location.origin); } catch(e){}
  },

  /* the main chart changed market: the charts linked to it (cyan) take it too */
  pushSymbol(sym){
    this.linkPush('c', sym, 'main');
    this.paintHeads();
  },

  /* a screen reports what it is showing, so its header can say so and the desk
     can be rebuilt on the same instruments next time */
  onTileMessage(e){
    if (e.origin !== location.origin) return;
    const m = e.data;
    if (!m || !m.id) return;
    /* a screen asking to become a window of its own: it opens on its own
       instrument and its tile goes, because the chart has moved, not multiplied */
    if (m.astra === 'popout') return this.popOut(m.id);
    /* only a screen of this desk may steer it */
    if (!this.frames[m.id] || (e.source && e.source !== this.frames[m.id].contentWindow)) return;
    /* pressed somewhere on a screen: it becomes the active chart */
    if (m.astra === 'focus') return this.setActive(m.id);
    /* the crosshair moved on a screen: every other chart shows the same moment */
    if (m.astra === 'cross'){ if (this.sync.cross) this.crossAll(typeof m.t === 'number' ? m.t : null, m.id); return; }
    /* a desk command pressed inside a screen: the screen has no Windows menu and
       no + / − of its own, so it asks the desk to do it */
    if (m.astra === 'desk'){
      if (m.cmd === 'winnew' && typeof Popout !== 'undefined') Popout.open('chart', { fresh: true });
      if (m.cmd === 'winmenu'){ const b = document.getElementById('winBtn'); if (b) b.click(); }
      if (m.cmd === 'screenadd') this.add();
      if (m.cmd === 'screenless') this.removeLast();
      /* the paper ticket, the live ticket or a bot's page, asked for on a chart of the desk: a screen has no side panel
         and no lower panel, so they open here, where the first chart opens them (the live desk keeps all its own checks) */
      const okSym = typeof m.sym === 'string' && m.sym.length > 0 && m.sym.length < 40, okDir = m.dir === 1 || m.dir === -1, tf = typeof m.tf === 'string' && m.tf.length < 8 ? m.tf : undefined;
      if ((m.cmd === 'manual' || m.cmd === 'live') && okSym && okDir){
        if (typeof TradePlus !== 'undefined' && TradePlus.go) TradePlus.go(m.dir, m.sym, tf, m.cmd === 'live' ? 'live' : 'paper');
        else if (m.cmd === 'manual' && typeof WorkspaceUI !== 'undefined') WorkspaceUI.openManual(m.sym, m.dir, tf);
      }
      if (m.cmd === 'bot' && typeof m.bot === 'string' && m.bot.length < 40 && typeof WorkspaceUI !== 'undefined') WorkspaceUI.openBot(m.bot);
      /* a room, a panel or a bot's studio asked for on a chart of the desk (the ASTRA look, js/tmface.js) */
      const F = typeof Face !== 'undefined' && Face.on && Face.on() ? Face : null;
      if (F && m.cmd === 'room' && typeof m.room === 'string' && F.ROOMS.some(r => r.id === m.room && !r.sep)){
        if (m.room === 'inspect' && okSym) F._inspectWith = { sym: m.sym, tf: tf || STORE.tf };
        F.go(m.room);
      }
      if (F && m.cmd === 'panel' && typeof m.tab === 'string' && m.tab.length < 40) F.panel(m.tab);
      if (F && m.cmd === 'studio' && typeof m.bot === 'string' && m.bot.length < 60) F.studio(m.bot);
      /* typing on a screen, or its market button: the full-size search opens here and its pick goes to that screen */
      if (m.cmd === 'search') this.searchFor(m.id, typeof m.q === 'string' && /^[A-Z0-9]?$/.test(m.q) ? m.q : '');
      /* Ctrl+1 … Ctrl+9 pressed on a screen */
      if (m.cmd === 'select' && Number.isInteger(m.n)) this.selectN(m.n);
      return;
    }
    if (m.astra !== 'state') return;
    const s = this.list.find(x => x.id === m.id);
    if (!s) return;
    if (typeof m.bare === 'boolean' && m.bare !== !!this.bares[s.id]){ this.bares[s.id] = m.bare; this.paintHeads(); }
    const symNew = typeof m.symbol === 'string' && m.symbol && m.symbol !== s.sym, tfNew = typeof m.tf === 'string' && m.tf && m.tf !== s.tf;
    if (!symNew && !tfNew) return;
    if (symNew) s.sym = m.symbol;
    if (tfNew) s.tf = m.tf;
    this.save();
    this.paintHeads();
    /* a linked chart took a new market: the rest of its colour takes it too; the same for the timeframe when it is synced */
    if (symNew && s.link) this.linkPush(s.link, s.sym, s.id);
    if (tfNew && this.sync.tf) this.tfAll(s.tf, s.id);
  },

  /* ---------------- the active chart ---------------- */

  /* the screen a pick goes to, or null for the main chart */
  target(){ return this.list.length && this.active !== 'main' && this.frames[this.active] ? this.active : null; },
  setActive(id){
    if (id !== 'main' && !this.list.some(s => s.id === id)) id = 'main';
    if (this.active === id) return;
    this.active = id;
    try { localStorage.setItem('astra_desk_active', id); } catch(e){}
    this.paintHeads();
  },
  /* chart 1 is the main one, then the screens in their order */
  selectN(n){ if (n === 1) return this.setActive('main'); const s = this.list[n - 2]; if (s) this.setActive(s.id); },
  numOf(id){ if (id === 'main') return 1; const i = this.list.findIndex(s => s.id === id); return i < 0 ? 0 : i + 2; },

  /* put a market (and a timeframe) on a screen; it reports back what it shows, which updates its bar and its links */
  setOn(id, sym, tf){ this.tell(id, { astra: 'set', symbol: sym || undefined, tf: tf || undefined }); },

  linkPush(link, sym, from){
    if (!link || !sym) return;
    for (const t of this.list) if (t.id !== from && t.link === link && t.sym !== sym) this.setOn(t.id, sym);
    if (link === 'c' && from !== 'main' && STORE.symbol !== sym) App.setSymbol(sym);
  },
  tfAll(tf, from){
    for (const t of this.list) if (t.id !== from && t.tf !== tf) this.setOn(t.id, null, tf);
    if (from !== 'main' && STORE.tf !== tf) App.setTf(tf);
  },
  crossAll(t, from){
    for (const s of this.list) if (s.id !== from) this.tell(s.id, { astra: 'cross', t });
    if (from !== 'main') Cross.show(t);
  },

  /* the link colour, picked from a small menu under the chip (stepping through the colours would pass through cyan
     and drag the main chart's market onto this one on the way) */
  linkMenu(s, btn){
    let m = document.getElementById('dkLinkMenu');
    if (!m){ m = document.createElement('div'); m.id = 'dkLinkMenu'; m.setAttribute('role', 'menu'); document.body.appendChild(m);
      m.addEventListener('click', e => { const b = e.target.closest('[data-link]'); if (!b) return; const t = this.list.find(x => x.id === m.dataset.for); m.hidden = true; if (t) this.setLink(t, b.dataset.link); });
      document.addEventListener('mousedown', e => { if (!m.hidden && !e.target.closest('#dkLinkMenu, .dkLink')) m.hidden = true; }, true);
      document.addEventListener('keydown', e => { if (e.key === 'Escape') m.hidden = true; }, true);
      /* a press inside a chart screen goes to that screen's own page: the desk only sees its window lose the focus */
      window.addEventListener('blur', () => { m.hidden = true; }); }
    if (!m.hidden && m.dataset.for === s.id){ m.hidden = true; return; }
    const lead = k => { const t = this.list.find(x => x !== s && x.link === k); return t ? ' · now ' + esc(t.sym) : ' · takes this chart\'s market'; };
    const opt = (k, label, say) => '<button type="button" role="menuitemradio" aria-checked="' + ((s.link || '') === k) + '" data-link="' + k + '" class="dkLink ' + k + ((s.link || '') === k ? ' on' : '') + '"><b>' + label + '</b><small>' + say + '</small></button>';
    m.innerHTML = '<h5>Chart ' + this.numOf(s.id) + ' shows</h5>' +
      opt('', 'own', 'its own market, nothing else changes it') +
      opt('c', 'main', 'the main chart\'s market · now ' + esc(STORE.symbol)) +
      opt('a', 'A', 'one market with the other A charts' + lead('a')) +
      opt('v', 'B', 'one market with the other B charts' + lead('v')) +
      '<p>Linked charts share the market; each keeps its own timeframe.</p>';
    m.dataset.for = s.id; m.hidden = false;
    const r = btn.getBoundingClientRect();
    m.style.left = Math.max(6, Math.min(window.innerWidth - 270, r.left)) + 'px'; m.style.top = (r.bottom + 6) + 'px';
  },
  setLink(s, link){
    if (!this.LINK_ORDER.includes(link) || (s.link || '') === link) return;
    s.link = link;
    s.follow = s.link === 'c';
    this.tell(s.id, { astra: 'follow', on: s.follow });
    /* joining a colour means taking its market */
    if (s.link === 'c') this.setOn(s.id, STORE.symbol);
    else if (s.link){ const lead = this.list.find(t => t !== s && t.link === s.link); if (lead) this.setOn(s.id, lead.sym); }
    this.save(); this.paintHeads();
  },
  linkAll(){
    const all = this.list.length && this.list.every(s => s.link === 'c');
    for (const s of this.list){ s.link = all ? '' : 'c'; s.follow = !all; this.tell(s.id, { astra: 'follow', on: s.follow }); if (!all) this.setOn(s.id, STORE.symbol); }
    this.save(); this.paintHeads();
    toast(all ? 'The charts are unlinked: each keeps its own market.' : 'Every chart is linked to the main chart: one search changes them all, and each keeps its own timeframe.', 'info');
  },
  /* the multi-timeframe desk: the main chart's market everywhere, each chart one timeframe higher */
  ladder(){
    if (!this.list.length) return toast('Add a chart first: View → Charts on screen.', 'info');
    const L = ['1m', '5m', '15m', '1h', '4h', '1d', '1w'];
    let i = Math.max(0, L.indexOf(STORE.tf));
    if (this.sync.tf){ this.sync.tf = false; lsSet('astra_desk_sync', this.sync); }
    for (const s of this.list){ i = Math.min(L.length - 1, i + 1); s.link = 'c'; s.follow = true; this.tell(s.id, { astra: 'follow', on: true }); this.setOn(s.id, STORE.symbol, L[i]); }
    this.save(); this.paintHeads();
    toast(STORE.symbol + ' on every chart, each on its own timeframe. One search changes them all.', 'ok');
  },
  /* the two swap markets: what this screen shows goes on the main chart, and the main chart's market comes here */
  toMain(s){
    const n = this.numOf(s.id);
    if (s.link === 'c') return toast('Chart ' + n + ' is linked to the main chart, so they already show the same market. Press its colour to unlink it.', 'info');
    const ms = STORE.symbol, mt = STORE.tf, ts = s.sym, tt = s.tf;
    try { if (typeof Face !== 'undefined' && Face.on() && Face.room !== 'chart') Face.go('chart'); } catch(e){}
    App.setSymbol(ts);
    if (!this.sync.tf) App.setTf(tt);
    this.setOn(s.id, ms, this.sync.tf ? null : mt);
    this.setActive('main');
  },

  /* the search, opened for a screen: full size, here, and what is picked goes to that screen */
  searchFor(id, q){
    this.setActive(id);
    const modal = document.getElementById('symModal'), inp = document.getElementById('symInput');
    try { window.focus(); } catch(e){}
    /* the letters typed after the first one arrive one by one, while the search is already open */
    if (modal && modal.classList.contains('show') && this._searchFor === id){ if (inp && q){ inp.value += q; SymbolSearch.render(inp.value); inp.focus(); } return; }
    SymbolSearch.open();
    if (inp){ inp.value = q; SymbolSearch.render(q); inp.focus(); }
  },
  /* the search says which chart it opens on */
  searchBanner(id){
    const box = document.querySelector('#symModal .mBody'); if (!box) return;
    let el = document.getElementById('dkTarget');
    if (!el){ el = document.createElement('div'); el.id = 'dkTarget'; box.prepend(el);
      el.addEventListener('click', e => { if (!e.target.closest('[data-dk="main"]')) return; this.setActive('main'); SymbolSearch.cb = sym => App.setSymbol(sym); this._searchFor = null; this.searchBanner(null); const i = document.getElementById('symInput'); if (i) i.focus(); }); }
    this._searchFor = id;
    if (!this.list.length){ el.hidden = true; return; }
    el.hidden = false;
    const s = id && this.list.find(x => x.id === id);
    el.innerHTML = s
      ? '<span class="dkNum">' + this.numOf(id) + '</span><span>Opens on chart ' + this.numOf(id) + ' · <b>' + esc(s.sym) + '</b> ' + esc(tfName(s.tf)) + (s.link ? ' · linked ' + esc(this.LINK_NAME[s.link]) : '') + '</span><button type="button" class="bMini" data-dk="main">Main chart instead</button>'
      : '<span class="dkNum">1</span><span>Opens on the main chart · <b>' + esc(STORE.symbol) + '</b> ' + esc(tfName(STORE.tf)) + '</span><em>Press another chart first to open on it</em>';
  },

  /* ---------------- the bars above the charts ---------------- */

  buildMainHead(){
    const area = document.getElementById('chartArea');
    if (!area || document.getElementById('dkMainHead')) return;
    const h = document.createElement('div');
    h.id = 'dkMainHead'; h.className = 'screenHead dkHead';
    h.title = 'The main chart (Ctrl+1). Press it to make it the active one. Double-click this bar to give it the whole desk.';
    area.prepend(h);
    h.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.sync){ const k = b.dataset.sync; this.sync[k] = !this.sync[k]; lsSet('astra_desk_sync', this.sync);
        if (k === 'cross' && !this.sync.cross) this.crossAll(null, 'none');
        if (k === 'tf' && this.sync.tf) this.tfAll(STORE.tf, 'main');
        this.paintHeads(); }
      if (b.dataset.act === 'max'){ this.maxId = this.maxId === 'main' ? null : 'main'; this.render(); }
      if (b.dataset.act === 'linkall') this.linkAll();
      if (b.dataset.act === 'ladder') this.ladder();
    });
    h.addEventListener('dblclick', e => { if (e.target.closest('button')) return; this.maxId = this.maxId === 'main' ? null : 'main'; this.render(); });
    /* pressing the main chart, or its own market and timeframe buttons, makes it the active chart */
    area.addEventListener('pointerdown', () => this.setActive('main'), true);
    for (const id of ['symBtn', 'tfPills']){ const el = document.getElementById(id); if (el) el.addEventListener('pointerdown', () => this.setActive('main'), true); }
  },
  paintHeads(){
    if (!this.grid) return;
    const multi = this.list.length > 0;
    this.grid.classList.toggle('dkMulti', multi);
    const area = document.getElementById('chartArea');
    if (area) area.classList.toggle('dkActive', multi && this.active === 'main');
    const mh = document.getElementById('dkMainHead');
    if (mh && multi){
      const all = this.list.every(s => s.link === 'c');
      mh.innerHTML = '<span class="dkNum">1</span><b class="screenSym">' + esc(STORE.symbol || '') + '</b><span class="screenTf">' + esc(tfName(STORE.tf)) + '</span>' +
        '<span class="dkLink c fixed" title="The main chart: charts linked in cyan show its market">main</span><em class="dkAct">active</em><span class="screenGrow"></span>' +
        '<button type="button" class="dkOpt" data-act="ladder" title="The multi-timeframe desk: the main chart\'s market on every chart, each one timeframe higher (15m · 1H · 4H · 1D …), all linked">timeframes</button>' +
        '<button type="button" class="dkOpt' + (all ? ' on' : '') + '" data-act="linkall" title="' + (all ? 'Unlink every chart: each keeps its own market' : 'Link every chart to the main chart: one search changes them all, each keeps its own timeframe') + '">' + (all ? 'unlink all' : 'link all') + '</button>' +
        '<button type="button" class="dkOpt' + (this.sync.cross ? ' on' : '') + '" data-sync="cross" title="One crosshair: the mouse on any chart shows the same moment on all of them">✛ crosshair</button>' +
        '<button type="button" class="dkOpt' + (this.sync.tf ? ' on' : '') + '" data-sync="tf" title="One timeframe: a timeframe chosen on any chart goes to all of them">⏱ same timeframe</button>' +
        '<button type="button" data-act="max" title="Give the main chart the whole desk (or double-click this bar); again to come back">⛶</button>';
    }
    this.list.forEach((s, i) => {
      const cell = this.frames[s.id] && this.frames[s.id].closest('.screenCell'); if (!cell) return;
      cell.classList.toggle('dkActive', this.active === s.id);
      const n = cell.querySelector('.dkNum'); if (n){ n.textContent = i + 2; n.title = 'Chart ' + (i + 2) + ' · Ctrl+' + (i + 2) + ' makes it the active one'; }
      cell.querySelector('.screenSym').textContent = s.sym;
      cell.querySelector('.screenTf').textContent = tfName(s.tf);
      const L = cell.querySelector('.dkLink');
      if (L){ L.className = 'dkLink' + (s.link ? ' ' + s.link : ''); L.textContent = this.LINK_NAME[s.link || ''];
        L.title = (s.link === 'c' ? 'Linked to the main chart (cyan): they show one market.' : s.link ? 'Linked in group ' + this.LINK_NAME[s.link] + ': these charts show one market.' : 'Its own market.') +
          ' Press to choose: own, main (cyan), group A or group B. Each chart keeps its own timeframe.'; }
      const B = cell.querySelector('.dkBare'), bon = !!this.bares[s.id];
      if (B){ B.classList.toggle('on', bon); B.setAttribute('aria-pressed', bon ? 'true' : 'false');
        B.title = bon ? 'Only chart is on: chart ' + (i + 2) + ' shows its candles and the indicators you added to it. Press to clear it to zero again. ▾ beside Only chart in its tool column: Back to how it was, or copy another chart'
          : 'Only chart: clear chart ' + (i + 2) + ' to zero (indicators, signals, trades, drawings, overlays go, the candles stay), then add the indicators you want for it. The other charts keep theirs'; }
    });
    if (this._searchFor !== undefined && document.getElementById('symModal')?.classList.contains('show')) this.searchBanner(this._searchFor);
  },

  /* ---------------- where a picked market goes ---------------- */

  hookPickers(n){
    const SS = typeof SymbolSearch !== 'undefined' ? SymbolSearch : null, W = typeof WorkspaceUI !== 'undefined' ? WorkspaceUI : null;
    if ((!SS || !W || typeof App === 'undefined') && n < 40){ setTimeout(() => this.hookPickers(n + 1), 250); return; }
    /* the search with no job of its own (typing anywhere, the market button): it opens on the active chart */
    if (SS && !SS._desk){ SS._desk = true; const open = SS.open.bind(SS);
      SS.open = (cb, ...rest) => { const id = cb ? null : this.target(); const r = open(id ? sym => this.setOn(id, sym) : cb, ...rest); this.searchBanner(cb ? undefined : id); if (cb){ const el = document.getElementById('dkTarget'); if (el) el.hidden = true; } return r; }; }
    /* the watchlist, the screener, the heatmap, a bot page's market link: they open the market on the active chart */
    if (W && !W._desk){ W._desk = true; const oc = W.openChart.bind(W);
      W.openChart = sym => { const id = sym ? this.target() : null; if (!id) return oc(sym);
        try { if (typeof Face !== 'undefined' && Face.on() && Face.room !== 'chart') Face.go('chart'); else { if (W.expand) W.expand(false); document.getElementById('bottomPanel')?.classList.add('collapsed'); } } catch(e){}
        this.setOn(id, sym); }; }
    /* the ticker strip: its chips open on the active chart, on 15 minutes as they always do */
    const strip = document.getElementById('tickerStrip');
    if (strip && !strip._desk){ strip._desk = true;
      strip.addEventListener('click', e => { const chip = e.target.closest('[data-sym]'), id = chip && this.target(); if (!id) return;
        if (typeof MarketSources !== 'undefined' && !MarketSources.allowed(chip.dataset.sym)) return;
        e.preventDefault(); e.stopImmediatePropagation(); this.setOn(id, chip.dataset.sym, this.sync.tf ? null : '15m'); }, true); }
    /* the main chart's own timeframe buttons: synced, every chart takes the timeframe */
    if (typeof App !== 'undefined' && App.setTf && !App._deskTf){ App._deskTf = true; const st = App.setTf.bind(App);
      App.setTf = tf => { const before = STORE.tf; const r = st(tf); if (STORE.tf !== before){ this.paintHeads(); if (this.sync.tf) this.tfAll(STORE.tf, 'main'); } return r; }; }
  },
  /* Ctrl+1 … Ctrl+9: make chart 1 … 9 the active one (Alt + a number is the ASTRA look's rooms) */
  hookKeys(){
    window.addEventListener('keydown', e => {
      if (!e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || !/^Digit[1-9]$/.test(e.code || '') || !this.list.length) return;
      e.preventDefault(); e.stopPropagation(); this.selectN(+e.code.slice(5));
    }, true);
  },
  hookCross(n){
    if (!Cross.watch(t => { if (this.sync.cross && this.list.length) this.crossAll(t, 'main'); }) && n < 60) setTimeout(() => this.hookCross(n + 1), 500);
  },

  /* ---------------- a screen becomes a window ---------------- */

  popOut(id){
    const s = this.list.find(x => x.id === id);
    if (!s || typeof Popout === 'undefined') return;
    const w = Popout.open('chart', { fresh: true, symbol: s.sym, tf: s.tf });
    if (w) this.remove(id);          // only if the window really opened
  },

  /* ---------------- workspaces ---------------- */

  snapshot(){ return this.list.map(s => ({ sym: s.sym, tf: s.tf, follow: !!s.follow, link: s.link || '' })); },
  restore(arr){
    if (!Array.isArray(arr)) return;
    this.list = arr.slice(0, this.MAX).map(s => {
      const link = this.LINK_ORDER.includes(s.link) ? s.link : (s.follow ? 'c' : '');
      return { id: this.newId(), sym: s.sym || STORE.symbol, tf: s.tf || STORE.tf, follow: link === 'c', link };
    });
    this.maxId = null;
    this.active = 'main';
    this.save();
    this.render();
  },
};

/* ---------------------------------------------------------------------------
   The screen's own side: it only needs to know how to follow the main chart and
   how to say what it is showing. Everything else is the ordinary application.
   --------------------------------------------------------------------------- */
const ScreenTile = {
  id: TILE_ID,
  follow: false,

  /* A chart on the desk is the whole application in a frame. The parts it never shows (the market line, the
     watchlist's price lists) kept fetching every instrument and rebuilding their rows in each frame: four charts
     ran four copies of the busiest work on the page. Here they rest while they are out of sight; shown again,
     they run as usual. Prices for the chart itself, the account and the trading links are not touched. */
  quiet(){
    const hidden = el => !el || !el.isConnected || !el.getClientRects().length;
    const rest = (o, name, elOf, async) => { if (!o || typeof o[name] !== 'function' || o[name]._quiet) return; const f = o[name];
      const w = function(){ if (hidden(elOf())) return async ? Promise.resolve() : undefined; return f.apply(this, arguments); }; w._quiet = true; o[name] = w; };
    if (typeof Strip !== 'undefined'){ rest(Strip, 'build', () => Strip.el || document.getElementById('tickerStrip')); rest(Strip, 'refreshQuotes', () => Strip.el || document.getElementById('tickerStrip'), true); }
    if (typeof Watch !== 'undefined') rest(Watch, 'refreshCats', () => Watch.el || document.getElementById('watchBody'), true);
  },
  init(){
    if (!TILE_ID) return;
    document.documentElement.dataset.tile = '1';
    window.addEventListener('message', e => {
      if (e.origin !== location.origin) return;
      const m = e.data;
      if (!m || !m.astra) return;
      if (m.astra === 'hello'){ this.follow = !!m.follow; this.report(); }
      if (m.astra === 'follow') this.follow = !!m.on;
      if (m.astra === 'symbol' && this.follow && m.symbol && m.symbol !== STORE.symbol)
        App.setSymbol(m.symbol);
      /* the desk puts a market or a timeframe here: a pick from its search, its watchlist or its ticker strip, a link colour, a synced timeframe */
      if (m.astra === 'set'){
        if (typeof m.symbol === 'string' && m.symbol && m.symbol !== STORE.symbol) App.setSymbol(m.symbol);
        if (typeof m.tf === 'string' && m.tf && m.tf !== STORE.tf) App.setTf(m.tf);
        setTimeout(() => this.report(), 150);
      }
      if (m.astra === 'cross') Cross.show(typeof m.t === 'number' ? m.t : null);
      /* the header's Only chart button on the desk */
      if (m.astra === 'bare' && window.ChartPlus && ChartPlus.bareClear){ try { ChartPlus.bareClear(); } catch(x){} setTimeout(() => this.report(), 150); }
    });
    /* on the desk: pressing this chart makes it the active one, its crosshair is shared, and typing or its market
       button opens the desk's full-size search for it */
    if (window.parent && window.parent !== window){
      document.addEventListener('pointerdown', () => this.send({ astra: 'focus', id: this.id }), true);
      window.addEventListener('keydown', e => {
        if (e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && /^Digit[1-9]$/.test(e.code || '')){ e.preventDefault(); e.stopImmediatePropagation(); this.ask('select', { n: +e.code.slice(5) }); return; }
        if (e.ctrlKey || e.metaKey || e.altKey || !/^[a-zA-Z0-9]$/.test(e.key)) return;
        const a = document.activeElement, tag = (a && a.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (a && a.isContentEditable) || document.querySelector('.modal.show')) return;
        e.preventDefault(); e.stopImmediatePropagation(); this.ask('search', { q: e.key.toUpperCase() });
      }, true);
      const cross = n => { if (!Cross.watch(t => this.send({ astra: 'cross', id: this.id, t })) && n < 60) setTimeout(() => cross(n + 1), 500); }; cross(0);
    }
    BUS.on('symbol', () => this.report());
    document.addEventListener('click', () => setTimeout(() => this.report(), 120), true);
    const slim = () => {
      /* nine charts on one monitor leaves each one short: below this height the
         chart-labels row is dropped so the candles keep what is left */
      document.documentElement.dataset.slim = window.innerHeight < 300 ? '1' : '';
    };
    window.addEventListener('resize', slim);
    slim();
    this.quiet();
    this.report();
    this.handOver(0);
  },

  /* what this chart would open in a panel it does not have (the paper ticket, the live ticket, a bot's page) opens in
     the main window instead: the side panel and the lower panel are there. Only when the screen sits on the desk. */
  handOver(n){
    if (!window.parent || window.parent === window) return;
    const W = typeof WorkspaceUI !== 'undefined' ? WorkspaceUI : null, ST = typeof SideTrade !== 'undefined' ? SideTrade : null;
    if ((!W || !ST) && n < 40){ setTimeout(() => this.handOver(n + 1), 250); return; }
    if (W && !W._tileHand){ W._tileHand = true;
      W.openManual = (sym, dir, tf) => { this.ask('manual', { sym: sym || STORE.symbol, dir: +dir, tf: tf || STORE.tf }); };
      W.openBot = id => { this.ask('bot', { bot: id }); }; }
    if (ST && ST.liveTicket && !ST._tileHand){ ST._tileHand = true;
      ST.liveTicket = (sym, dir, tf) => { this.ask('live', { sym: sym || STORE.symbol, dir: +dir, tf: tf || STORE.tf }); return true; }; }
    /* the market button of this chart: the desk's full-size search, for this chart (a search with a job of its own stays here) */
    if (typeof SymbolSearch !== 'undefined' && !SymbolSearch._tileHand){ SymbolSearch._tileHand = true; const so = SymbolSearch.open.bind(SymbolSearch);
      SymbolSearch.open = (cb, ...rest) => { if (cb) return so(cb, ...rest); this.ask('search', { q: '' }); }; }
  },

  /* the shortcut inside a screen: hand this chart to the desk to open as a window */
  popOut(){ return this.send({ astra: 'popout', id: this.id }); },
  /* anything that belongs to the desk rather than to this one chart */
  ask(cmd, more){ return this.send(Object.assign({}, more || {}, { astra: 'desk', id: this.id, cmd })); },
  send(msg){
    if (!window.parent || window.parent === window) return false;
    try { window.parent.postMessage(msg, location.origin); } catch(e){ return false; }
    return true;
  },

  report(){
    if (!window.parent || window.parent === window) return;
    try {
      window.parent.postMessage(
        { astra: 'state', id: this.id, symbol: STORE.symbol, tf: STORE.tf, bare: !!(window.ChartPlus && ChartPlus.bareOn && ChartPlus.bareOn()) }, location.origin);
    } catch(e){}
  },
};
