/* ASTRA · Settings → Right panel: which side-panel tabs are there, and how the panel behaves.
     TABS     every tab of the right-hand panel (Watch, Bots, Depth, Alerts, Paper, AI, Notes, News, Heatmap …,
              read from the panel itself, so tabs added later show up too) on or off, one by one or all at once.
              A tab that is off is taken out of the strip; if it was open, the first tab still on opens.
              Its records stay (notes, alerts, paper trades): switching it on brings it back as it was.
     STRIPS   the clock strip at the top and the news stream at the foot (the same switches as the View menu).
     NEWS     how often the news stream at the foot moves on: never, or every 15 s … 2 min.
     WATCH    crypto in the watchlist opens Binance on an uptrend and JustMarkets on a strong downtrend (WatchVenue).
   Keys: astra_side_tabs_off (list of tab ids), astra_side_news_every (seconds, 0 = still),
         astra_side_clock_off / astra_side_news_off (shared with the View menu). */
const SideCfg = {
  KEY: 'astra_side_tabs_off', EVERY_KEY: 'astra_side_news_every',
  STRIPS: [['cpNoClock', 'astra_side_clock_off', 'Clock strip', 'trading sessions at the top of the panel'], ['cpNoNews', 'astra_side_news_off', 'News stream', 'headlines at the foot of the panel']],
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  read(){ try { const v = JSON.parse(localStorage.getItem(this.KEY) || '[]'); return Array.isArray(v) ? v.map(String) : []; } catch(e){ return []; } },
  write(v){ try { localStorage.setItem(this.KEY, JSON.stringify([...new Set(v)])); } catch(e){} this.apply(); this.repaint(); },
  newsEvery(){ let v = null; try { v = localStorage.getItem(this.EVERY_KEY); } catch(e){} const n = v == null || v === '' ? 30 : Number(v); return [0, 15, 30, 60, 120].includes(n) ? n : 30; },
  setEvery(n){ try { localStorage.setItem(this.EVERY_KEY, String(n)); } catch(e){} this.repaint(); },
  stripOff(key){ try { return localStorage.getItem(key) === '1'; } catch(e){ return false; } },
  setStrip(i, off){ const o = this.STRIPS[i]; if (!o) return; try { localStorage.setItem(o[1], off ? '1' : ''); } catch(e){} document.documentElement.classList.toggle(o[0], off);
    try { if (typeof ChartPlus !== 'undefined' && ChartPlus.paintOpts) ChartPlus.paintOpts(); } catch(e){} this.repaint(); },

  /* the tabs, as the panel has them now */
  tabs(){ return [...document.querySelectorAll('#sideTabs button[data-tab]')].map(b => { let n = (b.dataset.tml || '').trim();
      if (!n) n = (b.textContent || '').replace(/\s+/g, ' ').trim(); if (!n) n = String(b.title || '').split(/[:—(]/)[0].trim(); if (!n) n = b.dataset.tab;
      n = n.length > 2 && n === n.toUpperCase() ? n.charAt(0) + n.slice(1).toLowerCase() : n;
      return { id: b.dataset.tab, name: n, tip: b.title || '' }; }).filter((t, i, a) => a.findIndex(x => x.id === t.id) === i); },

  /* take the switched-off tabs out of the strip; open another if the open one went */
  apply(){ const off = this.read(), H = document.documentElement;
    let st = document.getElementById('sideCfgStyle'); if (!st){ st = document.createElement('style'); st.id = 'sideCfgStyle'; document.head.appendChild(st); }
    st.textContent = off.map(id => '#sideTabs button[data-tab="' + String(id).replace(/["\\]/g, '') + '"]').join(',') + (off.length ? '{display:none!important}' : '');
    const tabs = [...document.querySelectorAll('#sideTabs button[data-tab]')], on = tabs.filter(b => !off.includes(b.dataset.tab));
    const all = tabs.length > 0 && !on.length; H.classList.toggle('sideAllOff', all);
    const body = document.querySelector('#sidebar .sideBody') || document.querySelector('.sideBody');
    if (body && !document.getElementById('sideAllOffNote')){ const n = document.createElement('div'); n.id = 'sideAllOffNote'; n.innerHTML = '<b>Every tab of this panel is switched off.</b><span>Switch them on in Settings → Right panel.</span><button type="button" data-sc="allon">Switch them all on</button>'; body.appendChild(n); }
    const act = tabs.find(b => b.classList.contains('active'));
    if (act && off.includes(act.dataset.tab) && on[0]) on[0].click(); },

  /* ---------- Settings → Right panel ---------- */
  repaint(){ const el = document.getElementById('crSideBody'); if (el){ el.dataset.sig = ''; this.paint(el); } },
  paint(el){ const tabs = this.tabs(), off = new Set(this.read()), every = this.newsEvery(), W = typeof WatchVenue !== 'undefined' ? WatchVenue.cfg() : null;
    const sig = JSON.stringify([tabs.map(t => t.id + t.name), [...off], every, W, this.STRIPS.map(o => this.stripOff(o[1]))]); if (el.dataset.sig === sig) return; el.dataset.sig = sig;
    const nOn = tabs.filter(t => !off.has(t.id)).length;
    const sw = (on, attr, title) => '<button type="button" class="scSw' + (on ? ' on' : '') + '" ' + attr + ' role="switch" aria-checked="' + on + '" title="' + this.esc(title) + '"><i></i></button>';
    const seg = (cur, list, attr) => '<div class="mkSegs">' + list.map(x => '<button type="button" class="mkSeg' + (cur === x[0] ? ' on' : '') + '" ' + attr + '="' + x[0] + '" aria-pressed="' + (cur === x[0]) + '"><b>' + x[1] + '</b></button>').join('') + '</div>';
    let h = '<div class="scHead"><div><b>Tabs</b><span>' + nOn + ' of ' + tabs.length + ' on' + (nOn ? '' : ' · the panel is empty') + '</span></div><div class="scAll"><button type="button" class="crBtn go" data-sc="allon">All on</button><button type="button" class="crBtn" data-sc="alloff">All off</button></div></div>';
    h += tabs.length ? '<div class="scTabs">' + tabs.map(t => { const on = !off.has(t.id); return '<div class="scTab' + (on ? ' on' : '') + '"><b>' + this.esc(t.name) + '</b>' + sw(on, 'data-sc="tab:' + this.esc(t.id) + '"', (on ? 'Switch off: ' : 'Switch on: ') + t.name) + '</div>'; }).join('') + '</div>'
      : '<p class="mkFoot">The panel’s tabs appear here once the chart page has loaded.</p>';
    h += '<p class="mkFoot">A tab that is off leaves the strip; what it keeps (notes, alerts, paper trades) stays saved and is back when you switch it on.</p>';
    h += '<div class="scHead"><div><b>Strips</b><span>above and below the tabs</span></div></div><div class="scTabs">' + this.STRIPS.map((o, i) => { const on = !this.stripOff(o[1]); return '<div class="scTab' + (on ? ' on' : '') + '"><b>' + o[2] + '<small>' + o[3] + '</small></b>' + sw(on, 'data-sc="strip:' + i + '"', o[2]) + '</div>'; }).join('') + '</div>';
    h += '<div class="mkScope"><div><b>News stream moves on</b><span>How often the headlines at the foot change. Only the new one slides in; the others stay put.</span></div>' +
      seg(every, [[0, 'Never'], [15, '15 s'], [30, '30 s'], [60, '1 min'], [120, '2 min']], 'data-scevery') + '</div>';
    if (W) h += '<div class="mkScope"><div><b>Crypto in the watchlist opens by its trend</b><span>Up today: the Binance chart. Strong downtrend: the JustMarkets chart. In between: the market it is listed on. The badge beside each name shows where it goes.</span></div>' +
      sw(W.on, 'data-sc="route"', 'Crypto opens by its trend') + '</div>' +
      (W.on ? '<div class="mkScope"><div><b>Strong downtrend from</b><span>Today’s change at or below this opens JustMarkets.</span></div>' + seg(W.down, [[-1, '−1%'], [-2, '−2%'], [-3, '−3%'], [-5, '−5%'], [-8, '−8%']], 'data-scdown') + '</div>' : '');
    el.innerHTML = h; },
  click(e){ const b = e.target.closest && e.target.closest('[data-sc],[data-scevery],[data-scdown]'); if (!b) return; e.preventDefault();
    if (b.dataset.scevery != null) return this.setEvery(Number(b.dataset.scevery));
    if (b.dataset.scdown != null){ if (typeof WatchVenue !== 'undefined') WatchVenue.setCfg({ down: Number(b.dataset.scdown) }); return this.repaint(); }
    const v = b.dataset.sc, off = this.read();
    if (v === 'allon') return this.write([]);
    if (v === 'alloff') return this.write(this.tabs().map(t => t.id));
    if (v.startsWith('tab:')){ const id = v.slice(4); return this.write(off.includes(id) ? off.filter(x => x !== id) : off.concat(id)); }
    if (v.startsWith('strip:')){ const i = +v.slice(6); return this.setStrip(i, !this.stripOff(this.STRIPS[i][1])); }
    if (v === 'route' && typeof WatchVenue !== 'undefined'){ WatchVenue.setCfg({ on: !WatchVenue.cfg().on }); return this.repaint(); } },
  init(){ if (this._on) return; this._on = true; document.addEventListener('click', e => this.click(e));
    let n = 0; const t = setInterval(() => { const st = document.getElementById('sideTabs'); if (st){ clearInterval(t); this.apply();
        new MutationObserver(() => { clearTimeout(this._mt); this._mt = setTimeout(() => { this.apply(); this.repaint(); }, 60); }).observe(st, { childList: true }); }
      else if (++n > 80) clearInterval(t); }, 250); },
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => SideCfg.init()); else SideCfg.init();
