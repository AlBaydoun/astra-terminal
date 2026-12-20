/* ASTRA · new look — the right side panel in its own window, for another monitor.

     DETACH    a button at the top of the side panel opens it in a window of its own. Open as many as you like:
               one on Signals, one on Open trades, one on News … each one a whole side panel, every tab in it.
     FOLLOWS   each window says which chart it belongs to, and shows that chart's market:
                 · Main chart          the main window's chart;
                 · Chart 2, 3, 4 …     one chart of the desk of charts in the main window, always that one;
                 · Chart window N      a chart in its own window;
                 · Selected chart      whichever chart of the desk was pressed last (it moves with the selection);
               A window opened from a chart stays with THAT chart: the main window's Detach ties it to the chart that is
               selected when it is pressed, a chart window's Detach to that chart window.
                 · Hold                its own market, changed in the window itself.
     REMEMBERS each window keeps its tab and what it follows, and comes back that way.

   How: the window is a chart window (?panel=chart&chart=w51 …, numbers far above the chart windows' 1–24) with the
   chart, the tools and the dock hidden, so it has the same side panel as a chart window, and like every extra window
   it runs no bot (js/bots/bots.js isRunner). It sets nothing and sends nothing: it only reads which market a chart shows.

     THE CHART'S OWN TOOLS  Indicators, Layers and Stack work on a chart itself (its indicators, its drawing planes, its
               labels bar), so this window borrows them: the followed chart's own panel moves into this window and keeps
               working on that chart; the chart's window shows "open in a side panel window · Bring it back" in its place.
               When this window closes, follows another chart, or the chart's window goes away, the panel goes home.
               Same-origin windows can do this: a moved panel keeps its own code, which still runs in the chart's window. */
