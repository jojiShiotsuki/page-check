// How wide things are, where they end, and what hides part of them.
(() => {
  const {
    sleep, style, named, parents, pathOf, opacity, isVisible, isForScreenReaders, isTrackingPixel, hasOwnText, boxOfWords,
    pinned, freeZone,
  } = window.__pageCheck;

  // Scrolls to the end and back, so that pictures that load late and words that fade in are there to be read.
  // A page that grows while it is scrolled has no end, so this stops at 60,000px.
  async function walk() {
    const step = Math.max(250, Math.floor(innerHeight * 0.85));
    for (let y = 0; y <= document.documentElement.scrollHeight && y < 60000; y += step) {
      scrollTo({ top: y, behavior: 'instant' });
      await sleep(170);
    }
    scrollTo({ top: 0, behavior: 'instant' });
    await sleep(250);
  }

  const holdsBack = e => /hidden|clip|auto|scroll/.test(style(e).overflowX);

  // With overflow-x: hidden on <html> or <body> a script can still move the page, but a wheel cannot.
  function windowHoldsBack() {
    const [html, body] = [document.documentElement, document.body].map(e => style(e).overflowX);
    return /hidden|clip/.test(html === 'visible' ? body : html);
  }

  // How far a box sticks out of the page on the side where a page goes on. That is the left one in Arabic or Hebrew.
  function overhang(box) {
    const isFromRight = style(document.body).direction === 'rtl';
    const [left, right] = [box.left + scrollX, box.right + scrollX];
    return Math.round(isFromRight ? -left : right - document.documentElement.clientWidth);
  }

  // The outermost element that sticks out as far as the page does. When there is none, something runs out of its own box,
  // such as a long word or a tooltip drawn with ::after. Then it is the innermost element that holds it.
  function widest(by) {
    const all = [...document.querySelectorAll('body *')].filter(e => {
      const { width, height } = e.getBoundingClientRect();
      return width > 1 && height > 1 && !parents(e).some(holdsBack);
    });
    const over = e => overhang(e.getBoundingClientRect());
    // In a line of text an element has no clientWidth.
    const spill = e => (e.clientWidth && !holdsBack(e) ? e.scrollWidth - e.clientWidth : 0);
    const e = all.find(x => over(x) >= by - 1) || all.findLast(x => over(x) + spill(x) >= by - 1);
    return e ? named(e) : null;
  }

  // How many pixels a visitor can move the page to the side. The width on paper proves nothing, so the page is pushed.
  // A phone in Chrome's engine is different. It makes the window wider until the page fits, so a script moves nothing. But
  // a finger moves the page inside that window, also with overflow-x: hidden on <body> alone.
  function sideways() {
    const root = document.documentElement;
    const push = left => scrollTo({ left, top: scrollY, behavior: 'instant' });
    const moves = [60, -60].some(left => {
      push(left);
      return scrollX !== 0;
    });
    push(0);
    const extra = Math.max(root.scrollWidth, document.body.scrollWidth) - root.clientWidth;
    const forFinger = /Mobile/.test(navigator.userAgent) ? innerWidth - root.clientWidth : 0;
    // A phone rounds its window up, so one pixel there means nothing.
    const by = moves && !windowHoldsBack() ? extra : forFinger > 1 ? forFinger : 0;
    return { by, widest: by ? widest(by) : null };
  }

  // Sliders and tickers run past the edge of the window on purpose.
  const SLIDERS = '[class*=slid],[class*=swiper],[class*=carousel],[class*=marquee],[class*=track],[class*=ticker],'
    + '[role=marquee]';

  // Words that run past the edge of the window where nobody can scroll to them.
  function pastTheEdge() {
    const canBeScrolled = e => /auto|scroll/.test(style(e).overflowX) && e.scrollWidth > e.clientWidth + 2;
    const isWindowShut = windowHoldsBack();
    return [...document.querySelectorAll('body *')].filter(e => {
      if (!hasOwnText(e)) return false;
      const box = boxOfWords(e);
      const over = overhang(box);
      if (over <= 3 || over >= box.width || !isVisible(e) || e.closest(SLIDERS)) return false;
      const around = parents(e);
      return (isWindowShut || around.some(holdsBack)) && !around.some(canBeScrolled);
    }).map(named);
  }

  // Words in a box that is too small for them and hides the rest.
  function clipped() {
    return [...document.querySelectorAll('body *')].filter(e => {
      if (!hasOwnText(e)) return false;
      const s = style(e);
      const hides = /hidden|clip/.test(s.overflowX + s.overflowY) || s.textOverflow === 'ellipsis'
        || parseInt(s.webkitLineClamp) > 0;
      // A logo can push its words far away to show a picture in their place.
      const isReplaced = parseFloat(s.textIndent) < -100;
      if (!hides || isReplaced || isForScreenReaders(e) || !isVisible(e)) return false;
      // Letters reach a little below a tight line. That is not a cut.
      const tolerance = Math.max(4, parseFloat(s.fontSize) * 0.4);
      return e.scrollWidth > e.clientWidth + 3 || e.scrollHeight > e.clientHeight + tolerance;
    }).map(named);
  }

  // How much of the window the bars that stay put take, in percent.
  function pinnedShare() {
    const { top, bottom } = freeZone(pinned());
    return Math.round(100 * (top + innerHeight - bottom) / innerHeight);
  }

  // The size of every picture, video, embed and background picture, to compare one engine with another.
  function boxes() {
    const found = {};
    for (const e of document.querySelectorAll('body *')) {
      const isMedia = /^(IMG|VIDEO|IFRAME|CANVAS)$/.test(e.tagName);
      if (!isMedia && !/url\(/.test(style(e).backgroundImage)) continue;
      if (opacity(e) < 0.05 || isTrackingPixel(e)) continue;
      const box = e.getBoundingClientRect();
      found[pathOf(e)] = { width: Math.round(box.width), height: Math.round(box.height), name: named(e) };
    }
    return found;
  }

  // Makes all words twice as large and nothing else, whatever unit their size is set in.
  function doubleText() {
    const words = [...document.querySelectorAll('body *')].filter(e => hasOwnText(e) || e.matches('input,select,textarea'));
    const sizes = words.map(e => parseFloat(style(e).fontSize));
    words.forEach((e, i) => e.style.setProperty('font-size', sizes[i] * 2 + 'px', 'important'));
  }

  // On a phone the width is the one that the viewport line of the page asks for.
  function size() {
    const { clientWidth, scrollHeight } = document.documentElement;
    return { width: clientWidth, height: scrollHeight };
  }

  Object.assign(window.__pageCheck, { walk, sideways, pastTheEdge, clipped, pinnedShare, boxes, doubleText, size });
})();
