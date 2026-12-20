/* ASTRA · new look — the right side panel in its own window, for another monitor.

     DETACH    a button at the top of the side panel opens it in a window of its own. Open as many as you like:
               one on Signals, one on Open trades, one on News … each one a whole side panel, every tab in it.
     FOLLOWS   each window says which chart it belongs to, and shows that chart's market:
                 · Main chart          the main window's chart;
                 · Selected chart      the chart you pressed last on the desk of charts (Chart 1 is the main one);
                 · Chart window N      a chart in its own window;
                 · Hold                its own market, changed in the window itself.
     REMEMBERS each window keeps its tab and what it follows, and comes back that way.

   How: the window is a chart window (?panel=chart&chart=w51 …, numbers far above the chart windows' 1–24) with the
   chart, the tools and the dock hidden, so it has the same side panel as a chart window, and like every extra window
   it runs no bot (js/bots/bots.js isRunner). Indicators, Layers and Stack change a chart itself, so they stay in the
   window that has the chart. It sets nothing and sends nothing: it only reads which market a chart shows. */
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
    return null; },
  /* the chart windows that are open now: each one says so every few seconds */
  chartWins(){ const out = [], w = this.main('typeof Popout !== "undefined" ? Popout.openChartWindows() : null'); if (Array.isArray(w)) return w; for (let n = 1; n <= 24; n++) if (this.ls('astra_symbol::tw' + n)) out.push(n); return out.slice(0, 8); },

  /* ---------- the main window (and a chart window): the Detach button ---------- */
  alive(n){ const t = +this.ls('astra_sidewin_alive::' + n) || 0; return Date.now() - t < 6000; },
  slot(){ for (let n = this.FIRST; n <= this.LAST; n++) if (!this.alive(n)) return n; return 0; },
  detach(){ const n = this.slot(); if (!n){ if (typeof toast === 'function') toast('That is ' + (this.LAST - this.FIRST + 1) + ' side panel windows already', 'warn'); return; }
    const here = /^w(\d{1,2})$/.exec(typeof CHART_WIN !== 'undefined' && CHART_WIN || ''), desk = this.desk();
    /* a window torn off a chart window follows that chart; from the main window, the selected chart when there is a desk of charts */
    const mode = here ? 'w' + here[1] : desk.list.length ? 'sel' : 'main';
    let tab = ''; try { const a = document.querySelector('#sideTabs button[data-tab].active'); tab = a ? a.dataset.tab : ''; } catch(e){} if (!tab || this.TOOLS.includes(tab)) tab = 'tssig';
    this.put('astra_sidewinf::' + n, mode); this.put('astra_sidewintab::' + n, tab); this.put('astra_sidewin_alive::' + n, String(Date.now()));
    this.put('astra_symbol::tw' + n, STORE.symbol); this.put('astra_tf::tw' + n, STORE.tf);
    const url = location.pathname + '?panel=chart&chart=w' + n + '&sidewin=1&symbol=' + encodeURIComponent(STORE.symbol) + '&tf=' + encodeURIComponent(STORE.tf);
    const k = n - this.FIRST, feat = 'popup=yes,width=400,height=900,left=' + Math.round(window.screenX + window.outerWidth - 440 - k * 30) + ',top=' + Math.round(window.screenY + 40 + k * 30) + ',menubar=no,toolbar=no,location=no,status=no,resizable=yes,scrollbars=yes';
    const w = window.open(url, 'astra_side_w' + n, feat);
    if (!w){ if (typeof toast === 'function') toast('The new window was blocked: allow pop-ups for this page, or use the desktop app', 'warn'); return; }
    if (typeof toast === 'function') toast('Side panel opened in its own window: drag it to another monitor', 'ok'); },
  button(){ const ctl = document.querySelector('#sideTabs .sideCtl'); if (!ctl || this.$('swDetach')) return !!this.$('swDetach');
    const b = document.createElement('button'); b.type = 'button'; b.id = 'swDetach'; b.className = 'tsOnlyFace'; b.title = 'Open the side panel in its own window (for another monitor). You can open several.'; b.setAttribute('aria-label', 'Open the side panel in its own window'); b.innerHTML = this.ICON;
    const sz = this.$('stSize'); if (sz) sz.after(b); else ctl.prepend(b);
    b.addEventListener('click', e => { e.stopPropagation(); this.detach(); }); return true; },

  /* ---------- the side panel's own window ---------- */
  mode(){ return this.ls('astra_sidewinf::' + this.me()) || 'main'; },
  say(m){ if (m === 'main') return 'Main chart'; if (m === 'sel'){ const d = this.desk(); const n = d.active === 'main' ? 1 : d.list.indexOf(d.active) + 2; return 'Selected chart' + (n > 0 ? ' (chart ' + n + ')' : ''); } if (m === 'hold') return 'Hold this market'; const w = /^w(\d+)$/.exec(m); return w ? 'Chart window ' + w[1] : m; },
  bar(){ const bar = this.$('popBar'); if (!bar || this.$('swFollow')) return !!this.$('swFollow');
    const t = bar.querySelector('b'); if (t) t.textContent = 'Side panel';
    const lab = bar.querySelector('label'); if (lab) lab.remove();   /* the chart window's "follow main" tick: replaced by the list below */
    const box = document.createElement('label'); box.className = 'swFollowBox'; box.innerHTML = '<span>Follows</span><select id="swFollow" aria-label="Which chart this side panel follows"></select><em id="swSym"></em>';
    bar.querySelector('b').after(box); const sel = this.$('swFollow');
    sel.addEventListener('focus', () => this.opts()); sel.addEventListener('mousedown', () => this.opts());
    sel.addEventListener('change', () => { this.put('astra_sidewinf::' + this.me(), sel.value); this._sym = this._tf = ''; this.sync(true); });
    this.opts(); return true; },
  opts(){ const sel = this.$('swFollow'); if (!sel) return; const cur = this.mode(), list = ['main', 'sel', ...this.chartWins().map(n => 'w' + n), 'hold']; if (!list.includes(cur)) list.splice(list.length - 1, 0, cur);
    const html = list.map(m => '<option value="' + m + '"' + (m === cur ? ' selected' : '') + '>' + this.esc(this.say(m)) + '</option>').join(''); if (sel._h !== html){ sel._h = html; sel.innerHTML = html; } },
  sync(now){ if (!this.me()) return;
    this.put('astra_sidewin_alive::' + this.me(), String(Date.now()));
    try { if (typeof Popout !== 'undefined') Popout.follow = false; } catch(e){}   /* this window follows by its own list, not the chart window's tick */
    const m = this.mode(), t = m === 'hold' ? null : this.of(m);
    /* each market and timeframe is asked for once: one this account cannot show is not asked for again and again */
    const ok = v => typeof v === 'string' && v && v !== 'null' && v !== 'undefined';
    if (t && ok(t.sym) && typeof App !== 'undefined' && t.sym !== STORE.symbol && this._sym !== t.sym){ this._sym = t.sym; try { App.setSymbol(t.sym); } catch(e){} }
    if (t && ok(t.tf) && typeof App !== 'undefined' && App.setTf && t.tf !== STORE.tf && this._tf !== t.tf){ this._tf = t.tf; try { App.setTf(t.tf); } catch(e){} }
    if (t && t.sym === STORE.symbol) this._sym = ''; if (t && t.tf === STORE.tf) this._tf = '';
    const s = this.$('swSym'); if (s){ const txt = (STORE.symbol || '') + (STORE.tf ? ' · ' + STORE.tf : ''); if (s.textContent !== txt) s.textContent = txt; }
    const sel = this.$('swFollow'); if (sel && document.activeElement !== sel && (now || sel.value !== m)) this.opts();
    const title = (STORE.symbol || '') + ' · Side panel · ASTRA'; if (document.title !== title) document.title = title; },
  tab(){ const want = this.ls('astra_sidewintab::' + this.me()) || 'tssig', b = document.querySelector('#sideTabs button[data-tab="' + want + '"]'); if (!b) return false; if (!b.classList.contains('active')) b.click(); return true; },
  hideTools(){ this.TOOLS.forEach(k => { const b = document.querySelector('#sideTabs button[data-tab="' + k + '"]'); if (b && !b.hidden){ b.hidden = true; b.title = 'Kept in the window that has the chart'; } }); },
  child(){ document.documentElement.classList.add('tmSideWin');
    let n = 0; const t = setInterval(() => { this.bar(); this.hideTools(); const ok = this.tab(); if ((ok && this.$('swFollow')) || ++n > 60) clearInterval(t); }, 250);
    document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('#sideTabs button[data-tab]'); if (b && e.isTrusted && !this.TOOLS.includes(b.dataset.tab)) this.put('astra_sidewintab::' + this.me(), b.dataset.tab); }, true);
    setInterval(() => { this.hideTools(); this.sync(); }, 700);
    window.addEventListener('beforeunload', () => this.put('astra_sidewin_alive::' + this.me(), '0')); },
  init(){ if (this.me()) return this.child(); let n = 0; const t = setInterval(() => { if (this.button() || ++n > 60) clearInterval(t); }, 500); },
};
/* before the first paint where it can: the panel's own window shows no chart */
if (SideWin.me()) document.documentElement.classList.add('tmSideWin');
if (document.readyState !== 'loading') SideWin.init(); else document.addEventListener('DOMContentLoaded', () => SideWin.init());
