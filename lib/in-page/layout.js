// How wide things are, where they end, and what hides part of them.
(() => {
  const {
    sleep, style, named, parents, pathOf, opacity, isVisible, isForScreenReaders, hasOwnText, pinned, freeZone,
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

  // The width on paper proves nothing: a page can hide what sticks out, and then it does not move.
  // So the page is really pushed 60px to the right. Only when it moved does it scroll sideways.
  function sideways() {
    const root = document.documentElement;
    const width = root.clientWidth;
    const fullWidth = Math.max(root.scrollWidth, document.body.scrollWidth);
    scrollTo({ left: 60, top: scrollY, behavior: 'instant' });
    const by = scrollX > 0 ? fullWidth - width : 0;
    scrollTo({ left: 0, top: scrollY, behavior: 'instant' });

    let widest = { over: 1, name: null };
    for (const e of by > 0 ? document.querySelectorAll('body *') : []) {
      const box = e.getBoundingClientRect();
      const over = Math.round(Math.max(box.right - width, -box.left));
      if (over <= widest.over || box.width < 2 || box.height < 2 || parents(e).some(holdsBack)) continue;
      widest = { over, name: named(e) };
    }
    return { by, widest: widest.name };
  }

  // Sliders and tickers run past the edge of the window on purpose.
  const SLIDERS = '[class*=slid],[class*=swiper],[class*=carousel],[class*=marquee],[class*=track],[class*=ticker],'
    + '[role=marquee]';

  // Words that run past the edge of the window where nobody can scroll to them.
  function pastTheEdge() {
    const width = document.documentElement.clientWidth;
    const canBeScrolled = e => /auto|scroll/.test(style(e).overflowX) && e.scrollWidth > e.clientWidth + 2;
    return [...document.querySelectorAll('body *')].filter(e => {
      const box = e.getBoundingClientRect();
      if (box.left >= width || box.right <= width + 3 || box.width < 2 || box.height < 2) return false;
      if (!hasOwnText(e) || !isVisible(e) || e.closest(SLIDERS)) return false;
      const around = parents(e);
      return around.some(holdsBack) && !around.some(canBeScrolled);
    }).map(named);
  }

  // Words in a box that is too small for them and hides the rest.
  function clipped() {
    return [...document.querySelectorAll('body *')].filter(e => {
      if (!hasOwnText(e)) return false;
      const s = style(e);
      const hides = /hidden|clip/.test(s.overflowX + s.overflowY) || s.textOverflow === 'ellipsis'
        || parseInt(s.webkitLineClamp) > 0;
      if (!hides || isForScreenReaders(e) || !isVisible(e)) return false;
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
      const isTrackingPixel = e.tagName === 'IMG' && Number(e.getAttribute('width')) === 1;
      if (opacity(e) < 0.05 || isTrackingPixel) continue;
      const box = e.getBoundingClientRect();
      found[pathOf(e)] = { width: Math.round(box.width), height: Math.round(box.height), name: named(e) };
    }
    return found;
  }

  function size() {
    return { width: innerWidth, height: document.documentElement.scrollHeight };
  }

  Object.assign(window.__pageCheck, { walk, sideways, pastTheEdge, clipped, pinnedShare, boxes, size });
})();
