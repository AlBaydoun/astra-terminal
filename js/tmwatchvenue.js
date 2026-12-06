/* ASTRA · the watchlist says which market each row is, and picks the market for crypto by its trend.
   Every row gets a clear BINANCE or JUSTMARKETS badge right under its name (both looks).
   A coin that is on both markets (ETH: ETHUSDT on Binance, ETHUSD on JustMarkets) opens the chart that
   suits the day's move:
     uptrend (today's change at or above 0%)                  -> the Binance chart (Spot buys there)
     strong downtrend (today's change at or below the line,   -> the JustMarkets chart (it can sell short)
       -3% unless you set another one in Settings -> Right panel)
     in between                                               -> the market the row is listed on
   With Binance switched off it is always JustMarkets. The badge shows the market the click will open,
   with an arrow when the trend chose it. It only reads prices and opens charts; it never trades.
   Setting: astra_watch_route = { on, down } (on by default, down = -3). */
const WatchVenue = {
  KEY: 'astra_watch_route',
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  cfg(){ let c = null; try { c = JSON.parse(localStorage.getItem(this.KEY) || 'null'); } catch(e){}
    c = c && typeof c === 'object' ? c : {}; const d = Number(c.down); return { on: c.on !== false, down: Number.isFinite(d) && d < 0 && d >= -20 ? d : -3 }; },
  setCfg(p){ const c = Object.assign(this.cfg(), p || {}); try { localStorage.setItem(this.KEY, JSON.stringify(c)); } catch(e){} this.paint(true); },
  bnOn(){ try { return typeof MarketSources === 'undefined' || MarketSources.binanceOn(); } catch(e){ return true; } },
  venue(sym){ try { if (typeof Venue !== 'undefined') return Venue.of(sym); } catch(e){} return /USDT$/.test(sym) ? 'BN' : 'JM'; },
  base(sym){ return String(sym || '').toUpperCase().replace(/\.[A-Z]{1,4}$/, '').replace(/USDT$/, '').replace(/USD$/, ''); },
  isCrypto(sym){ if (this.venue(sym) === 'BN') return true;
    try { if (typeof Bots !== 'undefined' && Bots.groupOfAny) return Bots.groupOfAny(sym) === 'crypto'; } catch(e){} return false; },
  /* the same coin on the other market */
  pairOf(sym){ if (this.venue(sym) === 'BN') return sym; let p = null; try { p = typeof LiveMap !== 'undefined' ? LiveMap.pairOf(sym) : null; } catch(e){}
    if (p) return p; const c = this.base(sym) + 'USDT'; try { if (typeof STORE !== 'undefined' && (STORE.universe || []).includes(c)) return c; } catch(e){} return null; },
  jmOf(sym){ if (this.venue(sym) === 'JM') return sym; let j = null; try { j = typeof LiveMap !== 'undefined' ? LiveMap.jmOf(sym) : null; } catch(e){}
    if (j) return j; const b = this.base(sym); let list = []; try { list = MarketSources.brokerList(); } catch(e){}
    const mine = (typeof Watch !== 'undefined' && Watch.list) || [];
    const all = list.filter(s => this.base(s) === b && /USD/.test(s)); return all.find(s => mine.includes(s)) || all[0] || null; },
  pct(sym){ try { const t = STORE.tickers.get(sym); return t && Number.isFinite(+t.pct) ? +t.pct : null; } catch(e){ return null; } },
  /* where a click on this row goes, and why */
  route(sym){ const own = this.venue(sym) || 'JM', bn = this.bnOn();
    if (!this.isCrypto(sym)) return { sym, v: own === 'BN' && !bn ? 'BN' : own, arrow: 0 };
    const p = bn ? this.pairOf(sym) : null, j = this.jmOf(sym), C = this.cfg();
    if (!bn) return { sym: j || sym, v: j ? 'JM' : own, arrow: 0, why: 'Binance is switched off' };
    if (!C.on || !p || !j) return { sym, v: own, arrow: 0 };
    const pct = this.pct(p) != null ? this.pct(p) : this.pct(j) != null ? this.pct(j) : this.pct(sym);
    if (pct == null) return { sym, v: own, arrow: 0 };
    const f = (pct >= 0 ? '+' : '') + pct.toFixed(2) + '%';
    if (pct >= 0) return { sym: p, v: 'BN', arrow: 1, pct, why: 'Uptrend today (' + f + '): opens the Binance chart, ' + p };
    if (pct <= C.down) return { sym: j, v: 'JM', arrow: -1, pct, why: 'Strong downtrend today (' + f + ', at or below ' + C.down + '%): opens the JustMarkets chart, ' + j };
    return { sym, v: own, arrow: 0, pct, why: 'Mild move today (' + f + '): opens the market it is listed on' }; },

  /* ---------- the badges ---------- */
  rows(){ const out = []; try { for (const [sym, row] of Object.entries((typeof Watch !== 'undefined' && Watch.rows) || {})) if (row && row.isConnected) out.push([sym, row]); } catch(e){} return out; },
  paint(force){ for (const [sym, row] of this.rows()){ const r = this.route(sym), sig = r.v + r.arrow + r.sym;
      let b = row.querySelector('.wVen'); if (b && b.dataset.sig === sig && !force) continue;
      const name = row.querySelector('.wname'); if (!name) continue;
      if (!b){ b = document.createElement('em'); const sub = name.querySelector('span'); if (sub) sub.prepend(b); else name.appendChild(b); }
      b.dataset.sig = sig; b.className = 'wVen ' + (r.v === 'BN' ? 'bn' : 'jm') + (r.arrow > 0 ? ' up' : r.arrow < 0 ? ' dn' : '');
      b.textContent = (r.arrow > 0 ? '▲ ' : r.arrow < 0 ? '▼ ' : '') + (r.v === 'BN' ? 'BINANCE' : 'JUSTMARKETS');
      b.title = r.why || (r.v === 'BN' ? 'Binance Spot pair' : 'JustMarkets · MetaTrader 5'); row.dataset.goto = r.sym !== sym ? r.sym : ''; } },
  /* a click on a crypto row opens the market its trend picked (the row's own buttons keep working) */
  click(e){ const row = e.target.closest && e.target.closest('#watchBody .wrow'); if (!row || !row.dataset.goto) return;
    if (e.target.closest('button, .wdel, .wstar, [data-wmv]')) return;
    const found = this.rows().find(x => x[1] === row); if (!found) return; const r = this.route(found[0]); if (!r.sym || r.sym === found[0]) return;
    e.stopPropagation(); e.preventDefault();
    try { typeof WorkspaceUI !== 'undefined' ? WorkspaceUI.openChart(r.sym) : App.setSymbol(r.sym); } catch(er){ try { App.setSymbol(r.sym); } catch(x){} } },
  init(){ if (this._on) return; const host = document.getElementById('watchBody'); if (!host) return false; this._on = true;
    host.addEventListener('click', e => this.click(e), true);
    new MutationObserver(() => { clearTimeout(this._mt); this._mt = setTimeout(() => this.paint(), 30); }).observe(host, { childList: true, subtree: false });
    setInterval(() => this.paint(), 5000); this.paint(true); return true; },
};
(function(){ let n = 0; const go = () => { if (WatchVenue.init() === false && ++n < 40) setTimeout(go, 500); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(go, 800)); else setTimeout(go, 800); })();
