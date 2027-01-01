// Things to press and to fill in: large enough for a thumb, not covered, labeled.
(() => {
  const {
    CONTROLS, sleep, style, describe, textOf, named, isVisible, isForScreenReaders, pinned, freeZone,
  } = window.__pageCheck;

  const isReachable = e => isVisible(e) && !isForScreenReaders(e);

  // 44px is the smallest target Apple advises for a finger.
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
        || (s.backgroundColor !== 'rgba(0, 0, 0, 0)' && height > 20);
      const list = !isLink || looksLikeButton || height < 24 ? buttons : links;
      list.push(`${named(e)} (${Math.round(width)}x${Math.round(height)})`);
    }
    return { buttons, links };
  }

  // Where to press: the middle of every line of a link, and near both ends of a control that is one box.
  // Null as long as the control is not whole in the free part of the window.
  function pointsToPress(boxes, top, bottom) {
    if (boxes.every(b => b.top >= top && b.bottom <= bottom)) {
      return boxes.flatMap(b => {
        const y = b.top + b.height / 2;
        const middle = { x: b.left + b.width / 2, y };
        const isWide = boxes.length === 1 && b.width > 24;
        return isWide ? [middle, { x: b.left + 5, y }, { x: b.right - 5, y }] : [middle];
      });
    }
    // A control as high as the window is never whole in it. It is pressed once it lies across the middle.
    const [box] = boxes;
    const middle = (top + bottom) / 2;
    const isTall = boxes.length === 1 && box.height > (bottom - top) * 0.9;
    if (!isTall || box.top >= middle || box.bottom <= middle) return null;
    const y = Math.min(Math.max(box.top + box.height / 2, top + 10), bottom - 10);
    return [{ x: box.left + box.width / 2, y }];
  }

  // What would take the click at one of these points in place of the control.
  function coverAt(points, control) {
    for (const { x, y } of points) {
      if (x < 0 || x >= innerWidth) continue;
      const hit = document.elementFromPoint(x, y);
      const answers = hit && (control.contains(hit) || (hit.tagName === 'LABEL' && hit.control === control));
      if (!answers) return { hit };
    }
    return null;
  }

  // Goes down the page and asks at every link and button who would take a click there. Nothing is clicked.
  async function clicks() {
    const pinnedOnes = pinned();
    const isInPinned = e => pinnedOnes.some(p => p.contains(e));
    const controls = [...document.querySelectorAll(CONTROLS)].filter(isReachable);
    const done = new Set();
    const covered = [];
    const coveredForNow = new Map();
    const pageHeight = document.documentElement.scrollHeight;
    const step = Math.max(150, Math.floor(innerHeight * 0.5));

    for (let y = 0; y <= pageHeight + step && y < 60000 && done.size < controls.length; y += step) {
      scrollTo({ top: y, behavior: 'instant' });
      await sleep(150);
      const zone = freeZone(pinnedOnes);
      for (const e of controls) {
        const ownBar = isInPinned(e);
        if (done.has(e) || (ownBar && y > 0)) continue;
        const boxes = [...e.getClientRects()].filter(b => b.width > 1 && b.height > 1);
        const points = ownBar
          ? pointsToPress(boxes, 0, innerHeight)
          : pointsToPress(boxes, zone.top + 2, zone.bottom - 2);
        if (!points) continue;

        const cover = coverAt(points, e);
        const sentence = cover && `${named(e)} is covered by ${cover.hit ? describe(cover.hit) : 'nothing'}`;
        // A chat bubble that stays put covers every link for a moment. Only one that never gets free is a fault.
        if (cover && cover.hit && !ownBar && isInPinned(cover.hit)) {
          coveredForNow.set(e, sentence);
          continue;
        }
        done.add(e);
        coveredForNow.delete(e);
        if (cover) covered.push(sentence);
      }
    }
    scrollTo({ top: 0, behavior: 'instant' });
    return {
      total: controls.length,
      tested: done.size + coveredForNow.size,
      covered: [...covered, ...coveredForNow.values()],
    };
  }

  function fields() {
    const all = 'input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea';
    return [...document.querySelectorAll(all)].filter(isReachable).map(f => {
      const labels = [...f.labels];
      const about = [f.name, f.id, f.placeholder, labels[0] && labels[0].innerText].join(' ');
      return {
        name: named(f),
        type: f.type,
        showsText: !/checkbox|radio|range|color|file/.test(f.type),
        hasLabel: labels.some(l => isVisible(l) && textOf(l)),
        hasHiddenLabel: Boolean(f.getAttribute('aria-label') || f.getAttribute('aria-labelledby')),
        fontSize: parseFloat(style(f).fontSize),
        asksFor: /e-?mail/i.test(about) ? 'email' : /phone|mobile|\btel\b/i.test(about) ? 'tel' : null,
      };
    });
  }

  Object.assign(window.__pageCheck, { smallTargets, clicks, fields });
})();
