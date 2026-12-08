/* ASTRA · new look — the Stack: everything on the screen as a layer, as in a picture editor.

   An addition. The Layers tab stays what it is (the switches for scenes, the Studio look and the overlays);
   the Stack is the pile itself, one row for each thing you see, and every row has its own strength.

     THE SCREEN       every part of the page: the navigation on the left, the top bar and each of its buttons,
                      the ticker strip, the chart's tools, the chart area, the bottom panel, the sessions
                      clock, the side tabs one by one, the news, the status bar and its readings. Each has an
                      eye (it keeps its place while hidden) and a strength from 15% to 100%. The side panel
                      this list lives in can be faded, not hidden.
     ON THE CHART     on top: the price readout and the indicator names. Then the planes laid over the
                      candles (the Fantasy land, glowing points, marks, pen strokes, drawings and overlays,
                      the stop and target being set), each with an eye, a strength, ▲ ▼ to put it over or
                      under another plane, a blend (normal, screen, lighten, multiply, overlay, difference)
                      and a glow. Inside them every overlay that is on and every drawing, pen stroke and mark,
                      each with an eye and a strength; drawings and overlays with ▲ ▼; drawings, strokes and
                      marks with ✕, drawings with a copy. Under the planes: the chart itself — overlays
                      drawn as labels, compared instruments, every indicator in every window (its strength,
                      its settings, ✕), the candles, and each window under the chart as a whole.
     SETUPS           the whole Stack as it is now can be kept under a name and brought back with one press,
                      like layer comps. Focus dims everything but the chart; Show everything undoes every
                      eye and strength at once.
     IN THE REPLAY    a card, LAYERS ON THIS CHART: the Replay's layers in the order they are painted, each
                      with its eye, strength and ▲ ▼, and every measurement, line and pen stroke with its
                      eye, strength, ✎ and ✕.

   It catches things by looking, not from a list: the overlays come from the painters of the drawing canvas
   (Draw.PAINT) and from the overlay buttons, indicators from the chart's own series and settings, the
   screen from the page itself, and any other canvas laid over the chart is listed as a plane of its own.
   An eye on an overlay or an indicator presses that thing's own switch, so Layers and the legend agree.

   It shows, hides, fades, orders and removes what is drawn. It places, closes and changes no order. */
