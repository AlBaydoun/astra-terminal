/* Checks for the smart start of the MetaTrader link (server/launch.cjs).
   MetaTrader, the link and every window are stand-ins: nothing is opened, closed or attached to.
   Run:  node tests/launch-smart-checks.cjs */
'use strict';
process.env.ASTRA_DATA_DIR = require('path').join(require('os').tmpdir(), 'astra-launch-checks-' + process.pid);
const L = require('../server/launch.cjs');
const D = L._D;
let passed = 0, failed = 0;
const assert = (v, m) => { if (!v) throw new Error(m); };

/* a stand-in world: a clock, MetaTrader (closed / opening / logged in) and the link on port 8644 */
function world(o){
  const w = Object.assign({ clock: 0, termAt: 0, readyAt: 0, jm: true, connectedAt: null, link: 'off', linkReadyAfter: 6000, trading: false, pkg: true, other: false, calls: [] }, o || {});
  w.linkOpenedAt = null;
  Object.assign(D, {
    now: () => w.clock,
    sleep: async ms => { w.clock += ms; },
    terminalOpen: async () => w.clock >= w.termAt,
    mt5Ready: async () => { w.calls.push('probe'); if (!w.pkg) return { ok: false, why: 'package' }; if (w.clock < w.termAt) return { ok: false, why: 'closed' }; if (w.other) return { ok: false, why: 'other' };
      const logged = w.clock >= w.readyAt; return { ok: true, loggedIn: logged, connected: logged && (w.connectedAt == null || w.clock >= w.connectedAt), jm: w.jm }; },
    portUp: async port => port === 8644 && w.link !== 'off',
    mt5Health: async () => { if (w.link === 'off') return null; if (w.trading) return { ok: true, account: 1, trading: true };
      if (w.link === 'stale') return { ok: true, account: null, trading: false };
      if (w.link === 'opening') return w.clock - w.linkOpenedAt >= w.linkReadyAfter && w.clock >= w.readyAt ? { ok: true, account: 1, trading: false } : null;
      return { ok: true, account: 1, trading: false }; },
    open: link => { w.calls.push('open:' + (link.bat || 'mt5')); if (link.bat === 'START-MT5-Bridge.bat'){ w.link = 'opening'; w.linkOpenedAt = w.clock; }
      else if (!link.bat && w.other){ w.other = false; w.readyAt = Math.max(w.readyAt, w.clock + 20000); }      /* the JustMarkets one opens beside the other broker's */
      else if (!link.bat && w.termAt > w.clock + 8000) w.termAt = w.clock + 8000; return 'opened'; },
    tidy: async reopen => { w.calls.push(reopen ? 'tidy:reopen' : 'tidy'); if (reopen) w.link = 'off'; return ''; },
  });
  return w;
}
async function run(w){ const st = L.smartStart('check'); for (let i = 0; i < 2000 && /^(checking|waiting|opening)$/.test(L.smartSnap().state); i++) await new Promise(r => setImmediate(r)); return Object.assign({ first: st }, L.smartSnap()); }
async function check(name, fn){ try { await fn(); passed++; console.log('PASS ' + name); } catch(e){ failed++; console.log('FAIL ' + name + ' · ' + e.message); } }

