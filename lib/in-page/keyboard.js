// The Tab key and the menus: does the focus show, does a menu open.
(() => {
  const {
    CONTROLS, style, named, pathOf, isVisible, isReachable, onShow, isMenuButton,
  } = window.__pageCheck;

  const FOCUSABLE = 'a[href],button,input,select,textarea,summary,[tabindex]:not([tabindex="-1"])';

  // What is compared on the parts around a control, on the control itself, and on what ::before or ::after draws.
  const AROUND = [
    'boxShadow', 'borderColor', 'borderWidth', 'backgroundColor', 'backgroundSize', 'color', 'textDecorationLine',
  ];
  const OWN = [...AROUND, 'opacity', 'transform', 'filter'];
  const DRAWN = [...OWN, 'width', 'height'];

  function look(s, names) {
    const outline = s.outlineStyle === 'none' ? '' : s.outlineWidth + s.outlineColor;
    return [outline, ...names.map(name => s[name])].join();
  }

  // A focus ring can be an outline, a shadow, another color or a line drawn with ::after. It can be on the control, on
  // the part next to it, as with a tick box that is drawn, or on one of its two nearest parents. Any change counts.
  function looks(e) {
    const parent = e.parentElement;
    return [e, e.nextElementSibling, parent, parent?.parentElement].filter(Boolean).flatMap(x => [
      look(style(x), x === e ? OWN : AROUND),
      look(getComputedStyle(x, '::before'), DRAWN), look(getComputedStyle(x, '::after'), DRAWN),
    ]);
  }

  let looksAtRest = new WeakMap();

  async function startTabWalk() {
    // A page that glides from stop to stop would still be on its way when it is read.
    document.documentElement.style.setProperty('scroll-behavior', 'auto', 'important');
    scrollTo(0, 0);
    document.activeElement.blur();
    // What pulses for ever changes its look with or without the focus, so it is held still.
    const endless = document.getAnimations().filter(x => x.effect.getComputedTiming().iterations === Infinity);
    await Promise.allSettled(endless.map(animation => {
      animation.pause();
      return animation.ready;
    }));
    looksAtRest = new WeakMap([...document.querySelectorAll(FOCUSABLE)].map(e => [e, looks(e)]));
  }

  // Where the focus is now. Null when it has left the page.
  async function tabStop() {
    const e = document.activeElement;
    if (!e || e === document.body || e === document.documentElement) return null;
    const atRest = looksAtRest.get(e);
    // The inside of an embed or a web component. There is no look at rest to compare it with.
    if (!atRest) return { isInside: true };
    // A tick box is often drawn by its label, with the real one hidden in it.
    const drawn = await onShow([e, ...(e.labels || [])].filter(isVisible), '0px');
    return {
      name: named(e),
      key: pathOf(e),
      hasRing: looks(e).some((now, i) => now !== atRest[i]),
      isSeen: [...drawn.values()].some(x => x.intersectionRatio > 0),
    };
  }

  async function linksOnScreen() {
    const links = await onShow([...document.querySelectorAll('a[href]')].filter(isVisible), '0px');
    return [...links].filter(([, entry]) => entry.intersectionRatio > 0).map(([link]) => pathOf(link));
  }

  // Marks the elements, so that Playwright can find them again and click them.
  function mark(elements) {
    return elements.filter(isReachable).map(e => {
      e.setAttribute('data-page-check', pathOf(e));
      return { key: pathOf(e), name: named(e) };
    });
  }

  // The buttons in the header that open something: marked as closed, or named like a menu button. Left out are fields,
  // because one that suggests words is marked the same way and only opens when somebody types.
  function menuButtons() {
    const isInHeader = e => e.closest('header,nav,[role=banner],[id*=header],[class*=header]');
    const leadsNowhere = e => e.tagName !== 'A' || /^(#|javascript:|$)/i.test(e.getAttribute('href') || '');
    const marked = [...document.querySelectorAll('[aria-expanded="false"]:not(input,textarea,[role=combobox])')]
      .filter(e => isInHeader(e) || /dialog|menu/.test(e.getAttribute('aria-haspopup')));
    const unmarked = [...document.querySelectorAll('a,button,[role=button]')]
      .filter(e => isInHeader(e) && isMenuButton(e) && leadsNowhere(e));
    return mark([...new Set([...marked, ...unmarked])]);
  }

  // A menu that covers the whole screen covers its own button, and brings a cross instead.
  function closeButtons() {
    return mark([...document.querySelectorAll(CONTROLS)].filter(e => {
      const names = [e.className, e.id, e.getAttribute('aria-label'), e.textContent].join(' ');
      return /close|dismiss|[\u00d7\u2715\u2716]/i.test(names);
    }));
  }

  Object.assign(window.__pageCheck, { startTabWalk, tabStop, linksOnScreen, menuButtons, closeButtons });
})();
