// The Tab key and the menus: does the focus show, does a menu open.
(() => {
  const { style, named, pathOf, opacity, isVisible, isReachable, onShow, isMenuButton } = window.__pageCheck;

  const FOCUSABLE = 'a[href],button,input,select,textarea,summary,[tabindex]:not([tabindex="-1"])';

  // A focus ring can be an outline, a shadow, another color or a drawn ::after, on the control or around it.
  // So any change in the look of the control or of its two nearest parents counts as one.
  function looks(e) {
    const parent = e.parentElement;
    return [e, parent, parent && parent.parentElement].filter(Boolean).map(x => {
      const s = style(x);
      const outline = s.outlineStyle === 'none' ? '' : s.outlineWidth + s.outlineColor;
      const border = s.borderColor + s.borderWidth;
      const drawn = [getComputedStyle(x, '::after'), getComputedStyle(x, '::before')]
        .map(p => p.outlineStyle + p.boxShadow + p.borderColor + p.opacity);
      return [outline, s.boxShadow, border, s.backgroundColor, s.color, s.textDecorationLine, drawn].join();
    });
  }

  let looksAtRest = new WeakMap();

  function startTabWalk() {
    scrollTo(0, 0);
    document.activeElement.blur();
    looksAtRest = new WeakMap([...document.querySelectorAll(FOCUSABLE)].map(e => [e, looks(e)]));
  }

  // Where the focus is now. Null when it has left the page.
  async function tabStop() {
    const e = document.activeElement;
    if (!e || e === document.body || e === document.documentElement) return null;
    if (e.tagName === 'IFRAME') return { isEmbed: true };
    const atRest = looksAtRest.get(e);
    const hasRing = !atRest || looks(e).some((look, i) => look !== atRest[i]);
    // A tick box is often drawn by its label, with the real one hidden in it.
    const drawn = await onShow([e, ...(e.labels || [])].filter(isVisible), '0px');
    return { name: named(e), key: pathOf(e), hasRing, isSeen: [...drawn.values()].some(x => x.intersectionRatio > 0) };
  }

  async function linksOnScreen() {
    const links = await onShow([...document.querySelectorAll('a[href]')].filter(isVisible), '0px');
    return [...links.values()].filter(link => link.intersectionRatio > 0).length;
  }

  // The buttons in the header that open something: marked as closed, or named like a menu button.
  function menuButtons() {
    const isInHeader = e => e.closest('header,nav,[role=banner],[id*=header],[class*=header]');
    const leadsNowhere = e => e.tagName !== 'A' || /^(#|javascript:|$)/i.test(e.getAttribute('href') || '');
    const marked = [...document.querySelectorAll('[aria-expanded="false"]')]
      .filter(e => isInHeader(e) || /dialog|menu/.test(e.getAttribute('aria-haspopup')));
    const unmarked = [...document.querySelectorAll('a,button,[role=button]')]
      .filter(e => isInHeader(e) && isMenuButton(e) && leadsNowhere(e));
    return [...new Set([...marked, ...unmarked])].filter(isReachable).map(e => {
      e.setAttribute('data-page-check', pathOf(e));
      return { key: pathOf(e), name: named(e) };
    });
  }

  Object.assign(window.__pageCheck, { startTabWalk, tabStop, linksOnScreen, menuButtons });
})();
