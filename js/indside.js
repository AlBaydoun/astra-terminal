/* ASTRA Terminal — the Indicators list as a tab of the right side panel (IND).
   It is the SAME list as the Indicators window: its body is moved into the side panel
   while that tab is open and moved back when the top-bar button opens the window. So
   every setting, the search, the ⚙ properties card and APPLY behave identically. */
const IndSide = {
  init(){
    this.host = document.getElementById('indSideHost');
    this.modal = document.getElementById('indModal');
    this.body = this.modal && this.modal.querySelector('.mBody');
    if (!this.host || !this.body || typeof App === 'undefined') return;
    this.home = this.body.parentElement;
    const orig = App.openIndicators.bind(App);
    App.openIndicators = (...a) => {
      if (this.toSide){ orig(...a); App.hideModal('indModal'); this.host.appendChild(this.body); this.body.classList.add('indInSide'); return; }
      /* the window takes the list back */
      if (this.body.parentElement !== this.home){ this.home.appendChild(this.body); this.body.classList.remove('indInSide'); this.placeholder(); }
      return orig(...a);
    };
    /* APPLY from the side panel keeps the list where it is, freshly read back */
    const apply = App.applyIndicators.bind(App);
    App.applyIndicators = (...a) => { const r = apply(...a); if (this.body.parentElement === this.host) setTimeout(() => this.show(), 0); return r; };
    document.querySelector('#sideTabs [data-tab="ind"]')?.addEventListener('click', () => this.show());
    this.host.innerHTML = '<div class="empty">Loading the indicators…</div>';
    /* the side panel is narrower than the window: a row's "Show in" chips wrap instead of running off the edge */
    if (!document.getElementById('indSideCss')){
      const st = document.createElement('style'); st.id = 'indSideCss';
      st.textContent = '.indInSide .indRow{flex-wrap:wrap}.indInSide .indRow>.indPane{flex:1 1 100%;justify-content:flex-start;min-width:0}.indInSide .indTargets{flex-wrap:wrap;min-width:0}';
      document.head.appendChild(st);
    }
  },
  placeholder(){
    if (this.body.parentElement === this.host) return;
    this.host.innerHTML = '<div class="empty">The list is open in the Indicators window. Press IND again to bring it back here.</div>';
  },
  show(){
    this.toSide = true;
    /* clear only the placeholder text — the list itself must stay attached while it is redrawn */
    for (const n of [...this.host.childNodes]) if (n !== this.body) n.remove();
    try { App.openIndicators(); } finally { this.toSide = false; }
  },
};
document.addEventListener('DOMContentLoaded', () => setTimeout(() => IndSide.init(), 0));

/* ---------------------------------------------------------------------------
   Favourites and the order you use them, for BOTH indicator lists: the Indicators
   window of the new look (the tiles, js/tmface.js) and the Classic list, which is
   also the IND tab of the right side panel (js/app.js draws it; its rows get a star
   and are put in order here, after each drawing, so app.js stays as it is).
     ☆ / ★      on every indicator: a starred one goes to the Favourites section at
                the top of each list (one list of favourites, shared by every chart).
     Sort       List order · Most used · Recently used · A–Z. "Used" counts each time
                you put an indicator on a chart, in any list, from the chart's legend
                too. A copy from another chart, Back to how it was or a workspace
                loading several at once is not counted.
   Keys: astra_ind_fav [ids], astra_ind_use {id: {n, t}}, astra_ind_sort.
   --------------------------------------------------------------------------- */
