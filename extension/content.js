// Hides with reversible inline styles only. Never removes elements and never clicks.
(() => {
  if (window.__calmMode) return;
  window.__calmMode = true;
  const R = globalThis.CalmRules;

  const hidden = new Map(); // element -> { id, kind, label, undo }
  const shown = new WeakSet(); // the user asked to see these
  const userVideos = new WeakSet(); // the user started these
  let styled = []; // scroll unlock undos
  let observer = null;
  let timer = 0;
  let nextId = 1;

  const textOf = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim();

  function setStyle(el, prop, value) {
    const old = el.style.getPropertyValue(prop);
    const priority = el.style.getPropertyPriority(prop);
    el.style.setProperty(prop, value, 'important');
    return () => (old ? el.style.setProperty(prop, old, priority) : el.style.removeProperty(prop));
  }

  const GUARD_FIELDS = 'input[type=password], input[type=tel], input[type=number], input[type=date], select, textarea, iframe, nav, main, '
    + '[autocomplete^=cc-], [autocomplete=one-time-code], [autocomplete$=password]';
  const attrsOf = (el) => `${el.id} ${el.getAttribute('class') || ''} ${el.getAttribute('aria-label') || ''}`;
  const rolesOf = (el) => [el.getAttribute('role'), el.getAttribute('aria-live')].filter(Boolean);

  // Everything the safety check needs about an element and what surrounds it.
  function describe(el, inside) {
    const attrs = [attrsOf(el)];
    const roles = rolesOf(el);
    let guarded = el.matches(GUARD_FIELDS) || !!el.querySelector(GUARD_FIELDS)
      || el.querySelectorAll('input:not([type=hidden])').length > 2 || el.querySelectorAll('a[href]').length > 5;
    let context = '';
    for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      attrs.push(attrsOf(p));
      roles.push(...rolesOf(p));
      if (inside && p.matches('form')) guarded = true;
      const t = textOf(p);
      if (t.length <= 400) context = t;
    }
    if (inside) {
      for (const d of el.querySelectorAll('*')) {
        attrs.push(attrsOf(d));
        roles.push(...rolesOf(d));
      }
    }
    return { text: textOf(el), context, attrs: attrs.join(' '), roles, guarded };
  }

  const isOverlay = (el) => el.matches('dialog, [role=dialog], [aria-modal=true]')
    || /^(fixed|sticky)$/.test(getComputedStyle(el).position);
  const visible = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';

  // A pop-up is also protected by anything inside it.
  const popupInfo = (el) => ({ ...describe(el, true), overlay: true });

  function hide(el, kind) {
    const label = textOf(el).slice(0, 80);
    hidden.set(el, { id: nextId++, kind, label, undo: setStyle(el, 'display', 'none') });
  }

  function unhide(el) {
    const item = hidden.get(el);
    if (!item) return;
    if (item.kind !== 'video') item.undo();
    hidden.delete(el);
    if (![...hidden.values()].some((i) => i.kind === 'popup')) relock();
  }

  const relock = () => { styled.forEach((undo) => undo()); styled = []; };

  function protectedDialogOpen() {
    return [...document.querySelectorAll('dialog, [role=dialog], [role=alertdialog], [aria-modal=true], body > div')]
      .some((el) => !hidden.has(el) && visible(el) && isOverlay(el) && R.isProtected(popupInfo(el)));
  }

  function unlockScroll() {
    if (styled.length || protectedDialogOpen()) return;
    for (const el of [document.documentElement, document.body]) {
      if (getComputedStyle(el).overflowY === 'hidden') styled.push(setStyle(el, 'overflow', 'auto'));
    }
  }

  // An empty full-screen layer next to a hidden pop-up is its dimmer.
  function hideBackdrops() {
    if (protectedDialogOpen()) return;
    for (const el of document.querySelectorAll('body > div, body > div > div')) {
      if (hidden.has(el) || shown.has(el) || el.childElementCount || textOf(el) || !visible(el)) continue;
      const box = el.getBoundingClientRect();
      if (getComputedStyle(el).position === 'fixed' && box.width >= innerWidth * 0.9 && box.height >= innerHeight * 0.9) hide(el, 'backdrop');
    }
  }

  function scanPopups() {
    const overlays = [];
    for (const el of document.body.querySelectorAll('*')) {
      if (hidden.has(el) || overlays.some((o) => o.contains(el))) continue;
      if (shown.has(el)) { overlays.push(el); continue; } // nothing inside it is hidden again
      if (!isOverlay(el) || !visible(el)) continue;
      overlays.push(el); // only the outermost layer is judged
      // shortcut: native modal dialogs stay, because hiding one leaves the page unclickable.
      if (el.matches(':modal')) continue;
      if (R.isMarketingPopup(popupInfo(el))) hide(el, 'popup');
    }
  }

  function scanUrgency() {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.data.trim()) continue;
      for (let el = node.parentElement; el && el !== document.body && textOf(el).length <= 160; el = el.parentElement) {
        if (hidden.has(el) || shown.has(el)) break;
        if (el.closest('script, style, noscript, a, button, label, h1, nav')) break;
        if (el.querySelector('a, button, input, select, textarea, h1')) break;
        if (!R.urgencyKind({ text: textOf(el) })) continue;
        // The smallest matching element decides. If it is protected, nothing larger is tried.
        if ([...el.querySelectorAll('*')].some((d) => R.urgencyKind({ text: textOf(d) }))) break;
        if (visible(el) && R.urgencyKind(describe(el, true))) hide(el, 'urgency');
        break;
      }
    }
  }

  // Put back anything whose content has since turned into something protected.
  function recheck() {
    for (const [el, item] of hidden) {
      if (!el.isConnected) hidden.delete(el);
      else if (item.kind === 'popup' && R.isProtected(popupInfo(el))) unhide(el);
      else if (item.kind === 'urgency' && R.isProtected(describe(el, true))) unhide(el);
    }
    if (![...hidden.values()].some((i) => i.kind === 'popup')) relock();
  }

  function scan() {
    timer = 0;
    if (!observer || !document.body) return;
    if (!R.isEnglish(document.documentElement.lang) || R.sensitivePath(location.pathname)) {
      for (const [el, item] of hidden) if (item.kind !== 'video') unhide(el);
      return;
    }
    recheck();
    scanPopups();
    scanUrgency();
    if ([...hidden.values()].some((i) => i.kind === 'popup')) {
      hideBackdrops();
      unlockScroll();
    }
  }

  // shortcut: rescans the whole page at most 3 times a second; scan only changed parts if big pages feel slow.
  const schedule = () => { timer ||= setTimeout(scan, 300); };

  // Video calls and camera previews use srcObject and are never touched.
  const mayPause = (v) => v instanceof HTMLVideoElement && !v.srcObject && !userVideos.has(v)
    && !R.isProtected({ attrs: attrsOf(v), roles: v.closest('[role=alert], [role=alertdialog]') ? ['alert'] : [] });

  function stopVideo(v) {
    v.pause();
    if (!hidden.has(v)) {
      hidden.set(v, { id: nextId++, kind: 'video', label: v.getAttribute('aria-label') || v.title || 'Video', undo: () => {} });
    }
  }

  function onPlay(e) {
    const v = e.target;
    // A click or key press just before means the user started it.
    if (navigator.userActivation.isActive) {
      userVideos.add(v);
      hidden.delete(v);
    } else if (mayPause(v)) stopVideo(v);
  }

  function start() {
    if (observer) return;
    document.addEventListener('play', onPlay, true);
    for (const v of document.querySelectorAll('video')) {
      if (!v.paused && (v.autoplay || v.muted) && mayPause(v)) stopVideo(v);
    }
    observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, {
      subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open', 'role'],
    });
    scan();
  }

  // Videos we paused stay paused: the user can press play.
  function stop() {
    if (!observer) return;
    observer.disconnect();
    observer = null;
    clearTimeout(timer);
    timer = 0;
    document.removeEventListener('play', onPlay, true);
    for (const el of [...hidden.keys()]) unhide(el);
    relock();
  }

  const apply = (sites = []) => (R.siteIsOn(sites, location.href) ? start() : stop());

  chrome.storage.local.get('sites').then(({ sites }) => apply(sites));
  chrome.storage.onChanged.addListener((changes) => { if (changes.sites) apply(changes.sites.newValue); });

  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg.type === 'show') {
      for (const [el, item] of hidden) {
        if (item.id !== msg.id) continue;
        shown.add(el);
        if (item.kind === 'video') {
          userVideos.add(el);
          el.play().catch(() => {}); // Chrome may refuse sound; the video's own play button still works.
        }
        unhide(el);
      }
      // A dimmer goes back with its pop-up.
      if (![...hidden.values()].some((i) => i.kind === 'popup')) {
        for (const [el, item] of hidden) if (item.kind === 'backdrop') { shown.add(el); unhide(el); }
      }
    }
    reply([...hidden.values()].filter((i) => i.kind !== 'backdrop').map(({ id, kind, label }) => ({ id, kind, label })));
  });
})();
