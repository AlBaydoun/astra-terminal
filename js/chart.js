/* ASTRA Terminal — main chart engine (lightweight-charts) with indicator panes + live stream */
const Chart = {
  raw: [],
  main: null, priceSeries: null,
  panes: {},          // 'p1'|'p2'|'p3' -> {el, chart}
  series: {},         // 'indicatorId|seriesKey' -> {s, target}
  sock: null,
  alertLines: [],
  syncing: false,

  /* built from the indicator catalogue, then overlaid with whatever was saved —
     so a new indicator appears with its defaults without wiping your settings */
  settings: (() => {
    const saved = lsGet('astra_ind', {});
    const out = {
      vp: Object.assign({ on: false }, saved.vp || {}),
      patterns: Object.assign({ on: true }, saved.patterns || {}),
    };
    for (const d of INDS) out[d.id] = Object.assign({}, d.def, saved[d.id] || {});
    /* A saved parameter outside the range the catalogue allows is put back to
       the default. The owner's browser had RSI(1), TRIX(1) and MACD(6,1,5) in
       storage — a period of 1 turns the RSI into a 0/100 zigzag — and nothing
       in the app could clear it. Clamping here catches it however it got in. */
    let repaired = false;
    for (const d of INDS){
      for (const prm of (d.params || [])){
        if (prm.kind !== 'num') continue;
        const v = out[d.id][prm.k];
        if (v == null) continue;
        const lo = prm.min != null ? prm.min : -Infinity, hi = prm.max != null ? prm.max : Infinity;
        if (!(typeof v === 'number') || v < lo || v > hi){
          out[d.id][prm.k] = d.def[prm.k];
          repaired = true;
        }
      }
    }
    if (repaired) lsSet('astra_ind', out);
    /* The RSI used to default to purple, and pressing APPLY once wrote that
       colour into the saved settings — so the switch to MetaTrader's DodgerBlue
       never showed. Swap it only where the saved colour IS the old default;
       a colour you picked yourself is left alone. */
    if (out.rsi && out.rsi.colors && out.rsi.colors.l === '#c084fc'){
      out.rsi.colors.l = '#1e90ff';
      lsSet('astra_ind', out);
    }
    return out;
  })(),

  replay: { active: false, selecting: false, playing: false, idx: 0, speed: 2, timer: null },

  compares: lsGet('astra_compare', []),
  cmpColors: ['#ffb03a', '#ff6bd6', '#8b6cff'],
  cmpSeries: {},
  cmpLast: {},

  themeColors(){
    const light = STORE.theme === 'light';
    return {
      text: light ? '#4a5a7c' : '#8fa3c8',
      grid: light ? 'rgba(60,90,160,0.10)' : 'rgba(120,150,220,0.06)',
      border: light ? 'rgba(60,90,160,0.22)' : 'rgba(120,150,220,0.15)',
      crossLabel: light ? '#1d3a5c' : '#0b2740',
    };
  },

  chartOpts(){
    const c = this.themeColors(), ax = axisClock(() => STORE.symbol, () => STORE.tf);
    return {
      autoSize: true,
      localization: ax.localization,
      layout: {
        background: { type: 'solid', color: 'transparent' },
        textColor: c.text,
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: c.grid },
        horzLines: { color: c.grid },
      },
      crosshair: {
        mode: 0,
        vertLine: { color: 'rgba(0,229,255,0.45)', width: 1, labelBackgroundColor: c.crossLabel },
        horzLine: { color: 'rgba(0,229,255,0.45)', width: 1, labelBackgroundColor: c.crossLabel },
      },
      rightPriceScale: { borderColor: c.border },
      timeScale: { borderColor: c.border, timeVisible: true, secondsVisible: false, rightOffset: 6, tickMarkFormatter: ax.timeScale.tickMarkFormatter },
    };
  },

  applyTheme(){
    const c = this.themeColors();
    const opts = {
      layout: { textColor: c.text },
      grid: { vertLines: { color: c.grid }, horzLines: { color: c.grid } },
      crosshair: { vertLine: { labelBackgroundColor: c.crossLabel }, horzLine: { labelBackgroundColor: c.crossLabel } },
      rightPriceScale: { borderColor: c.border },
      timeScale: { borderColor: c.border },
    };
    for (const [, ch] of this.allCharts())
      if (ch) try { ch.applyOptions(opts); } catch(e){}
  },

  makePane(el, showTime){
    const o = this.chartOpts();
    o.timeScale.visible = showTime;
    return LightweightCharts.createChart(el, o);
  },

  init(){
    this.main = LightweightCharts.createChart(document.getElementById('mainChart'), this.chartOpts());
    this.main.timeScale().subscribeVisibleLogicalRangeChange(r => { this.syncFrom('main', r); Draw.redraw(); if (r && r.from < 25) this.loadOlder(); });
    this.main.subscribeCrosshairMove(p => { this.onCross(p); Draw.onMove(p); });
    this.main.subscribeClick(p => {
      if (this.replay.selecting){ this.replayBeginAt(p); return; }
      Draw.onClick(p);
    });
    /* live tick for compare overlays */
    BUS.on('tickers', ch => {
      if (this.replay.active) return;
      for (const sym of this.compares){
        if (ch.indexOf(sym) === -1 || !this.cmpSeries[sym] || this.cmpLast[sym] == null) continue;
        const t = STORE.tickers.get(sym);
        if (t) try { this.cmpSeries[sym].update({ time: this.cmpLast[sym], value: t.last }); } catch(e){}
      }
    });
  },

  syncFrom(which, range){
    if (this.syncing || !range) return;
    this.syncing = true;
    for (const [name, c] of this.allCharts()){
      if (!c || name === which) continue;
      try { c.timeScale().setVisibleLogicalRange(range); } catch(e){}
    }
    this.syncing = false;
  },

  precision(){
    const t = STORE.tickers.get(STORE.symbol);
    const p = t ? t.last : (this.raw.length ? this.raw[this.raw.length - 1].close : 1);
    if (typeof MK !== 'undefined' && MK.group(STORE.symbol) === 'fx') return p >= 50 ? 3 : 5;
    if (p >= 100) return 2;
    if (p >= 1) return 4;
    if (p >= 0.01) return 6;
    return 8;
  },

  /* dataset the chart currently shows (truncated during bar replay) */
  view(){
    return this.replay.active ? this.raw.slice(0, this.replay.idx + 1) : this.raw;
  },

  displayCandles(){
    const v = this.view();
    return STORE.chartType === 'heikin' ? IND.heikinAshi(v) : v;
  },
  priceData(){
    const c = this.displayCandles();
    if (STORE.chartType === 'line' || STORE.chartType === 'area')
      return c.map(x => ({ time: x.time, value: x.close }));
    return c.map(x => ({ time: x.time, open: x.open, high: x.high, low: x.low, close: x.close }));
  },

  rebuildPrice(){
    if (this.priceSeries){ try { this.main.removeSeries(this.priceSeries); } catch(e){} this.priceSeries = null; }
    this.alertLines = [];
    const prec = this.precision();
    const priceFormat = { type: 'price', precision: prec, minMove: Math.pow(10, -prec) };
    const t = STORE.chartType;
    if (t === 'line')
      this.priceSeries = this.main.addLineSeries({ color: CFG.ACCENT, lineWidth: 2, priceFormat });
    else if (t === 'area')
      this.priceSeries = this.main.addAreaSeries({ lineColor: CFG.ACCENT, topColor: 'rgba(0,229,255,0.22)', bottomColor: 'rgba(0,229,255,0)', lineWidth: 2, priceFormat });
    else if (t === 'bars')
      this.priceSeries = this.main.addBarSeries({ upColor: CFG.UP, downColor: CFG.DOWN, priceFormat });
    else
      this.priceSeries = this.main.addCandlestickSeries({ upColor: CFG.UP, downColor: CFG.DOWN, wickUpColor: CFG.UP, wickDownColor: CFG.DOWN, borderVisible: false, priceFormat });
  },

  renderAll(){
    this.rebuildPrice();
    this.priceSeries.setData(this.priceData());
    this.renderIndicators();
    this.renderPatternMarkers();
    this.renderAlertLines();
    this.updateLegend(null);
    setTimeout(() => this.alignScales(), 60);
    Draw.redraw();
  },

  /* candlestick pattern markers (Hammer, Engulfing, Morning star, …) */
  renderPatternMarkers(){
    if (!this.priceSeries) return;
    const S = this.settings.patterns;
    const showable = ['candles', 'heikin', 'bars'].includes(STORE.chartType);
    if (!showable){
      try { this.priceSeries.setMarkers([]); } catch(e){}
      if (typeof ConfluenceOverlay !== 'undefined') ConfluenceOverlay.syncPicker({patterns:0,confluence:0});
      return;
    }
    const v = this.view();
    const markers = [];
    /* Mark the WHOLE loaded history, not just the recent tail. Scrolling left
       used to run past the last 200 candles and the markers simply stopped,
       which made the chart look like the patterns had ended. The detector is
       cheap arithmetic per bar, so the only real cost is how many markers the
       chart is asked to hold — capped below purely to protect the renderer. */
    for (let i = 4; S?.on && typeof PAT !== 'undefined' && i < v.length; i++){
      for (const p of PAT.at(v, i)){
        markers.push({
          time: v[i].time,
          position: p.dir >= 0 ? 'belowBar' : 'aboveBar',
          color: p.dir > 0 ? CFG.UP : p.dir < 0 ? CFG.DOWN : '#8fa3c8',
          shape: p.dir > 0 ? 'arrowUp' : p.dir < 0 ? 'arrowDown' : 'circle',
          text: p.name,
        });
      }
    }
    /* if a very long history produces an enormous number, keep the most recent
       ones rather than dropping the lot */
    if (markers.length > 4000) markers.splice(0, markers.length - 4000);
    const patternCount=markers.length;
    if (typeof ConfluenceOverlay !== 'undefined') markers.push(...ConfluenceOverlay.markers(v));
    if (typeof StratInd !== 'undefined' && StratInd.markers) markers.push(...StratInd.markers(v));
    const jmMarks = typeof JMMarks !== 'undefined' ? JMMarks.markers(v) : [];
    markers.push(...jmMarks);
    /* the label filter (⚑ Filter labels) decides which names are drawn */
    let patShown = patternCount, otherShown = markers.length - patternCount - jmMarks.length;
    if (typeof JMLabelFilter !== 'undefined'){
      const kept = JMLabelFilter.apply([['Candlestick patterns', markers.slice(0, patternCount)], ['Other labels', markers.slice(patternCount, markers.length - jmMarks.length)], ['Signal Labels', jmMarks]]);
      markers.length = 0; markers.push(...kept);
      patShown = JMLabelFilter.shownBy['Candlestick patterns'] || 0; otherShown = JMLabelFilter.shownBy['Other labels'] || 0;
    }
    markers.sort((a,b)=>a.time-b.time);
    /* the whole set, not a tail slice — this line was the real limit */
    try { this.priceSeries.setMarkers(markers); } catch(e){}
    this._markerCount = markers.length;
    if (typeof ConfluenceOverlay !== 'undefined') ConfluenceOverlay.syncPicker({patterns:patShown,confluence:otherShown});
  },

  /* compose a PNG of the chart (panes + drawings) and download it */
  snapshot(){
    try {
      const parts = this.allCharts().map(x => x[1]).map(c => c.takeScreenshot());
      const light = STORE.theme === 'light';
      const w = Math.max(...parts.map(c => c.width));
      const header = 40;
      const h = header + parts.reduce((a, c) => a + c.height, 0);
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = light ? '#eef2fb' : '#04060d';
      ctx.fillRect(0, 0, w, h);
      const t = STORE.tickers.get(STORE.symbol);
      ctx.fillStyle = light ? '#16233f' : '#d6e4ff';
      ctx.font = '700 18px Rajdhani, Segoe UI, sans-serif';
      ctx.fillText('ASTRA  ·  ' + baseAsset(STORE.symbol) + '/USDT  ·  ' + STORE.tf.toUpperCase() +
        (t ? '  ·  ' + fmtPrice(t.last) : '') + '  ·  ' + new Date().toLocaleString(), 12, 26);
      let y = header;
      parts.forEach((c, i) => {
        ctx.drawImage(c, 0, y);
        if (i === 0){ try { ctx.drawImage(Draw.canvas, 0, y, c.width, c.height); } catch(e){} }
        y += c.height;
      });
      const a = document.createElement('a');
      a.download = 'ASTRA_' + STORE.symbol + '_' + STORE.tf + '_' +
        new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.png';
      a.href = cv.toDataURL('image/png');
      a.click();
      toast('Screenshot saved to your Downloads folder', 'ok');
    } catch(e){
      toast('Screenshot failed — ' + e.message, 'error');
    }
  },

  lineData(arr, view){
    const v = view || this.view();
    const out = [];
    for (let i = 0; i < arr.length; i++)
      if (arr[i] != null) out.push({ time: v[i].time, value: arr[i] });
    return out;
  },

  /* ---------- indicator engine ----------
     Every indicator in the catalogue names the window it belongs to: the price
     chart itself, or one of three extra windows. Several indicators can share
     one window. Series are created, moved and destroyed to match. */

  chartFor(target){
    if (target === 'main') return this.main;
    const p = this.panes[target];
    return p ? p.chart : null;
  },

  allCharts(){
    const out = [['main', this.main]];
    for (const k of Object.keys(this.panes)) out.push([k, this.panes[k].chart]);
    return out;
  },

  /* Every window an indicator is drawn in. `targets` (a list) is the new
     form; `target` (one window) is what older layouts saved, and is kept in
     step as the first entry so nothing that still reads it breaks. */
  targetsOf(cfg){
    if (!cfg) return ['main'];
    const known = IND_TARGETS.map(t => t[0]);
    let list = Array.isArray(cfg.targets) ? cfg.targets.filter(t => known.includes(t)) : [];
    if (!list.length) list = [known.includes(cfg.target) ? cfg.target : 'main'];
    return list.filter((t, i) => list.indexOf(t) === i);
  },

  /* Per-window settings. `perWin[window]` holds only what was changed for
     that window (a period, a colour, a level list…); everything else comes
     from the shared settings. Keys that describe the indicator as a whole
     — on/off, which windows, timeframes, the eye — are never per window. */
  SHARED_KEYS: ['on', 'target', 'targets', 'tfs', 'visible', 'hiddenIn', 'perWin'],
  cfgFor(cfg, target){
    const o = cfg && cfg.perWin && cfg.perWin[target];
    if (!o || !Object.keys(o).length) return cfg;
    const out = Object.assign({}, cfg, o);
    if (o.colors) out.colors = Object.assign({}, cfg.colors || {}, o.colors);
    if (o.hidden) out.hidden = Object.assign({}, cfg.hidden || {}, o.hidden);
    return out;
  },
  hasOwnSettings(cfg, target){
    const o = cfg && cfg.perWin && cfg.perWin[target];
    return !!(o && Object.keys(o).length);
  },

  /* hidden with the eye — everywhere (visible:false, the dialog tick) or in
     one window only (hiddenIn[window], the eye in that window's legend) */
  hiddenIn(cfg, target){
    return !cfg || cfg.visible === false || !!(cfg.hiddenIn && cfg.hiddenIn[target]);
  },

  /* which extra windows are needed right now, in fixed order */
  neededPanes(){
    const want = [];
    for (const d of INDS){
      const c = this.settings[d.id];
      if (!c || !c.on) continue;
      for (const t of this.targetsOf(c)) if (t !== 'main' && want.indexOf(t) === -1) want.push(t);
    }
    return IND_TARGETS.map(t => t[0]).filter(t => t !== 'main' && want.indexOf(t) !== -1);
  },

  ensurePanes(){
    const need = this.neededPanes();
    /* drop windows that no longer hold anything */
    for (const key of Object.keys(this.panes)){
      if (need.indexOf(key) !== -1) continue;
      const p = this.panes[key];
      for (const sk of Object.keys(this.series))
        if (this.series[sk].target === key) delete this.series[sk];
      try { p.chart.remove(); } catch(e){}
      p.el.classList.remove('open');
      delete this.panes[key];
    }
    /* build the ones that are missing */
    for (const key of need){
      if (this.panes[key]) continue;
      const el = document.getElementById('pane-' + key);
      if (!el) continue;
      el.classList.add('open');
      const chart = this.makePane(el.querySelector('.paneChart'), false);
      chart.timeScale().subscribeVisibleLogicalRangeChange(r => this.syncFrom(key, r));
      chart.subscribeCrosshairMove(p => this.renderIndLegends(p && p.time != null ? p.time : null));
      this.panes[key] = { el, chart };
    }
    /* name each window after what it holds, and give it the overlay / split
       switch once it is holding more than one thing */
    for (const key of Object.keys(this.panes)){
      const names = INDS.filter(d => this.settings[d.id] && this.settings[d.id].on && this.targetsOf(this.settings[d.id]).includes(key))
        .map(d => d.label);
      const tag = this.panes[key].el.querySelector('.paneTag');
      if (tag) tag.textContent = names.join('  ·  ');
      this.ensureModeBtn(key);
      this.ensurePaneCtl(key);
    }
    this.applyPaneStates();
  },

  /* ---- window buttons: minimise, maximise, close ----
     Minimise folds the window to a strip (its indicators stay switched on and
     keep their settings); maximise gives it most of the chart area; close
     takes its indicators off this window (and switches off any that lived
     nowhere else). Minimise/maximise are remembered; close is a real change
     to the indicator settings. */
  paneState: lsGet('astra_panestate', {}),
  ensurePaneCtl(key){
    const pane = this.panes[key];
    if (!pane || pane.el.querySelector('.paneCtl')) return;
    const ctl = document.createElement('span');
    ctl.className = 'paneCtl';
    ctl.innerHTML = `<button data-pc="min" title="Minimise this window for now">_</button>` +
      `<button data-pc="max" title="Maximise this window">⛶</button>` +
      `<button data-pc="close" title="Close this window (take its indicators off it)">×</button>`;
    ctl.querySelectorAll('button').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation(); e.preventDefault();
      this.paneAction(key, b.dataset.pc);
    }));
    pane.el.appendChild(ctl);
    /* a minimised strip restores on click anywhere on it */
    pane.el.addEventListener('click', e => {
      if (pane.el.classList.contains('paneMin') && !e.target.closest('.paneCtl')) this.paneAction(key, 'restore');
    });
  },
  paneAction(key, what){
    const st = this.paneState;
    if (what === 'close'){
      let changed = 0;
      for (const d of INDS){
        const c = this.settings[d.id];
        if (!c || !c.on) continue;
        const t = this.targetsOf(c);
        if (!t.includes(key)) continue;
        const rest = t.filter(x => x !== key);
        if (rest.length){ c.targets = rest; c.target = rest[0]; }
        else c.on = false;
        changed++;
      }
      delete st[key];
      lsSet('astra_panestate', st); lsSet('astra_ind', this.settings);
      this.renderAll();
      toast(changed ? 'Window closed — ' + changed + ' indicator' + (changed === 1 ? '' : 's') + ' taken off it (add it back from the ƒx list any time)' : 'Window closed', 'info');
      return;
    }
    if (what === 'restore') delete st[key];
    else if (what === 'min') st[key] = st[key] === 'min' ? null : 'min';
    else if (what === 'max'){
      const on = st[key] !== 'max';
      for (const k of Object.keys(st)) if (st[k] === 'max') delete st[k];
      if (on) st[key] = 'max';
    }
    if (!st[key]) delete st[key];
    lsSet('astra_panestate', st);
    this.applyPaneStates();
  },
  applyPaneStates(){
    const st = this.paneState;
    const area = document.getElementById('chartArea');
    let anyMax = false;
    for (const key of ['p1', 'p2', 'p3']){
      const el = document.getElementById('pane-' + key);
      if (!el) continue;
      const s = this.panes[key] ? st[key] : null;
      el.classList.toggle('paneMin', s === 'min');
      el.classList.toggle('paneMax', s === 'max');
      if (s === 'max') anyMax = true;
      const ctl = el.querySelector('.paneCtl');
      if (ctl){
        ctl.querySelector('[data-pc="min"]').textContent = s === 'min' ? '▢' : '_';
        ctl.querySelector('[data-pc="min"]').title = s === 'min' ? 'Restore this window' : 'Minimise this window for now';
        ctl.querySelector('[data-pc="max"]').classList.toggle('on', s === 'max');
        ctl.querySelector('[data-pc="max"]').title = s === 'max' ? 'Back to the normal size' : 'Maximise this window';
      }
    }
    if (area) area.classList.toggle('paneMaxed', anyMax);
    /* the charts measure themselves against their boxes */
    setTimeout(() => {
      try { this.main.applyOptions({}); } catch(e){}
      for (const k of Object.keys(this.panes)) try { this.panes[k].chart.applyOptions({}); } catch(e){}
      if (typeof Draw !== 'undefined'){ Draw.resize(); Draw.redraw(); }
      window.dispatchEvent(new Event('resize'));
    }, 60);
  },

  ensureModeBtn(key){
    const pane = this.panes[key];
    if (!pane) return;
    let btn = pane.el.querySelector('.paneMode');
    if (!btn){
      btn = document.createElement('button');
      btn.className = 'paneMode';
      btn.addEventListener('click', e => {
        e.stopPropagation();
        this.setPaneMode(key, this.modeOf(key) === 'split' ? 'overlay' : 'split');
      });
      pane.el.appendChild(btn);
    }
    /* only worth showing when the window actually holds two different scales */
    const groups = Object.keys((this.assignScales() || {})[key] || {}).length;
    const overlay = this.modeOf(key) === 'overlay';
    btn.style.display = groups > 1 ? 'block' : 'none';
    btn.textContent = overlay ? 'OVERLAY' : 'SPLIT';
    btn.title = overlay
      ? 'Both studies drawn over each other across the whole window, as MetaTrader does. Click to put them in separate bands instead.'
      : 'Each study in its own band. Click to draw them over each other instead.';
    btn.classList.toggle('on', overlay);
  },

  /* Which price scale should this indicator use?
     Indicators that share a natural range (RSI, Stochastic, MFI — all 0–100) sit on
     ONE axis so they can be compared. Anything unbounded (MACD, ATR, OBV…) gets its
     own hidden axis, so a 0–100 line and a 0.18 line can share a window without
     one flattening the other. The first axis in a window is the visible one. */
  scaleKey(def){
    return def.range ? 'r' + def.range.join('_') : 'i' + def.id;
  },

  /* How two indicators share one window.

     OVERLAY (the default, and what MetaTrader does): both are drawn across the
     full height of the window, on top of each other, each fitted to its own
     range. RSI swinging 0–100 and a MACD swinging 0.18 both fill the window and
     can be read together. The visible axis belongs to the first of them.

     SPLIT: each gets its own horizontal band, one above the other. Tidier when
     the two have nothing to do with each other, but the axis numbers then belong
     to a band rather than to the window, so they read oddly.

     Indicators that share a natural range (RSI, Stochastic, MFI — all 0–100)
     always share one scale either way, so they stay directly comparable. */
  paneMode: lsGet('astra_panemode', {}),

  modeOf(target){ return this.paneMode[target] === 'split' ? 'split' : 'overlay'; },

  setPaneMode(target, mode){
    this.paneMode[target] = mode;
    lsSet('astra_panemode', this.paneMode);
    this.renderIndicators();
  },

  slotMargins(slot, total){
    if (total <= 1) return { top: 0.04, bottom: 0.04 };
    const h = 1 / total, gap = 0.03;
    return { top: slot * h + gap, bottom: (total - 1 - slot) * h + gap };
  },

  assignScales(){
    const map = {};                       // target -> {scaleKey -> {id, slot, total}}
    for (const def of INDS){
      const cfg = this.settings[def.id];
      if (!cfg || !cfg.on) continue;
      if (cfg.tfs && cfg.tfs.length && !cfg.tfs.includes(STORE.tf)) continue;
      for (const t of this.targetsOf(cfg)){
        if (t === 'main' || this.hiddenIn(cfg, t)) continue;   /* hidden takes no band */
        const m = map[t] = map[t] || {};
        const key = this.scaleKey(def);
        if (!m[key]){
          const slot = Object.keys(m).length;
          m[key] = { id: slot === 0 ? 'right' : 'ov_' + key, slot, total: 0 };
        }
      }
    }
    for (const [target, groups] of Object.entries(map)){
      const total = Object.keys(groups).length;
      const split = this.modeOf(target) === 'split' && total > 1;
      for (const g of Object.values(groups)){
        g.total = total;
        /* overlay: identical margins for everything, and tight ones, so each study
           runs from the top of the window to the bottom exactly as MetaTrader
           draws it — not inset with padding */
        g.margins = split ? this.slotMargins(g.slot, total) : { top: 0.04, bottom: 0.04 };
      }
    }
    return map;
  },

  /* every render, so adding a second study instantly shrinks the first into its band */
  applyScaleBands(scales){
    for (const [target, groups] of Object.entries(scales)){
      const chart = this.chartFor(target);
      if (!chart) continue;
      for (const g of Object.values(groups))
        try { chart.priceScale(g.id).applyOptions({ scaleMargins: g.margins }); } catch(e){}
    }
  },

  makeSeries(chart, spec, target, def, scaleOverride){
    const over = typeof scaleOverride === 'string' ? { id: scaleOverride } : (scaleOverride || null);
    const scaleId = (spec.scale === 'vol' && target === 'main') ? 'vol'
      : (target === 'main' && def.kind === 'osc') ? 'osc_' + def.id
      : ((over && over.id) || 'right');
    const priceFormat = spec.precision != null
      ? { type: 'price', precision: spec.precision, minMove: Math.pow(10, -spec.precision) }
      : (spec.scale === 'vol' ? { type: 'volume' } : undefined);
    const base = {
      priceScaleId: scaleId,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    };
    /* A FIXED scale, as MetaTrader draws a bounded oscillator: the RSI window is
       always 0 to 100, so its 30 and 70 lines stay put while the line moves.
       Autoscaling zoomed the window to the RSI's recent wander and sent the
       levels drifting up and down — which is what looked wrong. */
    const sc = spec._scale || null;           /* the user's Scale tab, if set */
    if (sc && sc.fixed && isFinite(sc.min) && isFinite(sc.max) && sc.max > sc.min){
      base.autoscaleInfoProvider = () => ({ priceRange: { minValue: sc.min, maxValue: sc.max } });
    } else if ((!sc || sc.fixed !== false) && def && def.fixed && Array.isArray(def.range) && def.range.length === 2){
      const [lo, hi] = def.range;
      base.autoscaleInfoProvider = () => ({ priceRange: { minValue: lo, maxValue: hi } });
    }
    if (priceFormat) base.priceFormat = priceFormat;
    const s = spec.type === 'hist'
      ? chart.addHistogramSeries(Object.assign(base, spec.color ? { color: spec.color } : {}))
      : chart.addLineSeries(Object.assign(base, {
          color: spec.color || def.color || '#8fa3c8',
          lineWidth: spec.width || 1,
          lineStyle: spec.lineStyle || 0,
          /* dotted indicators (Parabolic SAR, Fractals) hide the line and show points */
          lineVisible: !spec.dots,
          pointMarkersVisible: !!spec.dots,
          pointMarkersRadius: spec.radius || 1.6,
        }));
    if (over && over.margins){
      try { chart.priceScale(scaleId).applyOptions({ scaleMargins: over.margins }); } catch(e){}
    } else if (scaleId !== 'right'){
      const margins = spec.margins || { top: 0.72, bottom: 0 };
      try { chart.priceScale(scaleId).applyOptions({ scaleMargins: margins }); } catch(e){}
    }
    /* a level is [price, colour, lineStyle, lineWidth, axisLabel]. MetaTrader's
       levels are dotted (style 1) and print their value on the axis; ASTRA's own
       structural lines (a zero line under a histogram) stay dashed and silent. */
    for (const [price, color, style, width, label] of spec.levels || [])
      try { s.createPriceLine({ price, color, lineWidth: width || 1, lineStyle: style != null ? style : 2,
        axisLabelVisible: !!label, title: '' }); } catch(e){}
    return s;
  },

  ma(closes, cfg){ return (cfg.type === 'sma' ? IND.sma : IND.ema)(closes, cfg.len); },

  /* ---------- Levels and Scale, as in MetaTrader's properties ----------
     cfg.levels      "30,70"  — a comma list, any number of them, any values
     cfg.levelColor  colour for all of them (MT5 lets you set one per level; one
                     colour for the set is what nearly everyone uses)
     cfg.levelStyle  0 solid · 1 dotted · 2 dashed · 3 large dash
     cfg.levelWidth  1–5
     cfg.levelLabels the value printed on the axis, as MT5 does
     cfg.scaleFixed  true = the window is pinned to scaleMin..scaleMax;
                     false = autoscale even for a bounded oscillator;
                     undefined = the catalogue's own default */
  parseLevels(text){
    return String(text == null ? '' : text).split(/[,;\s]+/)
      .map(x => parseFloat(x)).filter(x => isFinite(x));
  },
  applyUserLevels(def, cfg, specs){
    if (!specs || !specs.length) return;
    const lv = this.parseLevels(cfg.levels);
    const color = cfg.levelColor || '#40e0d0';
    const style = cfg.levelStyle != null ? +cfg.levelStyle : 1;
    const width = cfg.levelWidth > 0 ? +cfg.levelWidth : 1;
    const label = cfg.levelLabels !== false;
    if (lv.length){
      const first = specs[0];
      first.levels = (first.levels || []).concat(lv.map(v => [v, color, style, width, label]));
    }
    let sc = null;
    if (cfg.scaleFixed === true)
      sc = { fixed: true, min: parseFloat(cfg.scaleMin), max: parseFloat(cfg.scaleMax) };
    else if (cfg.scaleFixed === false) sc = { fixed: false };
    if (sc) for (const spec of specs) spec._scale = sc;
  },

  /* tickOnly = keep the drawn history, just move the newest point along */
  renderIndicators(tickOnly){
    const v = this.view();
    if (!v.length) return;
    const ctx = {
      v, closes: v.map(c => c.close),
      line: arr => this.lineData(arr, v),
      /* "Apply to" — the price each indicator reads, as in MetaTrader */
      srcOf: cfg => IND.src(v, cfg.src || 'close'),
    };
    this.ensurePanes();

    const scales = this.assignScales();
    this.applyScaleBands(scales);
    const alive = {};
    this.specCache = {};
    for (const def of INDS){
      const cfg = this.settings[def.id];
      if (!cfg || !cfg.on) continue;
      /* an indicator can be restricted to certain timeframes, so a 200-period
         average need not clutter a 1-second chart */
      if (cfg.tfs && cfg.tfs.length && !cfg.tfs.includes(STORE.tf)) continue;
      /* one build per distinct settings set: the shared one, plus one for every
         window that has its own — so RSI(14) in window 1 and RSI(7) in window 2
         are both exactly what their windows asked for */
      const dress = (tcfg) => {
        let specs;
        try { specs = def.build(ctx, tcfg) || []; } catch(e){ return null; }
        const chosen = tcfg.colors || {};
        for (const spec of specs){
          const part = (def.parts || []).find(p => p.key === spec.key);
          spec.color = chosen[spec.key] || spec.color || (part && part.color) || def.color;
          if (tcfg.width) spec.width = tcfg.width;
          if (tcfg.style != null && spec.lineStyle == null) spec.lineStyle = tcfg.style;
        }
        /* MetaTrader's Levels and Scale tabs, for every indicator: the user's
           level list rides on the indicator's first line, and the scale choice
           travels with every line so the window obeys it */
        this.applyUserLevels(def, tcfg, specs);
        return specs;
      };
      const shared = dress(cfg);
      if (!shared) continue;
      this.specCache[def.id] = { def, cfg, specs: shared, byTarget: {} };
      /* the same study can sit in several windows at once — one series per
         window, each keyed by where it lives */
      for (const want of this.targetsOf(cfg)){
      const target = this.chartFor(want) ? want : 'main';
      const chart = this.chartFor(target);
      if (!chart || this.hiddenIn(cfg, target)) continue;
      const tcfg = this.cfgFor(cfg, target);
      const specs = tcfg === cfg ? shared : (dress(tcfg) || []);
      this.specCache[def.id].byTarget[target] = { cfg: tcfg, specs };
      const band = (scales[target] || {})[this.scaleKey(def)] || null;
      const scaleId = (band && band.id) || 'right';
      for (const spec of specs){
        const id = def.id + '|' + spec.key + '@' + target;
        /* individual lines can be switched off (Bollinger middle band, say) */
        if (cfg.hidden && cfg.hidden[spec.key]) continue;
        /* an indicator with nothing to show (e.g. daily pivots on a one-day range)
           gets no series at all rather than an empty one */
        if (!spec.data || !spec.data.length) continue;
        alive[id] = true;
        let entry = this.series[id];
        /* the level lines (RSI 30/70 and friends) are attached when the series
           is created, so an edited level list has to rebuild the series — it
           cannot be patched on afterwards */
        const lvKey = JSON.stringify([spec.levels || [], spec._scale || null]);
        if (entry && (entry.target !== target || entry.scaleId !== scaleId || entry.lvKey !== lvKey)){
          try { this.chartFor(entry.target).removeSeries(entry.s); } catch(e){}   /* moved window, axis or levels */
          entry = null;
        }
        const look = [spec.color, spec.width || 1, spec.lineStyle || 0, spec.dots ? 1 : 0].join('|');
        if (!entry){
          try {
            entry = this.series[id] = { s: this.makeSeries(chart, spec, target, def, band || scaleId), target, look, scaleId, lvKey };
            entry.s.setData(spec.data);
          } catch(e){ delete this.series[id]; }
          continue;
        }
        if (entry.look !== look){                       /* colour / thickness / dash changed */
          entry.look = look;
          try {
            entry.s.applyOptions(spec.type === 'hist' ? { color: spec.color } : {
              color: spec.color, lineWidth: spec.width || 1, lineStyle: spec.lineStyle || 0,
              lineVisible: !spec.dots, pointMarkersVisible: !!spec.dots, pointMarkersRadius: spec.radius || 1.6,
            });
          } catch(e){}
        }
        if (tickOnly){
          const last = spec.data[spec.data.length - 1];
          if (last) { try { entry.s.update(last); } catch(e){} }
        } else {
          try { entry.s.setData(spec.data); } catch(e){}
        }
      }
      }
    }
    /* remove what is no longer switched on */
    for (const id of Object.keys(this.series)){
      if (alive[id]) continue;
      const e = this.series[id];
      const c = this.chartFor(e.target);
      if (c) try { c.removeSeries(e.s); } catch(err){}
      delete this.series[id];
    }
    this.updateTimeAxes();
    this.renderIndLegends();
  },

  /* ---------- live value legends, MetaTrader style ----------
     "RSI(14) 47.32   MACD(12,26,9) 0.18 0.18" above each window, and the
     indicators sitting on the price chart listed under the main legend.
     Values follow the crosshair, or show the newest bar when it is away. */
  paramText(def, cfg){
    const nums = (def.params || []).filter(p => p.kind === 'num').map(p => cfg[p.k]);
    return nums.length ? '(' + nums.join(',') + ')' : '';
  },

  valueAt(data, time){
    if (!data || !data.length) return null;
    if (time == null) return data[data.length - 1].value;
    let lo = 0, hi = data.length - 1;
    if (time <= data[0].time) return data[0].value;
    if (time >= data[hi].time) return data[hi].value;
    while (hi - lo > 1){
      const m = (hi + lo) >> 1;
      if (data[m].time <= time) lo = m; else hi = m;
    }
    return data[lo].value;
  },

  /* prec = the decimals the indicator itself declares (its axis uses the same), used as a cap so
     an RSI reads 45.12 rather than 45.123 and a yearly volatility 59.5 rather than 59.520 */
  fmtInd(x, prec){
    if (x == null || isNaN(x)) return '—';
    const a = Math.abs(x);
    if (a >= 1e6) return fmtNum(x);
    const d = a >= 100 ? 2 : a >= 1 ? 3 : 5, p = typeof prec === 'number' && prec >= 0 ? Math.min(d, prec) : d;
    const s = a >= 1 ? x.toFixed(p) : x.toFixed(p).replace(/0+$/, '').replace(/\.$/, '');
    return s === '-0' ? '0' : s;
  },

  /* the reading in words beside an indicator's value (js/indread.js): its own lines at the candle
     under the crosshair, or at the newest one. A line drawn on one side only (SuperTrend) counts
     as absent on a candle where it has no point. */
  indRead(def, here, time){
    const fn = def.read || (typeof IND_READ !== 'undefined' && IND_READ[def.id]);
    if (typeof fn !== 'function' || !here || !here.specs) return null;
    try {
      const v = this._lgView || this.view(); if (!v.length) return null;
      const at = (d, t) => { let lo = 0, hi = d.length - 1; if (!d.length || t < d[0].time) return -1; if (t >= d[hi].time) return hi;
        while (hi - lo > 1){ const m = (lo + hi) >> 1; if (d[m].time <= t) lo = m; else hi = m; } return lo; };
      const bi = time == null ? v.length - 1 : at(v, time); if (bi < 0) return null; const bt = v[bi].time;
      const S = {}; for (const sp of here.specs) if (sp.data && sp.data.length && !(sp.key in S)) S[sp.key] = sp.data;
      const pt = (k, back) => { const d = S[k]; if (!d) return null; const i = at(d, bt); if (i < 0 || d[i].time !== bt) return null; const j = i - (back || 0); return j >= 0 ? d[j] : null; };
      const val = (k, back) => { const p = pt(k, back); return p && p.value != null && p.value === p.value ? p.value : null; };
      const R = { v: k => val(k, 0), p: (k, b) => val(k, b), raw: k => pt(k, 0), close: v[bi].close, bar: b => v[bi - (b || 0)] || null, cfg: here.cfg, tf: STORE.tf };
      const r = fn(R); return r && r[0] ? r : null;
    } catch(e){ return null; }
  },

  legendFor(target, time){
    const out = [];
    this._lgView = this.view();
    for (const def of INDS){
      const c = this.specCache[def.id];
      if (!c) continue;
      if (!this.targetsOf(c.cfg).includes(target)) continue;
      if (c.cfg.tfs && c.cfg.tfs.length && !c.cfg.tfs.includes(STORE.tf)) continue;
      if (target === 'main' && def.id === 'vol') continue;   // volume already in the main legend
      const hidden = this.hiddenIn(c.cfg, target);
      const here = (c.byTarget && c.byTarget[target]) || { cfg: this.cfgFor(c.cfg, target), specs: c.specs };
      const own = this.hasOwnSettings(c.cfg, target);
      const rd = hidden ? null : this.indRead(def, here, time);
      const vals = (hidden ? '<b class="dim2">hidden</b>' : here.specs.map(sp =>
        `<b style="color:${sp.color}">${esc(this.fmtInd(this.valueAt(sp.data, time), sp.precision))}</b>`).join(' ')) +
        (rd ? ` <em class="ilgRead ${rd[1] || 'flat'}" title="What the reading means at this candle (a description, not a signal to trade)">${esc(rd[0])}</em>` : '');
      out.push(`<span class="ilg${hidden ? ' ilgHidden' : ''}" data-ind="${def.id}" data-indwin="${target}" title="Click to edit ${esc(def.label)}${own ? ' — this window has its own settings' : ''}">` +
        `<i style="color:${here.specs[0] ? here.specs[0].color : 'inherit'}">` +
        `${esc(def.short || def.label)}${esc(this.paramText(def, here.cfg))}${own ? '<u class="ilgOwn" title="Own settings in this window">*</u>' : ''}</i> ${vals}` +
        `<b class="ilgEye" data-indeye="${def.id}" data-indwin="${target}" title="${hidden ? 'Show again here' : 'Hide here for now (keeps its settings)'}">${hidden ? '◌' : '◉'}</b>` +
        `<b class="ilgX" data-indoff="${def.id}" data-indwin="${target}" title="Remove from this window">×</b></span>`);
    }
    return out.join('');
  },

  /* clicking a legend opens that indicator's own properties, and the small x
     takes it off the chart — the way every charting package behaves */
  bindLegendClicks(){
    if (this._legendBound) return;
    this._legendBound = true;
    document.addEventListener('click', e => {
      const eye = e.target.closest && e.target.closest('[data-indeye]');
      if (eye){
        e.stopPropagation();
        const cfg = this.settings[eye.dataset.indeye], win = eye.dataset.indwin || 'main';
        if (cfg){
          if (cfg.visible === false){
            /* hidden everywhere by the dialog: showing it here shows it here only */
            cfg.visible = true;
            cfg.hiddenIn = {};
            for (const t of this.targetsOf(cfg)) if (t !== win) cfg.hiddenIn[t] = true;
          } else {
            cfg.hiddenIn = Object.assign({}, cfg.hiddenIn || {});
            if (cfg.hiddenIn[win]) delete cfg.hiddenIn[win]; else cfg.hiddenIn[win] = true;
          }
          lsSet('astra_ind', this.settings); this.renderAll();
        }
        return;
      }
      const off = e.target.closest && e.target.closest('[data-indoff]');
      if (off){
        e.stopPropagation();
        const cfg = this.settings[off.dataset.indoff];
        if (cfg){
          /* drawn in several windows: the × takes it out of this one only */
          const rest = this.targetsOf(cfg).filter(t => t !== off.dataset.indwin);
          if (off.dataset.indwin && rest.length){ cfg.targets = rest; cfg.target = rest[0]; }
          else cfg.on = false;
          lsSet('astra_ind', this.settings); this.renderAll();
        }
        return;
      }
      const tag = e.target.closest && e.target.closest('.ilg[data-ind]');
      if (tag && typeof App !== 'undefined' && App.openIndProps) App.openIndProps(tag.dataset.ind, tag.dataset.indwin || 'main');
    });
  },

  renderIndLegends(time){
    this.bindLegendClicks();
    if (!this.specCache) return;
    for (const key of Object.keys(this.panes)){
      const tag = this.panes[key].el.querySelector('.paneTag');
      if (tag) tag.innerHTML = this.legendFor(key, time);
    }
    const el = document.getElementById('indLegend');
    if (el) el.innerHTML = this.legendFor('main', time);
  },

  updateTimeAxes(){
    const charts = this.allCharts();
    const lastKey = charts[charts.length - 1][0];
    for (const [key, c] of charts)
      try { c.applyOptions({ timeScale: { visible: key === lastKey } }); } catch(e){}
  },

  alignScales(){
    try {
      const charts = this.allCharts().map(x => x[1]);
      let w = 0;
      charts.forEach(c => { w = Math.max(w, c.priceScale('right').width()); });
      if (w > 0) charts.forEach(c => c.applyOptions({ rightPriceScale: { minimumWidth: w } }));
    } catch(e){}
  },

  /* --- data loading + live stream --- */
  async load(){
    const spin = document.getElementById('chartLoading');
    const sym = STORE.symbol, tf = STORE.tf, request = this.loadRequest = (this.loadRequest || 0) + 1;
    if (typeof MarketSources !== 'undefined' && !MarketSources.allowed(sym)){
      this.raw = []; this.renderAll();
      this.resub(); spin.classList.remove('show');
      document.getElementById('legend').textContent = 'Connect JustMarkets or choose an enabled instrument in Market settings.';
      return;
    }
    this._fold = null;
    /* second-by-second candles exist only where we get a real tick stream */
    if (CFG.SUB_MINUTE.includes(STORE.tf)){
      const route = typeof Feed !== 'undefined' ? Feed.route(STORE.symbol) : { kind: 'binance' };
      if (route.kind === 'proxy'){
        toast(baseAsset(STORE.symbol) + ' has no second-by-second data from the public feed — showing 1 minute. Run the MT5 bridge for seconds.', 'warn');
        STORE.tf = '1m';
        localStorage.setItem(PCK('astra_tf'), STORE.tf);
        App.renderTfPills();
      }
    }
    spin.classList.add('show');
    try {
      const data = await API.klines(sym, tf);
      if (request !== this.loadRequest || sym !== STORE.symbol || tf !== STORE.tf ||
          (typeof MarketSources !== 'undefined' && !MarketSources.allowed(sym))) return;
      this.raw = data;
    } catch(e){
      if (request !== this.loadRequest || (typeof MarketSources !== 'undefined' && !MarketSources.allowed(sym))) return;
      toast('Could not load chart data — ' + e.message, 'error');
      spin.classList.remove('show');
      return;
    }
    spin.classList.remove('show');
    /* a fresh chart briefly inherits the old view (maybe at the far left) before it jumps to the
       newest candles - no history may be fetched for that moment, only when YOU scroll */
    this._noOlder = true;
    this.renderAll();
    const n = this.raw.length;
    try { this.main.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 160), to: n + 8 }); } catch(e){}
    setTimeout(() => { this._noOlder = false; }, 400);
    this.resub();
    Draw.loadFor(STORE.symbol);
    this.loadCompares();
    BUS.emit('symbol', STORE.symbol);
  },

  /* ---------- older history, loaded as you scroll left ----------
     The chart opens with the newest 1000 candles. Reaching the left edge fetches the
     1000 before them, again and again, until the broker has no more (or MAX_BARS).
     Bridge: candles from a start date to now, the part we already have is dropped.
     Binance: the 1000 candles before the oldest one. Everything else (the public
     data service, 1s/30s candles) has no deeper history - said once, then quiet. */
  MAX_BARS: 50000,
  async loadOlder(){
    if (this._older || this._noOlder || (this.replay && this.replay.active) || !this.raw.length) return;
    const sym = STORE.symbol, tf = STORE.tf, key = sym + '|' + tf;
    if (this._olderDone === key) return;
    const route = typeof Feed !== 'undefined' ? Feed.route(sym) : { kind: 'binance', addr: sym };
    const stop = msg => { this._olderDone = key; if (msg) toast(msg, 'info'); };
    if (CFG.SUB_MINUTE.includes(tf) || !['bridge', 'binance'].includes(route.kind)) return stop('');
    if (this.raw.length >= this.MAX_BARS) return stop('History limit reached: ' + this.raw.length.toLocaleString() + ' candles are loaded on this chart.');
    this._older = true;
    const legend = document.getElementById('legend');
    try {
      const first = this.raw[0], n = this.raw.length;
      let older;
      if (route.kind === 'binance') older = await API.binanceKlines(route.addr, tf, 1000, first.rawTime * 1000 - 1);
      else {
        /* seconds per candle as this market really trades (nights and weekends included) */
        const per = (this.raw[n - 1].rawTime - first.rawTime) / Math.max(1, n - 1);
        older = await Feed.klines(sym, tf, 60000, { from: Math.floor(first.rawTime - 1000 * per) });
      }
      if (sym !== STORE.symbol || tf !== STORE.tf || !this.raw.length) return;
      older = (older || []).filter(c => c.rawTime < this.raw[0].rawTime);
      if (!older.length) return stop('That is all the history the broker has for ' + baseAsset(sym) + ' on ' + tf + '.');
      const k = older.length, ts = this.main.timeScale(), range = ts.getVisibleLogicalRange();
      this.raw = older.concat(this.raw);
      this.renderAll();
      /* the view stays exactly where you were looking - the new candles sit to its left */
      if (range) try { ts.setVisibleLogicalRange({ from: range.from + k, to: range.to + k }); } catch(e){}
      if (legend && typeof toast === 'function' && !this._olderToasted){ this._olderToasted = true; toast('Loading older candles as you scroll back…', 'info'); }
      BUS.emit('history', { sym, tf, added: k, total: this.raw.length });
    } catch(e){
      stop('Could not load older candles: ' + e.message);
    } finally { this._older = false; }
  },

  resub(){
    if (this.sock){ this.sock.close(); this.sock = null; }
    if (this.pollTimer){ clearInterval(this.pollTimer); this.pollTimer = null; }
    if (this.quoteTimer){ clearInterval(this.quoteTimer); this.quoteTimer = null; }
    /* anything without a public stream is polled: fast price ticks + slower full candles.
       The MT5 bridge is on this machine, so it can be polled about once a second. */
    const route = typeof Feed !== 'undefined' ? Feed.route(STORE.symbol) : { kind: 'binance' };
    if (route.kind === 'disabled') return;
    if (route.kind !== 'binance'){
      BUS.emit('ws', { label: 'symbol', up: true, mode: 'poll' });
      const fast = route.kind === 'bridge' ? 1000 : 6000;
      this.quoteTimer = setInterval(() => this.quoteTick(), fast);
      this.pollTimer = setInterval(() => this.pollUpdate(), route.kind === 'bridge' ? 20000 : 60000);
      this.quoteTick();
      return;
    }
    const s = (route.addr || STORE.symbol).toLowerCase();
    /* 30-second candles are folded from the 1-second stream */
    const wsTf = STORE.tf === '30s' ? '1s' : STORE.tf;
    this.sock = new Sock(
      [`${s}@kline_${wsTf}`, `${s}@depth20@1000ms`, `${s}@aggTrade`],
      (d, stream) => {
        if (stream.includes('@kline')) this.onKline(d);
        else if (stream.includes('@depth')) Book.onDepth(d);
        else if (stream.includes('@aggTrade')) Book.onTrade(d);
      }, 'symbol');
  },

  /* pull just the price and move the running candle — keeps the numbers alive
     between full candle refreshes instead of freezing for a minute */
  async quoteTick(){
    if (this.replay.active || !this.raw.length) return;
    const sym = STORE.symbol;
    let q;
    try { q = (await Feed.quotes([sym]))[0]; } catch(e){ return; }
    if (!q || sym !== STORE.symbol || !(q.last > 0)) return;
    const t = STORE.tickers.get(sym) || {};
    Object.assign(t, {
      last: q.last, open: q.prev != null ? q.prev : t.open,
      high: q.high != null ? q.high : t.high, low: q.low != null ? q.low : t.low,
      pct: q.pct != null ? q.pct : t.pct,
    });
    STORE.tickers.set(sym, t);
    const c = this.raw[this.raw.length - 1];
    if (c.close !== q.last){
      c.close = q.last;
      if (q.last > c.high) c.high = q.last;
      if (q.last < c.low) c.low = q.last;
      this.tickUpdate(c);
    }
    this.updateLegend(null);
    BUS.emit('tickers', [sym]);
  },

  /* refresh the tail of a polled (non-crypto) chart */
  async pollUpdate(){
    if (this.replay.active) return;
    const sym = STORE.symbol, tf = STORE.tf;
    let fresh;
    try { fresh = await API.klines(sym, tf); }
    catch(e){ return; }
    if (sym !== STORE.symbol || tf !== STORE.tf || !fresh.length) return;
    /* the refresh brings the newest candles only - older history you scrolled into stays */
    const f0 = fresh[0].time, keep = this.raw.filter(c => c.time < f0);
    this.raw = keep.concat(fresh);
    this.priceSeries.setData(this.priceData());
    this.renderIndicators();
    this.renderPatternMarkers();
    this.updateLegend(null);
    Draw.redraw();
    BUS.emit('candleClose', { sym, tf });
  },

  onKline(d){
    const k = d.k;
    if (!k || !this.raw.length) return;
    let c = { rawTime: k.t / 1000, time: k.t / 1000 + TZ_OFF, open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v, quoteVol: +k.q, takerBuy: k.V != null ? +k.V : undefined };
    /* fold the 1-second stream into the running 30-second candle.
       Each second can be re-sent while it is still open, so volumes are kept
       per second and summed — never added twice. */
    if (STORE.tf === '30s'){
      const sec = c.rawTime;
      const slot = Math.floor(sec / 30) * 30;
      const last = this.raw[this.raw.length - 1];
      if (!this._fold || this._fold.slot !== slot)
        this._fold = { slot, open: c.open, high: c.high, low: c.low, secs: {}, qsecs: {}, tsecs: {} };
      if (last && last.rawTime === slot && this._fold.slot === slot){
        this._fold.high = Math.max(this._fold.high, c.high);
        this._fold.low = Math.min(this._fold.low, c.low);
      }
      this._fold.secs[sec] = c.volume;
      this._fold.qsecs[sec] = c.quoteVol;
      this._fold.tsecs[sec] = c.takerBuy;
      let vol = 0, qvol = 0, tb = 0;
      for (const s in this._fold.secs){ vol += this._fold.secs[s]; qvol += this._fold.qsecs[s]; tb += this._fold.tsecs[s] || 0; }
      c = {
        rawTime: slot, time: slot + TZ_OFF,
        open: this._fold.open,
        high: Math.max(this._fold.high, c.high),
        low: Math.min(this._fold.low, c.low),
        close: c.close, volume: vol, quoteVol: qvol, takerBuy: c.takerBuy != null ? tb : undefined,
      };
      this._fold.high = c.high; this._fold.low = c.low;
    }
    const last = this.raw[this.raw.length - 1];
    let isNew = false;
    if (last && last.time === c.time) this.raw[this.raw.length - 1] = c;
    else if (!last || c.time > last.time){ this.raw.push(c); isNew = true; if (this.raw.length > 1600 && !this.replay.active) this.raw.shift(); }
    else return;
    if (this.replay.active) return; // keep data fresh silently; replay owns the screen
    if (isNew || k.x){
      this.priceSeries.setData(this.priceData());
      this.renderIndicators();
      this.renderPatternMarkers();
      if (isNew) this.refreshComparesSoon();
      Draw.redraw();
      if (k.x) BUS.emit('candleClose', { sym: STORE.symbol, tf: STORE.tf });
    } else {
      this.tickUpdate(c);
    }
    this.updateLegend(null);
  },

  tickUpdate(c){
    const t = STORE.chartType;
    try {
      if (t === 'line' || t === 'area') this.priceSeries.update({ time: c.time, value: c.close });
      else if (t === 'heikin'){
        const ha = IND.heikinAshi(this.raw);
        const h = ha[ha.length - 1];
        this.priceSeries.update({ time: h.time, open: h.open, high: h.high, low: h.low, close: h.close });
      }
      else this.priceSeries.update({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close });

      this.renderIndicators(true);
      this.renderIndLegends();
    } catch(e){ console.warn('tick update', e); }
  },

  /* --- legend + crosshair --- */
  updateLegend(hover){
    if (typeof ConfluenceOverlay !== 'undefined') ConfluenceOverlay.panel();
    const el = document.getElementById('legend');
    const disp = this.displayCandles();
    const c = hover || (disp.length ? disp[disp.length - 1] : null);
    if (!c){ el.innerHTML = ''; return; }
    const chg = c.close - c.open;
    const pct = c.open ? chg / c.open * 100 : 0;
    const cls = chg >= 0 ? 'up' : 'down';
    const st = typeof Feed !== 'undefined' ? Feed.status(STORE.symbol) : { cls: 'live', label: 'LIVE', tip: '' };
    const route = typeof Feed !== 'undefined' ? Feed.route(STORE.symbol) : { kind: 'binance', addr: STORE.symbol };
    const srcName = route.kind === 'bridge' ? BROKER.name
      : route.kind === 'binance' ? 'BINANCE' : String(route.addr).toUpperCase();
    el.innerHTML =
      `<span class="lgSym">${esc(baseAsset(STORE.symbol))}${typeof MK !== 'undefined' && MK.isCrypto(STORE.symbol) ? '<i>/USDT</i>' : ''}</span>` +
      `<span class="lgTag">${esc(STORE.tf.toUpperCase())}</span>` +
      `<span class="lgTag dim" title="Where this price comes from">${esc(srcName)}</span>` +
      `<span class="fdTag ${st.cls}" title="${esc(st.tip)}">${esc(st.label)}</span>` +
      (() => { const w = candleWhen(realStart(STORE.symbol, c.time - TZ_OFF, tfSeconds(STORE.tf)), tfSeconds(STORE.tf)); return w ? `<span class="lgWhen" title="${esc(hover ? 'When this candle took place (' + Clock.name() + (w.utc ? '; ' + w.utc + ' at its start' : '') + ')' : 'The newest candle — hover any candle to see when it took place')}">🕒 <b>${esc(w.day)}</b>${w.span ? ' ' + esc(w.span) : ''}</span>` : ''; })() +
      `<span class="lgOhlc">O <b class="${cls}">${fmtPrice(c.open)}</b> H <b class="${cls}">${fmtPrice(c.high)}</b> L <b class="${cls}">${fmtPrice(c.low)}</b> C <b class="${cls}">${fmtPrice(c.close)}</b></span>` +
      `<span class="lgChg ${cls}">${(chg >= 0 ? '+' : '') + fmtPrice(chg)} (${fmtPct(pct)})</span>` +
      (c.volume != null ? `<span class="lgVol">Vol <b>${fmtNum(c.volume)}</b></span>` : '');
  },

  onCross(p){
    this.renderIndLegends(p && p.time != null ? p.time : null);
    if (!p || !p.time || !p.seriesData || !this.priceSeries){ this.updateLegend(null); return; }
    const sd = p.seriesData.get(this.priceSeries);
    if (sd && sd.open !== undefined){
      const rawC = this.raw.find(x => x.time === p.time);
      this.updateLegend({ ...sd, volume: rawC ? rawC.volume : null });
    } else this.updateLegend(null);
  },

  /* --- compare overlay (percent scale while active) --- */
  async addCompare(sym){
    if (sym === STORE.symbol){ toast('That is already the main chart symbol', 'warn'); return; }
    if (this.compares.includes(sym)) return;
    if (this.compares.length >= 3){ toast('Maximum 3 compare symbols', 'warn'); return; }
    this.compares.push(sym);
    lsSet('astra_compare', this.compares);
    await this.loadCompare(sym);
    this.applyCompareMode();
    this.renderCmpChips();
    toast('Comparing with ' + baseAsset(sym) + ' — scale switched to %', 'ok');
  },

  async loadCompare(sym){
    if (typeof MarketSources !== 'undefined' && !MarketSources.allowed(sym)) return;
    let data;
    try { data = await API.klines(sym, STORE.tf); }
    catch(e){ if (typeof MarketSources === 'undefined' || MarketSources.allowed(sym)) toast('Could not load ' + baseAsset(sym), 'error'); return; }
    if (typeof MarketSources !== 'undefined' && !MarketSources.allowed(sym)) return;
    if (!this.compares.includes(sym)) return;
    let s = this.cmpSeries[sym];
    if (!s){
      s = this.cmpSeries[sym] = this.main.addLineSeries({
        color: this.cmpColors[this.compares.indexOf(sym) % this.cmpColors.length],
        lineWidth: 1, priceScaleId: 'right',
        priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: false,
        title: baseAsset(sym),
      });
    }
    s.setData(data.map(c => ({ time: c.time, value: c.close })));
    this.cmpLast[sym] = data.length ? data[data.length - 1].time : null;
  },

  removeCompare(sym){
    this.compares = this.compares.filter(x => x !== sym);
    lsSet('astra_compare', this.compares);
    if (this.cmpSeries[sym]){
      try { this.main.removeSeries(this.cmpSeries[sym]); } catch(e){}
      delete this.cmpSeries[sym];
      delete this.cmpLast[sym];
    }
    this.applyCompareMode();
    this.renderCmpChips();
  },

  applyCompareMode(){
    try { this.main.priceScale('right').applyOptions({ mode: this.compares.length ? 2 : 0 }); } catch(e){}
  },

  async loadCompares(){
    this.compares = this.compares.filter(s => s !== STORE.symbol);
    lsSet('astra_compare', this.compares);
    for (const sym of Object.keys(this.cmpSeries)){
      if (!this.compares.includes(sym)){
        try { this.main.removeSeries(this.cmpSeries[sym]); } catch(e){}
        delete this.cmpSeries[sym]; delete this.cmpLast[sym];
      }
    }
    for (const sym of [...this.compares]) await this.loadCompare(sym);
    this.applyCompareMode();
    this.renderCmpChips();
  },

  refreshComparesSoon(){
    if (!this.compares.length || this._cmpTimer) return;
    this._cmpTimer = setTimeout(() => {
      this._cmpTimer = null;
      for (const sym of [...this.compares]) this.loadCompare(sym);
    }, 2500);
  },

  renderCmpChips(){
    const host = document.getElementById('cmpChips');
    if (!host) return;
    host.innerHTML = this.compares.filter(s => typeof MarketSources === 'undefined' || MarketSources.allowed(s)).map((s, i) =>
      `<span class="cmpChip" style="--c:${this.cmpColors[i % this.cmpColors.length]}">vs ${esc(baseAsset(s))}<button data-sym="${esc(s)}" title="Remove">×</button></span>`).join('');
    host.querySelectorAll('button').forEach(b =>
      b.addEventListener('click', () => this.removeCompare(b.dataset.sym)));
  },

  setComparesVisible(v){
    Object.values(this.cmpSeries).forEach(s => { try { s.applyOptions({ visible: v }); } catch(e){} });
  },

  /* --- bar replay --- */
  replayStart(){
    if (this.replay.active){ this.replayExit(); return; }
    if (this.raw.length < 50){ toast('Not enough data for replay', 'warn'); return; }
    this.replay.selecting = true;
    document.getElementById('replayBtn').classList.add('active');
    document.getElementById('mainWrap').classList.add('drawing');
    toast('Replay: click a candle to choose the starting point', 'info');
  },

  replayBeginAt(p){
    this.replay.selecting = false;
    document.getElementById('mainWrap').classList.remove('drawing');
    if (!p || !p.point){ this.replayExit(); return; }
    const time = this.main.timeScale().coordinateToTime(p.point.x);
    if (time == null){ this.replayExit(); return; }
    let idx = this.raw.findIndex(c => c.time >= time);
    if (idx < 10) idx = 10;
    this.replay.active = true;
    this.replay.idx = idx;
    this.replay.playing = false;
    this.setComparesVisible(false);
    try { this.main.priceScale('right').applyOptions({ mode: 0 }); } catch(e){}
    document.getElementById('replayBar').classList.add('show');
    this.replayRender();
    toast('Replay started — press play or step forward', 'ok');
  },

  replayRender(){
    this.priceSeries.setData(this.priceData());
    this.renderIndicators();
    this.renderPatternMarkers();
    this.updateLegend(null);
    this.updateReplayUI();
    Draw.redraw();
  },

  replayStep(){
    if (!this.replay.active) return;
    if (this.replay.idx >= this.raw.length - 1){ this.replayPause(); toast('Replay reached the live edge', 'info'); return; }
    this.replay.idx++;
    const v = this.view();
    const c = STORE.chartType === 'heikin' ? IND.heikinAshi(v)[v.length - 1] : v[v.length - 1];
    if (STORE.chartType === 'line' || STORE.chartType === 'area')
      this.priceSeries.update({ time: c.time, value: c.close });
    else
      this.priceSeries.update({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close });
    this.renderIndicators();
    this.renderPatternMarkers();
    this.updateLegend(null);
    this.updateReplayUI();
  },

  replayTogglePlay(){
    if (!this.replay.active) return;
    if (this.replay.playing) this.replayPause();
    else {
      this.replay.playing = true;
      this.replay.timer = setInterval(() => this.replayStep(), 1000 / this.replay.speed);
      this.updateReplayUI();
    }
  },
  replayPause(){
    this.replay.playing = false;
    clearInterval(this.replay.timer);
    this.updateReplayUI();
  },
  replaySetSpeed(s){
    this.replay.speed = s;
    if (this.replay.playing){
      clearInterval(this.replay.timer);
      this.replay.timer = setInterval(() => this.replayStep(), 1000 / s);
    }
  },
  replayExit(){
    this.replayPause();
    this.replay.active = false;
    this.replay.selecting = false;
    document.getElementById('replayBar').classList.remove('show');
    document.getElementById('replayBtn').classList.remove('active');
    document.getElementById('mainWrap').classList.remove('drawing');
    this.setComparesVisible(true);
    this.applyCompareMode();
    this.renderAll();
    try { this.main.timeScale().scrollToRealTime(); } catch(e){}
  },
  updateReplayUI(){
    const c = this.raw[this.replay.idx];
    if (!c) return;
    document.getElementById('rpPos').textContent =
      ((w => w ? w.full : new Date(c.rawTime * 1000).toLocaleString())(candleWhen(realStart(STORE.symbol, c.rawTime, tfSeconds(STORE.tf)), tfSeconds(STORE.tf)))) + '  ·  bar ' + (this.replay.idx + 1) + '/' + this.raw.length;
    document.getElementById('rpPlay').textContent = this.replay.playing ? '⏸' : '▶';
  },

  /* --- alert price lines --- */
  renderAlertLines(){
    if (!this.priceSeries) return;
    this.alertLines.forEach(l => { try { this.priceSeries.removePriceLine(l); } catch(e){} });
    this.alertLines = [];
    if (typeof Alerts === 'undefined') return;
    Alerts.list.filter(a => a.symbol === STORE.symbol && a.active).forEach(a => {
      this.alertLines.push(this.priceSeries.createPriceLine({
        price: a.price, color: '#ffb03a', lineWidth: 1, lineStyle: 2,
        title: 'alert ' + (a.cond === 'above' ? '≥' : '≤'),
      }));
    });
  },
};
