/* ASTRA Terminal — the research-backed indicators.

   Most chart indicators are popular; few have evidence that survives trading costs, testing many
   rules at once and new data (Sullivan, Timmermann & White 1999; Bajgrowicz & Scaillet 2012).
   ASTRA's own research court (timurila/research/signals.json: 266 markets, 2.8 million candles,
   spread paid) benched all of its one-off entry signals at a five-candle horizon as well. What the
   published research does support is narrower, and these indicators draw exactly that:

     TREND STRENGTH        time-series momentum: the past return over about 1, 3 and 12 months, in
                           units of the market's own volatility (Moskowitz, Ooi & Pedersen 2012;
                           Hurst, Ooi & Pedersen 2017; crypto: Liu & Tsyvinski 2021). The evidence
                           is over weeks to months, not minutes.
     REALIZED VOLATILITY   volatility clusters, so recent volatility forecasts the next (Engle 1982;
                           Bollerslev 1986; Corsi 2009) — the size of moves, not their direction.
                           Estimators: Yang–Zhang 2000, Garman–Klass 1980, Parkinson 1980 (range
                           estimators are efficient: Alizadeh, Brandt & Diebold 2002) and close-to-
                           close; the RiskMetrics EWMA forecast (λ 0.94).
     CVD, BUY/SELL PRESSURE who was the aggressor: volume bought at market minus volume sold at
                           market. Order flow explains much of a price move as it happens (Evans &
                           Lyons 2002; Cont, Kukanov & Stoikov 2014); evidence that it forecasts the
                           next move is weaker. Needs Binance's taker-buy volume; broker (MT5)
                           candles carry tick counts only.

   Everything here is arithmetic on closed and forming candles; nothing places an order. The
   reading beside each value (js/indread.js style) describes the indicator, it is not a signal. */
