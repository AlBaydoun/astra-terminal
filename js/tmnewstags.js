/* ASTRA · three badges on every news item:
     MARKET   which markets the story touches: Crypto, Forex, Metals, Indices, Stocks, Energy
     ASSET    the exact coin, currency, metal, index or share it names: BTC, ETH, USD, XAU, US500, NVDA …
     BUY/SELL which way the headline usually pushes that asset, read from its words: rate cuts lift gold,
              shares and crypto and weigh on the currency; hotter inflation does the opposite; a hack,
              a ban or outflows weigh on a coin; approvals, inflows and records lift it, and so on.
              When the words don't say, it shows "no clear side".
   It is a reading of the headline, not a trade signal: the badge says so when you rest the mouse on it.
   Used by the news stream and the News tab of the side panel and by the News room. Reads only. */
const NewsTags = {
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  MARKET: { Crypto: 'Crypto', FX: 'Forex', Gold: 'Metals', Indices: 'Indices', Stocks: 'Stocks', 'US stocks': 'Stocks', Energy: 'Energy' },
  /* [asset, market, words] — the first ones found in a headline become its asset badges */
  ASSETS: [
    ['BTC', 'Crypto', 'bitcoin|btc'], ['ETH', 'Crypto', 'ethereum|ether|eth'], ['SOL', 'Crypto', 'solana'], ['XRP', 'Crypto', 'xrp|ripple'],
    ['BNB', 'Crypto', 'bnb|binance coin'], ['DOGE', 'Crypto', 'dogecoin|doge'], ['ADA', 'Crypto', 'cardano'], ['AVAX', 'Crypto', 'avalanche'],
    ['LINK', 'Crypto', 'chainlink'], ['DOT', 'Crypto', 'polkadot'], ['LTC', 'Crypto', 'litecoin'], ['TON', 'Crypto', 'toncoin'], ['TRX', 'Crypto', 'tron'],
    ['SHIB', 'Crypto', 'shiba inu'], ['USDT', 'Crypto', 'tether|usdt'], ['USDC', 'Crypto', 'usdc'],
    ['USD', 'Forex', 'dollar|greenback|fed|fomc|federal reserve|powell|treasury|treasuries|payrolls|nonfarm|non-farm|u\\.s\\. inflation|us inflation|u\\.s\\. cpi|us cpi'],
    ['EUR', 'Forex', 'euro|ecb|lagarde|eurozone'], ['GBP', 'Forex', 'sterling|pound|bank of england|boe'], ['JPY', 'Forex', 'yen|bank of japan|boj'],
    ['CHF', 'Forex', 'swiss franc|snb'], ['AUD', 'Forex', 'aussie dollar|australian dollar|rba'], ['CAD', 'Forex', 'canadian dollar|loonie|bank of canada'],
    ['NZD', 'Forex', 'new zealand dollar|kiwi|rbnz'], ['CNY', 'Forex', 'yuan|renminbi|pboc'], ['INR', 'Forex', 'rupee|reserve bank of india|rbi|india’s central bank|india\'s central bank|indian central bank'],
    ['XAU', 'Metals', 'gold|bullion'], ['XAG', 'Metals', 'silver'], ['XPT', 'Metals', 'platinum'], ['XCU', 'Metals', 'copper'],
    ['OIL', 'Energy', 'oil|crude|brent|wti|opec|hormuz|red sea shipping'], ['GAS', 'Energy', 'natural gas|lng'],
    ['US500', 'Indices', 's&p 500|s&p|sp500'], ['US100', 'Indices', 'nasdaq'], ['US30', 'Indices', 'dow jones|dow'], ['DE40', 'Indices', 'dax'],
    ['UK100', 'Indices', 'ftse'], ['JP225', 'Indices', 'nikkei'], ['HK50', 'Indices', 'hang seng'],
    ['AAPL', 'Stocks', 'apple'], ['NVDA', 'Stocks', 'nvidia'], ['TSLA', 'Stocks', 'tesla'], ['MSFT', 'Stocks', 'microsoft'], ['AMZN', 'Stocks', 'amazon'],
    ['GOOGL', 'Stocks', 'alphabet|google'], ['META', 'Stocks', 'meta platforms|facebook'], ['NFLX', 'Stocks', 'netflix'], ['AMD', 'Stocks', '\\bamd'],
    ['JPM', 'Stocks', 'jpmorgan'], ['COIN', 'Stocks', 'coinbase'], ['MSTR', 'Stocks', 'microstrategy|strategy inc'],
  ],
  _re: null,
  re(){ if (!this._re) this._re = this.ASSETS.map(a => [a[0], a[1], new RegExp('(^|[^a-z0-9])(' + a[2] + ')(?![a-z0-9])', 'i')]); return this._re; },
  assets(t){ const out = []; for (const [a, m, r] of this.re()) if (r.test(t) && !out.some(x => x[0] === a)) out.push([a, m]); return out; },

  /* ---------- which way: the moves that are well known, then the words ---------- */
  has(t, s){ return new RegExp(s, 'i').test(t); },
  bias(title, assets){ const t = String(title || '').toLowerCase(), A = assets.map(a => a[0]), M = new Set(assets.map(a => a[1]));
    const cur = A.find(a => ['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'AUD', 'CAD', 'NZD', 'CNY', 'INR'].includes(a));
    const risk = A.find(a => ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'AVAX', 'LINK', 'DOT', 'LTC', 'TON', 'TRX', 'SHIB'].includes(a)) || A.find(a => /^(US500|US100|US30|DE40|UK100|JP225|HK50)$/.test(a)) || A.find(a => /^[A-Z]{2,5}$/.test(a) && assets.find(x => x[0] === a)[1] === 'Stocks');
    const gold = A.includes('XAU') ? 'XAU' : null, oil = A.includes('OIL') ? 'OIL' : null;
    const say = (dir, on, why) => ({ dir, on, why });
    /* central banks: cuts lift gold, shares and crypto and weigh on the currency; hikes the other way */
    const cut = this.has(t, '\\b(rate cuts?|cuts? (interest )?rates|cutting rates|lowers? rates|dovish|eas(e|es|ing) (monetary )?policy)\\b'), hike = this.has(t, '\\b(rate hikes?|hikes? rates|raises? (interest )?rates|raising rates|hawkish|tighten(s|ing)? (monetary )?policy)\\b');
    if (cut !== hike && (cut || hike)){ if (cur) return say(cut ? -1 : 1, cur, cut ? 'Rate cuts usually weaken the currency' : 'Rate hikes usually strengthen the currency');
      const o = gold || risk; if (o) return say(cut ? 1 : -1, o, cut ? 'Rate cuts usually lift gold, shares and crypto' : 'Rate hikes usually weigh on gold, shares and crypto'); }
    /* inflation: hotter = higher rates for longer */
    if (this.has(t, '\\b(inflation|cpi|pce|consumer prices|producer prices|ppi)\\b')){
      const hot = this.has(t, '\\b(hotter|higher than expected|above expectations|accelerat|surges?|jumps?|rises? more|sticky|heats? up|rebounds?)\\b'), cool = this.has(t, '\\b(cool(s|ing|er)?|slows?|eases?|lower than expected|below expectations|falls?|drops?|softer)\\b');
      if (hot !== cool && (hot || cool)){ if (cur) return say(hot ? 1 : -1, cur, hot ? 'Hotter inflation keeps rates high: usually good for the currency' : 'Cooling inflation opens the door to cuts: usually weighs on the currency');
        const o = gold || risk; if (o) return say(hot ? -1 : 1, o, hot ? 'Hotter inflation keeps rates high: usually weighs on gold, shares and crypto' : 'Cooling inflation opens the door to cuts: usually lifts gold, shares and crypto'); } }
    /* jobs and growth */
    if (this.has(t, '\\b(payrolls|jobs|employment|gdp|growth|retail sales|pmi)\\b')){
      const strong = this.has(t, '\\b(beats?|strong(er)?|surges?|jumps?|tops? (forecasts|expectations)|better than expected|robust|accelerat)\\b'), weak = this.has(t, '\\b(miss(es)?|weak(er)?|slows?|falls?|shrinks?|contracts?|worse than expected|disappoint)\\b');
      if (strong !== weak && (strong || weak)){ if (cur) return say(strong ? 1 : -1, cur, strong ? 'Strong data usually supports the currency' : 'Weak data usually weighs on the currency');
        const eq = A.find(a => /^(US500|US100|US30|DE40|UK100|JP225|HK50)$/.test(a));
        if (eq) return say(strong ? 1 : -1, eq, strong ? 'Strong data usually supports shares' : 'Weak data usually weighs on shares'); } }
    /* oil supply */
    if (oil){ if (this.has(t, '\\b(output cuts?|cuts? (output|production|supply)|supply (cut|disruption|fears)|disruptions?|blockade|closure|inventor(y|ies) (draw|fall|drop)|draws?)\\b')) return say(1, oil, 'Less supply usually lifts the oil price');
      if (this.has(t, '\\b(raises? (output|production)|output (hike|increase)|inventor(y|ies) (build|rise|jump)|builds?|glut|surplus)\\b')) return say(-1, oil, 'More supply usually weighs on the oil price'); }
    /* war and sanctions: gold and oil up, risk down */
    if (this.has(t, '\\b(war|invasion|missile|attack|sanctions|escalat)')){ if (gold) return say(1, gold, 'Conflict usually sends money into gold'); if (oil) return say(1, oil, 'Conflict usually lifts oil on supply worries'); if (risk) return say(-1, risk, 'Conflict usually weighs on riskier markets'); }
    /* the words themselves */
    let s = 0; try { if (typeof Intel !== 'undefined' && Intel.scoreTitle) s = Intel.scoreTitle(title); } catch(e){}
    if (!s){ const P = /\b(surges?|soars?|rall(y|ies)|jumps?|record high|all-time high|approv(al|ed|es)|inflows?|beats?|upgrades?|gains?|climbs?|rebounds?|bullish|breakout)\b/g, N = /\b(plunges?|crash(es)?|tumbles?|slumps?|sinks?|hack(ed)?|exploit|ban(s|ned)?|lawsuit|sues|outflows?|downgrades?|bankrupt|fraud|bearish|sell-?off|falls?|drops?|losses)\b/g;
      s = (t.match(P) || []).length - (t.match(N) || []).length; }
    const main = risk || gold || oil || cur || A[0];
    if (s > 0 && main) return say(1, main, 'The headline’s words point up');
    if (s < 0 && main) return say(-1, main, 'The headline’s words point down');
    return say(0, main || '', 'The headline does not say which way'); },

  /* everything for one news item (cached by title) */
  _c: new Map(),
  of(n){ const k = (n && n.title) || ''; if (this._c.has(k)) return this._c.get(k);
    const as = this.assets(k), mk = new Set();
    (n.tags || []).forEach(x => { if (this.MARKET[x]) mk.add(this.MARKET[x]); }); as.forEach(a => mk.add(a[1]));
    const r = { markets: [...mk].slice(0, 3), assets: as.slice(0, 3).map(a => a[0]), bias: this.bias(k, as) };
    if (this._c.size > 600) this._c.clear(); this._c.set(k, r); return r; },
  html(n){ const r = this.of(n), b = r.bias, tip = ' — a reading of the headline, not a trade signal on its own';
    return '<span class="ntRow">' + r.markets.map(m => '<i class="ntMk ' + m.toLowerCase() + '">' + this.esc(m) + '</i>').join('') +
      r.assets.map(a => '<i class="ntAs">' + this.esc(a) + '</i>').join('') +
      (b.dir ? '<i class="ntSide ' + (b.dir > 0 ? 'buy' : 'sell') + '" title="' + this.esc(b.why + tip) + '">' + (b.dir > 0 ? '▲ BUY ' : '▼ SELL ') + this.esc(b.on) + '</i>'
        : '<i class="ntSide none" title="' + this.esc(b.why + tip) + '">no clear side</i>') + '</span>'; },

  /* the News room (both looks) gets them too */
  wrapRoom(){ if (typeof MarketNews === 'undefined' || !MarketNews.card) return false; if (MarketNews._nt) return true; MarketNews._nt = true;
    const card = MarketNews.card, me = this;
    MarketNews.card = function(n){ const h = card.apply(this, arguments); try { const i = h.indexOf('</div>'); if (i > 0) return h.slice(0, i + 6) + me.html(n) + h.slice(i + 6); } catch(e){} return h; };
    try { if (MarketNews.opened) MarketNews.render(); } catch(e){}
    return true; },
  init(){ let n = 0; const t = setInterval(() => { if (this.wrapRoom() || ++n > 60) clearInterval(t); }, 500); },
};
NewsTags.init();
