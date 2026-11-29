/* ASTRA · new look — fold the groups of signal lights.

   Wherever the lights are drawn in groups (TREND, MOMENTUM, VOLUME, PULLBACK, STRUCTURE): the Signals board
   beside the chart and the Replay's "signals board, when it opened". A press on a group's header folds it: its
   lights shrink to a row of coloured dots (still pressable, each with its name on hover), and a second press
   opens it again. A double-click on a header folds or opens every group in that place. Remembered per place
   (astra_sig_fold). The Live Dive's own groups (Period, Hours each day, Weekdays, Timeframes) fold the same way.
   It draws; it changes no reading. */
'use strict';
const SigFold = window.SigFold = {
  KEY: 'astra_sig_fold',
  FAMS: ['trend', 'momentum', 'volume', 'pullback', 'structure'],
  PLACES: { b: '.sgBlock[data-sgb="%"]', r: '#rpSig .rsFam[data-rsf="%"]' },
  st(){ try { const o = JSON.parse(localStorage.getItem(this.KEY) || '{}'); return o && typeof o === 'object' ? o : {}; } catch(e){ return {}; } },
  put(o){ try { localStorage.setItem(this.KEY, JSON.stringify(o)); } catch(e){} this.apply(); },
  /* the folded groups as words on the page's root, read by the rules below */
  apply(){ this.extra(); const o = this.st(), w = []; for (const p of Object.keys(this.PLACES)) for (const f of Object.keys(o[p] || {})) if (o[p][f]) w.push(p + '-' + f); document.documentElement.dataset.sfold = w.join(' ');
    document.querySelectorAll(this.HEADS).forEach(h => { const g = this.where(h); if (!g) return; const on = !!(o[g.p] || {})[g.f]; if (h.getAttribute('aria-expanded') !== String(!on)) h.setAttribute('aria-expanded', String(!on)); if (g.p === 'j' && h.parentElement.classList.contains('sfJm') !== on) h.parentElement.classList.toggle('sfJm', on); if (!h.hasAttribute('tabindex')){ h.tabIndex = 0; h.setAttribute('role', 'button'); h.title = g.f === 'top' ? 'Fold or unfold the dial, the countdowns and the legend' : g.f === 'foot' ? 'Fold or unfold this note' : 'Fold or unfold this part (double-click: every part)'; } }); },
  HEADS: '.sgBlock[data-sgb] > h5, #rpSig .rsFam[data-rsf] > h6, #sgWrap > .sgVerdict, #sgWrap > .sgFoot, .jmGroup > h4:first-child',
  where(h){ if (h.matches('.jmGroup > h4:first-child')) return { p: 'j', f: h.textContent.trim().slice(0, 40) }; if (h.matches('#sgWrap > .sgVerdict')) return { p: 'b', f: 'top' }; if (h.matches('#sgWrap > .sgFoot')) return { p: 'b', f: 'foot' }; const b = h.closest('.sgBlock[data-sgb]'); if (b) return { p: 'b', f: b.dataset.sgb }; const r = h.closest('.rsFam[data-rsf]'); if (r) return { p: 'r', f: r.dataset.rsf }; return null; },
  toggle(p, f){ const o = this.st(); o[p] = o[p] || {}; if (o[p][f]) delete o[p][f]; else o[p][f] = 1; this.put(o); },
  all(p){ const o = this.st(), cur = o[p] || {}, ids = p === 'j' ? [...document.querySelectorAll('.jmGroup > h4:first-child')].filter(h => h.offsetParent !== null).map(h => h.textContent.trim().slice(0, 40)) : p === 'b' ? [...document.querySelectorAll('.sgBlock[data-sgb]')].map(b => b.dataset.sgb) : this.FAMS, anyOpen = ids.some(f => !cur[f]); o[p] = {}; if (anyOpen) for (const f of ids) o[p][f] = 1; this.put(o); },
  /* the board's other parts (the agreement bot, right now, …) fold as a whole: only their header stays */
  _xs: null,
  extra(){ const st = document.getElementById('sigFoldCss'); if (!st) return; this._xs = this._xs || new Set(this.FAMS); const add = [];
    document.querySelectorAll('.sgBlock[data-sgb]').forEach(b => { const f = b.dataset.sgb; if (this._xs.has(f) || !/^[\w-]+$/.test(f)) return; this._xs.add(f); const s = 'html[data-sfold~="b-' + f + '"] .sgBlock[data-sgb="' + f + '"]'; add.push(s + ' > :not(h5) { display: none !important; } ' + s + ' > h5::before { transform: rotate(-90deg); }'); });
    if (add.length) st.textContent += ' ' + add.join(' '); },
  css(){ if (document.getElementById('sigFoldCss')) return; const r = [];
    for (const [p, sel] of Object.entries(this.PLACES)) for (const f of this.FAMS){ const s = 'html[data-sfold~="' + p + '-' + f + '"] ' + sel.replace('%', f);
      if (p === 'b') r.push(s + ' .sgGrid { display: flex; flex-wrap: wrap; gap: 6px; } ' + s + ' .sgL { width: 16px; height: 16px; min-height: 0; padding: 0; border-radius: 50%; display: grid; place-items: center; grid-template-columns: 1fr; } ' + s + ' .sgL > :not(i) { display: none; } ' + s + ' > h5::before { transform: rotate(-90deg); }');
      else r.push(s + ' .rsLights button { width: 14px; height: 14px; padding: 0; gap: 0; justify-content: center; border-radius: 50%; font-size: 0; } ' + s + ' > h6::before { transform: rotate(-90deg); }'); }
    r.push('html[data-sfold~="b-top"] #sgWrap > :is(.sgTop, .sgTime, .sgLegend) { display: none !important; } html[data-sfold~="b-top"] #sgWrap > .sgVerdict::before { transform: rotate(-90deg); }');
    r.push('html[data-sfold~="b-foot"] #sgWrap > .sgFoot { display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; } html[data-sfold~="b-foot"] #sgWrap > .sgFoot::before { transform: rotate(-90deg); }');
    const st = document.createElement('style'); st.id = 'sigFoldCss'; st.textContent = r.join('\n'); document.head.appendChild(st); },
  init(){ if (this._on) return; this._on = true; this.css(); this.apply();
    const head = e => { const h = e.target.closest && e.target.closest(this.HEADS); if (!h || (e.target.closest('button') && h.contains(e.target.closest('button')))) return null; return h; };
    document.addEventListener('click', e => { const h = head(e); if (!h) return; const g = this.where(h); if (!g) return; clearTimeout(this._t); this._t = setTimeout(() => this.toggle(g.p, g.f), 220); }, true);
    document.addEventListener('dblclick', e => { const h = head(e); if (!h) return; const g = this.where(h); if (!g || g.f === 'top' || g.f === 'foot') return; clearTimeout(this._t); e.preventDefault(); this.all(g.p); }, true);
    document.addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== ' ') return; const h = head(e); if (!h) return; const g = this.where(h); if (!g) return; e.preventDefault(); e.stopPropagation(); this.toggle(g.p, g.f); }, true);
    /* the cards are drawn again often: their headers learn their state each time */
    new MutationObserver(() => { cancelAnimationFrame(this._r); this._r = requestAnimationFrame(() => this.apply()); }).observe(document.body, { childList: true, subtree: true }); },
};
if (document.readyState !== 'loading') SigFold.init(); else document.addEventListener('DOMContentLoaded', () => SigFold.init());
