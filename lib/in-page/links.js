// Where the links lead, and how far a visitor scrolls without a way to get in touch.
(() => {
  const { style, textOf, named, parents, isVisible, isPinned, isMenuButton } = window.__pageCheck;

  // Opening one of these would change something on the site.
  const CHANGES_THINGS = /logout|add-to-cart|remove_item|delete|wp-login|wp-admin|[?&](?:action|nonce|_wpnonce)=/i;
  // A link without an address can still be a button that a script answers.
  const USED_AS_BUTTON = '[role=button],[aria-expanded],[aria-haspopup],[aria-controls],[data-toggle],[onclick]';

  // The address as a browser reads it. Null when it is written wrong.
  function read(address) {
    try {
      if (/^tel:/i.test(address) && !/^tel:\+?[\d\-(). ,;x]{6,}$/i.test(decodeURI(address))) return null;
      const mail = /^mailto:[^@\s]+@[^@\s]+\.[a-z]{2,}/i;
      if (/^mailto:/i.test(address) && !mail.test(decodeURIComponent(address))) return null;
      const url = new URL(address, location.href);
      return { url, id: decodeURIComponent(url.hash.slice(1)) };
    } catch {
      return null;
    }
  }

  function isOnPage(id) {
    const isForScripts = /^!|[=/]/.test(id);
    return isForScripts || id === 'top' || document.getElementById(id) || document.getElementsByName(id).length > 0;
  }

  function sortLink(a, found) {
    if (!isVisible(a) && !a.closest('nav,header,footer')) return;
    if (!a.hasAttribute('href')) {
      const looksLikeLink = isVisible(a) && textOf(a) && style(a).cursor === 'pointer';
      if (looksLikeLink) found.dead.push(named(a) + ' has no address');
      return;
    }
    const address = a.getAttribute('href').trim();
    if (address === '' || address === '#' || /^javascript:/i.test(address)) {
      if (!a.matches(USED_AS_BUTTON) && !isMenuButton(a)) found.dead.push(`${named(a)} goes to "${address}"`);
      return;
    }

    const target = read(address);
    if (!target) {
      found.wrong.push(`${named(a)} ${address.slice(0, 40)}`);
      return;
    }
    const { url, id } = target;
    if (!/^https?:$/.test(url.protocol)) return;
    const page = url.href.split('#')[0];
    if (id && page === location.href.split('#')[0]) {
      if (!isOnPage(id)) found.jumps.push(`${named(a)} jumps to #${id}, which is not on the page`);
      return;
    }
    if (location.protocol === 'https:' && url.protocol === 'http:') found.http.add(url.href.slice(0, 80));
    if (url.host === location.host && !CHANGES_THINGS.test(url.href)) found.own.add(page);
  }

  function links() {
    const found = { dead: [], jumps: [], wrong: [], http: new Set(), own: new Set() };
    for (const a of document.querySelectorAll('a')) sortLink(a, found);
    return { ...found, http: [...found.http], own: [...found.own] };
  }

  const CONTACT = new RegExp('contact|quote|book|call|schedul|estimate|get started|order|buy|enquir|inquir|apply|claim'
    + '|reserve|sign ?up|join|start (?:your|my|a)|free (?:class|trial|consult)|get in touch|message us', 'i');

  function leadsToContact(e) {
    const address = e.getAttribute('href') || '';
    const isForm = e.tagName === 'FORM' && e.querySelector('input,textarea')
      && !/search/i.test(e.getAttribute('role') + e.className + e.action);
    return isForm || /^(tel|mailto|sms):/i.test(address) || CONTACT.test(address + ' ' + textOf(e, 60));
  }

  // The longest part of the page without a way to get in touch, counted in screens.
  function contactGap() {
    const isInBar = e => isPinned(e) && e.getBoundingClientRect().height < innerHeight * 0.4;
    const ways = [...document.querySelectorAll('a[href], form, button')].filter(e => isVisible(e) && leadsToContact(e));
    if (ways.some(e => [e, ...parents(e)].some(isInBar))) return { isAlwaysThere: true };

    const spots = ways.map(e => e.getBoundingClientRect())
      .map(box => ({ top: box.top + scrollY, bottom: box.bottom + scrollY }))
      .sort((a, b) => a.top - b.top);
    const pageEnd = document.documentElement.scrollHeight;
    let gap = { height: 0, from: 0 };
    let end = 0;
    for (const spot of [...spots, { top: pageEnd, bottom: pageEnd }]) {
      if (spot.top - end > gap.height) gap = { height: spot.top - end, from: end };
      end = Math.max(end, spot.bottom);
    }
    return { ways: ways.length, screens: Number((gap.height / innerHeight).toFixed(1)), from: Math.round(gap.from) };
  }

  Object.assign(window.__pageCheck, { links, contactGap });
})();
