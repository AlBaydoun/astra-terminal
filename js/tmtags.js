/* ASTRA · new look — quick tags on a trade: tap, don't type.

   Inside every trade's notes (the cards in the Trade tab, the ended list, the Replay) a tray of tags you tap:

     WHY        why you took it: your setup, a gut feeling, a signal, news, a level, a pattern, a breakout,
                a pullback … and the honest ones: fear of missing out, revenge, boredom, a test.
     TREND      with the trend, against it, in a range, calling a turn, trend unclear (one of them).
     TIMEFRAMES each of 5m · 15m · 1h · 4h · 1D: a tap says it agreed (✓), a second tap that it was against
                you (✗), a third clears it. From these the trade also gets "all agreed", "mixed" or "all against".
     MOOD       how you felt: calm, sure, excited, nervous, afraid, greedy, tired, angry (one of them).
     SURE       how sure you were, 1 to 5 flames.
     PLAN       you followed your plan, or broke it.
     EXECUTION  in too early, too late, chased the price, size too big or too small, moved the stop, closed
                too early, held too long, clean execution.
     MARKET     news day, wild market, quiet market, a session opening, thin hours.
     MINE       your own tags: type one (an emoji first gives it its icon) and it is there for every trade.

   Kept with the trade in astra_trade_tags (by the same name as its notes). The Deep Dive reads them: a "Your
   tags" section (each tag's trades, how often they won, what they made; press one to filter), a filter, and
   a rule field. This file stores tags and draws; it places, changes and closes nothing. */
