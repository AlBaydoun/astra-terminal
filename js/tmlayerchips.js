/* ASTRA · new look — each overlay's own settings as small switches on its Layers card.

   In the Layers tab (pictures), every overlay that has settings (Auto S/R, Structure, Patterns, Forecast, Proven,
   SuperTrend, Regime, Signals, Check, Signal Labels) and every card of the Studio look shows its on/off settings as
   small chips beside its picture, with a ⚙ Settings button under its name: a lit chip is on, a press turns it off, another press turns it back on. They are the same switches as in
   the overlay's ⚙ panel: the list is read from that panel, and each press is saved by the overlay itself, so the panel,
   the chart and the card always agree. Settings that are numbers or colours stay in the ⚙ panel.
   It changes how overlays are drawn; it trades nothing. */
'use strict';
const LayerChips = window.LayerChips = {
  /* the overlay behind each button of the chart tools */
  mod(id){ switch (id){
    case 'autoSrBtn': return typeof AutoSR !== 'undefined' ? AutoSR : null;
    case 'autoStructBtn': return typeof AutoStruct !== 'undefined' ? AutoStruct : null;
    case 'patBtn': return typeof ChartPatterns !== 'undefined' ? ChartPatterns : null;
    case 'fcBtn': return typeof Forecast !== 'undefined' ? Forecast : null;
    case 'pcBtn': return typeof ProvenCandles !== 'undefined' ? ProvenCandles : null;
    case 'stRegBtn': return typeof StRegime !== 'undefined' ? StRegime : null;
    case 'jmRegBtn': return typeof JMRegime !== 'undefined' ? JMRegime : null;
    case 'jmSigBtn': return typeof JMSignals !== 'undefined' ? JMSignals : null;
    case 'jmChkBtn': return typeof JMCheck !== 'undefined' ? JMCheck : null;
    case 'jmMarkBtn': return typeof JMMarks !== 'undefined' ? JMMarks : null;
    case 'studioBtn': return typeof Studio !== 'undefined' ? Studio.overlay : null;
  } return null; },
  _defs: {},
  /* the on/off settings of an overlay, as its own ⚙ panel lists them: [key, words] */
  defs(id){ if (this._defs[id]) return this._defs[id]; const M = this.mod(id); if (!M || typeof M.panel !== 'function' || typeof M.cfg !== 'function') return (this._defs[id] = []);
    const src = String(M.panel._src || M.panel), out = [], seen = new Set(), dec = s => { const t = document.createElement('textarea'); t.innerHTML = s.replace(/<[^>]*>/g, ''); return t.value.replace(/\s+/g, ' ').trim(); };
    const add = (k, w) => { if (!k || seen.has(k) || !w || /\$\{/.test(w)) return; seen.add(k); out.push([k, dec(w)]); };
    let m; const A = /chk\(\s*(['"`])(\w+)\1\s*,\s*(['"`])((?:\\.|(?!\3)[^\\])*)\3\s*\)/g; while ((m = A.exec(src))) add(m[2], m[4].replace(/\\(.)/g, '$1'));
    const B = /data-[a-z]+="(\w+)"\$\{c\.\1 \? ' checked' : ''\}>\s*([^<`]+)</g; while ((m = B.exec(src))) add(m[1], m[2]);
    let c = {}; try { c = M.cfg() || {}; } catch(e){} return (this._defs[id] = out.filter(([k]) => typeof c[k] === 'boolean' || c[k] == null)); },
  short(w){ let s = w.replace(/^(also )?show (the )?/i, '').replace(/^shade (the )?/i, 'Shade ').trim(); s = s.charAt(0).toUpperCase() + s.slice(1); return s.replace(/\s*\([^)]*\)\s*$/, '').trim() || s; },
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  /* what each card gets: [the overlay whose settings it shows, its switches, the ⚙ it opens] */
  plan(lcid){ if (lcid.startsWith('ov:')){ const id = lcid.slice(3), cfg = document.getElementById(id.replace(/Btn$/, 'Cfg')); return { id, sets: this.defs(id), gear: cfg ? cfg.id : '' }; }
    if (lcid === 'st:on') return { id: 'studioBtn', sets: this.defs('studioBtn'), gear: 'studioCfg', num: true };
    if (lcid.startsWith('st:')){ const k = lcid.slice(3), d = this.defs('studioBtn').find(x => x[0] === k); return { id: 'studioBtn', sets: d ? [d] : [], gear: 'studioCfg', num: true }; }
    if (lcid.startsWith('lab:')) return { id: '', sets: [], gear: document.getElementById('jmLfBtn') ? 'jmLfBtn' : '' };
    return null; },
  LOOKS: [60, 100, 140, 200, 300, 450, 600],
  /* put the switches and the settings button on every card that has none, then light them as the settings are now */
  dress(){ const grid = document.getElementById('lcGrid'); if (!grid) return;
    grid.querySelectorAll('.lcCard[data-lcid]').forEach(card => { const P = this.plan(card.dataset.lcid), meta = card.querySelector('.tsMeta'); if (!P || !meta) return;
      if (P.gear && !meta.querySelector('.lcGear')){ const g = document.createElement('button'); g.type = 'button'; g.className = 'lcGear'; g.dataset.lc = 'cfg:' + P.gear; g.title = 'Open its settings (you can move them)'; g.innerHTML = '<i aria-hidden="true">⚙</i>Settings'; const nm = meta.querySelector(':scope > b'); if (nm) nm.after(g); else meta.prepend(g); }
      if (!meta.querySelector('.lcSets') && (P.sets.length || P.num)){ const box = document.createElement('div'); box.className = 'lcSets'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Settings');
        box.innerHTML = P.sets.map(([k, w]) => '<button type="button" class="lcSet" data-lcs="' + this.esc(P.id + '|' + k) + '" data-w="' + this.esc(w) + '" title="' + this.esc(w) + ' · rest on it to see it on the chart, press to switch" aria-pressed="false">' + this.esc(this.short(w)) + '</button>').join('') +
          (P.num ? '<button type="button" class="lcSet num" data-lcn="studioBtn|look" title="How many candles the Studio look reads · press for the next step">Candles <b></b></button>' : '');
        const foot = meta.querySelector('.lcFoot'); meta.insertBefore(box, foot || null); }
      this.light(card, P.id); }); },
  light(card, id){ const M = this.mod(id); if (!M) return; let c = {}; try { c = M.cfg() || {}; } catch(e){} const live = card.classList.contains('on') || card.classList.contains('ticked');
    card.querySelectorAll('.lcSet[data-lcs]').forEach(b => { const k = b.dataset.lcs.split('|')[1], on = !!c[k]; b.classList.toggle('on', on); b.classList.toggle('idle', !live); b.setAttribute('aria-pressed', String(on)); });
    card.querySelectorAll('.lcSet[data-lcn]').forEach(b => { const k = b.dataset.lcn.split('|')[1], v = b.querySelector('b'); if (v) v.textContent = c[k] != null ? c[k] : '–'; }); },
  press(b){ if (typeof SetPreview !== 'undefined') SetPreview.end();
    if (b.dataset.lcn){ const [id, k] = b.dataset.lcn.split('|'), M = this.mod(id); if (!M) return; const c = M.cfg(), L = this.LOOKS, i = L.findIndex(v => v >= +c[k]); c[k] = L[(i < 0 ? 0 : (L[i] === +c[k] ? i + 1 : i)) % L.length]; M.save(c); }
    else { const [id, k] = b.dataset.lcs.split('|'), M = this.mod(id); if (!M || typeof M.save !== 'function') return; let c; try { c = M.cfg(); } catch(e){ return; } c[k] = !c[k]; M.save(c); }
    const card = b.closest('.lcCard'), id = (b.dataset.lcs || b.dataset.lcn).split('|')[0]; if (card) this.light(card, id); try { if (typeof Draw !== 'undefined') Draw.redraw(); } catch(e){}
    try { if (typeof SidePeek !== 'undefined'){ SidePeek._sig = ''; setTimeout(() => SidePeek.fill(), 120); } } catch(e){} },
  init(){ if (this._on) return true; if (typeof SidePeek === 'undefined' || !SidePeek.fill) return false; this._on = true;
    const f = SidePeek.fill.bind(SidePeek); SidePeek.fill = (...a) => { const r = f(...a); try { this.dress(); } catch(e){ console.warn('layer chips', e); } return r; };
    document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('#lcGrid .lcSet'); if (b){ e.preventDefault(); e.stopPropagation(); this.press(b); return; }
      const g = e.target.closest && e.target.closest('#lcGrid .lcGear'); if (g){ const card = g.closest('.lcCard'); this._fromCard = { r: (card || g).getBoundingClientRect(), at: Date.now() }; } }, true);
    document.addEventListener('pointerdown', e => { if (e.target.closest && e.target.closest('#lcGrid .lcSet, #lcGrid .lcGear')) e.stopPropagation(); }, true);
    /* rest on a switch: the chart shows it the other way until the mouse leaves */
    document.addEventListener('pointerover', e => { const b = e.target.closest && e.target.closest('#lcGrid .lcSet[data-lcs]'); if (!b || typeof SetPreview === 'undefined') return; const [id, k] = b.dataset.lcs.split('|'); if (SetPreview.s && SetPreview.s.k === k) return; SetPreview.start(id, k, b.dataset.w || b.textContent); });
    document.addEventListener('pointerout', e => { const b = e.target.closest && e.target.closest('#lcGrid .lcSet[data-lcs]'); if (b && !b.contains(e.relatedTarget) && typeof SetPreview !== 'undefined') SetPreview.end(); });
    setInterval(() => { const grid = document.getElementById('lcGrid'); if (grid && grid.offsetParent !== null) this.dress(); }, 1500);
    this.dress(); return true; },
};
(function start(n){ if (LayerChips.init() || n > 100) return; setTimeout(() => start(n + 1), 300); })(0);