(async () => {
  await check('A link that is already connected is left alone', async () => {
    const w = world({ link: 'up' }), s = await run(w);
    assert(s.state === 'ok' && /already running and connected/.test(s.step), s.state + ' ' + s.step);
    assert(!w.calls.some(c => /^open|^tidy/.test(c)), 'touched: ' + w.calls.join(','));
  });
  await check('The real-money link is never closed or reopened', async () => {
    const w = world({ link: 'stale', trading: true }), s = await run(w);
    assert(s.state === 'ok' && /real-money/.test(s.step), s.step); assert(!w.calls.some(c => /^open|^tidy/.test(c)), 'touched: ' + w.calls.join(','));
  });
  await check('MetaTrader closed: it is opened, ASTRA waits for the JustMarkets login, then opens the link', async () => {
    const w = world({ termAt: 60000, readyAt: 45000 }), s = await run(w);
    assert(s.state === 'ok' && /connected/.test(s.step), s.state + ' ' + s.step);
    const iMt5 = w.calls.indexOf('open:mt5'), iLink = w.calls.indexOf('open:START-MT5-Bridge.bat');
    assert(iMt5 === 0 && iLink > iMt5, 'order: ' + w.calls.join(','));
    assert(w.calls.slice(iMt5, iLink).includes('probe'), 'opened the link without MetaTrader confirming');
    assert(w.linkOpenedAt >= w.readyAt, 'link opened at ' + w.linkOpenedAt + ' before the login at ' + w.readyAt);
    assert(s.steps.some(x => /Waiting for MetaTrader 5/.test(x.text)) && s.steps.some(x => /logged in to JustMarkets/.test(x.text)), 'steps: ' + s.steps.map(x => x.text).join(' | '));
  });
  await check('A link that started too early (running, no account) gets half a minute, then is reopened', async () => {
    const w = world({ link: 'stale', readyAt: 20000 }), s = await run(w);
    assert(s.state === 'ok', s.state + ' ' + s.step);
    const iT = w.calls.indexOf('tidy:reopen'), iO = w.calls.indexOf('open:START-MT5-Bridge.bat');
    assert(iT >= 0 && iO > iT, 'order: ' + w.calls.join(','));
    assert(s.steps.some(x => /Reopening the MetaTrader link/.test(x.text)), 'no reopen step');
  });
  await check('A stopped link window is tidied away before a new link opens', async () => {
    const w = world({}), s = await run(w);
    assert(s.state === 'ok' && w.calls.indexOf('tidy') >= 0 && w.calls.indexOf('tidy') < w.calls.indexOf('open:START-MT5-Bridge.bat'), w.calls.join(','));
  });
  await check('Logged in but not yet connected to the server: still waits', async () => {
    const w = world({ readyAt: 0, connectedAt: 30000 }), s = await run(w);
    assert(s.state === 'ok' && w.linkOpenedAt >= 30000, 'opened at ' + w.linkOpenedAt);
    assert(s.steps.some(x => /not connected to the JustMarkets server yet/.test(x.text)), 'no connecting step');
  });
  await check('Logged in to another broker: never opens the link, gives up after half an hour and says why', async () => {
    const w = world({ jm: false }), s = await run(w);
    assert(s.state === 'warn' && /half an hour/.test(s.step) && w.clock >= 30 * 60 * 1000, s.state + ' ' + s.step + ' at ' + w.clock);
    assert(s.steps.some(x => /Still waiting: log in/.test(x.text)), 'no nudge at six minutes');
    assert(!w.calls.includes('open:START-MT5-Bridge.bat'), 'opened the link');
    assert(s.steps.some(x => /not to a JustMarkets account/.test(x.text)), 'no broker step');
  });
  await check('No MetaTrader 5 Python package yet: the link opens at once (its start file installs it)', async () => {
    const w = world({ pkg: false, readyAt: 1e9 }), s = await run(w);
    assert(w.calls.includes('open:START-MT5-Bridge.bat'), w.calls.join(','));
  });
  await check('The real-money link starting during the wait is left alone', async () => {
    const w = world({ readyAt: 1e9 }); const orig = D.sleep; D.sleep = async ms => { w.clock += ms; if (w.clock > 20000){ w.link = 'up'; w.trading = true; } };
    const s = await run(w); D.sleep = orig;
    assert(s.state === 'ok' && /real-money/.test(s.step) && !w.calls.includes('open:START-MT5-Bridge.bat'), s.step + ' ' + w.calls.join(','));
  });
  await check('One run at a time: a second start while it waits joins the first', async () => {
    const w = world({ readyAt: 1e9 }); let release; const gate = new Promise(r => release = r); const orig = D.sleep; D.sleep = async ms => { await gate; w.clock += ms; };
    const a = L.smartStart('first'); await new Promise(r => setImmediate(r)); const b = L.smartStart('second');
    assert(/^(checking|waiting)$/.test(a.state) && b.why === 'first', 'second start did not join: ' + JSON.stringify(b).slice(0, 120));
    w.readyAt = 0; release(); D.sleep = orig; for (let i = 0; i < 2000 && /^(checking|waiting|opening)$/.test(L.smartSnap().state); i++) await new Promise(r => setImmediate(r));
    assert(w.calls.filter(c => c === 'open:START-MT5-Bridge.bat').length === 1, 'opened twice: ' + w.calls.join(','));
  });
  await check('Status carries the start, and no step ever holds an account number', async () => {
    const w = world({ termAt: 60000, readyAt: 70000 }); await run(w);
    const st = await L.status(); assert(st.start && st.start.state === 'ok' && Array.isArray(st.start.steps) && st.bridge === 'paper', 'status: ' + JSON.stringify(st).slice(0, 160));
    const words = st.start.steps.map(x => x.text).join(' ') + ' ' + st.start.step; assert(!/\d{5,}/.test(words), 'a long number in the steps: ' + words);
  });
  await check('Another broker’s MetaTrader 5 is open: the JustMarkets one is opened once, then ASTRA waits for it', async () => {
    const w = world({ other: true }), s = await run(w);
    assert(s.state === 'ok', s.state + ' ' + s.step);
    assert(w.calls.filter(c => c === 'open:mt5').length === 1 && w.calls.indexOf('open:mt5') < w.calls.indexOf('open:START-MT5-Bridge.bat'), w.calls.join(','));
    assert(s.steps.some(x => /another one, not JustMarkets/.test(x.text)), 'steps: ' + s.steps.map(x => x.text).join(' | '));
  });
  await check('Status tells a link without its MetaTrader ("stale") from a connected one', async () => {
    world({ link: 'stale' }); assert((await L.status()).bridge === 'stale', 'not stale');
    world({ link: 'up' }); assert((await L.status()).bridge === 'paper', 'not paper');
    world({ link: 'stale', trading: true }); assert((await L.status()).bridge === 'live', 'the real-money one must read live');
  });
  await check('Open beside a stale link goes through the smart start and reopens it', async () => {
    if (process.platform !== 'win32'){ console.log('     (skipped: Windows only)'); return; }
    const w = world({ link: 'stale' }), j = await L.launch('bridge');
    assert(j.ok && j.smart, 'answer: ' + JSON.stringify(j));
    for (let i = 0; i < 2000 && /^(checking|waiting|opening)$/.test(L.smartSnap().state); i++) await new Promise(r => setImmediate(r));
    assert(L.smartSnap().state === 'ok' && w.calls.indexOf('tidy:reopen') >= 0 && w.calls.indexOf('tidy:reopen') < w.calls.indexOf('open:START-MT5-Bridge.bat'), w.calls.join(','));
    world({ link: 'up' }); const k = await L.launch('bridge'); assert(k.already && !k.smart, 'a connected link must be left alone: ' + JSON.stringify(k));
  });
  await check('A start that gave up settles by itself once the link is connected after all', async () => {
    const w = world({ jm: false }), s = await run(w); assert(s.state === 'warn', s.state);
    w.link = 'up'; const st = await L.status();
    assert(st.start.state === 'ok' && /connected now/.test(st.start.step), JSON.stringify(st.start).slice(0, 200));
  });
  console.log('\n' + passed + '/' + (passed + failed) + ' passed.');
  process.exit(failed ? 1 : 0);
})();
