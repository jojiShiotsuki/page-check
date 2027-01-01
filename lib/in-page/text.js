// Words: the headings, words left unfinished, words that stay hidden.
(() => {
  const {
    style, describe, textOf, named, parents, opacity, isVisible, isForScreenReaders, hasOwnText,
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
    [/need info/i, 'NEED INFO'],
    [/\{\{[^}]{1,40}\}\}/, 'an unfilled {{field}}'],
    [/\[(?:your|insert|add)[^\]]{0,40}\]/i, 'an unfilled [slot]'],
    [/\bTODO\b|\bTBD\b/, 'TODO or TBD'],
    [/\bundefined\b|\bNaN\b|\[object Object\]/, 'a script error shown as words'],
    [/your (?:text|title|heading) here|click here to edit|add your heading/i, 'builder sample words'],
  ];

  function wording() {
    const text = document.body.innerText;
    const unfinished = [];
    for (const [pattern, name] of LEFTOVERS) {
      const match = text.match(pattern);
      if (!match) continue;
      const around = text.slice(Math.max(0, match.index - 25), match.index + 35).replace(/\s+/g, ' ');
      unfinished.push(`${name}: "...${around}..."`);
    }
    return { unfinished, count: text.split(/\s+/).length };
  }

  // Some parts are hidden until a visitor opens them. Those are fine.
  const OPENED_LATER = '[hidden],[inert],dialog,[role=dialog],[aria-hidden="true"],nav,header,details:not([open]),'
    + 'template,noscript,[role=tabpanel],[class*=modal],[class*=popup],[class*=menu],[class*=slide],[class*=tooltip]';

  // Words that are in the page and take up room, but cannot be seen: they wait for an effect.
  function hiddenTexts() {
    return [...document.querySelectorAll('main *, section *, article *, body > div *')].filter(e => {
      if (!hasOwnText(e) || isForScreenReaders(e) || e.closest(OPENED_LATER)) return false;
      const styles = [e, ...parents(e), document.body, document.documentElement].map(style);
      return styles.every(s => s.display !== 'none')
        && styles.some(s => parseFloat(s.opacity) < 0.05 || s.visibility === 'hidden');
    }).map(named);
  }

  Object.assign(window.__pageCheck, { headings, loneWords, wording, hiddenTexts });
})();
