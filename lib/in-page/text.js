// Words: the headings, words left unfinished, words that stay hidden.
(() => {
  const {
    sleep, describe, textOf, named, isDrawn, opacity, isVisible, isForScreenReaders, hasOwnText,
  } = window.__pageCheck;

  function headings() {
    const list = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')]
      .filter(h => opacity(h) > 0.05 && !h.closest('[aria-hidden="true"]'))
      .map(h => ({ h, level: Number(h.tagName[1]), text: textOf(h, 70) }));
    const skips = [];
    for (let i = 1; i < list.length; i++) {
      const [before, now] = [list[i - 1].level, list[i].level];
      if (now > before + 1) skips.push(`h${before} to h${now} at "${list[i].text.slice(0, 34)}"`);
    }
    return {
      h1: list.filter(x => x.level === 1).map(x => x.text),
      skips,
      empty: list.filter(x => !x.text && !x.h.querySelector('img[alt]:not([alt=""]),svg')).map(x => describe(x.h)),
    };
  }

  // Every word of a heading with the place where its line ends, read from the drawn page.
  function wordsOnLines(heading) {
    const words = [];
    const texts = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const text = texts.currentNode;
      if (opacity(text.parentElement) < 0.05 || isForScreenReaders(text.parentElement)) continue;
      for (const match of text.textContent.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(text, match.index);
        range.setEnd(text, match.index + match[0].length);
        const box = range.getBoundingClientRect();
        if (box.width > 0) words.push({ word: match[0], bottom: box.bottom });
      }
    }
    return words;
  }

  function loneWords() {
    const found = [];
    for (const heading of document.querySelectorAll('h1,h2,h3')) {
      const words = isVisible(heading) ? wordsOnLines(heading) : [];
      if (words.length < 4) continue;
      const end = Math.max(...words.map(w => w.bottom));
      const lastLine = words.filter(w => end - w.bottom < 8);
      if (lastLine.length === 1) found.push(`"${textOf(heading, 60)}" ends on "${lastLine[0].word}"`);
    }
    return found;
  }

  // What is left behind when a page goes out too early.
  const LEFTOVERS = [
    [/lorem ipsum|dolor sit amet/i, 'lorem ipsum'],
    [/\bNEED INFO\b/, 'NEED INFO'],
    [/\{\{[^}]{1,40}\}\}/, 'an unfilled {{field}}'],
    [/\[(?:your|insert|add)[^\]]{0,40}\]/i, 'an unfilled [slot]'],
    [/\bTODO\b|\bTBD\b/, 'TODO or TBD'],
    [/\bundefined\b|\bNaN\b|\[object Object\]/, 'a script error shown as words'],
    [/your (?:text|title|heading) here|click here to edit|add your heading/i, 'builder sample words'],
  ];

  // The words as they were typed. In innerText they come as they are drawn, and CSS can turn "Ver todo" into "VER TODO".
  function visibleWords() {
    const words = [];
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const { parentElement, textContent } = texts.currentNode;
      if (isDrawn(parentElement)) words.push(textContent);
    }
    return words.join(' ').replace(/\s+/g, ' ').trim();
  }

  function wording() {
    const text = visibleWords();
    const unfinished = [];
    for (const [pattern, name] of LEFTOVERS) {
      const match = text.match(pattern);
      if (!match) continue;
      const around = text.slice(Math.max(0, match.index - 25), match.index + 35);
      unfinished.push(`${name}: "...${around}..."`);
    }
    return { unfinished, count: text.split(' ').length };
  }

  // Some parts are hidden until a visitor opens them. Those are fine.
  const OPENED_LATER = '[hidden],[inert],dialog,[role=dialog],[aria-hidden="true"],nav,header,details:not([open]),'
    + 'template,noscript,[role=tabpanel],[class*=modal],[class*=popup],[class*=menu],[class*=slide],[class*=tooltip]';

  // In the page and with room of its own, but not to be seen.
  function isHiddenText(e) {
    return hasOwnText(e) && e.checkVisibility() && opacity(e) < 0.05
      && !isForScreenReaders(e) && !e.closest(OPENED_LATER);
  }

  // Words that stay hidden even when they are scrolled to. A part that fades in gets a second to do so.
  // After 30 finds the point is made, and a shop with hundreds of them does not take for ever.
  async function hiddenTexts() {
    let waiting = [...document.querySelectorAll('main *, section *, article *, body > div *')].filter(isHiddenText);
    const never = [];
    while (waiting.length && never.length < 30) {
      const [first] = waiting;
      first.scrollIntoView({ block: 'center', behavior: 'instant' });
      for (let i = 0; i < 10 && isHiddenText(first); i++) await sleep(100);
      // What is near it has had the same second.
      const isNear = e => e === first || Math.abs(e.getBoundingClientRect().top - innerHeight / 2) < innerHeight / 4;
      const lost = isHiddenText(first) ? waiting.filter(e => isHiddenText(e) && isNear(e)) : [];
      never.push(...lost);
      waiting = waiting.filter(e => isHiddenText(e) && !lost.includes(e));
    }
    scrollTo({ top: 0, behavior: 'instant' });
    return never.map(named);
  }

  Object.assign(window.__pageCheck, { headings, loneWords, wording, hiddenTexts });
})();
