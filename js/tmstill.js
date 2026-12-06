/* ASTRA · pages that refresh themselves no longer flash.
   Many pages (Deep dive, Dashboard, Live, the info pages, side tabs, Classic panels …) redraw their content
   every few seconds. Each redraw used to replay the pieces' entrance animations: cards rising in,
   rings drawing, bars growing. That is the flash every few seconds.
   Now, when a part of the page is REPLACED by a redraw that you did not cause, its entrance animations
   jump straight to their end: the new numbers are there, still. Anything you open or switch yourself
   (a click or a key in the last 1.5 s) still animates as before. Endless animations (a pulsing dot,
   a spinner) and price flashes are left alone.
   On by default; Settings → Look & motion → "Refreshing pages: Still / Animated" (astra_refresh_still). */
const StillRefresh = {
  KEY: 'astra_refresh_still',
  lastInput: 0,
  stilled: 0,          // how many animations it has stopped (for testing)
  on(){ try { return localStorage.getItem(this.KEY) !== '0'; } catch(e){ return true; } },
  set(on){ try { localStorage.setItem(this.KEY, on ? '1' : '0'); } catch(e){} },
  seen(recs){ if (!this.on() || Date.now() - this.lastInput < 1500) return;
    for (const r of recs){ if (!r.addedNodes.length || !r.removedNodes.length) continue;
      let replaced = false; for (const n of r.removedNodes) if (n.nodeType === 1){ replaced = true; break; } if (!replaced) continue;
      for (const n of r.addedNodes) if (n.nodeType === 1 && n.isConnected) this.still(n); } },
  still(el){ let list; try { list = el.getAnimations({ subtree: true }); } catch(e){ return; }
    for (const a of list){ if (typeof CSSAnimation !== 'undefined' && !(a instanceof CSSAnimation)) continue;
      const t = a.effect && a.effect.getTiming && a.effect.getTiming(); if (!t || t.iterations === Infinity || a.playState === 'finished') continue;
      try { a.finish(); this.stilled++; } catch(e){} } },
  init(){ if (this._on) return; this._on = true;
    for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => { this.lastInput = Date.now(); }, true);
    new MutationObserver(recs => this.seen(recs)).observe(document.documentElement, { childList: true, subtree: true }); },
};
StillRefresh.init();