'use strict';
const SideWin = window.SideWin = {
  FIRST: 51, LAST: 74,
  TOOLS: ['ind', 'tslayers', 'tsstack'],          /* tabs that change the chart itself: kept in the chart's window */
  $: id => document.getElementById(id),
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  q: new URLSearchParams(location.search),
  me(){ return this.q.get('sidewin') === '1' && /^w[0-9]{2}$/.test(this.q.get('chart') || '') ? (this.q.get('chart') || '').slice(1) : ''; },
  ls(k){ try { return localStorage.getItem(k); } catch(e){ return null; } },
  put(k, v){ try { localStorage.setItem(k, v); } catch(e){} },
  on(){ return document.documentElement.dataset.face === 'tm'; },
  ICON: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="7" width="13" height="13" rx="2"/><path d="M14 3h7v7M21 3l-8.5 8.5"/></svg>',

  /* ---------- which market a chart shows (read only) ---------- */
  /* the window that opened this one, when it is the main window: its top-level names are read there (they are not window properties) */
  main(expr){ try { const o = window.opener; if (!o || o.closed) return undefined; if (o.eval('typeof Popout !== "undefined" && Popout.isChild()')) return undefined; return o.eval(expr); } catch(e){ return undefined; } },
  desk(){ if (!this.me()){ try { if (typeof Screens !== 'undefined' && Array.isArray(Screens.list)) return { active: Screens.active || 'main', list: Screens.list.map(s => s.id) }; } catch(e){} }
    const d = this.main('typeof Screens !== "undefined" && Array.isArray(Screens.list) ? { active: Screens.active || "main", list: Screens.list.map(s => s.id) } : null'); if (d) return d; const a = this.ls('astra_desk_active') || 'main'; return { active: a, list: a === 'main' ? [] : [a] }; },
  mainChart(){ const m = this.main('({ sym: STORE.symbol, tf: STORE.tf })'); if (m && m.sym) return m; return { sym: this.ls('astra_symbol'), tf: this.ls('astra_tf') }; },
  of(mode){
    if (mode === 'main') return this.mainChart();
    if (mode === 'sel'){ const d = this.desk(); if (!d.active || d.active === 'main') return this.mainChart(); const s = this.ls('astra_symbol::t' + d.active); return s ? { sym: s, tf: this.ls('astra_tf::t' + d.active) } : this.mainChart(); }
    const m = /^w(\d{1,2})$/.exec(mode || ''); if (m) return { sym: this.ls('astra_symbol::tw' + m[1]), tf: this.ls('astra_tf::tw' + m[1]) };
    const t = /^t:([0-9a-z]{1,12})$/i.exec(mode || ''); if (t){ const s = this.ls('astra_symbol::t' + t[1]); return s ? { sym: s, tf: this.ls('astra_tf::t' + t[1]) } : null; }
    return null; },
  /* "Chart N" as the desk numbers them: 1 is the main chart, then the screens in their order; 0 when it is gone */
  numOf(id){ const d = this.desk(); if (id === 'main') return 1; const i = d.list.indexOf(id); return i < 0 ? 0 : i + 2; },
  /* the chart windows that are open now: each one says so every few seconds */
  chartWins(){ const out = [], w = this.main('typeof Popout !== "undefined" ? Popout.openChartWindows() : null'); if (Array.isArray(w)) return w; for (let n = 1; n <= 24; n++) if (this.ls('astra_symbol::tw' + n)) out.push(n); return out.slice(0, 8); },

  /* ---------- the main window (and a chart window): the Detach button ---------- */
  alive(n){ const t = +this.ls('astra_sidewin_alive::' + n) || 0; return Date.now() - t < 6000; },
  slot(){ for (let n = this.FIRST; n <= this.LAST; n++) if (!this.alive(n)) return n; return 0; },
  detach(){ const n = this.slot(); if (!n){ if (typeof toast === 'function') toast('That is ' + (this.LAST - this.FIRST + 1) + ' side panel windows already', 'warn'); return; }
    const here = /^w(\d{1,2})$/.exec(typeof CHART_WIN !== 'undefined' && CHART_WIN || ''), desk = this.desk();
    /* a window torn off a chart window follows that chart; from the main window, the selected chart when there is a desk of charts */
    const mode = here ? 'w' + here[1] : desk.active && desk.active !== 'main' && desk.list.includes(desk.active) ? 't:' + desk.active : 'main';
    let tab = ''; try { const a = document.querySelector('#sideTabs button[data-tab].active'); tab = a ? a.dataset.tab : ''; } catch(e){} if (!tab) tab = 'tssig';
    this.put('astra_sidewinf::' + n, mode); this.put('astra_sidewintab::' + n, tab); this.put('astra_sidewin_alive::' + n, String(Date.now()));
    this.put('astra_symbol::tw' + n, STORE.symbol); this.put('astra_tf::tw' + n, STORE.tf);
    const url = location.pathname + '?panel=chart&chart=w' + n + '&sidewin=1&symbol=' + encodeURIComponent(STORE.symbol) + '&tf=' + encodeURIComponent(STORE.tf);
    /* no position: the desktop app steps chart windows 36 px per number, which for these numbers (51 and up) lands
       far off the screen; with none given it opens the window in view, and remembers where you put it after that */
    const feat = 'popup=yes,width=400,height=900,menubar=no,toolbar=no,location=no,status=no,resizable=yes,scrollbars=yes';
    const w = window.open(url, 'astra_side_w' + n, feat);
    if (!w){ if (typeof toast === 'function') toast('The new window was blocked: allow pop-ups for this page, or use the desktop app', 'warn'); return; }
    if (typeof toast === 'function') toast('Side panel opened in its own window: drag it to another monitor', 'ok'); },
  button(){ const ctl = document.querySelector('#sideTabs .sideCtl'); if (!ctl || this.$('swDetach')) return !!this.$('swDetach');
    const b = document.createElement('button'); b.type = 'button'; b.id = 'swDetach'; b.className = 'tsOnlyFace'; b.title = 'Open the side panel in its own window (for another monitor). You can open several.'; b.setAttribute('aria-label', 'Open the side panel in its own window'); b.innerHTML = this.ICON;
    const sz = this.$('stSize'); if (sz) sz.after(b); else ctl.prepend(b);
    b.addEventListener('click', e => { e.stopPropagation(); this.detach(); }); return true; },

  /* ---------- lending: in the window that has the chart ----------
     The chart's WHOLE side panel moves into the side panel window. Its code stays this page's: every tab, every
     press acts on this chart (a trade shown, a layer picked, a ticket, an indicator). Presses this page listens to
     on its document (js/tmface.js keeps the list) are attached in the other window as well. */
  lent: null,
  patch(){ if (this._patched) return; this._patched = true; const D = document, me = this;
    const gid = D.getElementById.bind(D), qs = D.querySelector.bind(D), qsa = D.querySelectorAll.bind(D), has = D.contains.bind(D), bhas = D.body.contains.bind(D.body);
    this._get = gid;
    const roots = () => { const L = me.lent; return L ? [L.root, ...L.extras] : []; };
    const inR = (n) => roots().some(r => { try { return r.contains(n); } catch(e){ return false; } });
    D.getElementById = id => { const x = gid(id); if (x) return x; for (const r of roots()){ if (r.id === id) return r; try { const y = r.querySelector('#' + CSS.escape(id)); if (y) return y; } catch(e){} } return null; };
    D.querySelector = sel => { const x = qs(sel); if (x) return x; for (const r of roots()){ try { if (r.matches(sel)) return r; const y = r.querySelector(sel); if (y) return y; } catch(e){} } return null; };
    D.querySelectorAll = sel => { const a = qsa(sel), R = roots(); if (!R.length) return a; const out = [...a]; for (const r of R){ try { if (r.matches(sel)) out.push(r); out.push(...r.querySelectorAll(sel)); } catch(e){} } return out; };
    D.contains = n => has(n) || inR(n);
    D.body.contains = n => bhas(n) || inR(n);
    /* typing in the panel over there: this page must know, or it redraws a list under the cursor */
    const ae = Object.getOwnPropertyDescriptor(Document.prototype, 'activeElement');
    try { Object.defineProperty(D, 'activeElement', { configurable: true, get(){ const L = me.lent; try { if (L && L.gdoc.hasFocus()){ const a = L.gdoc.activeElement; if (a && L.root.contains(a)) return a; } } catch(e){} return ae.get.call(D); } }); } catch(e){}
    setInterval(() => { const L = this.lent; if (!L) return; let gone = true; try { gone = L.guest.closed || !L.root.isConnected || L.root.ownerDocument === document || L.gdoc !== L.guest.document; } catch(e){} if (gone) this.take(); }, 1000); },
  /* a drag that leaves the panel still belongs to it until the button comes up */
  MOVES: /^(pointermove|pointerup|pointercancel|mousemove|mouseup|touchmove|touchend|touchcancel|lostpointercapture)$/,
  /* presses in the moved panel are this page's alone: the other window's own page code does not act on them too */
  STOP: ['click', 'dblclick', 'auxclick', 'contextmenu', 'pointerdown', 'mousedown', 'input', 'change', 'keydown', 'keyup', 'keypress', 'submit', 'wheel', 'focusin', 'focusout'],
  mirror(r){ const L = this.lent; if (!L || !r || !r.f) return; const move = this.MOVES.test(r.t), tgt = move ? L.gdoc : L.root, D = document;
    const fn = function(e){ if (move && !L.down){ try { if (!L.root.contains(e.target)) return; } catch(x){ return; } } return typeof r.f === 'function' ? r.f.call(D, e) : r.f.handleEvent(e); };
    try { tgt.addEventListener(r.t, fn, r.o); L.binds.push({ r, tgt, fn }); } catch(e){} },
  unmirror(r){ const L = this.lent; if (!L) return; const i = L.binds.findIndex(b => b.r === r); if (i < 0) return; const b = L.binds.splice(i, 1)[0]; try { b.tgt.removeEventListener(r.t, b.fn, r.o); } catch(e){} },
  wire(){ const L = this.lent; const own = (t, ty, fn, o) => { t.addEventListener(ty, fn, o); L.own.push([t, ty, fn, o]); };
    (window.__docListeners || []).forEach(r => this.mirror(r));
    if (window.__docHooks){ window.__docHooks.on = r => this.mirror(r); window.__docHooks.off = r => this.unmirror(r); }
    this.STOP.forEach(t => own(L.root, t, e => e.stopPropagation()));
    const down = () => { L.down = true; }, up = () => setTimeout(() => { L.down = false; }, 0);
    own(L.root, 'pointerdown', down, true); own(L.root, 'mousedown', down, true); ['pointerup', 'pointercancel', 'mouseup'].forEach(t => own(L.gdoc, t, up, true)); },
  lend(guest){ this.patch(); const L0 = this.lent;
    if (L0){ if (L0.guest === guest) return null; let alive = false; try { alive = !L0.guest.closed && L0.root.isConnected && L0.gdoc === L0.guest.document; } catch(e){} if (alive) return { busy: true }; this.take(); }   /* the first side panel window keeps it */
    const root = this._get('sidebar'); if (!root || !root.parentNode) return null;
    const ph = document.createElement('div'); ph.id = 'swSideAway'; ph.className = 'swAwayPill tsOnlyFace';
    ph.innerHTML = '<span>This chart\'s side panel is open in its own window</span><button type="button" data-swback>Bring it back</button>';
    ph.addEventListener('click', e => { if (e.target.closest('[data-swback]')) this.take(true); });
    const extras = []; const tip = this._get('tsTip'); if (tip) extras.push(tip);   /* the indicator gallery's hover card goes with it */
    this.lent = { root, guest, gdoc: guest.document, parent: root.parentNode, next: root.nextSibling, ph, extras, binds: [], own: [], down: false };
    root.dataset.lent = '1'; extras.forEach(e => { e.dataset.lent = '1'; }); document.body.appendChild(ph); document.documentElement.classList.add('swLent');
    this.wire(); return { root, extras }; },
  /* home again, where it was; the other window notices it is gone */
  take(ask){ const L = this.lent; if (!L) return; this.lent = null; const H = window.__docHooks; if (H){ H.on = H.off = null; }
    L.binds.forEach(b => { try { b.tgt.removeEventListener(b.r.t, b.fn, b.r.o); } catch(e){} }); L.own.forEach(([t, ty, fn, o]) => { try { t.removeEventListener(ty, fn, o); } catch(e){} });
    try { delete L.root.dataset.lent; L.extras.forEach(e => { delete e.dataset.lent; document.body.appendChild(e); });
      if (L.parent.isConnected) L.parent.insertBefore(L.root, L.next && L.next.parentNode === L.parent ? L.next : null); else { const m = this._get('main'); if (m) m.appendChild(L.root); } } catch(e){ console.warn('side panel', e); }
    L.ph.remove(); document.documentElement.classList.remove('swLent');
    if (ask){ try { L.guest.SideWin.gone(); } catch(e){} }
    this.wake(); },
  /* tell the panel to draw for where it is now */
  wake(){ setTimeout(() => { try { window.dispatchEvent(new Event('resize')); } catch(e){} try { SideLayers.sync(); } catch(e){} try { if (Side.visible()) Side.fill(); } catch(e){} try { Stack.paint(true); } catch(e){} }, 40); },

  /* ---------- borrowing: in the side panel's own window ---------- */
  held: null, kept: null, busy: null,
  /* the window of the chart this one follows, or null (Hold, or a chart that cannot be reached) */
  isKid(w){ try { return !!w.eval('typeof Popout !== "undefined" && Popout.isChild()'); } catch(e){ return true; } },
  mainWin(){ let w = window.opener, n = 0; try { while (w && !w.closed && this.isKid(w) && n++ < 4) w = w.opener; return w && !w.closed && w !== window ? w : null; } catch(e){ return null; } },
  target(){ const m = this.mode(); if (m === 'hold') return null; const mw = this.mainWin();
    try {
      const wm = /^w(\d{1,2})$/.exec(m); if (wm){ const o = window.opener; if (o && !o.closed && o.eval('typeof CHART_WIN !== "undefined" ? CHART_WIN : ""') === m) return o; const w = mw && mw.eval('typeof Popout !== "undefined" ? Popout.children["chart_' + m + '"] : null'); return w && !w.closed ? w : null; }
      const tm = /^t:([0-9a-z]{1,12})$/i.exec(m); if (tm){ if (!mw) return null; const f = mw.eval('typeof Screens !== "undefined" && Screens.frames ? Screens.frames[' + JSON.stringify(tm[1]) + '] : null'); const w = f && f.contentWindow; return w && !w.closed ? w : null; }
      if (m === 'sel' && mw){ const id = this.desk().active; if (id && id !== 'main'){ const f = mw.eval('typeof Screens !== "undefined" && Screens.frames ? Screens.frames[' + JSON.stringify(id) + '] : null'); const w = f && f.contentWindow; return w && !w.closed ? w : null; } }
    } catch(e){ return null; }
    return mw; },
  /* this window's own lookups never pick up the borrowed panel: it belongs to the other window's code */
  guard(){ if (this._guard) return; this._guard = true; const orig = document.getElementById.bind(document); this._own = orig;
    const D = document, qs = D.querySelector.bind(D), qsa = D.querySelectorAll.bind(D), out = el => !el.closest('[data-lent]');
    D.getElementById = id => { const x = orig(id); if (!x || out(x)) return x; for (const el of qsa('[id="' + String(id).replace(/"/g, '') + '"]')) if (out(el)) return el; return null; };
    D.querySelector = sel => { const x = qs(sel); if (!x || out(x)) return x; for (const el of qsa(sel)) if (out(el)) return el; return null; };
    D.querySelectorAll = sel => { const a = qsa(sel); if (!qs('[data-lent]')) return a; return [...a].filter(out); }; },
  borrow(){ if (!this.me()) return; this.guard(); const tw = this.target();
    if (this.kept && this.kept !== tw) this.kept = null; if (this.busy && this.busy !== tw) this.busy = null;
    const h = this.held; let ok = false; try { ok = !!h && h.from === tw && !tw.closed && tw.document === h.doc && h.root.isConnected && h.root.ownerDocument === document; } catch(e){}   /* h.doc: a reloaded window keeps its handle but not the panel's code */
    if (!ok){ if (h) this.giveBack();
      if (tw && !this.kept){ let r = null; try { r = tw.SideWin && tw.SideWin.lend(window); } catch(e){ console.warn('side panel', e); }
        if (r && r.busy) this.busy = tw;
        else if (r){ this.busy = null; const own = this._own('sidebar'); if (own){ own.classList.add('swOwn'); own.after(r.root); } else document.body.appendChild(r.root);
          r.extras.forEach(e => document.body.appendChild(e)); this.held = { from: tw, doc: tw.document, root: r.root, extras: r.extras }; try { tw.SideWin.wake(); } catch(e){} } } }
    this.note(tw); },
  giveBack(){ const h = this.held; if (!h) return; this.held = null;
    try { if (!h.from.closed && h.from.document === h.doc) h.from.SideWin.take(); } catch(e){}
    try { if (h.root.isConnected && h.root.ownerDocument === document) h.root.remove(); h.extras.forEach(e => { if (e.ownerDocument === document) e.remove(); }); } catch(e){}
    const own = this._own && this._own('sidebar'); if (own) own.classList.remove('swOwn'); },
  /* the chart's window took its panel back (Bring it back there): it stays there until asked for here again */
  gone(){ setTimeout(() => { const h = this.held; if (h) this.kept = h.from; this.giveBack(); this.note(this.target()); }, 0); },
  /* with no chart panel here this window shows its own, with a line saying why */
  note(tw){ const own = this._own && this._own('sidebar'); if (!own) return; let n = this._own('swNote');
    const kind = this.held ? '' : this.kept ? 'kept' : this.busy ? 'busy' : this.mode() === 'hold' ? '' : !tw ? 'none' : '';
    if (!kind){ if (n) n.remove(); return; }
    if (n && n.dataset.kind === kind) return; if (n) n.remove();
    n = document.createElement('div'); n.id = 'swNote'; n.dataset.kind = kind; n.className = 'swAwayBox swNote';
    n.innerHTML = kind === 'kept' ? '<b>The chart\'s side panel went back to its window.</b><span>This one is a copy: presses here do not reach the chart.</span><button type="button" data-swhere>Use it here</button>'
      : kind === 'busy' ? '<b>This chart\'s side panel is open in another window.</b><span>This one is a copy: presses here do not reach the chart. It takes the panel when that window closes.</span>'
      : '<b>The chart this follows is not open.</b><span>Pick one in Follows above.</span>';
    n.addEventListener('click', e => { if (e.target.closest('[data-swhere]')){ this.kept = null; n.remove(); this.borrow(); } });
    own.prepend(n); },

  /* ---------- the side panel's own window ---------- */
  mode(){ return this.ls('astra_sidewinf::' + this.me()) || 'main'; },
  say(m){ const many = this.desk().list.length > 0;
    if (m === 'main') return many ? 'Chart 1 (main)' : 'Main chart';
    const t = /^t:(.+)$/.exec(m); if (t){ const n = this.numOf(t[1]); return n ? 'Chart ' + n : 'A chart that was closed'; }
    if (m === 'sel'){ const d = this.desk(); const n = d.active === 'main' ? 1 : d.list.indexOf(d.active) + 2; return 'Whichever is selected' + (n > 0 ? ' (now chart ' + n + ')' : ''); } if (m === 'hold') return 'Hold this market'; const w = /^w(\d+)$/.exec(m); return w ? 'Chart window ' + w[1] : m; },
  bar(){ const bar = this.$('popBar'); if (!bar || this.$('swFollow')) return !!this.$('swFollow');
    const t = bar.querySelector('b'); if (t) t.textContent = 'Side panel';
    const lab = bar.querySelector('label'); if (lab) lab.remove();   /* the chart window's "follow main" tick: replaced by the list below */
    const box = document.createElement('label'); box.className = 'swFollowBox'; box.innerHTML = '<span>Follows</span><select id="swFollow" aria-label="Which chart this side panel follows"></select><em id="swSym"></em>';
    bar.querySelector('b').after(box); const sel = this.$('swFollow');
    sel.addEventListener('focus', () => this.opts()); sel.addEventListener('mousedown', () => this.opts());
    sel.addEventListener('change', () => { this.put('astra_sidewinf::' + this.me(), sel.value); this._sym = this._tf = ''; this.sync(true); });
    this.opts(); return true; },
  opts(){ const sel = this.$('swFollow'); if (!sel) return; const cur = this.mode(), list = ['main', ...this.desk().list.map(id => 't:' + id), ...this.chartWins().map(n => 'w' + n), 'sel', 'hold']; if (!list.includes(cur)) list.splice(list.length - 1, 0, cur);
    const html = list.map(m => '<option value="' + m + '"' + (m === cur ? ' selected' : '') + '>' + this.esc(this.say(m)) + '</option>').join(''); if (sel._h !== html){ sel._h = html; sel.innerHTML = html; } },
  sync(now){ if (!this.me()) return;
    /* auto-hide belongs to a window with a chart: here the panel is the whole window */
    const H = document.documentElement; if (H.classList.contains('tsSideAuto')) H.classList.remove('tsSideAuto', 'tsSideOpen');
    this.put('astra_sidewin_alive::' + this.me(), String(Date.now()));
    try { if (typeof Popout !== 'undefined') Popout.follow = false; } catch(e){}   /* this window follows by its own list, not the chart window's tick */
    const m = this.mode(), t = m === 'hold' ? null : this.of(m);
    /* each market and timeframe is asked for once: one this account cannot show is not asked for again and again */
    const ok = v => typeof v === 'string' && v && v !== 'null' && v !== 'undefined';
    if (t && ok(t.sym) && typeof App !== 'undefined' && t.sym !== STORE.symbol && this._sym !== t.sym){ this._sym = t.sym; try { App.setSymbol(t.sym); } catch(e){} }
    if (t && ok(t.tf) && typeof App !== 'undefined' && App.setTf && t.tf !== STORE.tf && this._tf !== t.tf){ this._tf = t.tf; try { App.setTf(t.tf); } catch(e){} }
    if (t && t.sym === STORE.symbol) this._sym = ''; if (t && t.tf === STORE.tf) this._tf = '';
    const s = this.$('swSym'); if (s){ const txt = (STORE.symbol || '') + (STORE.tf ? ' · ' + STORE.tf : ''); if (s.textContent !== txt) s.textContent = txt; }
    const sel = this.$('swFollow'); if (sel && document.activeElement !== sel) this.opts();   /* names change as charts are added or removed */
    const title = this.say(m) + ' · ' + (STORE.symbol || '') + ' · Side panel';   /* tells the windows apart on the taskbar */ if (document.title !== title) document.title = title; },
  tab(){ const want = this.ls('astra_sidewintab::' + this.me()) || 'tssig', b = document.querySelector('#sideTabs button[data-tab="' + want + '"]'); if (!b) return false; if (!b.classList.contains('active')) b.click(); return true; },
  /* a tool tab shows while this window holds that chart's panel; with none (Hold, or no chart to reach) it hides */
  hideTools(){ const own = this._own ? this._own('sidebar') : document.getElementById('sidebar'); if (!own) return; let jump = false;
    this.TOOLS.forEach(k => { const b = own.querySelector('#sideTabs button[data-tab="' + k + '"]'); if (!b) return; if (!b.hidden) b.hidden = true; if (b.classList.contains('active')) jump = true; });
    if (jump){ const s = own.querySelector('#sideTabs button[data-tab="tssig"]'); if (s) s.click(); } },
  /* a window that opened off the screen (an earlier version placed it there) brings itself back into view */
  inView(){ try { const s = window.screen, L = s.availLeft || 0, T = s.availTop || 0, W = s.availWidth, Hh = s.availHeight, x = window.screenX, y = window.screenY, w = window.outerWidth, h = window.outerHeight;
      if (x + w < L + 60 || x > L + W - 60 || y + 30 > T + Hh || y < T - 20){ window.moveTo(Math.max(L, L + W - w - 40), T + 40); if (h > Hh) window.resizeTo(w, Hh - 60); } } catch(e){} },
  child(){ document.documentElement.classList.add('tmSideWin'); this.inView(); setTimeout(() => this.inView(), 1500);
    let n = 0; const t = setInterval(() => { this.bar(); this.hideTools(); const ok = this.tab(); if ((ok && this.$('swFollow')) || ++n > 60) clearInterval(t); }, 250);
    setInterval(() => { this.sync(); try { this.borrow(); } catch(e){ console.warn('side panel', e); } this.hideTools(); }, 700);
    window.addEventListener('beforeunload', () => { this.giveBack(); this.put('astra_sidewin_alive::' + this.me(), '0'); }); },
  init(){ if (this.me()) return this.child(); let n = 0; const t = setInterval(() => { if (this.button() || ++n > 60) clearInterval(t); }, 500); },
};
/* before the first paint where it can: the panel's own window shows no chart */
if (SideWin.me()) document.documentElement.classList.add('tmSideWin');
if (document.readyState !== 'loading') SideWin.init(); else document.addEventListener('DOMContentLoaded', () => SideWin.init());
