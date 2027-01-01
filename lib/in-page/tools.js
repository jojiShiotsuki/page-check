// Small helpers for the other files in this folder. All of them run inside the page, not in Node.
(() => {
  const CONTROLS = 'a[href], button, input[type=submit], input[type=button], [role=button], summary';

  const sleep = ms => new Promise(done => setTimeout(done, ms));
  const style = e => getComputedStyle(e);

  // a#quote.button.large, or input[name=phone] when it has no id
  function describe(e) {
    const name = e.getAttribute('name');
    const id = e.id ? '#' + e.id : name ? `[name=${name}]` : '';
    const classes = typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter(Boolean) : [];
    return [e.tagName.toLowerCase() + id, ...classes.slice(0, 2)].join('.');
  }

  const shorten = (text, length) => String(text).replace(/\s+/g, ' ').trim().slice(0, length);

  function textOf(e, length = 40) {
    const text = e.innerText || e.value || e.getAttribute('aria-label') || e.getAttribute('alt') || e.title || '';
    return shorten(text, length);
  }

  // a#quote.button.large "Get a quote"
  function named(e) {
    const text = textOf(e, 34) || shorten(e.textContent, 34);
    return describe(e) + (text ? ` "${text}"` : '');
  }

  // axe-core names a part inside a web component by a list of selectors. The page cannot look that up.
  function find(selector) {
    return typeof selector === 'string' ? document.querySelector(selector) : null;
  }

  // Everything around an element, from the nearest outwards, without the body.
  function parents(e) {
    const list = [];
    for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) list.push(a);
    return list;
  }

  // Where it sits in the page, as main:2>p:3. It is the same in every engine, so an element can be compared.
  function pathOf(e) {
    const steps = [];
    for (let a = e; a && a !== document.body && a.parentElement; a = a.parentElement) {
      steps.unshift(a.tagName.toLowerCase() + ':' + (1 + [...a.parentElement.children].indexOf(a)));
    }
    return steps.join('>');
  }

  // An element with display: contents has no box of its own. What counts is the one around it.
  function isDrawn(e) {
    return style(e).display === 'contents' ? isDrawn(e.parentElement) : e.checkVisibility({ visibilityProperty: true });
  }

  // 0 when it is hidden, else its opacity multiplied by that of everything around it.
  function opacity(e) {
    if (!isDrawn(e)) return 0;
    let product = 1;
    for (let a = e; a; a = a.parentElement) product *= parseFloat(style(a).opacity);
    return product;
  }

  function isVisible(e) {
    const box = e.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && opacity(e) > 0.05 && !e.closest('[aria-hidden="true"],[inert]');
  }

  // How much of each element is on show, between 0 and 1, and which part of it. Left out is what its parents hide, as a
  // closed accordion and a slider do, and what lies beside the window. The browser works that out for an observer.
  // The margin decides about above and below: with this one the whole page counts, with 0px only the window.
  async function onShow(elements, margin = '100000px 0px') {
    if (!elements.length) return new Map();
    const entries = await new Promise(done => {
      const observer = new IntersectionObserver(done, { rootMargin: margin });
      elements.forEach(e => observer.observe(e));
    });
    return new Map(entries.map(entry => [entry.target, entry]));
  }

  // Words for screen readers only are shrunk to a dot, clipped away or moved off the page. They are not a fault.
  function isForScreenReaders(e) {
    const box = e.getBoundingClientRect();
    const isDot = x => {
      const { width, height } = x.getBoundingClientRect();
      const s = style(x);
      return /rect\(0|inset\(50%/.test(s.clip + s.clipPath) || (width <= 2 && height <= 2 && s.overflow !== 'visible');
    };
    return box.width <= 2 || box.height <= 2 || box.right < -50 || box.bottom + scrollY <= 1
      || [e, ...parents(e)].some(isDot);
  }

  const isReachable = e => isVisible(e) && !isForScreenReaders(e);

  const isTrackingPixel = e => e.tagName === 'IMG' && Number(e.getAttribute('width')) === 1;

  // The words that stand in the element itself, not in one inside it.
  const ownTexts = e => [...e.childNodes].filter(x => x.nodeType === Node.TEXT_NODE && x.textContent.trim().length > 1);
  const hasOwnText = e => ownTexts(e).length > 0;

  // The space those words take, which can be more or less than the box of the element.
  function boxOfWords(e) {
    const range = document.createRange();
    const boxes = ownTexts(e).map(text => {
      range.selectNodeContents(text);
      return range.getBoundingClientRect();
    });
    const [left, top] = ['left', 'top'].map(side => Math.min(...boxes.map(box => box[side])));
    const [right, bottom] = ['right', 'bottom'].map(side => Math.max(...boxes.map(box => box[side])));
    return { left, top, right, bottom, width: right - left, height: bottom - top };
  }

  const isPinned = e => /fixed|sticky/.test(style(e).position);

  function pinned() {
    return [...document.querySelectorAll('body *')].filter(isPinned);
  }

  // What is left of the window between the bars that stay at its top and at its bottom, with 2px for rounding.
  function freeZone(pinnedOnes) {
    const zone = { top: 0, bottom: innerHeight };
    for (const e of pinnedOnes) {
      if (opacity(e) < 0.05) continue;
      const box = e.getBoundingClientRect();
      if (box.width < innerWidth * 0.6 || box.height < 5) continue;
      // Some footers stay put under the page, which slides off them at its end.
      const onTop = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      if (!e.contains(onTop)) continue;
      if (box.top <= 1 && box.bottom < innerHeight / 2) zone.top = Math.max(zone.top, box.bottom + 2);
      if (box.bottom >= innerHeight - 1 && box.top > innerHeight / 2) zone.bottom = Math.min(zone.bottom, box.top - 2);
    }
    return zone;
  }

  // Themes rarely mark their menu button the same way, so its class, id, label and words are all asked.
  function isMenuButton(e) {
    const words = textOf(e, 12);
    const names = [e.className, e.id, e.getAttribute('aria-label'), words].join(' ').trim();
    const justMenu = /^menu( menu)?$/i;
    return justMenu.test(words) || justMenu.test(names) || Boolean(e.closest('[class*=burger]'))
      || /burger|mobile[-_ ]?menu|nav[-_ ]?(toggle|trigger)/i.test(names)
      || /menu[-_ ]?(toggle|trigger|button|btn|icon|open)/i.test(names);
  }

  window.__pageCheck = {
    CONTROLS, sleep, style, describe, textOf, named, find, parents, pathOf, isDrawn, opacity, isVisible, onShow,
    isForScreenReaders, isReachable, isTrackingPixel, hasOwnText, boxOfWords, isPinned, pinned, freeZone, isMenuButton,
  };
})();
