/* ASTRA — chart backgrounds, as a gallery of small pictures.

   The Patterns settings (⚙ beside ✦ Patterns) choose the chart's background. This adds many more, calm ones made
   for long hours on a chart, and shows them as small thumbnails, each a little chart drawn on its own background.
   Point at one and the real chart takes it on at once; move away and it goes back; press one and it stays.

   The backgrounds are added to ChartPatterns' own list (ChartPatterns.BGS) and chosen through its own Background
   menu, so they are saved and drawn by its own code (js/chartpatterns.js is not changed). Looks only. */
'use strict';
const ChartBg = window.ChartBg = {
  /* [key, name, css, group] */
  LIST: [
    ['none', 'ASTRA standard', '', 'Classic'], ['deepblue', 'Deep blue glow', '', 'Classic'], ['stage', 'Blue stage', '', 'Classic'], ['navy', 'Navy', '', 'Classic'], ['midnight', 'Midnight black', '', 'Classic'], ['purple', 'Purple night', '', 'Classic'], ['carbon', 'Carbon', '', 'Classic'],
    ['slate', 'Slate', 'linear-gradient(180deg, #1a2230 0%, #0f141d 100%)', 'Calm and quiet'], ['graphite', 'Graphite', 'linear-gradient(180deg, #17191d 0%, #0c0d10 100%)', 'Calm and quiet'], ['charcoal', 'Charcoal', 'linear-gradient(180deg, #1e1e22 0%, #121215 100%)', 'Calm and quiet'],
    ['mist', 'Night mist', 'linear-gradient(180deg, #1c2430 0%, #141a24 60%, #10151d 100%)', 'Calm and quiet'], ['steel', 'Steel', 'linear-gradient(180deg, #16202b 0%, #0b1118 100%)', 'Calm and quiet'], ['vignette', 'Soft vignette', 'radial-gradient(ellipse at center, #141c2b 30%, #05070c 100%)', 'Calm and quiet'],
    ['spot', 'Spotlight', 'radial-gradient(circle at 50% 45%, #1a2540 0%, #0a0f1c 60%, #04060b 100%)', 'Calm and quiet'], ['coffee', 'Coffee', 'linear-gradient(180deg, #221a14 0%, #120e0b 100%)', 'Calm and quiet'], ['sand', 'Desert night', 'linear-gradient(180deg, #241f17 0%, #14110c 100%)', 'Calm and quiet'],
    ['ocean', 'Ocean', 'radial-gradient(ellipse at 30% 10%, #0f3a5a 0%, #082238 45%, #030d18 100%)', 'Deep colours'], ['deepsea', 'Deep sea', 'linear-gradient(180deg, #041b2e 0%, #020c17 60%, #01060d 100%)', 'Deep colours'], ['teal', 'Teal lagoon', 'radial-gradient(ellipse at 50% 20%, #0c3b3f 0%, #072426 50%, #021012 100%)', 'Deep colours'],
    ['seaglass', 'Sea glass', 'radial-gradient(ellipse at 50% 0%, #15403f 0%, #0d2727 50%, #071414 100%)', 'Deep colours'], ['forest', 'Forest', 'radial-gradient(ellipse at 50% 0%, #0f3326 0%, #0a1f19 50%, #040b09 100%)', 'Deep colours'], ['emerald', 'Emerald', 'linear-gradient(180deg, #08261d 0%, #04140f 100%)', 'Deep colours'],
    ['pine', 'Pine', 'linear-gradient(180deg, #0f2420 0%, #08120f 100%)', 'Deep colours'], ['olive', 'Olive', 'linear-gradient(180deg, #1d2114 0%, #0e100a 100%)', 'Deep colours'], ['sapphire', 'Sapphire', 'radial-gradient(ellipse at 70% 10%, #1b3a8a 0%, #0b1a45 45%, #040817 100%)', 'Deep colours'],
    ['indigo', 'Indigo', 'linear-gradient(180deg, #161a48 0%, #0b0d28 100%)', 'Deep colours'], ['plum', 'Plum', 'radial-gradient(ellipse at 50% 15%, #3a1638 0%, #1e0c1f 50%, #0a050b 100%)', 'Deep colours'], ['wine', 'Wine', 'linear-gradient(180deg, #2a0f18 0%, #12070b 100%)', 'Deep colours'],
    ['dusk', 'Dusk', 'linear-gradient(180deg, #1b1633 0%, #0f0f22 55%, #070712 100%)', 'Night skies'], ['twilight', 'Twilight', 'linear-gradient(180deg, #23193d 0%, #141530 45%, #0a0e1f 100%)', 'Night skies'], ['lavender', 'Lavender dusk', 'linear-gradient(180deg, #2a2340 0%, #16132a 100%)', 'Night skies'],
    ['sunset', 'After sunset', 'linear-gradient(180deg, #2a1424 0%, #1a1030 50%, #0b0b1a 100%)', 'Night skies'], ['ember', 'Embers', 'radial-gradient(ellipse at 50% 110%, #3a1a0c 0%, #1a0c08 45%, #07050a 100%)', 'Night skies'], ['arctic', 'Arctic night', 'radial-gradient(ellipse at 50% 0%, #163552 0%, #0c1c2e 50%, #060c15 100%)', 'Night skies'],
    ['aurora', 'Aurora', 'radial-gradient(ellipse at 20% 0%, rgba(40,180,140,.28) 0%, transparent 45%), radial-gradient(ellipse at 80% 10%, rgba(110,80,220,.25) 0%, transparent 50%), linear-gradient(180deg, #071522 0%, #03070d 100%)', 'Night skies'],
    ['nebula', 'Nebula', 'radial-gradient(circle at 25% 30%, rgba(170,70,200,.22), transparent 40%), radial-gradient(circle at 75% 60%, rgba(60,120,230,.22), transparent 45%), linear-gradient(180deg, #0a0a1c, #050510)', 'Night skies'],
    ['moon', 'Moonlight', 'radial-gradient(circle at 82% 12%, rgba(200,220,255,.16) 0, transparent 18%), linear-gradient(180deg, #0c1424, #05080f)', 'Night skies'], ['horizon', 'Horizon', 'linear-gradient(180deg, #0a1428 0%, #0d2040 62%, #12305a 64%, #050a14 100%)', 'Night skies'],
    ['gridpaper', 'Grid paper', 'linear-gradient(rgba(126,156,224,.06) 1px, transparent 1px) 0 0 / 24px 24px, linear-gradient(90deg, rgba(126,156,224,.06) 1px, transparent 1px) 0 0 / 24px 24px, #0b111c', 'Textures'],
    ['dots', 'Dot grid', 'radial-gradient(rgba(126,156,224,.09) 1px, transparent 1.3px) 0 0 / 18px 18px, #0a0f19', 'Textures'], ['rain', 'Rain', 'repeating-linear-gradient(100deg, rgba(160,190,230,.03) 0 2px, transparent 2px 14px), linear-gradient(180deg, #101a28, #070b12)', 'Textures'],
    ['linen', 'Dark linen', 'repeating-linear-gradient(0deg, rgba(255,255,255,.018) 0 1px, transparent 1px 3px), repeating-linear-gradient(90deg, rgba(255,255,255,.018) 0 1px, transparent 1px 3px), #12151b', 'Textures'],
    ['custom', 'My own colours', '', 'Yours'],
  ],
  init(){ if (this._on || typeof ChartPatterns === 'undefined') return !!this._on; this._on = true;
    for (const [k, , css] of this.LIST) if (css && !ChartPatterns.BGS[k]) ChartPatterns.BGS[k] = css;
    try { ChartPatterns.applyBg(); } catch(e){}
    /* the settings are drawn when ⚙ is pressed: the gallery takes the Background menu's place each time */
    const src = String(ChartPatterns.panel), panel = ChartPatterns.panel.bind(ChartPatterns); ChartPatterns.panel = (...a) => { const r = panel(...a); try { this.mount(); } catch(e){ console.warn('chart backgrounds', e); } return r; }; ChartPatterns.panel._src = src;
    return true; },
  css(k){ if (k === 'custom'){ const C = ChartPatterns.cfg(); return 'linear-gradient(180deg, ' + C.bgTop + ' 0%, ' + C.bgBottom + ' 100%)'; } return (ChartPatterns.BGS[k] || '') || 'linear-gradient(180deg, #0B1324, #070D18)'; },
  /* a little chart on each thumbnail: candles and a line, the same on all so the background is what you compare */
  MINI: (() => { const c = [[8, 30, 36, 1], [16, 26, 32, 1], [24, 28, 22, -1], [32, 20, 26, 1], [40, 18, 14, -1], [48, 14, 20, 1], [56, 16, 11, -1], [64, 10, 16, 1], [72, 12, 8, -1], [80, 7, 12, 1]];
    return '<svg viewBox="0 0 88 44" preserveAspectRatio="none" aria-hidden="true">' + c.map(([x, a, b, d]) => { const t = Math.min(a, b), h = Math.max(2, Math.abs(a - b)), col = d > 0 ? '#3DDC97' : '#FF6B7A'; return '<line x1="' + x + '" x2="' + x + '" y1="' + (t - 3) + '" y2="' + (t + h + 3) + '" stroke="' + col + '" stroke-width=".8"/><rect x="' + (x - 2.2) + '" y="' + t + '" width="4.4" height="' + h + '" rx=".6" fill="' + col + '"/>'; }).join('') +
      '<polyline points="4,34 20,30 36,25 52,19 68,14 84,9" fill="none" stroke="#FFD778" stroke-width="1" stroke-opacity=".7"/></svg>'; })(),
  mount(){ const P = document.getElementById('patPanel'); if (!P) return; const sel = P.querySelector('select[data-ps="bg"]'); if (!sel || P.querySelector('.cbGal')) return; const cur = ChartPatterns.cfg().bg, E = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    /* every background is in the menu too, so a press goes through the panel's own saving */
    for (const [k, n] of this.LIST) if (!sel.querySelector('option[value="' + k + '"]')){ const o = document.createElement('option'); o.value = k; o.textContent = n; sel.appendChild(o); } sel.value = cur;
    const lab = sel.closest('label') || sel; lab.classList.add('cbHidden');
    const groups = [...new Set(this.LIST.map(x => x[3]))], g = document.createElement('div'); g.className = 'cbGal'; g.setAttribute('role', 'listbox'); g.setAttribute('aria-label', 'Chart background');
    g.innerHTML = '<p class="cbHint">Point at one: the chart shows it. Press: keep it.</p>' + groups.map(gr => '<div class="cbGroup"><small>' + E(gr) + '</small><div class="cbRow">' + this.LIST.filter(x => x[3] === gr).map(([k, n]) => '<button type="button" class="cbT' + (k === cur ? ' on' : '') + '" role="option" aria-selected="' + (k === cur) + '" data-cbg="' + k + '" title="' + E(n) + '"><i style="background:' + E(this.css(k)) + '">' + this.MINI + '</i><span>' + E(n) + '</span></button>').join('') + '</div></div>').join('');
    lab.after(g);
    g.addEventListener('pointerover', e => { const b = e.target.closest('[data-cbg]'); if (!b) return; const w = document.getElementById('mainWrap'); if (w) w.style.background = b.dataset.cbg === 'none' ? '' : this.css(b.dataset.cbg); });
    g.addEventListener('pointerleave', () => { try { ChartPatterns.applyBg(); } catch(e){} });
    g.addEventListener('focusin', e => { const b = e.target.closest('[data-cbg]'); if (!b) return; const w = document.getElementById('mainWrap'); if (w) w.style.background = b.dataset.cbg === 'none' ? '' : this.css(b.dataset.cbg); });
    g.addEventListener('focusout', e => { if (!g.contains(e.relatedTarget)) try { ChartPatterns.applyBg(); } catch(x){} });
    g.addEventListener('click', e => { const b = e.target.closest('[data-cbg]'); if (!b) return; e.preventDefault(); sel.value = b.dataset.cbg; sel.dispatchEvent(new Event('change', { bubbles: true }));
      g.querySelectorAll('[data-cbg]').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-selected', String(on)); }); b.classList.remove('pick'); void b.offsetWidth; b.classList.add('pick'); }); },
};
(function start(n){ if (ChartBg.init() || n > 80) return; setTimeout(() => start(n + 1), 250); })(0);