'use strict';
const TradeTags = window.TradeTags = {
  KEY: 'astra_trade_tags', MKEY: 'astra_tags_mine',
  G: [
    { id: 'why', icon: '🎯', name: 'Why I took it', multi: true, col: '#4FD8F7', tags: [['plan', '🎯', 'My setup'], ['feel', '💭', 'Gut feeling'], ['signal', '📡', 'A signal / bot'], ['news', '📰', 'News'], ['level', '🧱', 'Key level'], ['pattern', '🕯', 'Candle pattern'], ['breakout', '🚀', 'Breakout'], ['pullback', '↩️', 'Pullback'], ['fomo', '😱', 'Fear of missing out'], ['revenge', '😤', 'Revenge'], ['bored', '🥱', 'Boredom'], ['test', '🧪', 'Testing an idea']] },
    { id: 'trend', icon: '🌊', name: 'Trend', multi: false, col: '#3DDC97', tags: [['with', '🌊', 'With the trend'], ['against', '🏊', 'Against the trend'], ['range', '↔️', 'In a range'], ['turn', '🔄', 'Calling a turn'], ['unsure', '❓', 'Trend unclear']] },
    { id: 'tf', icon: '⏱', name: 'Timeframes', tf: true, col: '#A78BFA', tags: [['5m'], ['15m'], ['1h'], ['4h'], ['1d']] },
    { id: 'mood', icon: '😌', name: 'Mood', multi: false, big: true, col: '#FFD778', tags: [['calm', '😌', 'Calm'], ['sure', '😎', 'Sure'], ['excited', '🤩', 'Excited'], ['nervous', '😬', 'Nervous'], ['fear', '😨', 'Afraid'], ['greedy', '🤑', 'Greedy'], ['tired', '😴', 'Tired'], ['angry', '😠', 'Angry']] },
    { id: 'conf', icon: '🔥', name: 'How sure', conf: true, col: '#FF9B5C', tags: [['1'], ['2'], ['3'], ['4'], ['5']] },
    { id: 'plan', icon: '✅', name: 'Plan', multi: false, col: '#3DDC97', tags: [['kept', '✅', 'Followed my plan'], ['broke', '⚠️', 'Broke my plan']] },
    { id: 'exec', icon: '🛠', name: 'Execution', multi: true, col: '#FF6BD6', tags: [['early', '⏩', 'In too early'], ['late', '⏳', 'In too late'], ['chased', '🏃', 'Chased the price'], ['big', '🐘', 'Size too big'], ['small', '🐭', 'Size too small'], ['moved', '🧲', 'Moved my stop'], ['cut', '✂️', 'Closed too early'], ['held', '⌛', 'Held too long'], ['clean', '💎', 'Clean execution']] },
    { id: 'mkt', icon: '🌍', name: 'Market', multi: true, col: '#7B8FFF', tags: [['news', '🗞', 'News day'], ['wild', '🌪', 'Wild market'], ['quiet', '😴', 'Quiet market'], ['open', '🔔', 'Session opening'], ['thin', '🌙', 'Thin hours']] },
    { id: 'mine', icon: '★', name: 'Mine', multi: true, mine: true, col: '#FFB648', tags: [] },
  ],
  TFN: { '5m': '5m', '15m': '15m', '1h': '1h', '4h': '4h', '1d': '1D' },
  $(id){ return document.getElementById(id); },
  esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  db(){ if (this._db) return this._db; try { this._db = JSON.parse(localStorage.getItem(this.KEY) || '{}') || {}; } catch(e){ this._db = {}; } return this._db; },
  save(){ try { localStorage.setItem(this.KEY, JSON.stringify(this._db || {})); } catch(e){} this.v = (this.v || 0) + 1; },   /* v: the Deep Dive draws again when the tags change */
  rec(key){ const r = this.db()[key]; return r && typeof r === 'object' ? { t: Array.isArray(r.t) ? r.t.slice() : [], tf: r.tf && typeof r.tf === 'object' ? Object.assign({}, r.tf) : {}, c: +r.c || 0 } : { t: [], tf: {}, c: 0 }; },
  put(key, r){ const d = this.db(); if (!r.t.length && !Object.keys(r.tf).length && !r.c) delete d[key]; else d[key] = { t: r.t, tf: r.tf, c: r.c || 0, at: Date.now() }; this.save(); },
  mine(){ try { const l = JSON.parse(localStorage.getItem(this.MKEY) || '[]'); return Array.isArray(l) ? l.filter(x => x && x.id && x.text) : []; } catch(e){ return []; } },
  group(id){ const g = this.G.find(x => x.id === id); if (g && g.mine) g.tags = this.mine().map(m => [m.id, m.icon || '★', m.text]); return g; },
  /* every tag a trade carries, flat: "why:feel", "tf:1h:+", "align:mixed", "conf:4" */
  flat(key){ const r = this.rec(key), out = r.t.slice(); const v = Object.entries(r.tf).filter(([, x]) => x); for (const [k, x] of v) out.push('tf:' + k + ':' + (x > 0 ? '+' : '-'));
    if (v.length){ const up = v.filter(([, x]) => x > 0).length; out.push('align:' + (up === v.length ? 'all' : up === 0 ? 'none' : 'mixed')); } if (r.c) out.push('conf:' + r.c); return out; },
  keyOf(t){ try { return typeof TradePlus !== 'undefined' ? TradePlus.keyOf(t) : ''; } catch(e){ return ''; } },
  of(t){ const k = this.keyOf(t); return k ? this.flat(k) : []; },
  /* a tag as words and an icon */
  info(id){ const p = String(id).split(':'), g = p[0];
    if (g === 'tf') return { g: 'tf', icon: p[2] === '+' ? '✓' : '✗', text: (this.TFN[p[1]] || p[1]) + (p[2] === '+' ? ' agreed' : ' against'), col: p[2] === '+' ? '#3DDC97' : '#FF6B7A' };
    if (g === 'align') return { g: 'align', icon: p[1] === 'all' ? '🧭' : p[1] === 'none' ? '🧱' : '🔀', text: p[1] === 'all' ? 'All timeframes agreed' : p[1] === 'none' ? 'All timeframes against' : 'Timeframes mixed', col: '#A78BFA' };
    if (g === 'conf') return { g: 'conf', icon: '🔥'.repeat(Math.max(1, Math.min(5, +p[1] || 1))), text: 'Sure ' + p[1] + ' of 5', col: '#FF9B5C' };
    const G = this.group(g), T = G && G.tags.find(x => x[0] === p.slice(1).join(':')); return T ? { g, icon: T[1], text: T[2], col: G.col } : { g, icon: '🏷', text: p.slice(1).join(':') || id, col: '#7C8BA8' }; },
  words(t){ return this.of(t).map(id => this.info(id).text).join(' · '); },
  icons(t){ return this.of(t).filter(id => !/^align:/.test(id)).map(id => this.info(id).icon).join(''); },
  GNAME: { why: 'Why I took it', trend: 'Trend', tf: 'Timeframes', align: 'Timeframes together', mood: 'Mood', conf: 'How sure', plan: 'Plan', exec: 'Execution', mkt: 'Market', mine: 'Mine' },

  /* ---------- the tray, inside a trade's notes ---------- */
  openKey: null, tab: 'why',
  html(key){ const r = this.rec(key), on = this.openKey === key, E = s => this.esc(s), chosen = this.flat(key).filter(id => !/^align:/.test(id));
    let h = '<div class="tgTray' + (on ? ' open' : '') + '" data-tgk="' + E(key) + '"><div class="tgOn">' + chosen.map(id => { const I = this.info(id); return '<button type="button" class="tgC" data-tg="del:' + E(id) + '" style="--c:' + I.col + '" title="' + E(I.text) + ' · press to take it off"><i>' + I.icon + '</i><span>' + E(I.text) + '</span></button>'; }).join('') +
      '<button type="button" class="tgOpen' + (chosen.length ? '' : ' empty') + '" data-tg="open" aria-expanded="' + on + '" title="Quick tags: tap what fits, no typing">' + (on ? 'Done' : chosen.length ? '🏷 +' : '🏷 Tag this trade') + '</button></div>';
    if (on){ const G = this.group(this.tab) || this.G[0];
      h += '<div class="tgTabs" role="tablist">' + this.G.map(g => { const n = g.tf ? Object.values(r.tf).filter(Boolean).length : g.conf ? (r.c ? 1 : 0) : r.t.filter(x => x.startsWith(g.id + ':')).length;
        return '<button type="button" role="tab" aria-selected="' + (g.id === G.id) + '" class="' + (g.id === G.id ? 'on' : '') + '" data-tg="tab:' + g.id + '" style="--c:' + g.col + '" title="' + E(g.name) + '"><i>' + g.icon + '</i><span>' + E(g.name) + '</span>' + (n ? '<b>' + n + '</b>' : '') + '</button>'; }).join('') + '</div>';
      h += '<div class="tgPick' + (G.big ? ' big' : '') + '" style="--c:' + G.col + '" role="group" aria-label="' + E(G.name) + '">';
      if (G.tf) h += '<p class="tgHint">tap once: agreed with your trade ✓ · twice: against it ✗ · three times: clear</p>' + G.tags.map(([k]) => { const v = r.tf[k] || 0; return '<button type="button" class="tgTf ' + (v > 0 ? 'up' : v < 0 ? 'dn' : '') + '" data-tg="tf:' + k + '" aria-label="' + this.TFN[k] + (v > 0 ? ' agreed' : v < 0 ? ' against' : ' not looked at') + '"><b>' + this.TFN[k] + '</b><i>' + (v > 0 ? '✓' : v < 0 ? '✗' : '·') + '</i></button>'; }).join('');
      else if (G.conf) h += '<p class="tgHint">how sure you were when you went in</p><div class="tgFlames">' + [1, 2, 3, 4, 5].map(n => '<button type="button" class="' + (r.c >= n ? 'lit' : '') + '" data-tg="conf:' + n + '" aria-label="Sure ' + n + ' of 5" aria-pressed="' + (r.c === n) + '">🔥</button>').join('') + '<span>' + (r.c ? ['', 'a guess', 'unsure', 'fair', 'sure', 'certain'][r.c] : 'not set') + '</span></div>';
      else { h += G.tags.map(([k, ic, tx]) => { const id = G.id + ':' + k, sel = r.t.includes(id); return '<button type="button" class="tgT' + (sel ? ' on' : '') + '" data-tg="t:' + E(id) + '" aria-pressed="' + sel + '"><i>' + ic + '</i><span>' + E(tx) + '</span>' + (G.mine ? '<u data-tg="forget:' + E(k) + '" title="Forget this tag (trades keep it)">×</u>' : '') + '</button>'; }).join('');
        if (G.mine) h += '<form class="tgAdd" autocomplete="off"><input type="text" maxlength="28" placeholder="Your own tag, e.g. 🐋 Big player move" aria-label="A tag of your own"><button type="submit">Add</button></form>'; if (!G.multi && !G.mine) h += '<p class="tgHint">one of these · tap again to clear</p>'; }
      h += '</div>'; }
    return h + '</div>'; },
  redraw(key, pop){ document.querySelectorAll('.tgTray').forEach(el => { if (el.dataset.tgk !== key) return; const t = document.createElement('div'); t.innerHTML = this.html(key); const n = t.firstChild; el.replaceWith(n); if (pop){ const b = n.querySelector('[data-tg="' + CSS.escape(pop) + '"]'); if (b){ b.classList.add('pop'); setTimeout(() => b.classList.remove('pop'), 600); } } });
    try { if (typeof TradePlus !== 'undefined') TradePlus._eSig = ''; } catch(e){} },
  act(key, a, b){ const r = this.rec(key), [k, ...rest] = a.split(':'), v = rest.join(':');
    if (k === 'open'){ this.openKey = this.openKey === key ? null : key; return this.redraw(key); }
    if (k === 'tab'){ this.tab = v; return this.redraw(key); }
    if (k === 'del'){ if (v.startsWith('tf:')){ const p = v.split(':'); delete r.tf[p[1]]; } else if (v.startsWith('conf:')) r.c = 0; else r.t = r.t.filter(x => x !== v); this.put(key, r); return this.redraw(key); }
    if (k === 't'){ const G = this.group(v.split(':')[0]); if (r.t.includes(v)) r.t = r.t.filter(x => x !== v); else { if (G && !G.multi) r.t = r.t.filter(x => !x.startsWith(G.id + ':')); r.t.push(v); } this.put(key, r); return this.redraw(key, 't:' + v); }
    if (k === 'tf'){ const c = r.tf[v] || 0; const n = c === 0 ? 1 : c > 0 ? -1 : 0; if (n) r.tf[v] = n; else delete r.tf[v]; this.put(key, r); return this.redraw(key, 'tf:' + v); }
    if (k === 'conf'){ r.c = r.c === +v ? 0 : +v; this.put(key, r); return this.redraw(key, 'conf:' + v); }
    if (k === 'forget'){ const m = this.mine().filter(x => x.id !== v); try { localStorage.setItem(this.MKEY, JSON.stringify(m)); } catch(e){} return this.redraw(key); } },
  addMine(key, text){ text = String(text || '').trim().slice(0, 28); if (!text) return; const m = /^(\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*)\s*(.*)$/u.exec(text), icon = m ? m[1] : '★', words = (m ? m[2] : text).trim() || text, id = words.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || ('t' + Date.now().toString(36));
    const L = this.mine(); if (!L.some(x => x.id === id)) L.push({ id, icon, text: words }); try { localStorage.setItem(this.MKEY, JSON.stringify(L)); } catch(e){}
    const r = this.rec(key), tid = 'mine:' + id; if (!r.t.includes(tid)) r.t.push(tid); this.put(key, r); this.redraw(key, 't:' + tid); },
  init(){ if (this._on) return; this._on = true;
    window.addEventListener('storage', e => { if (e.key === this.KEY) this._db = null; });
    document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('.tgTray [data-tg]'); if (!b) return; e.preventDefault(); e.stopPropagation(); const tray = b.closest('.tgTray'); this.act(tray.dataset.tgk, b.dataset.tg, b); }, true);
    document.addEventListener('submit', e => { const f = e.target.closest && e.target.closest('.tgAdd'); if (!f) return; e.preventDefault(); e.stopPropagation(); const tray = f.closest('.tgTray'), i = f.querySelector('input'); if (tray && i) this.addMine(tray.dataset.tgk, i.value); }, true);
    document.addEventListener('dblclick', e => { if (e.target.closest && e.target.closest('.tgTray')) e.stopPropagation(); }, true); },
};
TradeTags.init();
/* every trade's notes carry the tray, wherever they are drawn */
(function wrap(n){ if (typeof TradePlus === 'undefined' || !TradePlus.box){ if (n < 80) setTimeout(() => wrap(n + 1), 250); return; } if (TradePlus._tgWrap) return; TradePlus._tgWrap = true;
  const box = TradePlus.box.bind(TradePlus); TradePlus.box = (key, ended) => { const h = box(key, ended), i = h.indexOf('>'); return i < 0 ? h : h.slice(0, i + 1) + TradeTags.html(key) + h.slice(i + 1); }; })(0);
