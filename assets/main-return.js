// "이전으로" button (a.home-return) of the sub pages, KO/EN: goes back to the page the visitor came from.
// Loaded on both main pages and on every sub page that has the button.
//
// Each history entry remembers in history.state how many steps back the previous page is (`backSteps`):
// - on arrival from another page of this site in the same tab it is 1; from outside (search engine,
//   mail, typed URL, new tab) it is 0, because going back would leave the site or do nothing,
// - in-page anchors (table of contents etc.) add history entries of their own, so each adds one step.
// history.state belongs to its entry, so it survives reload and back/forward.
// With 0 steps, or without JavaScript, the button is a normal link to the main page (its href).
//
// The browser restores the scroll position of the previous page itself; the position is kept in
// history.state too and used only when late layout moved the page.
(() => {
  'use strict';
  const KEY = '31ns.returnTo';
  const state = () => (history.state && typeof history.state === 'object' ? history.state : {});
  const setState = (extra) => {
    try { history.replaceState({ ...state(), ...extra }, ''); } catch { /* ignore */ }
  };
  const mark = {
    take() {
      try { const v = JSON.parse(sessionStorage.getItem(KEY) || 'null'); sessionStorage.removeItem(KEY); return v; } catch { return null; }
    },
    put(v) { try { sessionStorage.setItem(KEY, JSON.stringify(v)); } catch { /* storage blocked: the link still works */ } }
  };
  const cleanPath = (p) => p.replace(/index\.html$/, '');
  const navType = performance.getEntriesByType?.('navigation')[0]?.type;
  const framed = window.top !== window;

  function arrivedFromSite() {
    if (history.length < 2) return false; // opened in a new tab
    try {
      const ref = new URL(document.referrer);
      if (ref.origin !== location.origin) return false;
      // inside the 3D page's screen the first page has nothing to go back to
      return !(framed && ref.pathname.startsWith('/3d/'));
    } catch { return false; }
  }

  if (typeof state().backSteps !== 'number') setState({ backSteps: arrivedFromSite() ? 1 : 0 });
  let steps = state().backSteps || 0;
  let href = location.href;

  const syncEntry = () => {
    const own = state().backSteps;
    if (typeof own === 'number') steps = own;
    else {
      // a new entry made by an in-page anchor; clicking the current anchor again only replaces the entry
      if (steps && location.href !== href) steps += 1;
      setState({ backSteps: steps });
    }
    href = location.href;
  };
  addEventListener('popstate', syncEntry);
  addEventListener('hashchange', syncEntry);

  // Keeps the page at want() while the layout settles: a few corrections at most, and never after
  // the visitor starts scrolling.
  function hold(want, now) {
    let tries = 0;
    let stopped = false;
    const inputs = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
    const stop = () => { stopped = true; inputs.forEach((e) => removeEventListener(e, stop, true)); };
    inputs.forEach((e) => addEventListener(e, stop, { passive: true, capture: true }));
    const fix = () => {
      if (stopped || tries >= 8) return;
      const max = Math.max(0, document.documentElement.scrollHeight - innerHeight);
      const top = Math.min(Math.round(want()), max);
      if (Math.abs(scrollY - top) > 4) { tries++; scrollTo({ top, behavior: 'instant' }); }
    };
    if (now) fix();
    if (document.readyState === 'complete') requestAnimationFrame(fix);
    else addEventListener('load', () => requestAnimationFrame(fix), { once: true });
    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(() => requestAnimationFrame(fix));
      ro.observe(document.body);
      setTimeout(() => { ro.disconnect(); stop(); }, 3000);
    }
  }

  // Came back without bfcache
  const y = state().returnY;
  if (typeof y === 'number' && navType === 'back_forward') hold(() => y);

  // The button's plain link to a section: open it in place instead of a long smooth scroll from the top
  const m = mark.take();
  const section = m && location.hash && document.getElementById(location.hash.slice(1));
  if (section && navType === 'navigate' && m.to === cleanPath(location.pathname) + location.hash && Date.now() - m.at < 15000) {
    const root = getComputedStyle(document.documentElement);
    const offset = (parseFloat(root.scrollPaddingTop) || 0) + (parseFloat(getComputedStyle(section).scrollMarginTop) || 0);
    hold(() => scrollY + section.getBoundingClientRect().top - offset, true);
  }

  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const a = event.target.closest?.('a[href]');
    if (!a || a.hasAttribute('download') || (a.target && a.target !== '_self')) return;
    if (a.classList.contains('home-return') && steps > 0) {
      event.preventDefault();
      history.go(-steps);
      return;
    }
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || cleanPath(url.pathname) === cleanPath(location.pathname)) return;
    setState({ returnY: Math.round(scrollY) });
    if (a.classList.contains('home-return')) mark.put({ to: cleanPath(url.pathname) + url.hash, at: Date.now() });
  });
})();