const IndFav = window.IndFav = {
  FK: 'astra_ind_fav', DK: 'astra_ind_dis', UK: 'astra_ind_use', SK: 'astra_ind_sort', quiet: 0,
  SORTS: [['list', 'List order'], ['most', 'Most used'], ['recent', 'Recently used'], ['az', 'A–Z']],
  read(k, d){ try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch(e){ return d; } },
  favs(){ const a = this.read(this.FK, []); return Array.isArray(a) ? a.filter(x => typeof x === 'string') : []; },
  isFav(id){ return this.favs().includes(id); },
  toggleFav(id){ const a = this.favs(), i = a.indexOf(id); if (i >= 0) a.splice(i, 1); else { a.push(id); this.drop(this.DK, id); }   /* a like takes back a dislike */
    try { localStorage.setItem(this.FK, JSON.stringify(a)); } catch(e){} this.changed(); return i < 0; },
  /* 👎 dislike: the indicator goes to "Not for me" at the bottom of every list, dimmed. It stays usable. */
  dis(){ const a = this.read(this.DK, []); return Array.isArray(a) ? a.filter(x => typeof x === 'string') : []; },
  isDis(id){ return this.dis().includes(id); },
  toggleDis(id){ const a = this.dis(), i = a.indexOf(id); if (i >= 0) a.splice(i, 1); else { a.push(id); this.drop(this.FK, id); }   /* a dislike takes back a like */
    try { localStorage.setItem(this.DK, JSON.stringify(a)); } catch(e){} this.changed(); return i < 0; },
  drop(k, id){ const a = this.read(k, []); if (Array.isArray(a) && a.includes(id)) try { localStorage.setItem(k, JSON.stringify(a.filter(x => x !== id))); } catch(e){} },
  /* liked first, then the rest, then the disliked: each in your sort order */
  split(defs){ const f = new Set(this.favs()), x = new Set(this.dis()); return { fav: this.order(defs.filter(d => f.has(d.id))), rest: this.order(defs.filter(d => !f.has(d.id) && !x.has(d.id))), dis: this.order(defs.filter(d => x.has(d.id))) }; },
  use(){ const o = this.read(this.UK, {}); return o && typeof o === 'object' ? o : {}; },
  uses(id){ const u = this.use()[id]; return u && u.n || 0; },
  sort(){ const s = localStorage.getItem(this.SK); return this.SORTS.some(x => x[0] === s) ? s : 'list'; },
  setSort(s){ try { localStorage.setItem(this.SK, s); } catch(e){} this.changed(); },
  /* the indicators in the order you chose */
  order(defs){ const s = this.sort(), U = this.use(), at = new Map((typeof INDS !== 'undefined' ? INDS : []).map((d, i) => [d.id, i])), a = defs.slice();
    const n = d => (U[d.id] && U[d.id].n) || 0, t = d => (U[d.id] && U[d.id].t) || 0, i = d => at.has(d.id) ? at.get(d.id) : 1e9;
    if (s === 'most') a.sort((x, y) => n(y) - n(x) || t(y) - t(x) || i(x) - i(y));
    else if (s === 'recent') a.sort((x, y) => t(y) - t(x) || n(y) - n(x) || i(x) - i(y));
    else if (s === 'az') a.sort((x, y) => String(x.label).localeCompare(String(y.label)));
    return a; },
  /* what this window had on, so a save can tell which indicator was just put on */
  onSet(S){ const o = new Set(); for (const k of Object.keys(S || {})) if (S[k] && S[k].on) o.add(k); return o; },
  seen(S){ const now = this.onSet(S), was = this._on || now; this._on = now; if (this.quiet) return;
    const added = [...now].filter(k => !was.has(k)); if (!added.length || added.length > 3) return;   /* several at once: a copy or a workspace, not you */
    const U = this.use(), t = Date.now(); for (const k of added){ U[k] = U[k] || { n: 0, t: 0 }; U[k].n++; U[k].t = t; }
    try { localStorage.setItem(this.UK, JSON.stringify(U)); } catch(e){} },
  hush(f){ this.quiet++; try { return f(); } finally { this.quiet--; } },
  changed(){ try { if (typeof Face !== 'undefined' && Face.indFill && document.getElementById('tmInd') && !document.getElementById('tmInd').hidden) Face.indFill(); } catch(e){}
    try { if (typeof Side !== 'undefined' && Side.visible && Side.visible()) Side.fill(); } catch(e){}
    try { this.decorate(); } catch(e){ console.warn('indicator favourites', e); } },

  init(){ if (this._init || typeof Chart === 'undefined') return; this._init = true;
    this._on = this.onSet(Chart.settings);
    /* a first start: what is on now counts as used once, so Most used is not empty */
    if (!localStorage.getItem(this.UK)){ const U = {}; for (const k of this._on) U[k] = { n: 1, t: 0 }; try { localStorage.setItem(this.UK, JSON.stringify(U)); } catch(e){} }
    if (typeof window.lsSet === 'function' && !window.lsSet._fav){ const ls = window.lsSet, w = (k, v) => { const r = ls(k, v); if (k === 'astra_ind') try { this.seen(v); } catch(e){} return r; };
      w._fav = true; w._bare = ls._bare; window.lsSet = w; }
    if (typeof App !== 'undefined' && App.openIndicators && !App.openIndicators._fav){ const o = App.openIndicators; const w = function(){ const r = o.apply(this, arguments); try { IndFav.decorate(); } catch(e){} return r; }; w._fav = true; App.openIndicators = w; }
    document.addEventListener('click', e => { const s = e.target.closest && e.target.closest('#indList .indStar'), b = e.target.closest && e.target.closest('#indList [data-indsort]'), x = e.target.closest && e.target.closest('#indList .indThumb');
      if (s){ e.preventDefault(); e.stopPropagation(); this.toggleFav(s.dataset.star); }
      else if (x){ e.preventDefault(); e.stopPropagation(); this.toggleDis(x.dataset.dis); }
      else if (b){ e.preventDefault(); e.stopPropagation(); this.setSort(b.dataset.indsort); }
      else if (e.target.closest && e.target.closest('[data-ind-folder]')) setTimeout(() => this.heads(), 0); }, true);
    document.addEventListener('input', e => { if (e.target && e.target.id === 'indSearch') setTimeout(() => this.heads(), 0); });
  },
  /* the Classic list (and the side panel's IND tab): a star on each row, Favourites first, the rest in your order */
  decorate(){ const host = document.getElementById('indList'); if (!host || typeof INDS === 'undefined') return;
    const rows = [...host.children].filter(r => r.classList.contains('indRow')); if (!rows.length) return;
    const byId = new Map(); for (const r of rows){ const c = r.querySelector('[data-id]'); if (c && !byId.has(c.dataset.id)) byId.set(c.dataset.id, r); }
    const favs = new Set(this.favs()), dis = new Set(this.dis()), sort = this.sort(), shown = sort === 'most' || sort === 'recent', G = window.IndGuide;
    for (const [id, r] of byId){ const main = r.querySelector('label.main') || r; let b = r.querySelector('.indStar');
      if (!b){ b = document.createElement('button'); b.type = 'button'; b.className = 'indStar'; b.dataset.star = id; const p = main.querySelector('.indProps'); main.insertBefore(b, p || null); }
      const f = favs.has(id), n = this.uses(id); b.classList.toggle('on', f); b.textContent = f ? '★' : '☆'; b.setAttribute('aria-pressed', f ? 'true' : 'false');
      b.title = (f ? 'In your Favourites: press to take it out' : 'Add to your Favourites, at the top of both indicator lists') + (n ? ' · used ' + n + ' time' + (n > 1 ? 's' : '') : '');
      let t = r.querySelector('.indThumb'); if (!t){ t = document.createElement('button'); t.type = 'button'; t.className = 'indThumb'; t.dataset.dis = id; t.textContent = '👎'; b.after(t); }
      const x = dis.has(id); t.classList.toggle('on', x); t.setAttribute('aria-pressed', x ? 'true' : 'false'); t.title = x ? 'Disliked: press to undo' : 'Dislike: move it to “Not for me” at the bottom of the lists'; r.classList.toggle('indDisliked', x);
      if (G){ const old = r.querySelector('.indInfo'), tmp = document.createElement('span'); tmp.innerHTML = G.btn(id, 'indInfo'); if (old) old.replaceWith(tmp.firstChild); else t.after(tmp.firstChild); }
      let u = r.querySelector('.indUses'); if (shown && n){ if (!u){ u = document.createElement('small'); u.className = 'indUses'; main.insertBefore(u, b); } u.textContent = n + '×'; u.title = 'Put on a chart ' + n + ' time' + (n > 1 ? 's' : ''); } else if (u) u.remove(); }
    host.querySelectorAll(':scope > .indFavHead, :scope > .indSortBar').forEach(x => x.remove());
    const defs = INDS.filter(d => byId.has(d.id)), { fav, rest, dis: bad } = this.split(defs);
    const el = (cls, html) => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; return d; };
    const bar = el('indSortBar', '<span>Sort</span>' + this.SORTS.map(([k, l]) => '<button type="button" data-indsort="' + k + '" aria-pressed="' + (k === sort) + '"' + (k === sort ? ' class="on"' : '') + '>' + l + '</button>').join(''));
    const h1 = el('indFavHead', '<b>★ Favourites</b><span>' + (fav.length ? fav.length : 'Press ☆ on an indicator to keep it here') + '</span>'), h2 = el('indFavHead', '<b>All indicators</b><span>' + (this.SORTS.find(x => x[0] === sort) || [0, ''])[1] + '</span>');
    const h3 = el('indFavHead', '<b>👎 Not for me</b><span>' + bad.length + ' · press 👎 again to bring one back</span>');
    h1.dataset.sec = 'fav'; h2.dataset.sec = 'all'; h3.dataset.sec = 'dis';
    const other = rows.filter(r => ![...byId.values()].includes(r));
    host.append(bar, h1, ...fav.map(d => byId.get(d.id)), h2, ...rest.map(d => byId.get(d.id)), h3, ...bad.map(d => byId.get(d.id)), ...other);
    this.heads(); },
  /* a section with nothing showing (a search, a category) hides its heading */
  heads(){ const host = document.getElementById('indList'); if (!host) return; const kids = [...host.children], q = (document.getElementById('indSearch') || {}).value;
    for (let i = 0; i < kids.length; i++){ const h = kids[i]; if (!h.classList.contains('indFavHead')) continue; let any = false;
      for (let j = i + 1; j < kids.length && !kids[j].classList.contains('indFavHead'); j++) if (kids[j].classList.contains('indRow') && !kids[j].hidden){ any = true; break; }
      h.hidden = !any && !(h.dataset.sec === 'fav' && !q && !this.favs().length); } },
};
document.addEventListener('DOMContentLoaded', () => setTimeout(() => IndFav.init(), 20));
