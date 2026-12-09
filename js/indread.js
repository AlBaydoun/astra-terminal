/* ASTRA Terminal — the reading in words beside each indicator's value.

   The legend above a chart window shows "RSI(14) 34.49". This adds what that number
   means right now, in two or three words and a colour: "RSI(14) 34.49 [weak]".
   It follows the crosshair like the value does, so pointing at an old candle reads
   that candle.

   Each reading is a fixed rule on the indicator's own lines at that candle (the usual
   textbook zones: RSI 70 / 30, ADX 25, Choppiness 61.8 / 38.2 …). A reading describes
   the indicator; it is not a forecast and not a signal to trade.

   Tones: up (green) · dn (red) · hot (amber: stretched or unusual) · cool (blue: quiet)
   · flat (grey: nothing to say). Used by Chart.legendFor (js/chart.js) through
   IND_READ[id]; an indicator may also carry its own def.read. */
'use strict';
(function(root){
  const n = x => x == null || x !== x ? null : +x;
  const pct = (a, b) => Math.abs(a - b) / Math.abs(b) * 100;
  const f1 = x => (Math.round(x * 10) / 10).toFixed(1);

  /* the price against a line drawn on the chart (an average, a stop, VWAP) */
  const vsLine = (key, what) => R => { const l = n(R.v(key)), c = R.close; if (l == null || c == null) return null;
    const d = pct(c, l), side = c >= l, prev = n(R.p(key, 3)), dir = prev == null ? '' : l > prev ? ' · rising' : l < prev ? ' · falling' : '';
    return d < 0.05 ? ['at ' + what, 'flat'] : [(side ? 'above' : 'below') + dir, side ? 'up' : 'dn']; };
  /* the price inside a channel: where, from 0 (lower) to 100 (upper) */
  const inBand = (up, lo) => R => { const u = n(R.v(up)), l = n(R.v(lo)), c = R.close; if (u == null || l == null || c == null || u <= l) return null;
    const p = (c - l) / (u - l) * 100;
    if (p > 100) return ['above the upper band', 'hot']; if (p < 0) return ['below the lower band', 'hot'];
    if (p >= 80) return ['near the top', 'up']; if (p <= 20) return ['near the bottom', 'dn']; return ['mid-range', 'flat']; };
  /* an oscillator with two textbook zones */
  const zones = (key, hi, lo, words) => R => { const x = n(R.v(key)); if (x == null) return null;
    const w = words || ['stretched up', 'strong', 'neutral', 'weak', 'stretched down'], mid = (hi + lo) / 2, band = (hi - lo) / 6;
    if (x >= hi) return [w[0], 'hot']; if (x <= lo) return [w[4], 'hot']; if (x >= mid + band) return [w[1], 'up']; if (x <= mid - band) return [w[3], 'dn']; return [w[2], 'flat']; };
  /* above or below zero, and which way it is moving */
  const zero = (key, upW, dnW) => R => { const x = n(R.v(key)), p = n(R.p(key, 1)); if (x == null) return null;
    const mv = p == null ? '' : x > p ? ' · rising' : x < p ? ' · falling' : '';
    return x >= 0 ? [(upW || 'above zero') + mv, 'up'] : [(dnW || 'below zero') + mv, 'dn']; };
  /* a running total (OBV, A/D): up or down over the last twenty candles */
  const flow = key => R => { const x = n(R.v(key)), p = n(R.p(key, 20)); if (x == null || p == null) return null;
    return x > p ? ['money flowing in', 'up'] : x < p ? ['money flowing out', 'dn'] : ['flat', 'flat']; };
  /* two lines that cross: which is on top */
  const cross = (a, b, upW, dnW) => R => { const x = n(R.v(a)), y = n(R.v(b)); if (x == null || y == null) return null;
    const px = n(R.p(a, 1)), py = n(R.p(b, 1)), fresh = px != null && py != null && (px - py) * (x - y) < 0;
    return x >= y ? [(fresh ? 'just crossed up' : upW), 'up'] : [(fresh ? 'just crossed down' : dnW), 'dn']; };
  /* a stop or trend line drawn on one side only (SuperTrend, Chandelier, SAR) */
  const side = (upKey, dnKey) => R => { const u = n(R.v(upKey)), d = n(R.v(dnKey)), c = R.close;
    if (u != null && d == null) return ['up trend · stop below', 'up']; if (d != null && u == null) return ['down trend · stop above', 'dn'];
    if (u != null && d != null && c != null) return c >= Math.max(u, d) ? ['just turned up', 'up'] : ['just turned down', 'dn']; return null; };

  const READ = {
    /* averages and lines on the price */
    ema1: vsLine('l', 'the average'), ema2: vsLine('l', 'the average'), ema3: vsLine('l', 'the average'),
    ama: vsLine('l', 'the average'), dema: vsLine('l', 'the average'), tema: vsLine('l', 'the average'), frama: vsLine('l', 'the average'), vidya: vsLine('l', 'the average'),
    jmkama: vsLine('l', 'the average'), jmhull: vsLine('l', 'the average'),
    vwap: R => { const r = vsLine('l', 'VWAP')(R); return r && r[0] !== 'at VWAP' ? [r[0].replace(/ ·.*/, '') + ' VWAP', r[1]] : r; },
    pro_avwap: R => { const v = n(R.v('v')), u1 = n(R.v('u1')), c = R.close; if (v == null || c == null) return null; const sd = u1 != null && u1 > v ? u1 - v : null;
      if (!sd) return [c >= v ? 'above VWAP' : 'below VWAP', c >= v ? 'up' : 'dn']; const z = (c - v) / sd;
      return [(z >= 0 ? '+' : '−') + f1(Math.abs(z)) + ' sd from VWAP', Math.abs(z) >= 2 ? 'hot' : z >= 0 ? 'up' : 'dn']; },
    bb: inBand('u', 'l'), kelt: inBand('u', 'l'), donch: R => { const u = n(R.v('u')), l = n(R.v('l')), c = R.close, hi = R.bar(0) && R.bar(0).high, lo = R.bar(0) && R.bar(0).low; if (u == null || l == null || c == null) return null;
      if (hi != null && hi >= u) return ['at the high of the range', 'up']; if (lo != null && lo <= l) return ['at the low of the range', 'dn']; return inBand('u', 'l')(R); },
    env: inBand('u', 'l'), pro_nw: inBand('u', 'l'),
    st: side('u', 'd'), pro_ce: side('l', 's'),
    psar: R => { const d = n(R.v('d')), c = R.close; if (d == null || c == null) return null; return c >= d ? ['up trend · dots below', 'up'] : ['down trend · dots above', 'dn']; },
    ichi: R => { const a = n(R.v('sa')), b = n(R.v('sb')), c = R.close; if (a == null || b == null || c == null) return null; const top = Math.max(a, b), bot = Math.min(a, b);
      return c > top ? ['above the cloud', 'up'] : c < bot ? ['below the cloud', 'dn'] : ['inside the cloud', 'flat']; },
    alli: R => { const j = n(R.v('j')), t = n(R.v('t')), p = n(R.v('p')); if (j == null || t == null || p == null) return null;
      if (p > t && t > j) return ['lines fanned up', 'up']; if (p < t && t < j) return ['lines fanned down', 'dn']; return ['lines tangled · resting', 'flat']; },

    /* oscillators with zones */
    rsi: zones('l', 70, 30, ['stretched up', 'strong', 'neutral', 'weak', 'stretched down']),
    stoch: R => { const z = zones('k', 80, 20, ['high', 'upper half', 'middle', 'lower half', 'low'])(R), c = cross('k', 'd', '', '')(R); if (!z) return null; return c && /just/.test(c[0]) ? [z[0] + ' · ' + c[0], c[1]] : z; },
    pro_srsi: R => { const z = zones('k', 80, 20, ['high', 'upper half', 'middle', 'lower half', 'low'])(R), c = cross('k', 'd', '', '')(R); if (!z) return null; return c && /just/.test(c[0]) ? [z[0] + ' · ' + c[0], c[1]] : z; },
    wpr: zones('l', -20, -80, ['high', 'upper half', 'middle', 'lower half', 'low']),
    mfi: zones('l', 80, 20, ['heavy buying', 'buyers ahead', 'balanced', 'sellers ahead', 'heavy selling']),
    dem: zones('l', 0.7, 0.3, ['stretched up', 'strong', 'neutral', 'weak', 'stretched down']),
    cci: R => { const x = n(R.v('l')); if (x == null) return null; return x >= 200 ? ['far above average', 'hot'] : x >= 100 ? ['strong up move', 'up'] : x <= -200 ? ['far below average', 'hot'] : x <= -100 ? ['strong down move', 'dn'] : ['normal range', 'flat']; },
    pro_wt: R => { const a = n(R.v('a')); if (a == null) return null; const c = cross('a', 'b', 'rising', 'falling')(R); if (a >= 53) return ['stretched up' + (c ? ' · ' + c[0] : ''), 'hot']; if (a <= -53) return ['stretched down' + (c ? ' · ' + c[0] : ''), 'hot']; return c; },
    pro_fisher: R => { const f = n(R.v('f')); if (f == null) return null; return f >= 1.5 ? ['stretched up', 'hot'] : f <= -1.5 ? ['stretched down', 'hot'] : cross('f', 't', 'turning up', 'turning down')(R); },

    /* direction around zero */
    macd: R => { const c = cross('m', 's', 'above signal', 'below signal')(R), m = n(R.v('m')); if (!c || m == null) return c; return [c[0] + (m >= 0 ? ' · over 0' : ' · under 0'), c[1]]; },
    macd_mt5: R => { const c = cross('m', 's', 'above signal', 'below signal')(R), m = n(R.v('m')); if (!c || m == null) return c; return [c[0] + (m >= 0 ? ' · over 0' : ' · under 0'), c[1]]; },
    osma: zero('h', 'MACD above signal', 'MACD below signal'), ao: zero('h', 'momentum up', 'momentum down'), ac: zero('h', 'speeding up', 'slowing down'),
    bullpower: zero('h', 'buyers in control', 'buyers weak'), bearpower: zero('h', 'sellers weak', 'sellers in control'),
    force: zero('l', 'buying force', 'selling force'), chaikin: zero('l', 'accumulation', 'distribution'), trix: zero('l', 'trend up', 'trend down'),
    rvi: cross('m', 's', 'vigour up', 'vigour down'), jmvortex: cross('u', 'd', 'up move leads', 'down move leads'),
    mom: R => { const x = n(R.v('l')), p = n(R.p('l', 1)); if (x == null) return null; const mv = p == null ? '' : x > p ? ' · rising' : ' · falling'; return x >= 100 ? ['higher than before' + mv, 'up'] : ['lower than before' + mv, 'dn']; },
    obv: flow('l'), ad: flow('l'),
    jmsqueeze: R => { const h = n(R.v('h')); if (h == null) return null; const s = R.raw('s'), on = s && s.color && /f6465d/i.test(s.color);
      return [(on ? 'squeezed · ' : '') + (h >= 0 ? 'momentum up' : 'momentum down'), on ? 'hot' : h >= 0 ? 'up' : 'dn']; },

    /* trend strength and regime */
    adx: R => { const a = n(R.v('a')), p = n(R.v('p')), m = n(R.v('m')); if (a == null) return null; const dir = p == null || m == null ? '' : p >= m ? ' · up' : ' · down', tone = p == null || m == null ? 'flat' : p >= m ? 'up' : 'dn';
      return a < 20 ? ['no clear trend', 'flat'] : a < 25 ? ['trend forming' + dir, tone] : a < 40 ? ['trending' + dir, tone] : ['strong trend' + dir, tone]; },
    pro_chop: R => { const x = n(R.v('l')); if (x == null) return null; return x >= 61.8 ? ['choppy · sideways', 'cool'] : x <= 38.2 ? ['trending', 'hot'] : ['mixed', 'flat']; },
    jmer: R => { const x = n(R.v('l')); if (x == null) return null; return x >= 0.5 ? ['clean trend', 'hot'] : x <= 0.2 ? ['mostly noise', 'cool'] : ['some direction', 'flat']; },

    /* volatility and volume */
    atr: R => { const a = n(R.v('l')), c = R.close; if (a == null || !c) return null; const p = n(R.p('l', 50)); const rel = p ? a / p : 1;
      return [f1(a / c * 100) + '% of price' + (rel >= 1.3 ? ' · widening' : rel <= 0.77 ? ' · narrowing' : ''), rel >= 1.3 ? 'hot' : rel <= 0.77 ? 'cool' : 'flat']; },
    sdev: R => { const s = n(R.v('l')), c = R.close; if (s == null || !c) return null; return [f1(s / c * 100) + '% of price', 'flat']; },
    pro_rvol: R => { const x = n(R.v('h')); if (x == null) return null; return x >= 2 ? ['very busy', 'hot'] : x >= 1.5 ? ['busier than usual', 'hot'] : x <= 0.6 ? ['quiet', 'cool'] : ['usual', 'flat']; },
    bwmfi: R => { const x = n(R.v('h')), p = n(R.p('h', 1)); if (x == null || p == null) return null; return x >= p ? ['moving easily', 'up'] : ['moving with effort', 'flat']; },
    gator: R => { const u = n(R.v('u')), d = n(R.v('d')); if (u == null || d == null) return null; const pu = n(R.p('u', 1)), pd = n(R.p('d', 1)); const wide = pu != null && pd != null && Math.abs(u) + Math.abs(d) > Math.abs(pu) + Math.abs(pd);
      return wide ? ['jaws opening · trending', 'up'] : ['jaws closing · resting', 'cool']; },
    pro_lor: R => { const x = n(R.v('h')); if (x == null) return null; return x >= 4 ? ['most neighbours rose', 'up'] : x <= -4 ? ['most neighbours fell', 'dn'] : ['split vote', 'flat']; },
  };
  root.IND_READ = Object.assign(root.IND_READ || {}, READ);
})(typeof window !== 'undefined' ? window : globalThis);
