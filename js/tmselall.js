/* ASTRA · new look — "Select all" and "Deselect all" in every section of the Layers panel and of each layer's ⚙ settings.

   Every group of two or more switches gets the pair at its top: the Studio layers in the Layers panel, and each part of
   the settings panels it opens (Auto S/R, Structure, Patterns, Forecast, Proven, SuperTrend, Regime, Signals, Check,
   Signal Labels, Studio, and the label filter). The switches are pressed one by one exactly as a hand would press them,
   so every panel saves and redraws in its own way. It draws switches; it trades nothing. */
'use strict';
const SelAll = window.SelAll = {
  SEL: '#tmLayersHead .tmLGroup, .autoSrPanel, .srLook, .jmLfGrid',
  boxes(g){ return [...g.querySelectorAll('input[type="checkbox"]')].filter(x => !x.disabled && x.closest(this.SEL) === g); },
  head(g){ const f = g.firstElementChild; return f && (/^(B|H3|H4|H5|LEGEND|STRONG)$/.test(f.tagName) || f.classList.contains('pzHead')) ? f : null; },
  scan(){ document.querySelectorAll(this.SEL).forEach(g => { if (g.querySelector(':scope > .saBar') || this.boxes(g).length < 2) return;
      const bar = document.createElement('div'); bar.className = 'saBar'; bar.innerHTML = '<button type="button" data-sa="1" title="Switch every item of this part on">Select all</button><button type="button" data-sa="0" title="Switch every item of this part off">Deselect all</button>';
      const h = this.head(g); if (h) h.after(bar); else g.prepend(bar); }); },
  /* the Studio layers are one settings object: set them all at once, the way the Scene buttons do */
  studio(want){ if (typeof Studio === 'undefined' || typeof Face === 'undefined' || !Face.STUDIO) return; let c = Studio.overlay.cfg(); for (const [k] of Face.STUDIO) c[k] = want; c.patWasOn = false; Studio.overlay.save(c); c = Studio.overlay.cfg(); if (want !== !!c.on) Studio.overlay.toggle(); Face.layersSync(); },
  /* press each switch that is not yet as wanted; a panel may draw itself again after a press, so it is found again each time,
     and a switch that will not move after two presses is left alone */
  async press(g, want){ const idx = [...document.querySelectorAll(this.SEL)].indexOf(g), hd = (this.head(g) || {}).textContent || '', tries = {};
    const find = () => { if (g.isConnected) return g; const x = [...document.querySelectorAll(this.SEL)][idx]; return x && (((this.head(x) || {}).textContent || '') === hd) ? x : null; };
    const keyOf = (x, i) => i + '|' + (x.closest('label') ? x.closest('label').textContent.trim().slice(0, 40) : x.name || x.id || '');
    for (let n = 0; n < 120; n++){ const G = find(); if (!G) break; const L = this.boxes(G); let pick = null, k = '';
      for (let i = 0; i < L.length; i++){ const kk = keyOf(L[i], i); if (L[i].checked !== want && (tries[kk] || 0) < 2){ pick = L[i]; k = kk; break; } }
      if (!pick) break; tries[k] = (tries[k] || 0) + 1; pick.click(); await new Promise(r => setTimeout(r, 0)); } },
  init(){ if (this._on) return; this._on = true; this.scan();
    document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.saBar button[data-sa]'); if (!b) return; e.preventDefault(); e.stopPropagation(); const g = b.closest(this.SEL); if (!g) return; const want = b.dataset.sa === '1';
      if (g.matches('#tmLayersHead .tmLGroup')) this.studio(want); else this.press(g, want); }, true);
    let t = 0; new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => this.scan(), 120); }).observe(document.body, { childList: true, subtree: true }); },
};
if (document.readyState !== 'loading') SelAll.init(); else document.addEventListener('DOMContentLoaded', () => SelAll.init());
