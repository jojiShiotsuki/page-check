// Who would take a click on each link and button? Nothing is clicked here.
(() => {
  const { CONTROLS, sleep, describe, named, isReachable, onShow, pinned, freeZone } = window.__pageCheck;

  function overlap(a, b) {
    const [left, right] = [Math.max(a.left, b.left), Math.min(a.right, b.right)];
    const [top, bottom] = [Math.max(a.top, b.top), Math.min(a.bottom, b.bottom)];
    return { left, right, top, bottom, width: right - left, height: bottom - top };
  }

  // Where to press: the middle of every line of a link, and a tenth from both ends of a control that is one box.
  // Null as long as the control is not whole in the free part of the window.
  function pointsToPress(boxes, { top, bottom }) {
    if (boxes.every(b => b.top >= top && b.bottom <= bottom)) {
      return boxes.flatMap(b => {
        const y = b.top + b.height / 2;
        const middle = { x: b.left + b.width / 2, y };
        const tenth = b.width / 10;
        const isWide = boxes.length === 1 && b.width > 24;
        return isWide ? [middle, { x: b.left + tenth, y }, { x: b.right - tenth, y }] : [middle];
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
      const hit = document.elementFromPoint(x, y);
      const answers = hit && (control.contains(hit) || (hit.tagName === 'LABEL' && hit.control === control));
      if (!answers) return { hit };
    }
    return null;
  }

  const isAtFoot = bar => {
    const { top, bottom } = bar.getBoundingClientRect();
    return top > 1 && bottom >= innerHeight - 1;
  };

  const isInWindow = e => {
    const { top, bottom } = e.getBoundingClientRect();
    return bottom > 0 && top < innerHeight;
  };

  // Goes down the page and asks at everything that has come into view.
  async function clicks() {
    const bars = pinned();
    const controls = [...document.querySelectorAll(CONTROLS)];
    const reachable = controls.filter(isReachable);
    const waiting = new Set(reachable);
    const seen = new Set();
    const covered = new Map();

    // Takes those that answered off the list, and returns those that are covered where they will not get free.
    async function press(some) {
      const free = freeZone(bars);
      const stuck = [];
      for (const [e, { intersectionRect, intersectionRatio }] of await onShow(some)) {
        // The larger part of it is in a closed accordion or in the next slide.
        if (intersectionRatio < 0.5) continue;
        seen.add(e);
        const ownBar = bars.find(bar => bar.contains(e));
        const boxes = [...e.getClientRects()].map(box => overlap(box, intersectionRect))
          .filter(box => box.width > 1 && box.height > 1);
        const points = pointsToPress(boxes, ownBar ? { top: 0, bottom: innerHeight } : free);
        if (!points) continue;

        const cover = coverAt(points, e);
        if (!cover) {
          waiting.delete(e);
          covered.delete(e);
          continue;
        }
        covered.set(e, `${named(e)} is covered by ${cover.hit ? describe(cover.hit) : 'nothing'}`);
        // A chat bubble lies over every link for a moment, and some footers lie under the page until it ends.
        // So those are tried again further down. Only what never gets free is a fault.
        const isUnderBar = bars.some(bar => bar !== ownBar && bar.contains(cover.hit));
        if (!isUnderBar && !(ownBar && isAtFoot(ownBar))) stuck.push(e);
      }
      return stuck;
    }

    const pageHeight = document.documentElement.scrollHeight;
    const step = Math.max(150, Math.floor(innerHeight * 0.5));
    for (let y = 0; y <= pageHeight + step && y < 60000 && waiting.size; y += step) {
      scrollTo({ top: y, behavior: 'instant' });
      await sleep(150);
      const stuck = await press([...waiting].filter(isInWindow));
      if (!stuck.length) continue;
      // A slide that is changing passes under the arrows, so a cover has to be there twice.
      await sleep(800);
      stuck.forEach(e => covered.delete(e));
      for (const e of await press(stuck)) waiting.delete(e);
    }
    scrollTo({ top: 0, behavior: 'instant' });

    const missed = [...waiting].filter(e => !covered.has(e));
    const unreached = missed.filter(e => seen.has(e)).map(named);
    const tested = reachable.length - missed.length;
    const notOnShow = controls.length - tested - unreached.length;
    return { tested, covered: [...covered.values()], unreached, notOnShow };
  }

  Object.assign(window.__pageCheck, { clicks });
})();
