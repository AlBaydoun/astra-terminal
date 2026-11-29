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
      if (typeof Draw !== 'undefined' && Draw.sel != null && (Draw.items || []).some(it => it.id === Draw.sel)) return 'd:' + Draw.sel;
      try { const cv = Stack.$('drawLayer'), r = cv.getBoundingClientRect(); if (typeof PosLines !== 'undefined' && PosLines.hit(e.clientX - r.left, e.clientY - r.top)) return 'p:pos'; } catch(x){}
      return 'x:candles'; }
    const pane = t.closest('[id^="pane-"]'); if (pane) return 'w:' + pane.id.slice(5);
    let parts = []; try { parts = Stack.parts(); } catch(x){} const hit = parts.filter(p => p.el.contains(t)); if (!hit.length) return null;
    const p = hit.find(a => !hit.some(b => b !== a && a.el.contains(b.el))) || hit[0];   /* the innermost part that holds it */
    const kid = p.kids.find(k => k.el.contains(t)); return 's:' + (kid ? kid.k : p.k); },
  /* open the way to the row (its group, its parent), remember it, and draw the Stack again when it is open */
  pick(id){ this.id = id; this.fresh = true; const S = Stack.load(); let ch = false;
    if (id.startsWith('s:')){ const k = id.slice(2).split(':'); if (k.length > 1 && !S.open['s:' + k[0]]){ S.open['s:' + k[0]] = true; ch = true; } if (S.fold.screen){ S.fold.screen = false; ch = true; } }
    else { let G = []; try { G = Stack.chartGroups(); } catch(x){} const g = G.find(q => q.id === id || q.rows.some(r => r.id === id)); if (g && S.fold[g.id]){ S.fold[g.id] = false; ch = true; } }
    if (ch) Stack.save(); Stack._sig = ''; Stack.paint(true); },
  /* mark the row and bring it into view, inside the Stack's own scroller */
  mark(){ const host = Stack.$('skChart'); if (!host || !this.id || host.offsetParent === null) return; host.querySelectorAll('.skPick').forEach(x => x.classList.remove('skPick'));
    const q = '[data-id="' + (window.CSS && CSS.escape ? CSS.escape(this.id) : this.id) + '"]', el = host.querySelector('.skRow' + q) || host.querySelector('.skGroup' + q + ' > .skHead'); if (!el) return; el.classList.add('skPick');
    if (this.fresh){ this.fresh = false; let sc = el.parentElement; while (sc && sc !== document.body){ const s = getComputedStyle(sc); if (/(auto|scroll)/.test(s.overflowY) && sc.scrollHeight > sc.clientHeight + 2) break; sc = sc.parentElement; }
      if (sc && sc !== document.body){ const r = el.getBoundingClientRect(), hr = sc.getBoundingClientRect(); sc.scrollTop += (r.top - hr.top) - Math.max(0, (hr.height - r.height) / 2); }
      el.classList.remove('skFlash'); void el.offsetWidth; el.classList.add('skFlash'); setTimeout(() => el.classList.remove('skFlash'), 1400); } },
};
(function start(n){ if (StackPick.init() || n > 100) return; setTimeout(() => start(n + 1), 300); })(0);
