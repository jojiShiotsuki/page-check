// Where the links lead, and how far a visitor scrolls without a way to get in touch.
(() => {
  const { style, textOf, named, parents, isVisible, isPinned, isMenuButton } = window.__pageCheck;

  // Opening one of these would change something on the site.
  const CHANGES_THINGS = /logout|add-to-cart|remove_item|delete|wp-login|wp-admin|[?&](?:action|nonce|_wpnonce)=/i;
  // A link without an address can still be a button that a script answers.
  const USED_AS_BUTTON = '[role=button],[aria-expanded],[aria-haspopup],[aria-controls],[data-toggle],[onclick]';

  // 311, (202) 555-0123 and +12025550123;ext=45
  const PHONE = /^tel:\+?\(?\d[\d\-(). ]+\d( ?(;ext=|ext\.?|[,;x]) ?[\d,;]+)?$/i;
  // With an address, or without one to share a page with somebody the visitor picks.
  const MAIL = /^mailto:([^@\s?]+@[^@\s?]+\.[a-z]{2,}|\?(.*&)?(subject|body)=)/i;

  // The address as a browser reads it, which takes a <base> tag into account. Null when it is written wrong.
  function read(address) {
    try {
      if (/^tel:/i.test(address) && !PHONE.test(decodeURI(address))) return null;
      if (/^mailto:/i.test(address) && !MAIL.test(decodeURIComponent(address))) return null;
      const url = new URL(address, document.baseURI);
      return { url, id: decodeURIComponent(url.hash.slice(1)) };
    } catch {
      return null;
    }
  }

  // Alone, # means the top of the page. That is right for a link that says so in its words, its label, its id or its class.
  function leadsToTop(a) {
    const names = [textOf(a, 60), a.getAttribute('aria-label'), a.title, a.id, a.className].join(' ');
    return /(^|[^a-z])((to|go|scroll)[-_ ]?)?top([^a-z]|$)/i.test(names);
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
      const isFine = a.matches(USED_AS_BUTTON) || isMenuButton(a) || (address === '#' && leadsToTop(a));
      if (!isFine) found.dead.push(`${named(a)} goes to "${address}"`);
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
    if (url.host !== location.host) found.elsewhere.add(page);
    else (CHANGES_THINGS.test(url.pathname + url.search) ? found.risky : found.own).add(page);
  }

  function links() {
    const sets = { http: new Set(), own: new Set(), risky: new Set(), elsewhere: new Set() };
    const found = { dead: [], jumps: [], wrong: [], ...sets };
    for (const a of document.querySelectorAll('a')) sortLink(a, found);
    return Object.fromEntries(Object.entries(found).map(([kind, list]) => [kind, [...list]]));
  }

  // Whole words, or facebook.com would be a place to book.
  const CONTACT = new RegExp('\\b(contact|quotes?|book|booking|call|schedule|scheduling|estimates?|get started|orders?|buy'
    + '|enquir\\w+|inquir\\w+|apply|claim|reserve|sign ?up|join|start (your|my|a)|free (class|trial|consult\\w*)'
    + '|get in touch|message us)\\b', 'i');

  function leadsToContact(e) {
    const isForm = e.tagName === 'FORM' && e.querySelector('input,textarea')
      && !/search/i.test(e.getAttribute('role') + e.className + e.action);
    // Of an address only what comes after the host, with /request-a-quote read as three words.
    const words = `${textOf(e, 60)} ${e.pathname || ''} ${e.search || ''}`.replace(/[\W_]+/g, ' ');
    return isForm || /^(tel|mailto|sms):/i.test(e.getAttribute('href') || '') || CONTACT.test(words);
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