'use strict';
(function(root){
  const NaNs = n => new Float64Array(n).fill(NaN);
  const ok = x => typeof x === 'number' && x - x === 0;          /* a real, finite number */
  const clip = (x, a, b) => Math.max(a, Math.min(b, x));
  const YEAR = 365.25 * 86400;

  /* seconds per candle as this market really trades (weekends and nights included), so a
     yearly figure means a calendar year on every market and timeframe */
  function perBar(v){ const n = v.length; if (n < 2) return 0; const a = v[0].rawTime != null ? v[0].rawTime : v[0].time, b = v[n - 1].rawTime != null ? v[n - 1].rawTime : v[n - 1].time; return (b - a) / (n - 1); }

  /* ---------------- time-series momentum ---------------- */
  /* EWMA variance of one-candle log returns, centre of mass 60 candles as in Moskowitz, Ooi &
     Pedersen; seeded with the plain variance of the first 20 returns */
  function ewmaVar(c, com){
    const n = c.length, out = NaNs(n), lam = com / (com + 1); if (n < 22) return out;
    let s = 0, k = 0; for (let i = 1; i <= 20; i++){ const r = Math.log(c[i] / c[i - 1]); if (ok(r)){ s += r * r; k++; } }
    let v = k ? s / k : NaN; for (let i = 1; i < n; i++){ const r = Math.log(c[i] / c[i - 1]); if (!ok(r)) continue; if (i > 20) v = lam * v + (1 - lam) * r * r; if (i >= 20) out[i] = v; }
    return out;
  }
  function tsmom(v, hs, com){
    const n = v.length, c = v.map(b => b.close), V = ewmaVar(c, com || 60), score = NaNs(n), z = hs.map(() => NaNs(n)), up = new Int8Array(n);
    for (let i = 0; i < n; i++){
      const sd = Math.sqrt(V[i]); if (!ok(sd) || sd <= 0) continue; let sum = 0, all = true, u = 0;
      hs.forEach((h, k) => { if (i < h || !(c[i - h] > 0)){ all = false; return; } const zz = Math.log(c[i] / c[i - h]) / (sd * Math.sqrt(h)); z[k][i] = zz; sum += clip(zz / 2, -1, 1); if (zz > 0) u++; });
      if (all){ score[i] = sum / hs.length; up[i] = u; }
    }
    return { score, z, up };
  }

  /* ---------------- realized volatility ---------------- */
  /* per-candle variance from each candle's own prices; the window mean is taken afterwards */
  const LN2 = Math.log(2);
  function rollMean(a, len){ const n = a.length, out = NaNs(n); let s = 0, k = 0; for (let i = 0; i < n; i++){ if (ok(a[i])){ s += a[i]; k++; } if (i >= len && ok(a[i - len])){ s -= a[i - len]; k--; } if (i >= len - 1 && k === len) out[i] = s / len; } return out; }
  function rollVar(a, len){ const n = a.length, out = NaNs(n); for (let i = len - 1; i < n; i++){ let s = 0, q = 0, k = 0; for (let j = i - len + 1; j <= i; j++){ const x = a[j]; if (!ok(x)) { k = -1; break; } s += x; q += x * x; k++; } if (k === len && len > 1){ const m = s / len; out[i] = Math.max(0, (q - len * m * m) / (len - 1)); } } return out; }
  function realized(v, len, est){
    const n = v.length, O = v.map(b => b.open), H = v.map(b => b.high), L = v.map(b => b.low), C = v.map(b => b.close);
    const lr = (a, b) => (a > 0 && b > 0 ? Math.log(a / b) : NaN);
    if (est === 'cc'){ const r = NaNs(n); for (let i = 1; i < n; i++) r[i] = lr(C[i], C[i - 1]); return rollVar(r, len); }
    if (est === 'park'){ const x = NaNs(n); for (let i = 0; i < n; i++){ const hl = lr(H[i], L[i]); x[i] = ok(hl) ? hl * hl / (4 * LN2) : NaN; } return rollMean(x, len); }
    if (est === 'gk'){ const x = NaNs(n); for (let i = 0; i < n; i++){ const hl = lr(H[i], L[i]), co = lr(C[i], O[i]); x[i] = ok(hl) && ok(co) ? 0.5 * hl * hl - (2 * LN2 - 1) * co * co : NaN; } return rollMean(x, len); }
    /* Yang–Zhang: overnight (open against the close before) + k · open-to-close + (1 − k) · Rogers–Satchell */
    const o = NaNs(n), cc = NaNs(n), rs = NaNs(n);
    for (let i = 1; i < n; i++){ o[i] = lr(O[i], C[i - 1]); cc[i] = lr(C[i], O[i]); const hc = lr(H[i], C[i]), ho = lr(H[i], O[i]), lc = lr(L[i], C[i]), lo = lr(L[i], O[i]); rs[i] = ok(hc) && ok(ho) && ok(lc) && ok(lo) ? hc * ho + lc * lo : NaN; }
    const k = 0.34 / (1.34 + (len + 1) / (len - 1)), vo = rollVar(o, len), vc = rollVar(cc, len), vrs = rollMean(rs, len), out = NaNs(n);
    for (let i = 0; i < n; i++) if (ok(vo[i]) && ok(vc[i]) && ok(vrs[i])) out[i] = Math.max(0, vo[i] + k * vc[i] + (1 - k) * vrs[i]);
    return out;
  }
  /* RiskMetrics: tomorrow's variance = λ · today's + (1 − λ) · today's squared return */
  function ewmaForecast(v, lam){ const n = v.length, out = NaNs(n); let s = NaN; for (let i = 1; i < n; i++){ const r = Math.log(v[i].close / v[i - 1].close); if (!ok(r)) continue; s = ok(s) ? lam * s + (1 - lam) * r * r : r * r; if (i >= 20) out[i] = s; } return out; }
  /* where the newest value sits among the last `win` values: 0 = lowest, 100 = highest */
  function pctRank(a, win){                  /* a sorted copy of the window, so each candle costs a binary search, not a rescan */
    const n = a.length, out = NaNs(n), s = [], lb = x => { let lo = 0, hi = s.length; while (lo < hi){ const m = (lo + hi) >> 1; if (s[m] < x) lo = m + 1; else hi = m; } return lo; };
    for (let i = 0; i < n; i++){
      if (i >= win && ok(a[i - win])) s.splice(lb(a[i - win]), 1);
      const x = a[i]; if (!ok(x)) continue; const below = lb(x); s.splice(below, 0, x);
      if (s.length >= Math.min(win, 60)) out[i] = below / (s.length - 1 || 1) * 100;
    }
    return out;
  }

  /* ---------------- order flow (Binance taker volume) ---------------- */
  const hasFlow = v => { let k = 0; for (let i = Math.max(0, v.length - 60); i < v.length; i++) if (v[i] && ok(v[i].takerBuy)) k++; return k >= Math.min(30, v.length); };
  function dayKey(b, reset){ const t = (b.rawTime != null ? b.rawTime : b.time); if (reset === 'none') return 0; if (reset === 'week') return Math.floor((t / 86400 + 3) / 7); return Math.floor(t / 86400); }   /* UTC days; weeks start on Monday */

  const UP = ['rgba(46,189,133,0.95)', 'rgba(46,189,133,0.55)'], DN = ['rgba(246,70,93,0.95)', 'rgba(246,70,93,0.55)'], GREY = 'rgba(143,163,200,0.38)';
  const pt = (t, value, extra) => Object.assign({ time: t, value }, extra || {});

  const DEFS = [
    {
      id: 'ev_tsmom', label: 'Trend Strength — time-series momentum', short: 'Trend Strength', kind: 'osc', category: 'trend', range: [-1, 1], fixed: true,
      note: 'Research-backed. The return over three horizons, each divided by the market’s own volatility, capped and averaged: +1 = a strong rise on every horizon, −1 = a strong fall on every horizon, near 0 = no trend. On a daily chart the defaults (20, 60, 250 candles) are about one, three and twelve months, the horizons of the trend-following studies (Moskowitz, Ooi & Pedersen 2012; Hurst, Ooi & Pedersen 2017; for crypto, Liu & Tsyvinski 2021). The evidence is about weeks and months; on minute charts it measures the same thing without that record. It describes the trend; it is not a forecast.',
      def: { on: false, fast: 20, mid: 60, slow: 250, target: 'p1' },
      params: [{ k: 'fast', kind: 'num', min: 2, max: 2000, label: 'Short horizon (candles)' }, { k: 'mid', kind: 'num', min: 2, max: 2000, label: 'Middle horizon (candles)' }, { k: 'slow', kind: 'num', min: 2, max: 5000, label: 'Long horizon (candles)' }],
      parts: [{ key: 'h', label: 'Trend strength', color: '#2ebd85' }],
      build(ctx, c){
        const v = ctx.v, hs = [c.fast, c.mid, c.slow].map(x => Math.max(2, Math.round(+x || 2))), T = tsmom(v, hs, 60), out = [];
        for (let i = 0; i < v.length; i++){ const s = T.score[i]; if (!ok(s)) continue; const a = Math.abs(s), col = a < 0.15 ? GREY : s > 0 ? (a >= 0.5 ? UP[0] : UP[1]) : (a >= 0.5 ? DN[0] : DN[1]);
          out.push(pt(v[i].time, +s.toFixed(4), { color: col, customValues: { up: T.up[i], of: hs.length } })); }
        return [{ key: 'h', type: 'hist', precision: 2, levels: [[0.5, 'rgba(46,189,133,0.45)'], [0, '#65748b'], [-0.5, 'rgba(246,70,93,0.45)']], data: out }];
      },
      read(R){ const p = R.raw('h'); if (!p || !ok(p.value)) return null; const s = p.value, cv = p.customValues || {}, agree = cv.of ? ' · ' + (s >= 0 ? cv.up + ' of ' + cv.of + ' horizons up' : (cv.of - cv.up) + ' of ' + cv.of + ' horizons down') : '';
        if (s >= 0.5) return ['strong up trend' + agree, 'up']; if (s >= 0.15) return ['up trend' + agree, 'up']; if (s <= -0.5) return ['strong down trend' + agree, 'dn']; if (s <= -0.15) return ['down trend' + agree, 'dn']; return ['no clear trend · mixed', 'flat']; },
    },
    {
      id: 'ev_hvol', label: 'Realized Volatility — yearly %, with forecast', short: 'Realized Vol %', kind: 'osc', category: 'oscillators',
      note: 'Research-backed. How much the price has actually been moving, as a yearly percentage, so markets and timeframes compare (a calendar year, weekends included). Volatility clusters — calm follows calm and storms follow storms — so it is the one thing a chart forecasts reliably, though only the size of moves, not their direction; that is why it sets stop distances and position sizes (Engle 1982; Corsi 2009). Estimators: Yang–Zhang (default; uses open, high, low and close and handles gaps), Garman–Klass, Parkinson (high–low) and plain close-to-close. The dashed line is the RiskMetrics EWMA forecast for the next candle (λ 0.94). The reading ranks the latest value against the last 250.',
      def: { on: false, len: 20, est: 'yz', target: 'p2' },
      params: [{ k: 'len', kind: 'num', min: 5, max: 500, label: 'Window (candles)' }, { k: 'est', kind: 'sel', label: 'Estimator', opts: [['yz', 'Yang–Zhang'], ['gk', 'Garman–Klass'], ['park', 'Parkinson (high–low)'], ['cc', 'Close-to-close']] }],
      parts: [{ key: 'v', label: 'Realized', color: '#ffb648' }, { key: 'f', label: 'EWMA forecast', color: '#8fa3c8' }],
      build(ctx, c){
        const v = ctx.v, per = perBar(v); if (!(per > 0) || v.length < 30) return [];
        const ann = Math.sqrt(YEAR / per) * 100, len = Math.max(5, Math.round(+c.len || 20)), V = realized(v, len, c.est || 'yz'), F = ewmaForecast(v, 0.94);
        const vol = Array.from(V, x => ok(x) ? Math.sqrt(x) * ann : NaN), rank = pctRank(vol, 250), a = [], f = [];
        for (let i = 0; i < v.length; i++){ if (ok(vol[i])) a.push(pt(v[i].time, +vol[i].toFixed(2), { customValues: { pct: ok(rank[i]) ? Math.round(rank[i]) : null } })); if (ok(F[i])) f.push(pt(v[i].time, +(Math.sqrt(F[i]) * ann).toFixed(2))); }
        return [{ key: 'v', width: 2, precision: 1, data: a }, { key: 'f', lineStyle: 2, precision: 1, data: f }];
      },
      read(R){ const p = R.raw('v'); if (!p || !ok(p.value)) return null; const q = p.customValues && p.customValues.pct, v = p.value.toFixed(p.value >= 100 ? 0 : 1) + '% a year';
        if (q == null) return [v, 'flat']; const w = q >= 90 ? ['very high', 'hot'] : q >= 70 ? ['high', 'hot'] : q <= 10 ? ['very calm', 'cool'] : q <= 30 ? ['calm', 'cool'] : ['normal', 'flat'];
        const th = q % 100 >= 11 && q % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[q % 10] || 'th';
        return [v + ' · ' + w[0] + ' (' + q + th + ' pct)', w[1]]; },
    },
    {
      id: 'ev_cvd', label: 'Cumulative Volume Delta (CVD) — Binance', short: 'CVD', kind: 'osc', category: 'vol',
      note: 'Order flow. Each candle’s volume bought at market minus volume sold at market (Binance reports the bought part with every candle), added up from the start of each UTC day, week or the whole chart. Rising = buyers were the aggressors. Order flow explains a large share of a price move as it happens (Evans & Lyons 2002; Cont, Kukanov & Stoikov 2014); evidence that it forecasts the next move is weaker, so read it as who is pushing, not where the price goes. Binance pairs only: broker (MT5) candles carry tick counts, not who bought or sold.',
      def: { on: false, reset: 'day', target: 'p3' },
      params: [{ k: 'reset', kind: 'sel', label: 'Start again each', opts: [['day', 'Day (UTC)'], ['week', 'Week (UTC)'], ['none', 'Never (whole chart)']] }],
      parts: [{ key: 'c', label: 'CVD', color: '#4fd8f7' }],
      build(ctx, c){
        const v = ctx.v; if (!hasFlow(v)) return [];
        const out = [], d = new Float64Array(v.length); let run = 0, key = null;
        for (let i = 0; i < v.length; i++){ const b = v[i]; if (!ok(b.takerBuy) || !ok(b.volume)) continue; const k = dayKey(b, c.reset || 'day'); if (k !== key){ key = k; run = 0; }
          d[i] = 2 * b.takerBuy - b.volume; run += d[i]; let s20 = 0; for (let j = Math.max(0, i - 19); j <= i; j++) s20 += d[j];
          out.push(pt(b.time, +run.toFixed(6), { customValues: { d20: s20, p20: i >= 20 ? b.close - v[i - 20].close : null, bought: b.volume > 0 ? b.takerBuy / b.volume : null } })); }
        return [{ key: 'c', width: 2, levels: [[0, '#65748b']], data: out }];
      },
      read(R){ const b = R.bar(0); if (b && !ok(b.takerBuy)) return ['Binance pairs only', 'flat']; const p = R.raw('c'); if (!p) return null; const cv = p.customValues || {};
        const when = ({ day: 'today', week: 'this week', none: 'on this chart' })[(R.cfg && R.cfg.reset) || 'day'] || 'today', who = (p.value >= 0 ? 'buyers ahead ' : 'sellers ahead ') + when;
        /* price and the last 20 candles of delta pulling opposite ways */
        const div = cv.p20 != null && cv.d20 != null && cv.p20 * cv.d20 < 0 ? (cv.p20 > 0 ? ' · price up on net selling' : ' · price down on net buying') : '';
        return div ? [who + div, 'hot'] : [who, p.value >= 0 ? 'up' : 'dn']; },
    },
    {
      id: 'ev_flow', label: 'Buy / Sell Pressure — Binance taker flow', short: 'Buy/Sell Pressure', kind: 'osc', category: 'vol', range: [-100, 100],
      note: 'Order flow per candle: the share of the volume bought at market minus the share sold at market, from −100 (all selling) to +100 (all buying). The line is its average over the last 10 candles. Beyond ±20 is one-sided. It shows who is pushing now, not a forecast. Binance pairs only.',
      def: { on: false, len: 10, target: 'p3' },
      params: [{ k: 'len', kind: 'num', min: 2, max: 200, label: 'Average of (candles)' }],
      parts: [{ key: 'h', label: 'Pressure', color: '#2ebd85' }, { key: 'm', label: 'Average', color: '#ffb648' }],
      build(ctx, c){
        const v = ctx.v; if (!hasFlow(v)) return []; const len = Math.max(2, Math.round(+c.len || 10)), a = 2 / (len + 1), h = [], m = []; let e = NaN;
        for (let i = 0; i < v.length; i++){ const b = v[i]; if (!ok(b.takerBuy) || !(b.volume > 0)) continue; const x = (2 * b.takerBuy / b.volume - 1) * 100; e = ok(e) ? e + a * (x - e) : x;
          h.push(pt(b.time, +x.toFixed(2), { color: x >= 20 ? UP[0] : x > 0 ? UP[1] : x <= -20 ? DN[0] : x < 0 ? DN[1] : GREY })); m.push(pt(b.time, +e.toFixed(2))); }
        return [{ key: 'h', type: 'hist', precision: 1, levels: [[20, 'rgba(46,189,133,0.45)'], [0, '#65748b'], [-20, 'rgba(246,70,93,0.45)']], data: h }, { key: 'm', width: 2, precision: 1, data: m }];
      },
      read(R){ const b = R.bar(0); if (b && !ok(b.takerBuy)) return ['Binance pairs only', 'flat']; const x = R.v('h'), m = R.v('m'); if (x == null) return null; const pc = Math.round((x / 100 + 1) / 2 * 100) + '% bought';
        const lean = m == null ? '' : m >= 10 ? ' · buyers leading' : m <= -10 ? ' · sellers leading' : ' · balanced';
        return [pc + lean, x >= 20 ? 'up' : x <= -20 ? 'dn' : m != null && m >= 10 ? 'up' : m != null && m <= -10 ? 'dn' : 'flat']; },
    },
  ];

  root.EvInd = { tsmom, realized, ewmaForecast, pctRank, perBar, ewmaVar, hasFlow };
  if (typeof INDS !== 'undefined') for (const d of DEFS){ if (typeof IND_BY_ID !== 'undefined' && IND_BY_ID[d.id]) continue; INDS.push(d); if (typeof IND_BY_ID !== 'undefined') IND_BY_ID[d.id] = d; }
})(typeof window !== 'undefined' ? window : globalThis);
