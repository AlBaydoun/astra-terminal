/* Checks for the research-backed indicators (js/indevidence.js) and the plain-language
   readings beside every indicator value (js/indread.js). Synthetic, seeded candles only:
   no network, no account, no storage writes. Runs in a browser (evidence-indicators-checks.html)
   and in node through a small vm harness. */
const output = document.getElementById('results'); let passed = 0, total = 0;
const assert = (v, message) => { if (!v) throw Error(message); };
const close = (a, b, tol) => Math.abs(a - b) <= tol;
function check(name, fn){ total++; try { fn(); passed++; output.textContent += 'PASS ' + name + '\n'; } catch(e){ output.textContent += 'FAIL ' + name + ' · ' + e.message + '\n'; if (typeof console !== 'undefined') console.error(name, e); } }

const YEAR = 365.25 * 86400, MON = 1704067200;          /* Monday 1 January 2024, 00:00 UTC */
function rng(seed){ let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function gauss(r){ let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
/* a random-walk market with a known yearly volatility; each candle is built from `sub` steps so
   its high and low are real path extremes. tz shifts the display time the way ASTRA's clock does */
function market(o){
  const { n = 3000, barSec = 3600, vol = 0.5, drift = 0, sub = 200, seed = 7, buy = 0.55, tz = 0, jumpAt = -1, jumpMul = 1 } = o || {};
  const r = rng(seed); let p = 100, t = MON; const out = [];
  for (let i = 0; i < n; i++){
    const s = (jumpAt >= 0 && i >= jumpAt ? vol * jumpMul : vol) / Math.sqrt(YEAR / barSec) / Math.sqrt(sub), op = p; let h = p, l = p;
    for (let k = 0; k < sub; k++){ p *= Math.exp(drift / sub + s * gauss(r) - s * s / 2); if (p > h) h = p; if (p < l) l = p; }
    const volume = 100 + 50 * r(); out.push({ time: t + tz, rawTime: t, open: op, high: h, low: l, close: p, volume, takerBuy: buy == null ? undefined : volume * buy }); t += barSec;
  }
  return out;
}
const ctxOf = v => ({ v, closes: v.map(b => b.close), srcOf: c => v.map(b => b[(c && c.src) || 'close']), line: a => a.flatMap((value, i) => value != null ? [{ time: v[i].time, value }] : []) });
const build = (id, v, over) => { const d = IND_BY_ID[id]; return d.build(ctxOf(v), Object.assign({}, d.def, { on: true }, over || {})); };
const part = (specs, key) => (specs.find(s => s.key === key) || {}).data || [];
const last = a => a[a.length - 1];
const mean = a => a.reduce((s, x) => s + x, 0) / a.length;

/* the same lookup Chart.indRead does in js/chart.js, without its try/catch so a broken reading shows up here */
function readAt(def, specs, v, bi, tf){
  const fn = def.read || (typeof IND_READ !== 'undefined' && IND_READ[def.id]); if (typeof fn !== 'function') return undefined;
  const at = (d, t) => { let lo = 0, hi = d.length - 1; if (!d.length || t < d[0].time) return -1; if (t >= d[hi].time) return hi; while (hi - lo > 1){ const m = (lo + hi) >> 1; if (d[m].time <= t) lo = m; else hi = m; } return lo; };
  const bt = v[bi].time, S = {}; for (const sp of specs) if (sp.data && sp.data.length && !(sp.key in S)) S[sp.key] = sp.data;
  const pt = (k, back) => { const d = S[k]; if (!d) return null; const i = at(d, bt); if (i < 0 || d[i].time !== bt) return null; const j = i - (back || 0); return j >= 0 ? d[j] : null; };
  const val = (k, back) => { const p = pt(k, back); return p && p.value != null && p.value === p.value ? p.value : null; };
  const r = fn({ v: k => val(k, 0), p: (k, b) => val(k, b), raw: k => pt(k, 0), close: v[bi].close, bar: b => v[bi - (b || 0)] || null, cfg: def.def, tf: tf || '1h' });
  return r && r[0] ? r : null;
}
const TONES = ['up', 'dn', 'hot', 'cool', 'flat'];
const NEW = { ev_tsmom: 'trend', ev_hvol: 'oscillators', ev_cvd: 'vol', ev_flow: 'vol' };

check('The four research-backed indicators are registered once, in the right shelves', () => {
  assert(new Set(INDS.map(d => d.id)).size === INDS.length, 'Duplicate indicator ids');
  for (const [id, cat] of Object.entries(NEW)){ const d = IND_BY_ID[id]; assert(d && INDS.includes(d), id + ' missing'); assert(d.category === cat, id + ' is in ' + d.category); assert(d.def.on === false, id + ' switched on by default'); assert(typeof d.read === 'function' && d.note && d.note.length > 80, id + ' has no reading or note'); }
});

check('Realized volatility: each estimator gives the exact textbook value on fixed candles', () => {
  const v = Array.from({ length: 80 }, (_, i) => ({ time: MON + i * 3600, rawTime: MON + i * 3600, open: 100, high: 100 * Math.exp(0.02), low: 100 * Math.exp(-0.01), close: 100 * Math.exp(0.005), volume: 1 }));
  const ann = x => Math.sqrt(x * YEAR / 3600) * 100, LN2 = Math.log(2), len = 20, k = 0.34 / (1.34 + (len + 1) / (len - 1));
  const want = { park: ann(0.03 * 0.03 / (4 * LN2)), gk: ann(0.5 * 0.03 * 0.03 - (2 * LN2 - 1) * 0.005 * 0.005), yz: ann((1 - k) * (0.015 * 0.02 + 0.015 * 0.01)), cc: 0 };
  for (const est of Object.keys(want)){ const got = last(part(build('ev_hvol', v, { est, len }), 'v')).value; assert(close(got, want[est], 0.011), est + ' gave ' + got + ', expected ' + want[est].toFixed(2)); }
});

check('Realized volatility recovers a known 50% a year from random candles (all four estimators)', () => {
  const v = market({ n: 3000, vol: 0.5, seed: 11 });
  for (const est of ['yz', 'gk', 'park', 'cc']){ const a = part(build('ev_hvol', v, { est, len: 20 }), 'v').slice(-2500).map(p => p.value), m = mean(a); assert(m > 45 && m < 54, est + ' averaged ' + m.toFixed(1) + '%'); }
});

check('The EWMA forecast follows a volatility jump within a few dozen candles', () => {
  const v = market({ n: 1200, vol: 0.3, jumpAt: 900, jumpMul: 2, seed: 5 }), f = part(build('ev_hvol', v), 'f');
  const before = mean(f.slice(700, 900).map(p => p.value)), after = mean(f.slice(-200).map(p => p.value));
  assert(before > 24 && before < 36 && after > 48 && after < 72, 'forecast went ' + before.toFixed(1) + '% → ' + after.toFixed(1) + '%');
});

check('Yearly figures count calendar time, so weekend gaps lower the candles per year', () => {
  const v = []; let t = MON; for (let i = 0; i < 240; i++){ v.push({ time: t, rawTime: t }); t += 3600; if ((i + 1) % 120 === 0) t += 48 * 3600; }
  assert(close(EvInd.perBar(v), (t - 3600 - 48 * 3600 - MON) / 239, 1e-9), 'per-candle spacing ' + EvInd.perBar(v));
  assert(EvInd.perBar(v) > 3600, 'gaps ignored');
});

check('The volatility rank (0 = calmest, 100 = wildest of the last 250) matches a plain recount', () => {
  const r = rng(77), a = Array.from({ length: 900 }, (_, i) => (i % 97 === 5 ? NaN : Math.round(r() * 400) / 4)), got = EvInd.pctRank(a, 250);
  for (let i = 0; i < a.length; i++){
    let below = 0, k = 0; if (a[i] === a[i]) for (let j = Math.max(0, i - 249); j <= i; j++){ if (a[j] !== a[j]) continue; k++; if (a[j] < a[i]) below++; }
    const want = a[i] === a[i] && k >= 60 ? below / (k - 1) * 100 : NaN; assert(want !== want ? got[i] !== got[i] : close(got[i], want, 1e-9), 'rank at ' + i + ': ' + got[i] + ' vs ' + want);
  }
});

check('Trend strength: exact value on a drifting zig-zag, and the reading names it', () => {
  const d = 0.001, a = 0.01, v = []; let lp = Math.log(100);
  for (let i = 0; i < 400; i++){ lp += d + (i % 2 ? -a : a); const c = Math.exp(lp); v.push({ time: MON + i * 86400, rawTime: MON + i * 86400, open: c, high: c, low: c, close: c, volume: 1 }); }
  const sd = Math.sqrt(d * d + a * a), want = [20, 60, 250].map(h => Math.max(-1, Math.min(1, d * Math.sqrt(h) / sd / 2))).reduce((s, x) => s + x, 0) / 3;
  const specs = build('ev_tsmom', v), h = part(specs, 'h'); assert(close(last(h).value, want, 0.01), 'got ' + last(h).value + ', expected ' + want.toFixed(3));
  assert(h[0].time === v[250].time, 'drew before the long horizon had data');
  const r = readAt(IND_BY_ID.ev_tsmom, specs, v, v.length - 1); assert(r && r[1] === 'up' && /up trend · 3 of 3 horizons/.test(r[0]), 'reading ' + JSON.stringify(r));
});

check('Trend strength: up, down and no-trend markets read the right way, inside −1…+1', () => {
  const per = 0.5 / Math.sqrt(YEAR / 86400), up = market({ n: 900, barSec: 86400, vol: 0.5, drift: 0.6 * per, sub: 20, seed: 3 }), dn = market({ n: 900, barSec: 86400, vol: 0.5, drift: -0.6 * per, sub: 20, seed: 4 }), rw = market({ n: 4000, barSec: 86400, vol: 0.5, sub: 4, seed: 9 });
  const U = part(build('ev_tsmom', up), 'h'), D = part(build('ev_tsmom', dn), 'h'), W = part(build('ev_tsmom', rw), 'h');
  for (const s of [U, D, W]) assert(s.every(p => p.value >= -1 && p.value <= 1 && Number.isFinite(p.value)), 'value outside −1…+1');
  assert(mean(U.slice(-300).map(p => p.value)) > 0.5, 'uptrend not strong'); assert(mean(D.slice(-300).map(p => p.value)) < -0.5, 'downtrend not strong');
  const m = mean(W.map(p => p.value)); assert(Math.abs(m) < 0.12, 'random walk averaged ' + m.toFixed(3));
});

check('Trend strength does not care about the price level (×1000 gives the same values)', () => {
  const v = market({ n: 600, barSec: 86400, sub: 4, seed: 21 }), big = v.map(b => Object.assign({}, b, { open: b.open * 1000, high: b.high * 1000, low: b.low * 1000, close: b.close * 1000 }));
  const a = part(build('ev_tsmom', v), 'h'), b = part(build('ev_tsmom', big), 'h'); assert(a.length === b.length && a.every((p, i) => close(p.value, b[i].value, 1e-3)), 'scale changed the result');
});

check('Volume delta: adds up from each UTC day / week / the start, using the real clock not the display clock', () => {
  const v = Array.from({ length: 400 }, (_, i) => ({ time: MON + i * 3600 + 7200, rawTime: MON + i * 3600, open: 1, high: 1, low: 1, close: 1, volume: 10, takerBuy: 6 }));
  const day = part(build('ev_cvd', v, { reset: 'day' }), 'c'), wk = part(build('ev_cvd', v, { reset: 'week' }), 'c'), all = part(build('ev_cvd', v, { reset: 'none' }), 'c');
  assert(day[0].value === 2 && day[23].value === 48 && day[24].value === 2 && day[47].value === 48, 'daily reset wrong: ' + [day[0].value, day[23].value, day[24].value].join(','));
  assert(wk[167].value === 336 && wk[168].value === 2, 'weekly reset wrong: ' + wk[167].value + ', ' + wk[168].value);
  assert(last(all).value === 800, 'running total ' + last(all).value);
});

check('Buy / sell pressure: 60% bought reads +20, and the reading says so', () => {
  const v = Array.from({ length: 60 }, (_, i) => ({ time: MON + i * 900, rawTime: MON + i * 900, open: 1, high: 1, low: 1, close: 1, volume: 10, takerBuy: 6 }));
  const specs = build('ev_flow', v), h = part(specs, 'h'), m = part(specs, 'm');
  assert(h.every(p => close(p.value, 20, 1e-9)) && close(last(m).value, 20, 1e-9), 'pressure ' + last(h).value + ' / ' + last(m).value);
  const r = readAt(IND_BY_ID.ev_flow, specs, v, v.length - 1); assert(r && r[0] === '60% bought · buyers leading' && r[1] === 'up', 'reading ' + JSON.stringify(r));
});

check('Broker candles (no taker volume) draw no order-flow lines and say “Binance pairs only”', () => {
  const v = market({ n: 300, buy: null, seed: 2 });
  for (const id of ['ev_cvd', 'ev_flow']){ const specs = build(id, v); assert(Array.isArray(specs) && !specs.length, id + ' drew invented flow'); const r = readAt(IND_BY_ID[id], specs, v, v.length - 1); assert(r && /Binance pairs only/.test(r[0]), id + ' reading ' + JSON.stringify(r)); }
});

check('Flat and short histories give no NaN or Infinity', () => {
  for (const n of [0, 1, 5, 25, 70, 300]){
    const v = Array.from({ length: n }, (_, i) => ({ time: MON + i * 3600, rawTime: MON + i * 3600, open: 100, high: 100, low: 100, close: 100, volume: 0, takerBuy: 0 }));
    for (const id of Object.keys(NEW)){ const specs = build(id, v); assert(Array.isArray(specs), id + ' returned ' + specs); for (const s of specs) assert(s.data.every(p => Number.isFinite(p.value)), id + ' ' + s.key + ' has an invalid value at length ' + n); }
  }
});

check('Speed: all four build on 5,000 candles in well under a frame budget each', () => {
  const v = market({ n: 5000, sub: 8, seed: 13 }), now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()), times = {};
  for (const id of Object.keys(NEW)){ const t0 = now(); build(id, v); times[id] = now() - t0; }
  assert(Object.values(times).every(ms => ms < 120), 'slow: ' + JSON.stringify(times));
  output.textContent += '     (' + Object.entries(times).map(([k, ms]) => k + ' ' + ms.toFixed(1) + ' ms').join(', ') + ')\n';
});

check('Every indicator reading returns words and a known tone, on rising, falling and sideways markets', () => {
  const shapes = { rising: market({ n: 700, barSec: 900, vol: 0.4, drift: 0.0006, sub: 12, seed: 31 }), falling: market({ n: 700, barSec: 900, vol: 0.4, drift: -0.0006, sub: 12, seed: 32 }), sideways: market({ n: 700, barSec: 900, vol: 0.4, sub: 12, seed: 33 }) };
  let read = 0, skipped = []; const ids = INDS.filter(d => d.read || (typeof IND_READ !== 'undefined' && IND_READ[d.id])).map(d => d.id);
  assert(ids.length >= 60, 'only ' + ids.length + ' indicators have readings');
  for (const id of ids){
    const def = IND_BY_ID[id];
    for (const [shape, v] of Object.entries(shapes)){
      let specs; try { specs = build(id, v); } catch(e){ skipped.push(id); continue; }
      for (const bi of [v.length - 1, v.length - 2, 400, 250, 120]){
        const r = readAt(def, specs, v, bi);
        assert(r === null || (Array.isArray(r) && typeof r[0] === 'string' && r[0].length > 1 && r[0].length < 70 && TONES.includes(r[1] || 'flat')), id + ' on a ' + shape + ' market gave ' + JSON.stringify(r));
        if (r) read++;
      }
    }
  }
  assert(read > ids.length * 6, 'too few readings: ' + read);
  output.textContent += '     (' + ids.length + ' indicators, ' + read + ' readings' + (skipped.length ? '; could not build here: ' + [...new Set(skipped)].join(', ') : '') + ')\n';
});

/* a chart card per new indicator, with its reading — browser only */
if (typeof LightweightCharts !== 'undefined' && document.getElementById('charts')){
  const v = market({ n: 900, barSec: 3600, vol: 0.6, drift: 0.0004, sub: 30, seed: 17, buy: null }).map((b, i) => Object.assign(b, { takerBuy: b.volume * (0.5 + 0.18 * Math.sin(i / 9) + 0.06 * Math.sin(i / 2.3)) }));
  for (const id of Object.keys(NEW)) check('Render ' + IND_BY_ID[id].label, () => {
    const def = IND_BY_ID[id], specs = build(id, v), card = document.createElement('section'); card.className = 'card';
    const title = document.createElement('h2'); title.textContent = def.label; const rd = readAt(def, specs, v, v.length - 1), chip = document.createElement('span'); chip.className = 'chip ' + ((rd && rd[1]) || 'flat'); chip.textContent = rd ? rd[0] : '—';
    const canvas = document.createElement('div'); card.append(title, chip, canvas); document.getElementById('charts').append(card);
    const chart = LightweightCharts.createChart(canvas, { height: 180, width: 400, layout: { background: { color: '#0b1422' }, textColor: '#aabbd2' }, grid: { vertLines: { visible: false }, horzLines: { visible: false } }, rightPriceScale: { borderVisible: false } });
    for (const sp of specs){
      assert(sp.data.length > 20 && sp.data.every(p => Number.isFinite(p.value)), 'missing or invalid values in ' + sp.key);
      const pc = (def.parts.find(p => p.key === sp.key) || {}).color, s = sp.type === 'hist' ? chart.addHistogramSeries({ color: pc }) : chart.addLineSeries({ color: pc, lineWidth: sp.width || 1, lineStyle: sp.lineStyle || 0 });
      s.setData(sp.data); for (const [lv, col] of sp.levels || []) s.createPriceLine({ price: lv, color: col, lineWidth: 1, lineStyle: 2, axisLabelVisible: false });
    }
    chart.timeScale().fitContent(); assert(canvas.querySelector('canvas'), 'Chart canvas missing');
  });
}
output.textContent += '\n' + passed + '/' + total + ' passed.';
