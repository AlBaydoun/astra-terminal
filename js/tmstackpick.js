/* ASTRA · new look — press anything, and the Stack shows its layer.

   A press on any part of the page (a button of the top bar, a side tab, the chart tools, the news, the status bar …)
   or on the chart (a drawing, a position line, the glowing points, the price readout, a window under the chart, the
   candles) selects that thing's row in the Stack: its group opens, its parent opens when it is a part of a part, and
   the row is marked and brought into view. When the Stack tab is not open, the choice waits and is shown the moment
   it opens. Presses inside the Stack itself, the X-ray card and pop-up menus are left alone.
   It only marks a row; it changes nothing on the chart and trades nothing. */
'use strict';
const StackPick = window.StackPick = {
  id: null, fresh: false,
  init(){ if (this._on) return true; if (typeof Stack === 'undefined' || !Stack.paint) return false; this._on = true;
    const op = Stack.paint.bind(Stack); Stack.paint = (...a) => { const r = op(...a); try { this.mark(); } catch(e){} return r; };
    this.hookMarkers();
    document.addEventListener('pointerdown', e => { this._down = e.button === 0 ? { x: e.clientX, y: e.clientY, t: e.target } : null; }, true);
    document.addEventListener('pointerup', e => { const d = this._down; this._down = null; if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return; const t = d.t;
      if (!t || !t.closest || t.closest('#tab-tsstack, #rpStack, #cxCard, .tmPop, .modal, [role="dialog"]')) return; const at = { clientX: e.clientX, clientY: e.clientY };
      setTimeout(() => { try { const id = this.idOf(t, at); if (id) this.pick(id); } catch(x){} }, 40); }, true);
    return true; },
  /* the Stack row that stands for what was pressed */
  idOf(t, e){ if (!Stack.on()) return null; const wrap = Stack.$('mainWrap');
    if (wrap && wrap.contains(t)){
      if (t.closest('#legend')) return 'u:legend'; if (t.closest('#indLegend')) return 'u:indLegend'; if (t.closest('#tmExpand')) return 'u:tmExpand';
      if (t.closest('#ghLayer')) return 'g:ghost'; if (t.closest('#fan3Box')) return 'g:fan3'; if (t.closest('.bcnLayer')) return 'pl:beacons';
      return this.onChart(e) || 'chart'; }
    const pane = t.closest('[id^="pane-"]'); if (pane) return 'w:' + pane.id.slice(5);
    let parts = []; try { parts = Stack.parts(); } catch(x){} const hit = parts.filter(p => p.el.contains(t)); if (!hit.length) return null;
    const p = hit.find(a => !hit.some(b => b !== a && a.el.contains(b.el))) || hit[0];   /* the innermost part that holds it */
    const kid = p.kids.find(k => k.el.contains(t)); return 's:' + (kid ? kid.k : p.k); },
  /* ---------- what on the chart is under the press, the top one first, in the order the Stack shows them ----------
     positions, your drawings, the planes laid over the chart (pen, marks, levels …), the overlays of the drawing canvas
     (support and resistance, structure, patterns, Studio, forecast, signals …), the labels on the candles, the
     indicator lines, the candles. The canvases are looked at, not guessed: each painter is drawn once more on a sheet
     of its own and the pixel under the press is read. */
  onChart(e){ const dl = Stack.$('drawLayer'); if (!dl) return null; const r = dl.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    try { if (typeof PosLines !== 'undefined' && PosLines.hit(x, y)) return 'p:pos'; } catch(_){}
    if (typeof Draw !== 'undefined' && Draw.sel != null && (Draw.items || []).some(it => it.id === Draw.sel && !it.hidden)) return 'd:' + Draw.sel;
    /* solid ink first (lines, labels, dots) on every layer, then the chart's own lines and candles, then faint fills (zones, bands) */
    return this.layers(x, y, e, 200) || this.chartItself(x, y) || this.layers(x, y, e, 60); },
  layers(x, y, e, thr){
    if (typeof Draw !== 'undefined'){ const items = (Draw.items || []).filter(it => !it.hidden); for (let j = items.length - 1; j >= 0; j--) if (this.paintHit(o => Draw.drawItem(o, items[j], false), x, y, thr)) return 'd:' + items[j].id; }
    let order = []; try { order = Stack.planeOrder(); } catch(_){}
    for (let j = order.length - 1; j >= 0; j--){ const k = order[j];
      if (k === 'draw'){ const po = typeof Draw !== 'undefined' && Draw.paintOrder ? Draw.paintOrder() : [];
        for (let q = po.length - 1; q >= 0; q--){ const pk = po[q], f = Draw.PAINT[pk]; if (!f || pk === 'items' || pk === 'pos' || (Draw._alpha && Draw._alpha[pk] === 0)) continue; if (this.paintHit(o => f.call(Draw, o), x, y, thr)) return 'p:' + pk; }
        continue; }
      if (k === 'beacons' || k === 'fan') continue; let el = null; try { el = Stack.planeEl(k); } catch(_){} if (el && el.tagName === 'CANVAS' && !el.hidden && this.canvasHit(el, e, thr)) return 'pl:' + k; }
    return null; },
  /* the chart's own drawing: labels on the candles, indicator lines, the candles */
  chartItself(x, y){ if (typeof Chart === 'undefined' || !Chart.main || !Chart.priceSeries) return null; const ts = Chart.main.timeScale(), f = ts.coordinateToLogical(x); if (f == null) return null;
    const R = Chart.raw || [], i = Math.round(f), b = R[i], S = Chart.priceSeries, Y = p => { const v = S.priceToCoordinate(p); return v == null ? NaN : v; };
    const i0 = Math.floor(f), i1 = i0 + 1, w = f - i0; let best = null, bd = 6;
    for (const key of Object.keys(Chart.series || {})){ const en = Chart.series[key]; if (!en || en.target !== 'main' || !en.s || !en.s.dataByIndex) continue; let a = null, c = null; try { a = en.s.dataByIndex(i0, 0); c = en.s.dataByIndex(i1, 0); } catch(_){}
      const va = a && a.value, vc = c && c.value; if (va == null && vc == null) continue; let type = 'Line'; try { type = en.s.seriesType(); } catch(_){}
      const ya = va == null ? null : en.s.priceToCoordinate(va), yc = vc == null ? null : en.s.priceToCoordinate(vc); if (ya == null && yc == null) continue; const yv = ya == null ? yc : yc == null ? ya : ya + (yc - ya) * w;
      let d = Math.abs(y - yv); if (type === 'Histogram'){ let hv = null; try { const q = en.s.dataByIndex(i, 0); hv = q && q.value; } catch(_){} const yt = hv == null ? null : en.s.priceToCoordinate(hv), y0 = en.s.priceToCoordinate(0), xc = ts.logicalToCoordinate(i), cw = Math.abs((ts.logicalToCoordinate(i + 1) || 0) - (xc || 0)) || 6; d = yt != null && xc != null && Math.abs(x - xc) <= Math.max(2, cw * 0.42) && y >= Math.min(yt, y0 == null ? 1e9 : y0) - 2 && y <= Math.max(yt, y0 == null ? -1e9 : y0) + 2 ? 0 : 99; } if (d <= bd){ bd = d; best = 'i:' + key.slice(0, key.indexOf('|')) + '@main'; } }
    if (best) return best;
    if (b && this._markers && this._markers.length){ const ms = this._markers.filter(m => m.time === b.time); for (const m of ms){ const yh = Y(b.high), yl = Y(b.low); if ((m.position === 'aboveBar' && y < yh - 2 && y > yh - 34) || (m.position === 'belowBar' && y > yl + 2 && y < yl + 34)){
        const sel = Stack.$('chartLabelMode'), v = sel ? sel.value : ''; return v === 'confluence' ? 'o:lab:confluence' : v === 'patterns' || v === 'both' ? 'o:lab:patterns' : 'o:jmMarkBtn'; } } }
    if (b){ const xc = ts.logicalToCoordinate(i), cw = Math.abs((ts.logicalToCoordinate(i + 1) || 0) - (xc || 0)) || 6, yh = Y(b.high), yl = Y(b.low); if (xc != null && Math.abs(x - xc) <= Math.max(3, cw * 0.42) && y >= yh - 3 && y <= yl + 3) return 'x:candles'; }
    return null; },
  /* does this painter put ink under the press? drawn on a sheet of its own with the canvas's own scale */
  paintHit(fn, x, y, thr){ if (typeof Draw === 'undefined' || !Draw.ctx) return false; const cv = Draw.ctx.canvas, off = this._off || (this._off = document.createElement('canvas')); if (off.width !== cv.width || off.height !== cv.height){ off.width = cv.width; off.height = cv.height; }
    const o = off.getContext('2d', { willReadFrequently: true }), m = Draw.ctx.getTransform(); o.setTransform(1, 0, 0, 1, 0, 0); o.clearRect(0, 0, off.width, off.height); o.setTransform(m); o.save(); try { fn(o); } catch(_){ o.restore(); return false; } o.restore();
    return this.ink(o, Math.round(x * m.a + m.e), Math.round(y * m.d + m.f), Math.max(2, Math.round(4 * m.a)), thr); },
  canvasHit(cv, e, thr){ const r = cv.getBoundingClientRect(); if (!r.width || !r.height) return false; const sx = cv.width / r.width, sy = cv.height / r.height; let c; try { c = cv.getContext('2d'); } catch(_){ return false; } if (!c) return false;
    return this.ink(c, Math.round((e.clientX - r.left) * sx), Math.round((e.clientY - r.top) * sy), Math.max(2, Math.round(4 * sx)), thr); },
  /* solid ink only: a faint zone fill does not count, a line or a label does */
  ink(c, px, py, R, thr){ const T = thr || 90; let d; try { d = c.getImageData(px - R, py - R, 2 * R + 1, 2 * R + 1).data; } catch(_){ return false; } let n = 0; for (let k = 3; k < d.length; k += 4) if (d[k] > T && ++n >= 2) return true; return false; },
  /* the labels the chart puts on its candles: kept as they are set, so a press can find them */
  hookMarkers(){ if (typeof Chart === 'undefined' || !Chart.renderPatternMarkers || Chart._spMk) return; Chart._spMk = true; const self = this, o = Chart.renderPatternMarkers;
    Chart.renderPatternMarkers = function(){ const S = this.priceSeries; if (!S || !S.setMarkers) return o.apply(this, arguments); const sm = S.setMarkers; S.setMarkers = m => { self._markers = Array.isArray(m) ? m.slice() : []; return sm.call(S, m); }; try { return o.apply(this, arguments); } finally { S.setMarkers = sm; } }; },
  /* open the way to the row (its group, its parent), remember it, and draw the Stack again when it is open */
  pick(id){ this.id = id; this.fresh = true; const S = Stack.load(); let ch = false;
    if (id.startsWith('s:')){ const k = id.slice(2).split(':'); if (k.length > 1 && !S.open['s:' + k[0]]){ S.open['s:' + k[0]] = true; ch = true; } if (S.fold.screen){ S.fold.screen = false; ch = true; } }
    else { let G = []; try { G = Stack.chartGroups(); } catch(x){} let g = G.find(q => q.id === id || q.rows.some(r => r.id === id)); if (!g){ id = this.id = 'chart'; g = G.find(q => q.id === 'chart'); } if (g && S.fold[g.id]){ S.fold[g.id] = false; ch = true; } }
    if (ch) Stack.save(); Stack._sig = ''; Stack.paint(true); },
  /* mark the row and bring it into view, inside the Stack's own scroller */
  mark(){ const host = Stack.$('skChart'); if (!host || !this.id || host.offsetParent === null) return; host.querySelectorAll('.skPick').forEach(x => x.classList.remove('skPick'));
    const q = '[data-id="' + (window.CSS && CSS.escape ? CSS.escape(this.id) : this.id) + '"]', el = host.querySelector('.skRow' + q) || host.querySelector('.skGroup' + q + ' > .skHead'); if (!el) return; el.classList.add('skPick');
    if (this.fresh){ this.fresh = false; let sc = el.parentElement; while (sc && sc !== document.body){ const s = getComputedStyle(sc); if (/(auto|scroll)/.test(s.overflowY) && sc.scrollHeight > sc.clientHeight + 2) break; sc = sc.parentElement; }
      if (sc && sc !== document.body){ const r = el.getBoundingClientRect(), hr = sc.getBoundingClientRect(); sc.scrollTop += (r.top - hr.top) - Math.max(0, (hr.height - r.height) / 2); }
      el.classList.remove('skFlash'); void el.offsetWidth; el.classList.add('skFlash'); setTimeout(() => el.classList.remove('skFlash'), 1400); } },
};
(function start(n){ if (StackPick.init() || n > 100) return; setTimeout(() => start(n + 1), 300); })(0);
