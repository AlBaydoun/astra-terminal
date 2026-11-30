/* ASTRA · new look — the overlays' settings panels, movable, in depth, with a live preview of every switch.

   Every ⚙ panel of an overlay (Auto S/R, Structure, Patterns, Forecast, Proven, SuperTrend, Regime, Signals, Check,
   Signal Labels, Studio, the label filter) gets a title bar to drag it by (it opens where you left it last time; one
   opened from a Layers card opens beside that card), a ✕, and a look in depth: it swings open, its parts sit on
   their own raised cards and its switches are lit toggles.
   PREVIEW  rest the mouse on a switch, in a panel or on a Layers card: the chart shows at once what it would look like
            with that switch the other way, and goes back when the mouse leaves. Nothing is saved until you press.
   It changes how overlays are drawn and only what you press; it trades nothing. */
'use strict';
const SetPreview = window.SetPreview = {
  s: null,
  start(btnId, k, words){ this.end(); const M = typeof LayerChips !== 'undefined' ? LayerChips.mod(btnId) : null; if (!M || typeof M.cfg !== 'function') return;
    const own = Object.prototype.hasOwnProperty.call(M, 'cfg'), orig = M.cfg; let cur = {}; try { cur = orig.call(M) || {}; } catch(e){ return; } const to = !cur[k];
    M.cfg = function(){ const c = orig.apply(this, arguments); if (c && typeof c === 'object') c[k] = to; return c; };
    this.s = { M, orig, own, k }; this.kick(M); this.badge(words, to); },
  end(){ const s = this.s; if (!s) return; this.s = null; if (s.own) s.M.cfg = s.orig; else delete s.M.cfg; this.kick(s.M); this.badge(); },
  /* the overlay forgets what it worked out with the old settings, then the chart draws again */
  kick(M){ for (const p of ['_cache', '_sig', '_key', '_calc', '_cardSig']) if (p in M) M[p] = typeof M[p] === 'string' ? '' : null;
    try { if (typeof M.refresh === 'function') M.refresh(); } catch(e){} try { if (typeof M.applyBg === 'function') M.applyBg(); } catch(e){} try { if (typeof Draw !== 'undefined') Draw.redraw(); } catch(e){} },
  badge(words, to){ let b = document.getElementById('pvBadge'); if (!words){ if (b) b.hidden = true; return; }
    if (!b){ b = document.createElement('div'); b.id = 'pvBadge'; b.setAttribute('role', 'status'); document.body.appendChild(b); }
    const w = document.getElementById('mainWrap'), r = w ? w.getBoundingClientRect() : { left: 0, top: 0, width: innerWidth }; b.style.left = (r.left + r.width / 2) + 'px'; b.style.top = (r.top + 10) + 'px';
    b.innerHTML = '<i></i><span>Preview</span><b></b><em class="' + (to ? 'on' : 'off') + '">' + (to ? 'on' : 'off') + '</em><small>move away to go back · press to keep</small>'; b.querySelector('b').textContent = String(words).replace(/\s+/g, ' ').trim().slice(0, 60); b.hidden = false; },
};

