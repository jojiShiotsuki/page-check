// Things to press and to fill in: large enough for a thumb, labeled.
(() => {
  const { CONTROLS, style, textOf, named, isDrawn, isVisible, isReachable } = window.__pageCheck;

  // 44px is the smallest target Apple advises for a finger. A button below that is a FAIL. A plain text link is only a LOOK,
  // because a list of them, as in most footers, can have enough room between the lines.
  function smallTargets() {
    const buttons = [];
    const links = [];
    for (const e of document.querySelectorAll(CONTROLS + ', input:not([type=hidden]), select, textarea')) {
      if (!isReachable(e)) continue;
      // A tick box is as large as its label, because the label takes the tap as well.
      const label = /^(checkbox|radio)$/.test(e.type) && e.labels[0];
      const inner = [...e.querySelectorAll('*')].filter(isVisible);
      const boxes = [label || e, ...inner].map(x => x.getBoundingClientRect());
      const width = Math.max(...boxes.map(b => b.width));
      const height = Math.max(...boxes.map(b => b.height));
      if (width >= 43.5 && height >= 43.5) continue;

      const s = style(e);
      const isLink = e.tagName === 'A';
      const inSentence = isLink && s.display === 'inline'
        && textOf(e.parentElement, 400).length > textOf(e, 400).length + 12;
      if (inSentence) continue;

      const looksLikeButton = /button|btn/i.test(e.className) || parseFloat(s.borderTopWidth) > 0
        || (s.backgroundColor !== 'rgba(0, 0, 0, 0)' && parseFloat(s.paddingLeft) > 0);
      const list = !isLink || looksLikeButton ? buttons : links;
      list.push(`${named(e)} (${Math.round(width)}x${Math.round(height)})`);
    }
    return { buttons, links };
  }

  function fields() {
    const all = 'input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea';
    return [...document.querySelectorAll(all)].filter(isReachable).map(f => {
      const labels = [...f.labels];
      const about = [f.name, f.id, f.placeholder, labels[0] && labels[0].innerText].join(' ');
      return {
        name: named(f),
        keyboard: f.inputMode || f.type,
        showsText: !/checkbox|radio|range|color|file/.test(f.type),
        hasLabel: labels.some(l => isVisible(l) && textOf(l)),
        hasHiddenLabel: Boolean(f.getAttribute('aria-label') || f.getAttribute('aria-labelledby'))
          || labels.some(l => isDrawn(l) && l.textContent.trim()),
        fontSize: parseFloat(style(f).fontSize),
        asksFor: /e-?mail/i.test(about) ? 'email' : /phone|mobile|\btel\b/i.test(about) ? 'tel' : null,
      };
    });
  }

  Object.assign(window.__pageCheck, { smallTargets, fields });
})();
