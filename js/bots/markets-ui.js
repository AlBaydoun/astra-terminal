/* ASTRA Terminal — where each bot may trade.
   One card per market (Crypto, Forex, Metals, Indices, Energy…). Switch a
   whole market on or off, or go inside it and mark every pair:
     allowed   — the bot may trade it (default)
     ★ preferred — looked at FIRST on every cycle, so when the bot has room
                  for only one or two trades these get the chance before the rest
     ✕ blocked  — never traded by this bot
   Stored on the bot's own settings (groups / preferred / blocked). The
   Prohibited list still has the last word over everything here. */
const BotMarkets = {
  q: {},                                  // search text per bot
  /* the Markets section folded or open, per bot — remembered */
  FOLD_KEY: 'astra_mkfold',
  folded(id){ const f = lsGet(this.FOLD_KEY, {}) || {}; return !!f[id]; },
  toggleFold(id){ const f = lsGet(this.FOLD_KEY, {}) || {}; if (f[id]) delete f[id]; else f[id] = true; lsSet(this.FOLD_KEY, f); Bots.render(); },
  short(sym){ const b = baseAsset(sym); const i = b.lastIndexOf('.'); return i > 0 && b.length - i <= 5 ? b.slice(0, i) : b; },

  /* the pairs a bot's old whitelist (instruments) excluded count as blocked */
  effectiveBlocked(cfg, pool){
    const blocked = new Set(cfg.blocked || []);
    if (cfg.instruments && cfg.instruments.length) for (const s of pool) if (!cfg.instruments.includes(s)) blocked.add(s);
    return blocked;
  },
  stateOf(cfg, sym, blocked){
    if (blocked.has(sym)) return 'blocked';
    if ((cfg.preferred || []).includes(sym)) return 'preferred';
    return 'allowed';
  },

  /* "04.10.2026 12:14" in the computer's own clock */
  stamp(t){ const d = typeof Clock !== 'undefined' ? Clock.d(t) : new Date(t), p = n => String(n).padStart(2, '0'); return p(d.getDate()) + '.' + p(d.getMonth() + 1) + '.' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); },
  lastFor(log, groupLabel){ for (let i = log.length - 1; i >= 0; i--){ const e = log[i]; if ((e.on || []).includes(groupLabel) || (e.off || []).includes(groupLabel)) return e; } return null; },
  describe(e){
    const parts = [];
    if (e.on && e.on.length) parts.push('<b class="up">switched on:</b> ' + esc(e.on.join(', ')));
    if (e.off && e.off.length) parts.push('<b class="down">switched off:</b> ' + esc(e.off.join(', ')));
    const few = l => l.slice(0, 6).map(s => this.short(s)).join(', ') + (l.length > 6 ? ' +' + (l.length - 6) + ' more' : '');
    if (e.pairsOn && e.pairsOn.length) parts.push('<b class="up">pairs allowed:</b> ' + esc(few(e.pairsOn)));
    if (e.pairsOff && e.pairsOff.length) parts.push('<b class="down">pairs blocked:</b> ' + esc(few(e.pairsOff)));
    return parts.join(' · ');
  },
  histOpen: {},
  view(b, cfg){
    const G = Bots.marketGroups();
    const log = Bots.marketLog ? Bots.marketLog(b.id) : [];
    const chosen = cfg.groups && cfg.groups.length ? cfg.groups : null;      // null = every market
    const stats = Bots.perInstrument(b.id);
    const resolved = Bots.allowed(b);
    const q = (this.q[b.id] || '').toLowerCase();
    const presets = Object.entries(G).map(([id, g]) =>
      `<button class="bMini${chosen && chosen.length === 1 && chosen[0] === id ? ' on' : ''}" data-mkonly="${esc(id)}" title="Trade ${esc(g.label)} and nothing else">Only ${esc(g.label)}</button>`).join('') +
      `<button class="bMini${!chosen ? ' on' : ''}" data-mkonly="*" title="Every market">All markets</button>`;

    const cards = Object.entries(G).map(([id, g]) => {
      const on = chosen ? chosen.includes(id) : (id !== 'stocks' && id !== 'other');     /* shares and the leftovers are opt-in */
      const blocked = this.effectiveBlocked(cfg, g.syms);
      const pref = g.syms.filter(s => (cfg.preferred || []).includes(s)).length;
      const nBlocked = g.syms.filter(s => blocked.has(s)).length;
      const nLive = g.syms.filter(s => resolved.includes(s)).length;
      const chips = on ? g.syms.filter(s => !q || s.toLowerCase().includes(q) || baseAsset(s).toLowerCase().includes(q)).map(sym => {
        const st = this.stateOf(cfg, sym, blocked);
        const rec = stats[sym];
        const recTxt = rec ? (rec.net >= 0 ? '+' : '') + fmtNum(rec.net) + ' · ' + rec.n + ' trades' : 'no trades yet';
        const live = typeof Feed !== 'undefined' ? Feed.isLive(sym) : true;
        return `<button class="mkPair ${st}${rec ? (rec.net > 0 ? ' good' : rec.net < 0 ? ' bad' : '') : ''}${live ? '' : ' off'}" data-mkpair="${esc(id)}|${esc(sym)}"
          title="${esc(baseAsset(sym) + ' — ' + recTxt + (live ? '' : ' · no live price right now') + ' — click: allowed → ★ preferred → ✕ blocked')}">
          <i>${st === 'preferred' ? '★' : st === 'blocked' ? '✕' : ''}</i>${esc(this.short(sym))}<small>${rec ? (rec.net >= 0 ? '+' : '') + fmtNum(rec.net) : ''}</small></button>`;
      }).join('') : '';
      return `<div class="mkCard${on ? '' : ' off'}">
        <div class="mkCardHead">
          <label class="bsSwitch" title="${on ? 'Switch this whole market off for this bot' : 'Switch this market on for this bot'}"><input type="checkbox" data-mkgroup="${esc(id)}" ${on ? 'checked' : ''}><i></i></label>
          <b>${esc(g.label)}</b>${(() => { const ev = this.lastFor(log, g.label); return ev ? `<span class="mkSince" title="${esc(this.stamp(ev.t))}">${on ? 'on' : 'off'} since ${esc(this.stamp(ev.t))}</span>` : ''; })()}
          <span class="dim2">${(id === 'stocks' || id === 'other') && !on ? (id === 'stocks' ? 'US share CFDs' : 'European share CFDs and anything else the account offers') + ' — off unless you switch them on · ' + g.syms.length + ' names' : on ? nLive + ' tradable now · ' + (g.syms.length - nBlocked) + ' of ' + g.syms.length + ' allowed' + (pref ? ' · ' + pref + ' ★' : '') + (nBlocked ? ' · ' + nBlocked + ' ✕' : '') : 'off — ' + g.syms.length + ' pairs'}</span>
          ${on ? `<span class="mkCardTools">
            <button class="bMini" data-mkall="${esc(id)}|allow" title="Allow every pair in this market">All allowed</button>
            <button class="bMini" data-mkall="${esc(id)}|block" title="Block every pair, then allow the ones you want">All blocked</button>
            <button class="bMini" data-mkall="${esc(id)}|winners" title="Prefer the pairs this bot has actually earned on">★ its winners</button>
          </span>` : ''}
        </div>
        ${on ? `<div class="mkPairs">${chips || '<span class="dim2">nothing matches the search</span>'}</div>` : ''}
      </div>`;
    }).join('');

    const prefAll = (cfg.preferred || []).filter(s => resolved.includes(s));
    const last = log[log.length - 1], open = !!this.histOpen[b.id];
    const history = `<div class="mkHist">🕒 ${last
      ? `Last change <b>${esc(this.stamp(last.t))}</b> — ${this.describe(last)} <button class="bMini" data-mkhist="${esc(b.id)}">${open ? 'Hide history' : 'History (' + log.length + ')'}</button>`
      : '<span class="dim2">No market change recorded yet — from now on every switch is stamped with its date and time.</span>'}
      ${open ? `<div class="mkHistList">${log.slice().reverse().map(e => `<div><span>${esc(this.stamp(e.t))}</span>${this.describe(e)}</div>`).join('')}</div>` : ''}</div>`;
    return `<div class="mkWrap">
      ${history}
      <div class="mkPresets"><span class="insLbl">Quick</span>${presets}</div>
      <div class="mkSearchRow">
        <input type="search" class="mkSearch" data-mksearch="1" placeholder="Find a pair in the lists below…" value="${esc(this.q[b.id] || '')}">
        <span class="mkLegend"><i class="allowed"></i> allowed <i class="preferred">★</i> preferred — looked at first <i class="blocked">✕</i> blocked</span>
      </div>
      ${cards}
      <div class="mkSummary">This bot may trade <b>${resolved.length}</b> instrument${resolved.length === 1 ? '' : 's'} right now${prefAll.length ? ' — it looks at <b>' + prefAll.map(s => this.short(s)).join(', ') + '</b> first' : ''}.
        Closed markets and the Prohibited list are taken out automatically.</div>
    </div>`;
  },

  bind(host, b){
    const cfg = () => Bots.cfg(b.id);
    const save = () => { Bots.saveCfg(b.id); Bots.render(); };
    host.querySelectorAll('[data-mkonly]').forEach(el => el.addEventListener('click', () => {
      const c = cfg(); const id = el.dataset.mkonly;
      c.groups = id === '*' ? null : [id];
      save(); toast(id === '*' ? WorkspaceUI.name(b) + ' may trade every market' : WorkspaceUI.name(b) + ' now trades ' + Bots.marketGroups()[id].label + ' only', 'ok');
    }));
    host.querySelectorAll('[data-mkgroup]').forEach(el => el.addEventListener('change', () => {
      const c = cfg(); const all = Object.keys(Bots.marketGroups()); const id = el.dataset.mkgroup;
      const dflt = all.filter(g => g !== 'stocks' && g !== 'other');
      let list = (c.groups && c.groups.length) ? c.groups.slice() : dflt.slice();
      list = el.checked ? (list.includes(id) ? list : list.concat([id])) : list.filter(x => x !== id);
      if (!list.length){ toast('A bot needs at least one market', 'warn'); Bots.render(); return; }
      c.groups = (list.length === dflt.length && dflt.every(g => list.includes(g))) ? null : list;
      save();
    }));
    host.querySelectorAll('[data-mkpair]').forEach(el => el.addEventListener('click', () => {
      const c = cfg(); const [gid, sym] = el.dataset.mkpair.split('|');
      const pool = (Bots.marketGroups()[gid] || {}).syms || [];
      /* the old whitelist becomes an explicit blocked list the first time a pair is touched */
      if (c.instruments && c.instruments.length){ c.blocked = [...this.effectiveBlocked(c, Bots.groupSymbols(Object.keys(Bots.marketGroups())))]; c.instruments = null; }
      const blocked = new Set(c.blocked || []), pref = new Set(c.preferred || []);
      const st = this.stateOf(c, sym, blocked);
      if (st === 'allowed'){ pref.add(sym); }
      else if (st === 'preferred'){ pref.delete(sym); blocked.add(sym); }
      else { blocked.delete(sym); }
      c.preferred = [...pref]; c.blocked = [...blocked];
      save();
    }));
    host.querySelectorAll('[data-mkall]').forEach(el => el.addEventListener('click', () => {
      const c = cfg(); const [gid, what] = el.dataset.mkall.split('|');
      const pool = (Bots.marketGroups()[gid] || {}).syms || [];
      if (c.instruments && c.instruments.length){ c.blocked = [...this.effectiveBlocked(c, Bots.groupSymbols(Object.keys(Bots.marketGroups())))]; c.instruments = null; }
      let blocked = new Set(c.blocked || []), pref = new Set(c.preferred || []);
      if (what === 'allow'){ for (const s of pool){ blocked.delete(s); } }
      if (what === 'block'){ for (const s of pool){ blocked.add(s); pref.delete(s); } }
      if (what === 'winners'){
        const stats = Bots.perInstrument(b.id);
        const winners = pool.filter(s => stats[s] && stats[s].net > 0);
        if (!winners.length) return toast('This bot has not earned on any pair in ' + Bots.marketGroups()[gid].label + ' yet', 'warn');
        for (const s of winners){ pref.add(s); blocked.delete(s); }
      }
      c.blocked = [...blocked]; c.preferred = [...pref];
      save();
    }));
    host.querySelectorAll('[data-mkhist]').forEach(el => el.addEventListener('click', e => { e.stopPropagation(); this.histOpen[b.id] = !this.histOpen[b.id]; Bots.render(); }));
    const search = host.querySelector('[data-mksearch]');
    if (search) search.addEventListener('input', () => { this.q[b.id] = search.value; Bots.render(); const s2 = document.querySelector('[data-mksearch]'); if (s2){ s2.focus(); s2.setSelectionRange(s2.value.length, s2.value.length); } });
  },
};

/* the fold button on every bot's Markets section (one listener, the page is rebuilt often) */
document.addEventListener('click', e => {
  const b = e.target.closest && e.target.closest('[data-mkfold]');
  if (b){ e.preventDefault(); BotMarkets.toggleFold(b.dataset.mkfold); }
});