const Panels3D = window.Panels3D = {
  KEY: 'astra_panel_pos',
  BTN: { autoSrPanel: 'autoSrBtn', autoStructPanel: 'autoStructBtn', patPanel: 'patBtn', fcPanel: 'fcBtn', pcPanel: 'pcBtn', stRegPanel: 'stRegBtn', jmRegPanel: 'jmRegBtn', jmSigPanel: 'jmSigBtn', jmChkPanel: 'jmChkBtn', jmMarkPanel: 'jmMarkBtn', studioPanel: 'studioBtn' },
  pos(){ try { return JSON.parse(localStorage.getItem(this.KEY) || '{}') || {}; } catch(e){ return {}; } },
  place(p){ const w = p.offsetWidth || 310, h = p.offsetHeight || 300, P = p.id ? this.pos()[p.id] : null, fc = typeof LayerChips !== 'undefined' ? LayerChips._fromCard : null;
    if (P && isFinite(P.x) && isFinite(P.y)){ p.style.left = Math.max(0, Math.min(innerWidth - Math.min(w, 120), P.x)) + 'px'; p.style.top = Math.max(0, Math.min(innerHeight - 60, P.y)) + 'px'; return; }
    if (fc && Date.now() - fc.at < 1500){ const sb = document.getElementById('sidebar'), L = sb && sb.offsetParent !== null ? sb.getBoundingClientRect().left : fc.r.left; p.style.left = Math.max(8, L - w - 12) + 'px'; p.style.top = Math.max(8, Math.min(innerHeight - Math.min(h, innerHeight - 16) - 8, fc.r.top - 10)) + 'px'; } },
  dress(p){ if (p._pz) return; p._pz = true; p.classList.add('pz3d');
    const t = p.querySelector(':scope > b'), head = document.createElement('div'); head.className = 'pzHead'; head.title = 'Drag to move this panel';
    head.innerHTML = '<i class="pzGrip" aria-hidden="true"></i>'; if (t){ t.replaceWith(head); head.appendChild(t); } else p.prepend(head);
    const x = document.createElement('button'); x.type = 'button'; x.className = 'pzClose'; x.title = 'Close'; x.setAttribute('aria-label', 'Close these settings'); x.textContent = '✕'; head.appendChild(x); x.addEventListener('click', e => { e.stopPropagation(); SetPreview.end(); p.remove(); });
    const sa = p.querySelector(':scope > .saBar'); if (sa) head.after(sa);
    this.place(p);
    head.addEventListener('pointerdown', e => { if (e.button !== 0 || e.target.closest('.pzClose')) return; e.preventDefault(); const r = p.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; try { head.setPointerCapture(e.pointerId); } catch(_){} p.classList.add('pzDrag');
      const mv = ev => { p.style.left = Math.max(0, Math.min(innerWidth - 80, ev.clientX - dx)) + 'px'; p.style.top = Math.max(0, Math.min(innerHeight - 44, ev.clientY - dy)) + 'px'; };
      const up = () => { head.removeEventListener('pointermove', mv); head.removeEventListener('pointerup', up); head.removeEventListener('pointercancel', up); p.classList.remove('pzDrag'); if (p.id){ const o = this.pos(); o[p.id] = { x: parseFloat(p.style.left), y: parseFloat(p.style.top) }; try { localStorage.setItem(this.KEY, JSON.stringify(o)); } catch(_){} } };
      head.addEventListener('pointermove', mv); head.addEventListener('pointerup', up); head.addEventListener('pointercancel', up); });
    const btn = this.BTN[p.id]; if (!btn) return;
    p.addEventListener('pointerover', e => { const lab = e.target.closest('label'), inp = lab && lab.querySelector('input[type="checkbox"]'); if (!inp) return; const k = Object.values(inp.dataset)[0]; if (!k || (SetPreview.s && SetPreview.s.k === k)) return; lab.classList.add('pzPv'); SetPreview.start(btn, k, lab.textContent); });
    p.addEventListener('pointerout', e => { const lab = e.target.closest('label'); if (lab && !lab.contains(e.relatedTarget)){ lab.classList.remove('pzPv'); SetPreview.end(); } });
    p.addEventListener('pointerdown', () => SetPreview.end(), true); },
  init(){ if (this._on) return; this._on = true; document.querySelectorAll('.autoSrPanel').forEach(p => this.dress(p));
    new MutationObserver(ms => { for (const m of ms){ for (const n of m.addedNodes) if (n.nodeType === 1 && n.classList && n.classList.contains('autoSrPanel')) this.dress(n); for (const n of m.removedNodes) if (n.nodeType === 1 && n.classList && n.classList.contains('autoSrPanel')) SetPreview.end(); } }).observe(document.body, { childList: true });
    addEventListener('blur', () => SetPreview.end()); },
};
if (document.readyState !== 'loading') Panels3D.init(); else document.addEventListener('DOMContentLoaded', () => Panels3D.init());
