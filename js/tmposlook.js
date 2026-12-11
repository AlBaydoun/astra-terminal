/* ASTRA · new look — the open positions on the chart, your way.

   The caret next to the chart's Lines button opens a card with every part of an open position on the chart:

     LINES      the entry, stop, target and trailing lines one by one (the Lines button still hides them all), the
                shaded stop and target zones, and how thick the lines are drawn.
     LABELS     the labels on the left of the lines (the entry's carries its ✕ close), one by one.
     POINTS     the glowing entry, target and stop points: each on or off, their size, the pulse, how many candles
                ahead of the newest one the target and stop sit, and whether they can be dragged.
     BOXES      the text box of each kind of point on or off, and what it says (price, % from the entry, money).
                A double-click on a target or stop point takes its own box off, or puts it back.

   A target or stop point can be pressed and dragged up or down, with the lines on or off: it is the same move as
   dragging its line, so the new level waits in the same confirmation box, and nothing changes until you press
   Apply (or Send to the broker, on a real position) there. This file has no call that sets a level or places,
   changes or closes an order. */
'use strict';
const PosLook = window.PosLook = {
  KEY: 'astra_pos_look', KEYS: { chart: 'astra_pos_look', replay: 'astra_replay_look' }, prof: 'chart', _sp: {},
  DEF: { lineE: true, lineS: true, lineT: true, lineR: true, zoneS: true, zoneT: true, lw: 1,
    lblE: true, lblS: true, lblT: true, lblR: true,
    ptE: true, ptT: true, ptS: true, ptX: true, boxX: true, grab: true, size: 'm', pulse: true, ahead: 6,
    boxE: true, boxT: true, boxS: true, price: true, pct: true, cash: true },
  $: id => document.getElementById(id),
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  on(){ return document.documentElement.dataset.face === 'tm'; },
  /* S() is the live chart's set; S('replay') the Replay's; cs() the one the card is showing */
  S(p){ p = p || 'chart'; if (this._sp[p]) return this._sp[p]; let o = {}; try { o = JSON.parse(localStorage.getItem(this.KEYS[p]) || '{}') || {}; } catch(e){}
    const s = {}; for (const k of Object.keys(this.DEF)) s[k] = typeof o[k] === typeof this.DEF[k] ? o[k] : this.DEF[k];
    s.ahead = Math.max(0, Math.min(40, Math.round(s.ahead))); if (![0.6, 1, 1.6, 2.4].includes(s.lw)) s.lw = 1; if (!['s', 'm', 'l'].includes(s.size)) s.size = 'm';
    s.hide = o.hide && typeof o.hide === 'object' ? o.hide : {}; return (this._sp[p] = s); },
  cs(){ return this.S(this.prof); },
  save(){ try { localStorage.setItem(this.KEYS[this.prof], JSON.stringify(this.cs())); } catch(e){} this.refresh(); },
  refresh(){ try { Draw.redraw(); } catch(e){} try { ChartPlus.later(); } catch(e){} try { if (typeof Replay !== 'undefined' && Replay.V) Replay.draw(); } catch(e){} if (this.card && !this.card.hidden) this.paintCard(); },

  /* ---------- what the chart asks while it draws ---------- */
  hiddenAll(){ try { return typeof ChartPlus !== 'undefined' && ChartPlus.linesHidden(); } catch(e){ return false; } },
  moving(){ const d = typeof PosLines !== 'undefined' ? (PosLines.drag || PosLines.pending) : null; return d ? (d.which === 'sl' ? 'S' : 'T') : ''; },
  lineKind(c){ c = String(c || '').toLowerCase(); return c === '#f6465d' ? 'S' : c === '#2ebd85' ? 'T' : c === '#ffd166' ? 'R' : c === '#8fa3c8' || c === '#ffb03a' ? 'E' : ''; },
  zoneKind(f){ f = String(f || '').replace(/\s/g, ''); return /^rgba\(246,70,93,/.test(f) ? 'S' : /^rgba\(46,189,133,/.test(f) ? 'T' : ''; },
  labelKind(t){ t = String(t || ''); return /^SL /.test(t) ? 'S' : /^TP /.test(t) ? 'T' : /^(REAL )?(BUY|SELL) /.test(t) ? 'E' : 'R'; },
  lineVisible(k){ return !this.hiddenAll() && this.S()['line' + k] !== false; },
  /* the line being moved stays drawn while you move it, whatever is switched off */
  lineOn(k){ return !k ? !this.hiddenAll() : (this.lineVisible(k) || (k !== 'E' && k !== 'R' && k === this.moving())); },
  zoneOn(k){ return !this.hiddenAll() && (!k || this.S()['zone' + k] !== false); },
  labelOn(t){ if (/release, then confirm|waiting for your confirmation/.test(String(t))) return true; return this.S()['lbl' + this.labelKind(t)] !== false; },
  /* the glowing points' layer, dressed for the size, pulse and grab you chose */
  dress(layer, p){ const S = this.S(p); layer.classList.toggle('pkGrab', p !== 'replay' && !!S.grab); layer.classList.toggle('pkS', S.size === 's'); layer.classList.toggle('pkL', S.size === 'l'); layer.classList.toggle('pkCalm', !S.pulse); },

  /* ---------- pressing a target or stop point: the same move as pressing its line ---------- */
  hitOf(key){ if (typeof PosLines === 'undefined' || !/^p[ts]/.test(key)) return null; const which = key[1] === 't' ? 'tp' : 'sl', want = key.slice(2);
    const r = PosLines.shownRows().find(x => x && x.p && x.bot + ':' + x.p.id === want); if (!r || !(r.p[which] > 0)) return null;
    return { bot: r.bot, id: r.p.id, which, price: r.p[which], live: !!r.live, ticket: r.ticket }; },
  CORE: '#mainWrap > .bcnLayer .bcn.target:not(.off) > .bcnCore, #mainWrap > .bcnLayer .bcn.stop:not(.off) > .bcnCore',
  wire(){ if (this._wired) return; this._wired = true;
    document.addEventListener('mousedown', e => { if (e.button !== 0 || !this.on() || !this.S().grab || typeof PosLines === 'undefined') return; const c = e.target.closest && e.target.closest(this.CORE); if (!c) return;
      const h = this.hitOf(c.parentElement.dataset.k), cv = this.$('drawLayer'); if (!h || !cv) return; const r = cv.getBoundingClientRect(), q = c.getBoundingClientRect();
      e.preventDefault(); e.stopPropagation(); this._grab = h; try { PosLines.mousedown(e, q.left + q.width / 2 - r.left, q.top + q.height / 2 - r.top); } finally { this._grab = null; } }, true);
    document.addEventListener('dblclick', e => { if (!this.on()) return; const c = e.target.closest && e.target.closest(this.CORE); if (!c) return; e.preventDefault(); e.stopPropagation();
      const k = c.parentElement.dataset.k, S = this.S(); if (S.hide[k]) delete S.hide[k]; else S.hide[k] = 1; this.save(); }, true);
    document.addEventListener('pointerdown', e => { if (this.card && !this.card.hidden && !this.card.contains(e.target) && !(e.target.closest && e.target.closest('#tmLinesCar, #rpLookBtn'))) this.closeCard(); }, true);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && this.card && !this.card.hidden){ this.closeCard(); const b = this.$('tmLinesCar'); if (b) b.focus(); } }); },

  /* ---------- the card ---------- */
  toggleCard(btn, prof){ prof = prof || 'chart'; if (this.card && !this.card.hidden && this.prof === prof) return this.closeCard(); this.prof = prof; this.openCard(btn); },
  closeCard(){ if (this.card) this.card.hidden = true; const b = this.$('tmLinesCar'); if (b){ b.classList.remove('on'); b.setAttribute('aria-expanded', 'false'); } },
  openCard(btn){ if (!this.card){ const c = document.createElement('div'); c.id = 'plkCard'; c.setAttribute('role', 'dialog'); c.setAttribute('aria-label', 'The positions on the chart'); document.body.appendChild(c); this.card = c;
      c.addEventListener('click', e => this.click(e)); c.addEventListener('input', e => this.input(e)); c.addEventListener('change', e => this.input(e)); }
    this.card.hidden = false; this.paintCard(); if (btn){ btn.classList.add('on'); btn.setAttribute('aria-expanded', 'true'); }
    const r = (btn || document.body).getBoundingClientRect(), w = this.card.offsetWidth || 340, h = this.card.offsetHeight || 500;
    let x = r.right + 8, y = r.top; if (x + w > innerWidth - 8) x = Math.max(8, r.left - w - 8); if (r.width > 60 || x < 8){ x = Math.min(innerWidth - w - 8, Math.max(8, r.left)); y = r.bottom + 8; }
    this.card.style.left = Math.round(x) + 'px'; this.card.style.top = Math.round(Math.max(8, Math.min(innerHeight - h - 8, y))) + 'px';
    const f = this.card.querySelector('button, input'); if (f) f.focus({ preventScroll: true }); },
  chip(k, label, col, title){ const on = this.cs()[k] !== false; return '<button type="button" class="plkChip' + (on ? ' on' : '') + '" style="--c:' + col + '" data-plk="' + k + '" aria-pressed="' + on + '"' + (title ? ' title="' + this.esc(title) + '"' : '') + '><i></i>' + label + '</button>'; },
  seg(k, list){ const v = this.cs()[k]; return '<span class="plkSeg" role="group">' + list.map(([x, l]) => '<button type="button" data-plks="' + k + '" data-v="' + x + '" aria-pressed="' + (v === x) + '"' + (v === x ? ' class="on"' : '') + '>' + l + '</button>').join('') + '</span>'; },
  paintCard(){ if (this.prof === 'replay') return this.paintReplay(); const S = this.cs(), all = this.hiddenAll(), hid = Object.keys(S.hide).length, n = (() => { try { return PosLines.rows().length; } catch(e){ return 0; } })();
    const E = '#8FA3C8', SL = '#FF6B7A', TP = '#3DDC97', TR = '#FFD166';
    this.card.innerHTML = '<header class="plkHead"><b>Positions on the chart</b><span>' + (n ? n + ' open on this chart' : 'none open on this chart now') + '</span><button type="button" class="plkX" data-plkx="1" aria-label="Close" title="Close (Esc)">✕</button></header>' + this.posRow() +
      '<div class="plkBody' + (this.posOff() ? ' dim' : '') + '"><section><h4>Lines <button type="button" class="plkAll' + (all ? '' : ' on') + '" data-plkall="1" aria-pressed="' + !all + '" title="The same as the Lines button: every line and zone at once">' + (all ? 'All off' : 'All on') + '</button></h4>' +
        '<div class="plkChips' + (all ? ' dim' : '') + '">' + this.chip('lineE', 'Entry', E) + this.chip('lineS', 'Stop', SL) + this.chip('lineT', 'Target', TP) + this.chip('lineR', 'Trailing', TR) + '</div>' +
        '<div class="plkChips' + (all ? ' dim' : '') + '">' + this.chip('zoneS', 'Stop zone', SL, 'The red shading between the entry and the stop') + this.chip('zoneT', 'Target zone', TP, 'The green shading between the entry and the target') + '</div>' +
        '<div class="plkRow"><span>Thickness</span>' + this.seg('lw', [[0.6, 'Thin'], [1, 'Normal'], [1.6, 'Bold'], [2.4, 'Heavy']]) + '</div></section>' +
      '<section><h4>Labels on the left</h4><div class="plkChips">' + this.chip('lblE', 'Entry and ✕ close', E) + this.chip('lblS', 'Stop', SL) + this.chip('lblT', 'Target', TP) + this.chip('lblR', 'Trailing', TR) + '</div></section>' +
      '<section><h4>Glowing points</h4><div class="plkChips">' + this.chip('ptE', 'Entry', '#4FD8F7') + this.chip('ptT', 'Target', TP) + this.chip('ptS', 'Stop', SL) + '</div>' +
        '<div class="plkRow"><span>Size</span>' + this.seg('size', [['s', 'Small'], ['m', 'Normal'], ['l', 'Large']]) + '</div>' +
        '<div class="plkRow"><span>Ahead</span><input type="range" min="0" max="40" step="1" value="' + S.ahead + '" data-plkr="ahead" aria-label="How many candles ahead of the newest one the target and stop points sit"><b>' + S.ahead + ' candles</b></div>' +
        '<div class="plkChips">' + this.chip('pulse', 'Pulse', '#4FD8F7', 'The rings that pulse out of each point') + this.chip('grab', 'Drag to move', '#FFD778', 'Press a target or stop point and drag it up or down, as you drag its line') + '</div></section>' +
      '<section><h4>Text boxes of the points</h4><div class="plkChips">' + this.chip('boxE', 'Entry', '#4FD8F7') + this.chip('boxT', 'Target', TP) + this.chip('boxS', 'Stop', SL) + '</div>' +
        '<div class="plkRow"><span>They say</span><span class="plkChips in">' + this.chip('price', 'Price', '#E6EEFF') + this.chip('pct', '% from entry', '#A78BFA') + this.chip('cash', 'Money', '#FFD778') + '</span></div>' +
        (hid ? '<button type="button" class="plkBack" data-plkback="1">Put back ' + hid + ' box' + (hid > 1 ? 'es' : '') + ' you took off a point</button>' : '') + '</section>' +
      '<p class="plkNote">' + (S.grab ? 'Press a glowing <b>target</b> or <b>stop</b> and drag it up or down, with the lines on or off. The new level waits in the same box as a dragged line, and nothing changes until you press Apply there (Send to the broker, on a real position). ' : '') + 'Double-click a target or stop point to take its box off, or to put it back.</p>' +
      '</div><button type="button" class="plkReset" data-plkreset="1">Back to how it came</button>'; },
  /* the whole of the open positions on this chart, shown or hidden (kept per chart, in js/tmchartplus.js) */
  posOff(){ try { return typeof ChartPlus !== 'undefined' && ChartPlus.posOff(); } catch(e){ return false; } },
  posRow(){ const off = this.posOff();
    return '<div class="plkPos' + (off ? ' off' : '') + '"><span><b>Open positions</b><small>' + (off ? 'Hidden on this chart. They stay open; nothing about them changed.' : 'Lines, points, boxes and the trades box on this chart') + '</small></span>' +
      '<span class="plkSeg" role="group" aria-label="Open positions on this chart"><button type="button" data-plkpos="0" aria-pressed="' + !off + '"' + (off ? '' : ' class="on"') + '>Shown</button><button type="button" data-plkpos="1" aria-pressed="' + off + '"' + (off ? ' class="on"' : '') + '>Hidden</button></span></div>'; },
  /* the Replay's trade: an ended trade, so nothing to move; how it is drawn */
  paintReplay(){ const E = '#4FD8F7', SL = '#FF6B7A', TP = '#3DDC97', R = '#7C8BA8', X = '#FFD778';
    this.card.innerHTML = '<header class="plkHead"><b>The trade on the Replay</b><span>how its lines, labels and glowing points are drawn</span><button type="button" class="plkX" data-plkx="1" aria-label="Close" title="Close (Esc)">✕</button></header>' +
      '<section><h4>Lines</h4><div class="plkChips">' + this.chip('lineE', 'Entry', E) + this.chip('lineS', 'Stop', SL) + this.chip('lineT', 'Target', TP) + this.chip('lineR', 'R lines', R, 'The faint lines at 1R and 2R from the entry') + '</div>' +
        '<div class="plkRow"><span>Thickness</span>' + this.seg('lw', [[0.6, 'Thin'], [1, 'Normal'], [1.6, 'Bold'], [2.4, 'Heavy']]) + '</div></section>' +
      '<section><h4>Labels on the lines</h4><div class="plkChips">' + this.chip('lblE', 'Entry', E) + this.chip('lblS', 'Stop', SL) + this.chip('lblT', 'Target', TP) + this.chip('lblR', 'R lines', R) + '</div></section>' +
      '<section><h4>Glowing points</h4><div class="plkChips">' + this.chip('ptE', 'Entry', E) + this.chip('ptT', 'Target', TP) + this.chip('ptS', 'Stop', SL) + this.chip('ptX', 'Exit', X) + '</div>' +
        '<div class="plkRow"><span>Size</span>' + this.seg('size', [['s', 'Small'], ['m', 'Normal'], ['l', 'Large']]) + '</div><div class="plkChips">' + this.chip('pulse', 'Pulse', E, 'The rings that pulse out of each point') + '</div></section>' +
      '<section><h4>Text boxes of the points</h4><div class="plkChips">' + this.chip('boxE', 'Entry', E) + this.chip('boxT', 'Target', TP) + this.chip('boxS', 'Stop', SL) + this.chip('boxX', 'Exit', X) + '</div>' +
        '<div class="plkRow"><span>They say</span><span class="plkChips in">' + this.chip('price', 'Price', '#E6EEFF') + this.chip('pct', '% from entry', '#A78BFA') + this.chip('cash', 'Money', '#FFD778') + '</span></div></section>' +
      '<p class="plkNote">This trade has ended, so there is nothing to move here: these choices change only how the Replay draws it, and the live chart keeps its own.</p>' +
      '<button type="button" class="plkReset" data-plkreset="1">Back to how it came</button>'; },
  click(e){ const t = e.target.closest('button'); if (!t) return; const S = this.cs();
    if (t.dataset.plkx) return this.closeCard();
    if (t.dataset.plkpos){ try { ChartPlus.setPosOff(t.dataset.plkpos === '1'); } catch(e){} return this.refresh(); }
    if (t.dataset.plk){ S[t.dataset.plk] = S[t.dataset.plk] === false; return this.save(); }
    if (t.dataset.plks){ const k = t.dataset.plks, v = t.dataset.v; S[k] = k === 'lw' ? +v : v; return this.save(); }
    if (t.dataset.plkall){ try { ChartPlus.setLines(!this.hiddenAll()); } catch(e){} return this.refresh(); }
    if (t.dataset.plkback){ S.hide = {}; return this.save(); }
    if (t.dataset.plkreset){ const hide = {}; this._sp[this.prof] = Object.assign({}, this.DEF, { hide }); if (this.prof === 'chart'){ try { if (this.hiddenAll()) ChartPlus.setLines(false); } catch(e){} } return this.save(); } },
  input(e){ const t = e.target; if (!t.dataset || !t.dataset.plkr) return; const S = this.cs(); S[t.dataset.plkr] = +t.value; try { localStorage.setItem(this.KEYS[this.prof], JSON.stringify(S)); } catch(e){}
    const b = t.parentElement.querySelector('b'); if (b) b.textContent = t.value + ' candles'; try { ChartPlus.later(); } catch(e){} },
};
PosLook.wire();