'use strict';
const Stack = window.Stack = {
  KEY: 'astra_stack', S: null, seen: {}, _sig: '', _rsig: '', q: '',
  $: id => document.getElementById(id),
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  on(){ return document.documentElement.dataset.face === 'tm'; },
  px(p){ const a = Math.abs(p), d = a >= 1000 ? 2 : a >= 10 ? 3 : 5; return Number(p).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); },
  load(){ if (!this.S){ let o = {}; try { o = JSON.parse(localStorage.getItem(this.KEY) || '{}') || {}; } catch(e){} const ob = x => x && typeof x === 'object' && !Array.isArray(x) ? x : {};
      this.S = { planes: Array.isArray(o.planes) ? o.planes : [], paint: Array.isArray(o.paint) ? o.paint : [], alpha: ob(o.alpha), hid: ob(o.hid), fold: ob(o.fold), ra: ob(o.ra), blend: ob(o.blend), glow: ob(o.glow), open: ob(o.open), comps: ob(o.comps), focus: o.focus && typeof o.focus === 'object' ? o.focus : undefined, solo: typeof o.solo === 'string' ? o.solo : undefined }; } return this.S; },
  save(){ try { localStorage.setItem(this.KEY, JSON.stringify(this.S)); } catch(e){} },
  merge(saved, def){ const o = saved.filter((k, i) => def.includes(k) && saved.indexOf(k) === i); for (const k of def) if (!o.includes(k)){ const before = def.slice(0, def.indexOf(k)).reverse().find(x => o.includes(x)); o.splice(before ? o.indexOf(before) + 1 : 0, 0, k); } return o; },
  step(list, k, d, shown){ const i = list.indexOf(k); if (i < 0) return false; let j = i + d; while (j >= 0 && j < list.length && shown && !shown.includes(list[j])) j += d; if (j < 0 || j >= list.length) return false; list.splice(i, 1); list.splice(j, 0, k); return true; },
  EYE: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  EYE0: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 5.2A9.7 9.7 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.4 6.5C3.6 8.4 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 4-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>',
  ICON: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="5" rx="1.5"/><rect x="4" y="9.5" width="16" height="5" rx="1.5"/><rect x="4" y="16" width="16" height="5" rx="1.5"/></svg>',
  BLENDS: [['normal', 'Normal'], ['screen', 'Screen'], ['lighten', 'Lighten'], ['multiply', 'Multiply'], ['overlay', 'Overlay'], ['difference', 'Difference'], ['color-dodge', 'Dodge']],
  ra(id){ const v = this.load().ra[id]; return v == null ? 1 : v; },

  /* =============================== the screen =============================== */
  /* the parts of the page: key, where, name, the children each has, and whether it can be hidden */
  SCREEN: [['dock', '#tmDock', 'Navigation on the left', '#tmDock > button'], ['top', '#topbar', 'Top bar', '#topbar > *'], ['ticker', '#tickerStrip', 'Ticker strip'], ['tools', '#lefttools', 'Chart tools', '#lefttools > :not(#tmMarkBar), #tmMarkBar > button'],
    ['chart', '#chartGrid', 'Chart area'], ['bottom', '#bottomPanel', 'Bottom panel', '#botTabs > *'], ['clock', '#tsClock', 'Sessions clock'], ['tabs', '#sideTabs', 'Side tabs', '#sideTabs > button[data-tab]'], ['panel', '#sidebar .sideBody', 'Side panel (this list is in it)', '', 'keep'],
    ['news', '#tsNews', 'News'], ['status', '#statusbar', 'Status bar', '#statusbar > *'], ['float', '#chartLabelBar', 'Layers panel'], ['tmebar', '#tmeBar', 'Time machine and Signals buttons', '#tmeBar > button'], ['tmepick', '#tmeSigPick', 'Signals chooser (▾ beside Signals)', '#tmeSigPick .ch > button'], ['tmetip', '#tmeSigTip', 'Signal card (on a signal mark)'], ['tme', '#tmeCh', 'Time machine track'], ['tmerp', '#tmeRp', 'Time machine track in the Replay'], ['tmc', '#tmcRoom', 'A candle’s own chart'], ['pos', '#posPanel', 'Open trades on the chart'], ['back', '#navBack', 'Back button'], ['toasts', '#toasts', 'Messages']],
  /* each part of the screen in a colour of its own; its pieces wear the same colour */
  SCOL: { dock: '#4FD8F7', top: '#A78BFA', ticker: '#FFD778', tools: '#3DDC97', chart: '#5EEAD4', bottom: '#FF6BD6', clock: '#FFB648', tabs: '#7B8FFF', panel: '#4FD8F7', news: '#FF6B7A', status: '#3DDC97', float: '#A78BFA', tmebar: '#4FD8F7', tmepick: '#3DDC97', tmetip: '#3DDC97', tme: '#4FD8F7', tmerp: '#4FD8F7', tmc: '#5EEAD4', pos: '#FFB648', back: '#E6EEFF', toasts: '#FFD778' },
  UCOL: ['#FFD778', '#FF6BD6', '#A78BFA', '#5EEAD4', '#FFB648', '#7B8FFF'],
  q1(sel){ try { return document.querySelector(sel); } catch(e){ return null; } },
  vis(el){ if (!el || !el.isConnected) return false; const s = getComputedStyle(el); if (s.display === 'none') return false; const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && r.right > 0 && r.left < innerWidth && r.bottom > 0 && r.top < innerHeight; },   /* on the screen, not parked off it */
  /* plain names for the parts whose text is a reading (the account's name and number, a price): only the name of the part */
  NAMES: { acctPill: 'Account', symBtn: 'Instrument and price', tfPills: 'Timeframes', tpTop: 'Buy and sell', tmCandleBtn: 'Candles', indBtn: 'Indicators', tmLayersBtn: 'Layers', tmToolsBtn: 'Tools', tmViewBtn: 'View', brand: 'Logo', chartType: 'Chart type', stClock: 'Clock', tmMore: 'More', tmClassic: 'Classic', navBack: 'Back' },
  nameOf(el){ if (el.id && this.NAMES[el.id]) return this.NAMES[el.id]; return this.nameOf0(el).replace(/#?\d{6,}/g, '').replace(/\s+·\s*$/, '').trim() || 'Part'; },
  nameOf0(el){ const t = el.getAttribute('aria-label') || el.dataset.stn || (el.dataset.tab && typeof SideLook !== 'undefined' && SideLook.NAME && SideLook.NAME[el.dataset.tab]) || (el.querySelector('span') && el.querySelector('span').textContent) || el.textContent || el.title || el.id || el.tagName.toLowerCase();
    return String(t).replace(/\s+/g, ' ').trim().slice(0, 34) || 'Part'; },
  kidKey(el, i){ return el.id || (el.dataset.tab ? 'tab-' + el.dataset.tab : '') || (el.dataset.room ? 'room-' + el.dataset.room : '') || (this.nameOf(el).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) + '-' + i); },
  /* every part found now, with its children: { k, el, name, kids: [{ k, el, name }] } */
  parts(){ const out = []; for (const [k, sel, name, kids, keep] of this.SCREEN){ const el = this.q1(sel); if (!el || (!this.vis(el) && !this.load().hid['s:' + k])) continue; const K = [];
      if (kids){ let i = 0; for (const c of document.querySelectorAll(kids)){ if (!this.vis(c) && !this.load().hid['s:' + k + ':' + this.kidKey(c, i)]){ i++; continue; } if (c.id === 'tsClock') { i++; continue; } K.push({ k: k + ':' + this.kidKey(c, i), el: c, name: this.nameOf(c) }); i++; } }
      out.push({ k, el, name, kids: K, keep: !!keep }); } this._parts = out; return out; },
  rowsScreen(){ const S = this.load(), rows = []; for (const p of this.parts()){ const id = 's:' + p.k, open = !!S.open[id];
      rows.push({ id, name: p.name, sub: p.kids.length ? p.kids.length + ' parts' + (open ? '' : ' · press ▸ to see them') : '', col: this.SCOL[p.k] || '#4FD8F7', on: !S.hid[id], eye: !p.keep, alpha: this.ra(id), amin: p.keep ? 0.4 : 0.15, caret: p.kids.length ? (open ? '▾' : '▸') : '' });
      if (open) for (const c of p.kids){ const cid = 's:' + c.k; rows.push({ id: cid, kid: true, name: c.name, col: this.SCOL[p.k] || '#4FD8F7', on: !S.hid[cid], eye: true, alpha: this.ra(cid) }); } } return rows; },

  /* =============================== the live chart =============================== */
  PLANES: { fan: ['#fanCv', 'Fantasy land', 'the stone candles and the road'], beacons: ['#mainWrap > .bcnLayer', 'Glowing points', 'entries, targets and stops of open positions'], marks: ['#tmMarkCv', 'Marks', 'your up and down marks'], pen: ['#tmPenCv', 'Pen strokes', 'drawn with the pen'], draw: ['#drawLayer', 'Drawings and overlays', 'your drawings, positions and the overlays'], levels: ['#lvLayer', 'Stop and target being set', 'the dashed preview lines'], tmesig: ['#tmeSigs', 'Signals on the chart', 'the signal marks above and below the candles · ▾ beside Signals chooses which'] },
  PAINTERS: { vp: ['', 'Volume profile'], autosr: ['autoSrBtn', 'Support and resistance'], autostruct: ['autoStructBtn', 'Structure lines'], patterns: ['patBtn', 'Chart patterns'], studio: ['studioBtn', 'Studio look'], forecast: ['fcBtn', 'Forecast'], proven: ['pcBtn', 'Proven candles'], stregime: ['stRegBtn', 'SuperTrend regime'], jmregime: ['jmRegBtn', 'Regime'], jmsignals: ['jmSigBtn', 'Signals'], jmcheck: ['jmChkBtn', 'Check'], pos: ['posLinesBtn', 'Open positions'] },
  UI: { legend: 'Price readout', indLegend: 'Indicator names', tmExpand: 'Expand button' },
  KNOWN: ['mainChart', 'drawLayer', 'drawBar', 'legend', 'indLegend', 'cmpChips', 'chartLoading', 'replayBar', 'posPanel', 'tmExpand', 'tmMarkCv', 'tmPenCv', 'lvLayer', 'ghLayer', 'fanCv', 'fan3Box', 'tmeSigs', 'tmeBar', 'tmeCh', 'tmeSigPick', 'tmeSigTip'],
  clean(t){ return String(t || '').replace(/^[^A-Za-z0-9]+/, '').replace(/\s*·\s*drag to move this button\s*$/i, '').trim(); },
  extra(){ const w = this.$('mainWrap'); if (!w) return []; const out = []; for (const el of w.children){ if (this.KNOWN.includes(el.id) || el.classList.contains('bcnLayer') || el.classList.contains('paneCtl')) continue; if (el.tagName !== 'CANVAS' && !/layer/i.test(el.id + ' ' + el.className)) continue; const k = el.id || String(el.className).split(/\s+/)[0]; if (!k || getComputedStyle(el).position !== 'absolute') continue; out.push({ k: 'dom:' + k, el }); } return out; },
  planeEl(k){ if (k === 'ghost') return this.$('ghLayer'); if (k.startsWith('dom:')){ const x = (this._extra || []).find(q => q.k === k); return x ? x.el : null; } const P = this.PLANES[k]; return P ? document.querySelector(P[0]) : null; },
  planeOrder(){ this._extra = this.extra(); const def = ['fan', 'beacons', 'marks', 'pen', 'draw', 'tmesig', 'levels'].concat(this._extra.map(x => x.k)); return this.merge(this.load().planes, def); },
  paintOrder(){ if (typeof Draw === 'undefined' || !Draw.PAINT) return []; const def = Draw.PAINT_DEFAULT.concat(Object.keys(Draw.PAINT).filter(k => !Draw.PAINT_DEFAULT.includes(k))); return this.merge(this.load().paint, def); },

  /* ---------- colours at a strength, for the chart library's own lines ---------- */
  rgba(col, a){ if (typeof col !== 'string') return col; let r, g, b, al = 1, m; const s = col.trim();
    if ((m = s.match(/^#([0-9a-f]{3,8})$/i))){ let h = m[1]; if (h.length <= 4) h = h.split('').map(x => x + x).join(''); r = parseInt(h.slice(0, 2), 16); g = parseInt(h.slice(2, 4), 16); b = parseInt(h.slice(4, 6), 16); if (h.length === 8) al = parseInt(h.slice(6, 8), 16) / 255; }
    else if ((m = s.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?\s*\)$/i))){ r = +m[1]; g = +m[2]; b = +m[3]; if (m[4] != null) al = /%$/.test(m[4]) ? parseFloat(m[4]) / 100 : +m[4]; } else return col;
    return 'rgba(' + r + ',' + g + ',' + b + ',' + +(al * a).toFixed(3) + ')'; },
  COLS: ['color', 'lineColor', 'topColor', 'bottomColor', 'upColor', 'downColor', 'borderUpColor', 'borderDownColor', 'wickUpColor', 'wickDownColor', 'baseLineColor', 'topLineColor', 'bottomLineColor', 'topFillColor1', 'topFillColor2', 'bottomFillColor1', 'bottomFillColor2'],
  fadeSeries(s, a){ if (!s || !s.options) return; this._sr = this._sr || new WeakMap(); let rec = this._sr.get(s); let o; try { o = s.options(); } catch(e){ return; }
    if (a >= 1){ if (rec && rec.set){ const back = {}; for (const k of Object.keys(rec.set)) if (o[k] === rec.set[k]) back[k] = rec.orig[k]; if (Object.keys(back).length) try { s.applyOptions(back); } catch(e){} } if (rec) this._sr.delete(s); return; }
    if (!rec){ rec = { orig: {}, set: null, a: null }; this._sr.set(s, rec); } const want = {}; let ch = false;
    for (const k of this.COLS){ const cur = o[k]; if (typeof cur !== 'string') continue; if (!(rec.set && rec.set[k] === cur)) rec.orig[k] = cur; const v = a <= 0 ? 'rgba(0,0,0,0)' : this.rgba(rec.orig[k], a); want[k] = v; if (v !== cur) ch = true; }
    rec.set = want; rec.a = a; if (ch) try { s.applyOptions(want); } catch(e){} },
  seriesAlpha(){ if (typeof Chart === 'undefined') return; const on = this.on();
    for (const key of Object.keys(Chart.series || {})){ const at = key.lastIndexOf('@'), id = key.slice(0, key.indexOf('|')), t = key.slice(at + 1), e = Chart.series[key]; if (e && e.s) this.fadeSeries(e.s, on ? this.ra('i:' + id + '@' + t) : 1); }
    for (const sym of Object.keys(Chart.cmpSeries || {})){ const e = Chart.cmpSeries[sym]; this.fadeSeries(e && e.s ? e.s : e, on ? this.ra('c:' + sym) : 1); }
    if (Chart.priceSeries && !(typeof ChartFan !== 'undefined' && ChartFan._hid)) this.fadeSeries(Chart.priceSeries, on ? (this.load().hid['x:candles'] ? 0 : this.ra('x:candles')) : 1); },   /* hidden candles are see-through, not removed, so the price scale still fits them */

  /* put everything on the page as the Stack says. It runs by itself, so a reload keeps it. */
  apply(){ if (typeof Draw === 'undefined' || !Draw.PAINT) return; const S = this.load(), on = this.on();
    const po = this.paintOrder(), hidP = po.filter(k => S.hid['p:' + k] && !(this.PAINTERS[k] && this.PAINTERS[k][0]) && k !== 'vp' && k !== 'items'), want = on && (S.paint.length || hidP.length) ? po.filter(k => !hidP.includes(k)) : null, was = Draw._order || null;
    const al = {}; if (on) for (const k of po){ const a = this.ra('p:' + k); if (a < 1) al[k] = a; } const alS = JSON.stringify(al), redraw = JSON.stringify(want) !== JSON.stringify(was) || alS !== this._alS;
    Draw._order = want; Draw._alpha = al; this._alS = alS; if (redraw) try { Draw.redraw(); } catch(e){}
    const order = this.planeOrder(); this._z = this._z || {}; this._st = this._st || new Map();
    order.forEach((k, i) => { const el = this.planeEl(k); if (!el) return; if (on && S.planes.length){ el.style.zIndex = String(i + 1); this._z[k] = 1; } else if (this._z[k]){ el.style.zIndex = ''; delete this._z[k]; } });
    const style = (el, key, op, hide, blend, glow) => { if (!el) return; const rec = this._st.get(el) || {}; const set = (p, v) => { if (v == null || v === ''){ if (rec[p]){ el.style[p] = ''; delete rec[p]; } } else if (el.style[p] !== v){ el.style[p] = v; rec[p] = 1; } else rec[p] = 1; };
      set('opacity', on && op != null && op < 1 ? String(op) : null); set('mixBlendMode', on && blend && blend !== 'normal' ? blend : null); set('filter', on && glow ? 'drop-shadow(0 0 6px rgba(255,236,170,.45)) brightness(1.18) saturate(1.25)' : null); el.classList.toggle('skHid', on && !!hide); this._st.set(el, rec); };
    for (const k of order.concat(['ghost'])) style(this.planeEl(k), k, S.alpha[k], S.hid['pl:' + k], S.blend[k], S.glow[k]);
    for (const id of Object.keys(this.UI)) style(this.$(id), id, this.ra('u:' + id), S.hid['u:' + id]);
    style(this.$('ghLayer'), 'g', this.ra('g:ghost'), false); style(this.$('fan3Box'), 'f3', this.ra('g:fan3'), false);
    for (const pane of document.querySelectorAll('#chartArea .pane')){ const t = pane.id.replace(/^pane-/, ''); style(pane, t, this.ra('w:' + t), S.hid['w:' + t]); }
    for (const p of this.parts()){ style(p.el, p.k, Math.max(p.keep ? 0.4 : 0.15, this.ra('s:' + p.k)), !p.keep && S.hid['s:' + p.k]); for (const c of p.kids) style(c.el, c.k, this.ra('s:' + c.k), S.hid['s:' + c.k]); }
    this.seriesAlpha(); },

  drawSub(it){ const pt = it.p1 || it.p || it.entry || (it.pts && it.pts[0]) || null, b = []; if (it.text) b.push(String(it.text).slice(0, 26)); if (pt && pt.price != null) b.push(this.px(pt.price)); if (it.p2 && it.p2.price != null && it.type !== 'hline') b.push('to ' + this.px(it.p2.price)); if (it.hidden) b.push('hidden'); return b.join(' · '); },
  rowsDraw(){ const S = this.load(), po = this.paintOrder(), rows = [], shown = [];
    const state = k => { if (k === 'items') return { on: true, show: true }; if (k === 'vp'){ const c = Chart.settings && Chart.settings.vp; return { on: !!(c && c.on) && !Chart.hiddenIn(c, 'main'), show: !!(c && c.on) }; }
      const P = this.PAINTERS[k], b = P && P[0] ? this.$(P[0]) : null; if (b){ if (b.hidden) return { on: false, show: false }; let on = b.classList.contains('on'); if (k === 'studio'){ try { on = !!Studio.overlay.cfg().on; } catch(e){} } if (on) this.seen[k] = 1; return { on, show: on || !!this.seen[k], b }; } return { on: !S.hid['p:' + k], show: true }; };
    const st = {}; for (const k of po){ st[k] = state(k); if (st[k].show) shown.push(k); } this._shownP = shown;
    for (let i = po.length - 1; i >= 0; i--){ const k = po[i], s = st[k]; if (!s.show) continue; const si = shown.indexOf(k), up = si < shown.length - 1, dn = si > 0;
      if (k === 'items'){ const n = Draw.items.length; rows.push({ id: 'p:items', head: true, name: 'Your drawings', sub: n ? n + (n === 1 ? ' drawing' : ' drawings') : 'none on this chart', up, dn, col: '#4FD8F7', alpha: this.ra('p:items') });
        for (let j = n - 1; j >= 0; j--){ const it = Draw.items[j]; rows.push({ id: 'd:' + it.id, kid: true, name: Draw.LABELS[it.type] || (it.type === 'measure' ? 'Measurement' : it.type) || 'Drawing', sub: this.drawSub(it), col: it.color || '#4FD8F7', on: !it.hidden, eye: true, del: true, copy: true, pick: true, sel: Draw.sel === it.id, up: j < n - 1, dn: j > 0, alpha: it.alpha == null ? 1 : it.alpha }); } continue; }
      const P = this.PAINTERS[k] || ['', k]; let sub = ''; if (k === 'pos'){ try { const n = PosLines.shownRows().length; sub = n + (n === 1 ? ' position' : ' positions') + ' on this chart'; } catch(e){} }
      rows.push(k === 'vp' ? { id: 'p:vp', name: P[1], sub: 'volume at each price', on: s.on, eye: true, eyeAttr: 'data-indeye="vp" data-indwin="main"', del: true, delAttr: 'data-indoff="vp" data-indwin="main"', cfg: true, up, dn, col: '#7B8FB8', alpha: this.ra('p:vp') }
        : { id: 'p:' + k, name: s.b ? (this.clean(s.b.textContent) || P[1]) : P[1], sub, on: s.on, eye: true, up, dn, col: k === 'pos' ? '#FFB648' : '#A78BFA', alpha: this.ra('p:' + k) }); }
    return rows; },
  rowsPen(){ if (typeof Draws === 'undefined' || typeof ChartPlus === 'undefined') return []; const I = Draws.is(ChartPlus.key()), n = I.length; return I.map((k, j) => ({ id: 'k:' + k.id, kid: true, name: ((typeof Ink !== 'undefined' && Ink.PENS.find(p => p[0] === k.pen)) || [0, 'Pen'])[1] + ' stroke', sub: k.pts.length + ' points' + (k.off ? ' · hidden' : ''), col: k.c, on: !k.off, eye: true, del: true, up: j < n - 1, dn: j > 0, alpha: k.alpha == null ? 1 : k.alpha })).reverse(); },
  rowsMarks(){ if (typeof Marks === 'undefined') return []; return Marks.all().filter(m => m.sym === STORE.symbol).map(m => ({ id: 'm:' + m.id, kid: true, name: (m.dir > 0 ? 'Up' : 'Down') + ' mark', sub: m.price != null ? 'at ' + this.px(m.price) : '', col: m.dir > 0 ? '#3DDC97' : '#FF6B7A', del: true })).reverse(); },
  rowsInd(){ if (typeof Chart === 'undefined' || !Chart.settings) return {}; const by = {}, label = {}, put = (id, t) => { (by[t] = by[t] || []); if (!by[t].includes(id)) by[t].push(id); };
    try { for (const d of INDS) label[d.id] = d.label; } catch(e){} try { for (const d of JM_INDS) label[d.id] = label[d.id] || d.label || d.name; } catch(e){}
    for (const key of Object.keys(Chart.series || {})){ const at = key.lastIndexOf('@'), id = key.slice(0, key.indexOf('|')); if (at > 0 && id) put(id, key.slice(at + 1)); }
    for (const id of Object.keys(Chart.settings)){ const c = Chart.settings[id]; if (c && c.on && label[id]){ let T = ['main']; try { T = Chart.targetsOf(c); } catch(e){} for (const t of T) put(id, t); } }
    const out = {}; for (const t of Object.keys(by)) out[t] = by[t].filter(id => id !== 'vp').map(id => { const c = Chart.settings[id], k = Object.keys(Chart.series || {}).find(q => q.startsWith(id + '|') && q.endsWith('@' + t)), look = k && Chart.series[k].look ? String(Chart.series[k].look).split('|')[0] : '#5C6F92', on = c ? !Chart.hiddenIn(c, t) : true; let sub = ''; try { const d = INDS.find(x => x.id === id); if (d && c) sub = Chart.paramText(d, c) || ''; } catch(e){}
      return c ? { id: 'i:' + id + '@' + t, name: label[id] || id, sub: sub + (on ? '' : (sub ? ' · ' : '') + 'hidden'), col: look, on, eye: true, eyeAttr: 'data-indeye="' + this.esc(id) + '" data-indwin="' + this.esc(t) + '"', del: true, delAttr: 'data-indoff="' + this.esc(id) + '" data-indwin="' + this.esc(t) + '"', cfg: true, alpha: this.ra('i:' + id + '@' + t) } : { id: 'i:' + id + '@' + t, name: label[id] || id, col: look, alpha: this.ra('i:' + id + '@' + t) }; });
    return out; },
  rowsOther(){ const out = [], used = Object.values(this.PAINTERS).map(p => p[0]); let ids = ['jmMarkBtn', 'lensBtn']; try { if (typeof SidePeek !== 'undefined') ids = Object.keys(SidePeek.OVER).filter(id => !used.includes(id)); } catch(e){}
    for (const id of ids){ const b = this.$(id); if (!b || b.hidden) continue; const on = b.classList.contains('on'); if (on) this.seen[id] = 1; if (on || this.seen[id]) out.push({ id: 'o:' + id, name: this.clean(b.textContent) || id, sub: on ? 'drawn by the chart itself' : 'switched off', on, eye: true, col: '#A78BFA' }); }
    const sel = this.$('chartLabelMode'); if (sel){ const v = sel.value; for (const [k, nm] of [['patterns', 'Candlestick pattern labels'], ['confluence', 'Confluence labels']]){ const on = v === k || v === 'both'; if (on) this.seen['lab:' + k] = 1; if (on || this.seen['lab:' + k]) out.push({ id: 'o:lab:' + k, name: nm, sub: on ? 'drawn by the chart itself' : 'switched off', on, eye: true, col: '#FFB648' }); } }
    return out; },
  chartGroups(){ const S = this.load(), G = [], gh = this.$('ghLayer');
    G.push({ id: 'screen', title: 'The screen', note: 'every part of the page · ▸ opens its parts', rows: this.rowsScreen() });
    const top = []; if (gh && gh.children.length && !gh.hidden) top.push({ id: 'g:ghost', name: 'Ended trade', sub: 'its entry, exit, stop and target', col: '#FFB648', del: true, alpha: this.ra('g:ghost') });
    const f3 = this.$('fan3Box'); if (f3 && !f3.hidden) top.push({ id: 'g:fan3', name: '3D view', sub: 'the last candles as a scene', col: '#FFD778', del: true, alpha: this.ra('g:fan3') });
    Object.keys(this.UI).forEach((id, j) => { if (this.$(id)) top.push({ id: 'u:' + id, name: this.UI[id], sub: 'in the corner of the chart', on: !S.hid['u:' + id], eye: true, col: this.UCOL[j % this.UCOL.length], alpha: this.ra('u:' + id) }); });
    G.push({ id: 'top', title: 'On top of the chart', note: 'always over everything', rows: top });
    const order = this.planeOrder(), have = order.filter(k => this.planeEl(k)); this._shownPl = have;
    for (let i = order.length - 1; i >= 0; i--){ const k = order[i], el = this.planeEl(k); if (!el) continue; const P = this.PLANES[k] || ['', 'Other layer', k.slice(4)], hi = have.indexOf(k);
      const rows = k === 'draw' ? this.rowsDraw() : k === 'pen' ? this.rowsPen() : k === 'marks' ? this.rowsMarks() : [], empty = (k === 'levels' || k === 'beacons' || k === 'tmesig') && !el.children.length || (k === 'fan' && el.hidden);
      G.push({ id: 'pl:' + k, plane: k, title: P[1], note: empty ? (k === 'fan' ? 'off · the Fantasy button in the chart tools' : k === 'tmesig' ? 'off, or no chosen signal in view · Signals and ▾ on the chart' : 'nothing on it now') : P[2], rows, on: !S.hid['pl:' + k], up: hi < have.length - 1, dn: hi > 0, alpha: S.alpha[k], blend: S.blend[k] || 'normal', glow: !!S.glow[k], empty }); }
    const ind = this.rowsInd(), cmp = Object.keys((typeof Chart !== 'undefined' && Chart.cmpSeries) || {}).map(s => ({ id: 'c:' + s, name: s, sub: 'compared with this chart', col: (Chart.cmpColors && Chart.cmpColors[s]) || '#A78BFA', del: true, alpha: this.ra('c:' + s) }));
    const al = (typeof Chart !== 'undefined' && Chart.alertLines && Chart.alertLines.length) || 0, base = this.rowsOther().concat(cmp, ind.main || []);
    if (al) base.push({ id: 'a:alerts', name: 'Alert lines', sub: al + (al === 1 ? ' line' : ' lines') + ' · managed in Alerts', col: '#FFB648' });
    const fan = typeof ChartFan !== 'undefined' && ChartFan._hid; base.push({ id: 'x:candles', name: 'Candles', sub: (typeof STORE !== 'undefined' ? STORE.symbol + ' · ' + STORE.tf : '') + (fan ? ' · drawn as stone by the Fantasy look' : ''), on: !S.hid['x:candles'], eye: true, col: '#3DDC97', alpha: this.ra('x:candles') });
    G.push({ id: 'chart', title: 'The chart', note: 'under every plane · the chart paints these in the order they were added', rows: base });
    for (const t of Object.keys(ind).filter(t => t !== 'main').sort()){ const pane = this.$('pane-' + t); G.push({ id: 'win:' + t, title: 'Window ' + (t.replace(/^p/, '') || t), note: 'under the chart', rows: (pane ? [{ id: 'w:' + t, head: true, name: 'The whole window', sub: 'its frame and everything in it', on: !S.hid['w:' + t], eye: true, col: '#4FD8F7', alpha: this.ra('w:' + t) }] : []).concat(ind[t]) }); }
    return G; },

  /* =============================== the Replay =============================== */
  RCOL: { trade: '#4FD8F7', zones: '#FF6B7A', channel: '#4FD8F7', events: '#E6EEFF', ma: '#FFB648', bb: '#A78BFA', st: '#3DDC97', vwap: '#E6EEFF', fvg: '#4FD8F7', ob: '#FFB648', bos: '#A78BFA', sweep: '#FF6BD6', div: '#FFB648', sig: '#3DDC97', vol: '#5C6F92', candles: '#3DDC97' },
  replayRows(){ if (typeof Replay === 'undefined' || !Replay.V) return []; const R = Replay, L = R.layers(), po = R.paintOrder(), g = R.dg(), key = R.dkey(), name = Object.fromEntries(R.LAYERS.map(x => [x[0], x])), out = [], A = R.alphas ? R.alphas() : {}, ap = k => A[k] == null ? 1 : A[k];
    for (let i = po.length - 1; i >= 0; i--){ const k = po[i], up = i < po.length - 1, dn = i > 0;
      if (k === 'draws'){ const M = Draws.ms(key), Ls = Draws.ls(key), I = Draws.is(key), n = M.length + Ls.length + I.length; out.push({ id: 'L:draws', head: true, name: 'Your drawings', sub: n ? n + (n === 1 ? ' drawing' : ' drawings') + ' · shared with Inspect' : 'none on this chart', up, dn, col: '#4FD8F7', alpha: ap('draws') }); if (!g) continue;
        const sel = Draws.sel && Draws.sel.key === key ? Draws.sel.id : null, kid = (o, j, len, nm, sub, col) => out.push({ id: 'D:' + o.id, kid: true, name: nm, sub: sub + (o.off ? ' · hidden' : ''), col, on: !o.off, eye: true, del: true, edit: true, sel: o.id === sel, up: j < len - 1, dn: j > 0, alpha: o.alpha == null ? 1 : o.alpha });
        for (let j = M.length - 1; j >= 0; j--){ const m = M[j], r = Draws.info(g, m); kid(m, j, M.length, 'Measurement ' + (r.side ? (r.side > 0 ? 'as a buy ' : 'as a sell ') : '') + Draws.sg(r.pct, 2) + '%', r.n + ' candles · ' + g.dur(r.sec), r.good ? '#3DDC97' : '#FF6B7A'); }
        for (let j = Ls.length - 1; j >= 0; j--){ const l = Ls[j]; kid(l, j, Ls.length, l.k === 'h' ? 'Price line ' + g.px(l.p) : 'Time line', l.k === 'h' ? 'across the chart' : g.date(l.t), l.c); }
        for (let j = I.length - 1; j >= 0; j--){ const s = I[j]; kid(s, j, I.length, ((typeof Ink !== 'undefined' && Ink.PENS.find(p => p[0] === s.pen)) || [0, 'Pen'])[1] + ' stroke', s.pts.length + ' points', s.c); }
        continue; }
      if (k === 'candles'){ out.push({ id: 'L:candles', name: 'Candles', sub: typeof Fantasy !== 'undefined' && Fantasy.on ? 'drawn as the Fantasy land' : 'open, high, low and close', on: L.candles !== false, eye: true, up, dn, col: this.RCOL.candles, alpha: ap('candles') }); continue; }
      const d = name[k]; if (!d) continue; out.push({ id: 'L:' + k, name: d[1], sub: d[2], on: !!L[k], eye: true, up, dn, col: this.RCOL[k] || '#7C8BA8', alpha: ap(k) }); }
    out.push({ id: 'O:osc', name: R.osc === 'wt' ? 'WaveTrend pane' : 'RSI pane', sub: 'the window under the price', on: R.osc !== 'none', eye: true, col: '#4FD8F7' });
    return out; },

  /* =============================== drawing the rows =============================== */
  rowHtml(r){ const E = this.esc.bind(this), off = r.on === false, eyeT = off ? 'Show it again' : 'Hide it (it keeps its place and stays in this list)', a = r.alpha, pct = a == null ? null : Math.round(a * 100);
    return '<div class="skRow' + (r.head ? ' skSub' : '') + (r.kid ? ' kid' : '') + (off ? ' off' : '') + (r.sel ? ' sel' : '') + '" data-id="' + E(r.id) + '" style="--c:' + E(r.col || '#4FD8F7') + '"><div class="skLine">' +
      (r.eye ? '<button type="button" class="skEye" ' + (r.eyeAttr || 'data-sk="eye"') + ' title="' + eyeT + '" aria-label="' + eyeT + ': ' + E(r.name) + '" aria-pressed="' + !off + '">' + (off ? this.EYE0 : this.EYE) + '</button>' : '<span class="skEye none"></span>') +
      (r.caret ? '<button type="button" class="skCaret" data-sk="open" aria-expanded="' + (r.caret === '▾') + '" title="' + (r.caret === '▾' ? 'Close its parts' : 'Show its parts') + '">' + r.caret + '</button>' : '') +
      '<i class="skDot" style="--c:' + E(r.col || '#5C6F92') + '"></i>' +
      '<' + (r.pick || r.edit ? 'button type="button" data-sk="pick" title="' + (r.edit ? 'Select it on the chart and open its card' : 'Select it on the chart') + '"' : 'span') + ' class="skName"><b>' + E(r.name) + '</b>' + (r.sub ? '<span>' + E(r.sub) + '</span>' : '') + '</' + (r.pick || r.edit ? 'button' : 'span') + '>' +
      '<span class="skAct">' + (r.edit ? '<button type="button" class="skBtn" data-sk="pick" title="Edit it" aria-label="Edit ' + E(r.name) + '">✎</button>' : '') + (r.copy ? '<button type="button" class="skBtn" data-sk="copy" title="A copy of it, a little to the right" aria-label="Copy ' + E(r.name) + '">⧉</button>' : '') + (r.cfg ? '<button type="button" class="skBtn" data-sk="cfg" title="Settings" aria-label="Settings of ' + E(r.name) + '">⚙</button>' : '') +
      (r.up != null ? '<button type="button" class="skBtn" data-sk="up"' + (r.up ? '' : ' disabled') + ' title="One step up: painted over the row above" aria-label="Move ' + E(r.name) + ' up">▲</button><button type="button" class="skBtn" data-sk="dn"' + (r.dn ? '' : ' disabled') + ' title="One step down: painted under the row below" aria-label="Move ' + E(r.name) + ' down">▼</button>' : '') +
      (r.del ? '<button type="button" class="skBtn del" ' + (r.delAttr || 'data-sk="del"') + ' title="Remove it" aria-label="Remove ' + E(r.name) + '">✕</button>' : '') + '</span></div>' +
      (pct != null ? '<label class="skOp' + (pct < 100 ? ' set' : '') + '"><input type="range" min="' + Math.round((r.amin || 0.15) * 100) + '" max="100" step="5" value="' + pct + '" data-sk="alpha" aria-label="How solid ' + E(r.name) + ' is"><b>' + pct + '%</b></label>' : '') + '</div>'; },
  groupHtml(G){ const E = this.esc.bind(this), S = this.load(), fold = !!S.fold[G.id], off = G.on === false, q = this.q.toLowerCase(), rows = q ? G.rows.filter(r => (r.name + ' ' + (r.sub || '')).toLowerCase().includes(q)) : G.rows, n = G.rows.filter(r => !r.head).length;
    if (q && !rows.length && !G.title.toLowerCase().includes(q)) return '';
    let h = '<section class="skGroup' + (G.plane ? ' plane' : '') + (off ? ' off' : '') + (fold && !q ? ' fold' : '') + '" data-id="' + E(G.id) + '"><header class="skHead">' +
      (G.plane ? '<button type="button" class="skEye" data-sk="eye" title="' + (off ? 'Show this whole plane again' : 'Hide this whole plane') + '" aria-label="' + (off ? 'Show' : 'Hide') + ' ' + E(G.title) + '" aria-pressed="' + !off + '">' + (off ? this.EYE0 : this.EYE) + '</button>' : '') +
      '<button type="button" class="skTitle" data-sk="fold" aria-expanded="' + !fold + '" title="' + (fold ? 'Open' : 'Fold') + '"><b>' + E(G.title) + '</b><span>' + (n ? n + (n === 1 ? ' layer' : ' layers') + ' · ' : '') + E(G.note || '') + '</span></button>' +
      (G.plane ? '<span class="skAct"><button type="button" class="skBtn" data-sk="solo" title="Solo: show only this plane (press again to bring the others back)" aria-label="Show only ' + E(G.title) + '">◎</button><button type="button" class="skBtn" data-sk="up"' + (G.up ? '' : ' disabled') + ' title="This whole plane one step up, over the plane above" aria-label="Move ' + E(G.title) + ' up">▲</button><button type="button" class="skBtn" data-sk="dn"' + (G.dn ? '' : ' disabled') + ' title="This whole plane one step down" aria-label="Move ' + E(G.title) + ' down">▼</button></span>' : '') + '</header>';
    if (G.plane && (!fold || q)) h += '<div class="skPlaneOpts"><label class="skOp' + (G.alpha != null && G.alpha < 1 ? ' set' : '') + '"><span>Strength</span><input type="range" min="15" max="100" step="5" value="' + Math.round((G.alpha == null ? 1 : G.alpha) * 100) + '" data-sk="palpha" aria-label="How solid ' + E(G.title) + ' is"><b>' + Math.round((G.alpha == null ? 1 : G.alpha) * 100) + '%</b></label>' +
      '<label class="skBlend"><span>Blend</span><select data-sk="blend" aria-label="How ' + E(G.title) + ' mixes with what is under it">' + this.BLENDS.map(([v, l]) => '<option value="' + v + '"' + (G.blend === v ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></label>' +
      '<button type="button" class="skGlow' + (G.glow ? ' on' : '') + '" data-sk="glow" aria-pressed="' + G.glow + '" title="A soft glow and a little more colour on this plane">✦ Glow</button></div>';
    if (!fold || q) h += '<div class="skRows">' + (rows.length ? rows.map(r => this.rowHtml(r)).join('') : '<p class="skNone">' + (G.empty ? 'Nothing on it now.' : 'Nothing here.') + '</p>') + '</div>';
    return h + '</section>'; },
  headHtml(){ const E = this.esc.bind(this), S = this.load(), C = Object.keys(S.comps);
    return '<div class="skIntro"><b>Stack</b><span>Everything on the screen, top row painted last. The eye hides a layer and keeps its place, the slider sets how solid it is, ▲ ▼ put it over or under its neighbours.</span></div>' +
      '<div class="skTools"><input type="search" class="skFind" data-skq="1" placeholder="Find a layer" value="' + E(this.q) + '" aria-label="Find a layer"><button type="button" class="skReset" data-sk="focus" title="Every part of the page but the chart fades to 35%; press again to bring them back">◐ Focus</button><button type="button" class="skReset" data-sk="all" title="Every eye open and every layer fully solid, everywhere in the Stack">Show everything</button><button type="button" class="skReset" data-sk="reset" title="Every plane and overlay back in its default order, fully solid, normal blend">Default order</button>' +
      '<button type="button" class="skReset" data-sk="foldall" title="Fold every group">Fold all</button><button type="button" class="skReset" data-sk="openall" title="Open every group">Open all</button></div>' +
      '<div class="skComps"><span>Setups</span>' + (C.length ? C.map(n => '<span class="skComp"><button type="button" data-sk="comp" data-comp="' + E(n) + '" title="Bring back this setup: every eye, strength, order, blend and glow as you kept them">' + E(n) + '</button><button type="button" class="del" data-sk="compdel" data-comp="' + E(n) + '" aria-label="Forget the setup ' + E(n) + '" title="Forget it">✕</button></span>').join('') : '<em>none kept yet</em>') +
      '<input type="text" class="skCompName" data-skc="1" maxlength="24" placeholder="Name this setup" aria-label="A name for the setup as it is now"><button type="button" class="skReset" data-sk="compsave" title="Keep the whole Stack as it is now under this name">Keep</button></div>'; },
  paint(force){ const host = this.$('skChart'), tab = this.$('tab-tsstack'); if (!host || !tab || !tab.classList.contains('active') || typeof Draw === 'undefined') return; let G; try { G = this.chartGroups(); } catch(e){ console.warn('stack', e); return; }
    const S = this.load(), sig = JSON.stringify(G) + JSON.stringify([S.fold, Object.keys(S.comps), this.q]); if (!force && sig === this._sig) return; const ae = document.activeElement; if (!force && host.contains(ae) && (ae.type === 'range' || ae.tagName === 'SELECT' || ae.type === 'text' || ae.type === 'search')) return;
    this._sig = sig; const y = host.scrollTop, keepQ = ae && ae.dataset && ae.dataset.skq, keepC = ae && ae.dataset && ae.dataset.skc ? ae.value : null;
    host.innerHTML = this.headHtml() + G.map(g => this.groupHtml(g)).join('') + '<p class="skFoot">An overlay that is switched off is not listed: switch it on in Layers and it appears here.</p>'; host.scrollTop = y;
    if (keepQ){ const q = host.querySelector('[data-skq]'); if (q){ q.focus(); const n = q.value.length; try { q.setSelectionRange(n, n); } catch(e){} } } if (keepC != null){ const c = host.querySelector('[data-skc]'); if (c){ c.value = keepC; c.focus(); } } },
  paintReplay(force){ const body = this.$('rpStackBody'); if (!body || typeof Replay === 'undefined' || !Replay.V) return; let rows; try { rows = this.replayRows(); } catch(e){ console.warn('stack', e); return; } const sig = JSON.stringify(rows); if (!force && sig === this._rsig && body.children.length) return; if (!force && body.contains(document.activeElement) && document.activeElement.type === 'range') return; this._rsig = sig;
    body.innerHTML = '<p class="skLead">Top row painted last. The eye hides a layer, the slider sets how solid it is, ▲ ▼ put it over or under its neighbours; a drawing has ✎ to edit and ✕ to remove.</p><div class="skRows">' + rows.map(r => this.rowHtml(r)).join('') + '</div><button type="button" class="skReset" data-sk="reset" title="Paint the layers in the order the Replay has by default, every one fully solid">Default order</button>'; },

  /* =============================== what a press does =============================== */
  after(){ this.apply(); this._sig = ''; this.paint(true); },
  snapshot(){ const S = this.load(); return JSON.parse(JSON.stringify({ planes: S.planes, paint: S.paint, alpha: S.alpha, hid: S.hid, ra: S.ra, blend: S.blend, glow: S.glow })); },
  setAlpha(id, v){ const S = this.load(), kind = id.slice(0, id.indexOf(':')), k = id.slice(id.indexOf(':') + 1); v = Math.max(0.05, Math.min(1, v));
    if (kind === 'd'){ const it = Draw.items.find(x => String(x.id) === k); if (it){ if (v >= 1) delete it.alpha; else it.alpha = v; Draw.save(); Draw.redraw(); } return; }
    if (kind === 'k'){ Draws.update(ChartPlus.key(), k, d => { if (v >= 1) delete d.alpha; else d.alpha = v; }); try { ChartPlus.paint(); } catch(e){} return; }
    if (v >= 1) delete S.ra[id]; else S.ra[id] = v; this.save(); this.apply(); },
  act(id, what, el){ const S = this.load(), k = id.slice(id.indexOf(':') + 1), kind = id.slice(0, id.indexOf(':'));
    if (what === 'reset'){ S.planes = []; S.paint = []; S.alpha = {}; S.blend = {}; S.glow = {}; for (const key of Object.keys(S.ra)) if (key.startsWith('p:')) delete S.ra[key]; this.save(); return this.after(); }
    if (what === 'all'){ for (const q of Object.keys(S.hid)) if (q !== 'x:candles') delete S.hid[q]; if (S.hid['x:candles']) S.hid['x:candles'] = false; S.alpha = {}; S.ra = {}; S.glow = {}; S.blend = {}; delete S.focus; delete S.solo;
      for (const it of Draw.items) if (it.alpha != null || it.hidden){ delete it.alpha; it.hidden = false; } Draw.save(); try { const key = ChartPlus.key(); for (const s of Draws.is(key)) if (s.alpha != null) Draws.update(key, s.id, d => { delete d.alpha; }); ChartPlus.paint(); } catch(e){} this.save(); Draw.redraw(); return this.after(); }
    if (what === 'focus'){ if (S.focus){ for (const [q, v] of Object.entries(S.focus)){ if (v == null) delete S.ra[q]; else S.ra[q] = v; } delete S.focus; } else { S.focus = {}; for (const p of this.parts()) if (p.k !== 'chart' && p.k !== 'panel' && p.k !== 'pos'){ S.focus['s:' + p.k] = S.ra['s:' + p.k]; S.ra['s:' + p.k] = 0.35; } } this.save(); return this.after(); }
    if (what === 'foldall' || what === 'openall'){ for (const g of ['screen', 'top', 'chart'].concat(Object.keys(this.PLANES).map(x => 'pl:' + x), (this._extra || []).map(x => 'pl:' + x.k), Object.keys(this.rowsInd()).map(t => 'win:' + t))) S.fold[g] = what === 'foldall'; this.save(); return this.after(); }
    if (what === 'compsave'){ const inp = this.$('skChart').querySelector('[data-skc]'), n = (inp && inp.value.trim()) || 'Setup ' + (Object.keys(S.comps).length + 1); S.comps[n.slice(0, 24)] = this.snapshot(); this.save(); return this.after(); }
    if (what === 'comp'){ const c = S.comps[el.dataset.comp]; if (c){ Object.assign(S, JSON.parse(JSON.stringify(c))); this.save(); } return this.after(); }
    if (what === 'compdel'){ delete S.comps[el.dataset.comp]; this.save(); return this.after(); }
    if (what === 'fold'){ S.fold[id] = !S.fold[id]; this.save(); return this.after(); }
    if (what === 'open'){ S.open[id] = !S.open[id]; this.save(); return this.after(); }
    if (kind === 'pl'){ if (what === 'eye'){ S.hid[id] = !S.hid[id]; delete S.solo; } else if (what === 'up' || what === 'dn'){ const o = this.planeOrder(); if (this.step(o, k, what === 'up' ? 1 : -1, this._shownPl)) S.planes = o; }
      else if (what === 'glow'){ S.glow[k] = !S.glow[k]; if (!S.glow[k]) delete S.glow[k]; }
      else if (what === 'solo'){ const all = (this._shownPl || []).map(x => 'pl:' + x); if (S.solo === id){ for (const q of all) delete S.hid[q]; delete S.solo; } else { for (const q of all) S.hid[q] = q !== id; S.solo = id; } }
      this.save(); return this.after(); }
    if (kind === 's' || kind === 'u' || kind === 'x' || kind === 'w'){ if (what === 'eye'){ const p = (this._parts || []).find(x => 's:' + x.k === id); if (p && p.keep) return; S.hid[id] = !S.hid[id]; if (!S.hid[id]) delete S.hid[id]; if (kind === 'x') S.hid[id] = !!S.hid[id]; this.save(); } return this.after(); }
    if (kind === 'g'){ if (what === 'del'){ if (k === 'ghost' && typeof Ghost !== 'undefined') Ghost.hide(); if (k === 'fan3' && typeof ChartFan !== 'undefined') ChartFan.show3(false); } return this.after(); }
    if (kind === 'p'){ if (what === 'up' || what === 'dn'){ const o = this.paintOrder(); if (this.step(o, k, what === 'up' ? 1 : -1, this._shownP)){ S.paint = o; this.save(); } }
      else if (what === 'eye'){ const P = this.PAINTERS[k], b = P && P[0] ? this.$(P[0]) : null; if (b) b.click(); else { S.hid[id] = !S.hid[id]; this.save(); } }
      else if (what === 'cfg' && k === 'vp'){ try { App.openIndProps('vp', 'main'); } catch(e){} } return setTimeout(() => this.after(), 60); }
    if (kind === 'd'){ const it = Draw.byId(k) || Draw.items.find(x => String(x.id) === k); if (!it) return this.after(); const i = Draw.items.indexOf(it);
      if (what === 'eye'){ it.hidden = !it.hidden; if (it.hidden && Draw.sel === it.id) Draw.deselect(); Draw.save(); Draw.redraw(); }
      else if (what === 'del') Draw.remove(it.id); else if (what === 'copy') Draw.duplicate(it.id);
      else if (what === 'pick'){ if (!it.hidden) Draw.sel === it.id ? Draw.deselect() : Draw.select(it.id); }
      else if (what === 'up' || what === 'dn'){ const j = i + (what === 'up' ? 1 : -1); if (j >= 0 && j < Draw.items.length){ Draw.items[i] = Draw.items[j]; Draw.items[j] = it; Draw.save(); Draw.redraw(); } } return this.after(); }
    if (kind === 'k'){ const key = ChartPlus.key(); if (what === 'eye') Draws.toggle(key, k); else if (what === 'del') Draws.remove(key, k); else if (what === 'up' || what === 'dn') Draws.shift(key, k, what === 'up' ? 1 : -1); try { ChartPlus.paint(); } catch(e){} return this.after(); }
    if (kind === 'm'){ if (what === 'del'){ Marks.save(Marks.all().filter(x => String(x.id) !== k)); try { Marks.draw(); } catch(e){} } return this.after(); }
    if (kind === 'i'){ if (what === 'cfg'){ const at = k.lastIndexOf('@'); try { App.openIndProps(k.slice(0, at), k.slice(at + 1)); } catch(e){} } return setTimeout(() => this.after(), 80); }
    if (kind === 'c'){ if (what === 'del'){ try { Chart.removeCompare(k); } catch(e){} } return setTimeout(() => this.after(), 80); }
    if (kind === 'o'){ if (what === 'eye'){ if (k.startsWith('lab:')){ const sel = this.$('chartLabelMode'), w = k.slice(4), o = w === 'patterns' ? 'confluence' : 'patterns'; if (sel){ const v = sel.value, has = v === w || v === 'both', oth = v === o || v === 'both'; sel.value = has ? (oth ? o : 'none') : (oth ? 'both' : w); sel.dispatchEvent(new Event('change', { bubbles: true })); } } else { const b = this.$(k); if (b) b.click(); } } return setTimeout(() => this.after(), 60); }
    this.after(); },
  actReplay(id, what){ const R = Replay; if (!R.V) return; const k = id.slice(2), key = R.dkey(), done = () => { try { R.paintDw(); R.draw(); } catch(e){} this.paintReplay(true); };
    if (what === 'reset'){ R.setPaintOrder(null); try { localStorage.removeItem(R.AKEY); } catch(e){} R._al = null; return done(); }
    if (id === 'O:osc'){ if (what === 'eye'){ if (R.osc !== 'none'){ this._osc = R.osc; R.osc = 'none'; } else R.osc = this._osc || 'rsi'; R.restage(); } return this.paintReplay(true); }
    if (id.startsWith('L:')){ if (what === 'eye'){ const L = R.layers(); if (k === 'candles') L.candles = L.candles === false; else if (k !== 'draws') L[k] = !L[k]; R.saveLayers(); R.restage(); return this.paintReplay(true); }
      if (what === 'up' || what === 'dn'){ const o = R.paintOrder().slice(); if (this.step(o, k, what === 'up' ? 1 : -1)) R.setPaintOrder(o); } return done(); }
    if (id.startsWith('D:')){ if (what === 'eye') Draws.toggle(key, k); else if (what === 'del') Draws.remove(key, k); else if (what === 'up' || what === 'dn') Draws.shift(key, k, what === 'up' ? 1 : -1);
      else if (what === 'pick'){ const f = Draws.find(key, k), cv = R.$('rpCv'); if (f && cv){ if (f.o.off) Draws.toggle(key, k); Draws.sel = { key, id: k }; Draws._host = cv.parentElement; Draws._onChange = done; done(); Draws.card(cv.parentElement, key, k, 14, 44, done); cv.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; } }
      return done(); } },
  alphaReplay(id, v){ const R = Replay; if (!R.V) return; const k = id.slice(2); if (id.startsWith('L:')){ if (R.setAlpha) R.setAlpha(k, v); } else if (id.startsWith('D:')) Draws.update(R.dkey(), k, d => { if (v >= 1) delete d.alpha; else d.alpha = v; }); try { R.draw(); } catch(e){} },

  /* =============================== wiring =============================== */
  clicks(root, replay){ root.addEventListener('click', e => { const b = e.target.closest('[data-sk]'); if (!b || /^(alpha|palpha|blend)$/.test(b.dataset.sk)){ if (e.target.closest('[data-indeye], [data-indoff]')) setTimeout(() => this.after(), 120); return; } const row = b.closest('[data-id]'), id = row ? row.dataset.id : ''; if (!/^(reset|all|focus|foldall|openall|compsave|comp|compdel)$/.test(b.dataset.sk) && !id) return; e.preventDefault(); replay ? this.actReplay(id, b.dataset.sk) : this.act(id, b.dataset.sk, b); });
    root.addEventListener('input', e => { const r = e.target.closest('[data-sk="alpha"], [data-sk="palpha"]'); if (r){ const row = r.closest('[data-id]'), v = Math.max(0.05, Math.min(1, +r.value / 100)), out = r.parentElement.querySelector('b'); if (out) out.textContent = Math.round(v * 100) + '%'; r.parentElement.classList.toggle('set', v < 1); if (!row) return;
        if (replay) return this.alphaReplay(row.dataset.id, v); if (r.dataset.sk === 'palpha'){ const S = this.load(), k = row.dataset.id.slice(3); if (v >= 1) delete S.alpha[k]; else S.alpha[k] = v; this.save(); this.apply(); } else this.setAlpha(row.dataset.id, v); return; }
      if (!replay && e.target.matches('[data-skq]')){ clearTimeout(this._qt); const v = e.target.value; this._qt = setTimeout(() => { this.q = v.trim(); this._sig = ''; this.paint(true); const q = this.$('skChart') && this.$('skChart').querySelector('[data-skq]'); if (q){ q.focus(); const n = q.value.length; try { q.setSelectionRange(n, n); } catch(x){} } }, 220); } });
    root.addEventListener('change', e => { const s = e.target.closest('[data-sk="blend"]'); if (s){ const row = s.closest('[data-id]'), S = this.load(), k = row.dataset.id.slice(3); if (s.value === 'normal') delete S.blend[k]; else S.blend[k] = s.value; this.save(); this.apply(); return; } if (e.target.closest('[data-sk="alpha"], [data-sk="palpha"]')){ this._sig = ''; this._rsig = ''; } });
    root.addEventListener('keydown', e => { if (e.target.matches('[data-skc]') && e.key === 'Enter'){ e.preventDefault(); this.act('', 'compsave'); } e.stopPropagation(); }); },
  tab(){ if (this.$('tab-tsstack')) return true; const st = this.$('sideTabs'), body = document.querySelector('#sidebar .sideBody'); if (!st || !body || typeof Draw === 'undefined') return false;
    const b = document.createElement('button'); b.type = 'button'; b.dataset.tab = 'tsstack'; b.className = 'tsOnlyFace'; b.title = 'Stack: everything on the screen as a layer, top to bottom'; b.innerHTML = this.ICON + '<span>STACK</span>';
    const tabs = st.querySelectorAll('button[data-tab]'), last = tabs[tabs.length - 1]; st.insertBefore(b, last ? last.nextSibling : null);
    b.addEventListener('click', () => { st.querySelectorAll('button[data-tab]').forEach(x => x.classList.toggle('active', x === b)); document.querySelectorAll('#sidebar .sidePanel').forEach(p => p.classList.toggle('active', p.id === 'tab-tsstack')); try { if (typeof Face !== 'undefined') Face.sideNames(); } catch(e){} this.paint(true); });
    const p = document.createElement('div'); p.id = 'tab-tsstack'; p.className = 'sidePanel tsOnlyFace'; p.innerHTML = '<div class="skPanel" id="skChart"></div>'; body.appendChild(p); this.clicks(p, false);
    try { if (typeof TabOrder !== 'undefined' && TabOrder.apply) TabOrder.apply(); } catch(e){} try { if (typeof SideLook !== 'undefined' && SideLook.dress) SideLook.dress(); } catch(e){} return true; },
  replayCard(){ const side = this.$('rpSide'); if (!side || typeof Replay === 'undefined' || !Replay.V) return; let c = this.$('rpStack');
    if (!c || c.parentElement !== side){ c = document.createElement('div'); c.className = 'rpCard rpStackCard'; c.id = 'rpStack'; c.innerHTML = '<small>LAYERS ON THIS CHART</small><div class="skPanel" id="rpStackBody"></div>'; side.insertBefore(c, side.children[1] || null); this.clicks(c, true); this._rsig = ''; try { if (typeof ReplaySig !== 'undefined') ReplaySig.sections(); } catch(e){} }
    this.paintReplay(); },
  wrapReplay(){ if (typeof Replay === 'undefined' || Replay._skWrap) return typeof Replay !== 'undefined'; Replay._skWrap = true; const R = Replay;
    for (const fn of ['paintSide', 'paintDw', 'restage']){ const o = R[fn]; if (typeof o !== 'function') continue; R[fn] = (...a) => { const r = o.apply(R, a); try { this.replayCard(); } catch(e){} return r; }; } return true; },
  wrapChart(){ if (typeof Chart === 'undefined' || Chart._skWrap || typeof Chart.renderIndicators !== 'function') return; Chart._skWrap = true; const o = Chart.renderIndicators.bind(Chart); Chart.renderIndicators = (...a) => { const r = o(...a); try { this.seriesAlpha(); } catch(e){} return r; }; },
  init(){ this.load(); let n = 0; const go = () => { const a = this.tab(), b = this.wrapReplay(); this.wrapChart(); if ((!a || !b) && ++n < 60) setTimeout(go, 300); }; go();
    setInterval(() => { try { this.apply(); this.paint(); if (this.$('rpStackBody') && this.$('rpStack').offsetParent) this.paintReplay(); } catch(e){} }, 1200);
    new MutationObserver(() => { try { this.apply(); } catch(e){} }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-face'] }); },
};
Stack.init();
