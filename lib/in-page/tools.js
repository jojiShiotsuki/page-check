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

  function textOf(e, length = 40) {
    const text = e.innerText || e.value || e.getAttribute('aria-label') || e.getAttribute('alt') || e.title || '';
    return String(text).replace(/\s+/g, ' ').trim().slice(0, length);
  }

  // a#quote.button.large "Get a quote"
  function named(e) {
    const text = textOf(e, 34);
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

  // 0 when it is hidden, else its opacity multiplied by that of everything around it.
  function opacity(e) {
    let product = 1;
    for (let a = e; a; a = a.parentElement) {
      const s = style(a);
      if (s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse') return 0;
      product *= parseFloat(s.opacity);
    }
    return product;
  }

  function isVisible(e) {
    const box = e.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && opacity(e) > 0.05 && !e.closest('[aria-hidden="true"],[inert]');
  }

  // Words for screen readers only are shrunk to a dot, clipped away or moved off the page. They are not a fault.
  function isForScreenReaders(e) {
    const box = e.getBoundingClientRect();
    const s = style(e);
    return box.width <= 2 || box.height <= 2 || /rect\(0|inset\(50%/.test(s.clip + s.clipPath)
      || box.right < -50 || box.bottom + scrollY <= 1;
  }

  function hasOwnText(e) {
    return [...e.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim().length > 1);
  }

  const isPinned = e => /fixed|sticky/.test(style(e).position);

  function pinned() {
    return [...document.querySelectorAll('body *')].filter(isPinned);
  }

  // What is left of the window between the bars that stay at its top and at its bottom.
  function freeZone(pinnedOnes) {
    const zone = { top: 0, bottom: innerHeight };
    for (const e of pinnedOnes) {
      if (opacity(e) < 0.05) continue;
      const box = e.getBoundingClientRect();
      if (box.width < innerWidth * 0.6 || box.height < 5) continue;
      if (box.top <= 1 && box.bottom < innerHeight / 2) zone.top = Math.max(zone.top, box.bottom);
      if (box.bottom >= innerHeight - 1 && box.top > innerHeight / 2) zone.bottom = Math.min(zone.bottom, box.top);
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
    CONTROLS, sleep, style, describe, textOf, named, find, parents, pathOf, opacity, isVisible, isForScreenReaders,
    hasOwnText, isPinned, pinned, freeZone, isMenuButton,
  };
})();
