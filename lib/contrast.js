// Contrast and labels. axe-core measures what it can. Words that lie on a picture or on a fade it has to leave open,
// so those are measured here from a screenshot.
const { source: AXE } = require('axe-core');

// The rules for faults that stop a visitor. A full accessibility audit needs all of them, and a person.
const RULES = [
  'color-contrast', 'input-image-alt', 'label', 'select-name', 'link-name', 'button-name', 'meta-viewport',
  'frame-title', 'aria-valid-attr', 'aria-valid-attr-value', 'aria-required-attr', 'aria-hidden-focus',
  'nested-interactive', 'duplicate-id-aria', 'list', 'listitem',
];

async function runAxe(page) {
  await page.evaluate(AXE);
  return page.evaluate(async rules => {
    const { violations, incomplete } = await window.axe.run(document, {
      runOnly: { type: 'rule', values: rules }, resultTypes: ['violations', 'incomplete'], iframes: false,
    });
    const { find, textOf } = window.__pageCheck;
    const describe = ({ target: [selector], any, all, none }) => {
      const name = String(selector);
      const e = find(selector);
      const words = e && textOf(e, 34);
      const { contrastRatio, expectedContrastRatio, fgColor, bgColor } = [...any, ...all, ...none][0]?.data || {};
      const ratio = `(${contrastRatio}:1, needs ${parseFloat(expectedContrastRatio)}, ${fgColor} on ${bgColor})`;
      return [name.length > 60 ? '...' + name.slice(-60) : name, words && `"${words}"`, contrastRatio && ratio]
        .filter(Boolean).join(' ');
    };
    const unclear = incomplete.find(rule => rule.id === 'color-contrast');
    return {
      faults: violations.map(({ id, help, nodes }) => ({ id, help, where: nodes.map(describe) })),
      passed: rules.length - violations.length,
      unclear: unclear ? unclear.nodes.map(node => ({ selector: node.target[0], name: describe(node) })) : [],
    };
  }, RULES);
}

// Where the words are, what color they have and how much of it shows. Left out are words filled with a picture or a fade,
// and words in a fixed part that lies under the page, as some footers do: the screenshot shows what covers them.
function findWords(unclear) {
  const { find, textOf, parents, opacity, boxOfWords } = window.__pageCheck;
  const found = [];
  for (const { selector, name } of unclear) {
    const e = find(selector);
    if (!e || !(e.innerText || '').trim()) continue;
    const s = getComputedStyle(e);
    const box = e.getBoundingClientRect();
    const isFilled = s.backgroundClip === 'text' || s.webkitTextFillColor !== s.color;
    if (isFilled || box.width < 4 || box.height < 4) continue;
    const words = boxOfWords(e);
    const fixed = [e, ...parents(e)].find(x => getComputedStyle(x).position === 'fixed');
    const onTop = document.elementFromPoint(words.left + words.width / 2, words.top + words.height / 2);
    if (fixed && !fixed.contains(onTop)) continue;
    const size = parseFloat(s.fontSize);
    found.push({
      name,
      text: textOf(e),
      color: s.color,
      opacity: opacity(e),
      x: Math.max(box.left, words.left),
      y: Math.max(box.top, words.top) + scrollY,
      width: Math.min(box.width, words.width),
      height: Math.min(box.height, words.height),
      // WCAG asks 3:1 of large words, 4.5:1 of the others.
      needs: size >= 24 || (size >= 18.6 && Number(s.fontWeight) >= 700) ? 3 : 4.5,
      hasShadow: s.textShadow !== 'none',
    });
  }
  return found;
}

// Runs in a blank page: draws the part of the screenshot behind each text and compares it with the text color.
async function compare({ screenshot, words }) {
  const image = new Image();
  image.src = screenshot;
  await image.decode();

  const pixels = (width, height, paint) => {
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const context = canvas.getContext('2d');
    paint(context);
    const { data } = context.getImageData(0, 0, width, height);
    return Array.from({ length: data.length / 4 }, (_, i) => data.slice(i * 4, i * 4 + 4));
  };
  const linear = v => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

  return words.flatMap(({ name, text, color, opacity, x, y, width, height, needs, hasShadow }) => {
    const [ink] = pixels(1, 1, context => { context.fillStyle = color; context.fillRect(0, 0, 1, 1); });
    // What is behind shines through words that are see-through, by their color or by the opacity around them.
    const share = ink[3] / 255 * opacity;
    if (!share) return [];
    const w = Math.min(120, Math.max(8, Math.round(width / 3)));
    const h = Math.min(60, Math.max(4, Math.round(height / 3)));
    const ratios = pixels(w, h, context => context.drawImage(image, x, y, width, height, 0, 0, w, h))
      .filter(pixel => pixel[3] >= 200)
      .map(pixel => {
        const drawn = [0, 1, 2].map(i => ink[i] * share + pixel[i] * (1 - share));
        const [dark, light] = [luminance(drawn), luminance(pixel)].sort((a, b) => a - b);
        return (light + 0.05) / (dark + 0.05);
      })
      .sort((a, b) => a - b);
    if (!ratios.length) return [];
    // The weakest 15 percent: a few stray pixels do not make a text hard to read, a pale corner does.
    return [{ name, text, needs, hasShadow, ratio: Number(ratios[Math.floor(ratios.length * 0.15)].toFixed(1)) }];
  });
}

const HIDE_WORDS = `*, *::before, *::after {
  color: transparent !important; -webkit-text-fill-color: transparent !important; caret-color: transparent !important;
  text-shadow: none !important; transition: none !important;
}`;

async function wordsOverPictures(page, unclear, most) {
  const words = (await page.evaluate(findWords, unclear)).slice(0, most);
  if (!words.length) return { weak: [], left: unclear.map(({ name }) => name) };

  // An adopted stylesheet, because a strict content policy refuses a style tag.
  await page.evaluate(css => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    document.adoptedStyleSheets.push(sheet);
  }, HIDE_WORDS);
  await page.waitForTimeout(250);
  const picture = await page.screenshot({ fullPage: true, animations: 'disabled' })
    .finally(() => page.evaluate(() => document.adoptedStyleSheets.pop()));
  const screenshot = 'data:image/png;base64,' + picture.toString('base64');

  // In a blank page, because that same policy may forbid the page to load the screenshot.
  const blank = await page.context().newPage();
  const measured = await blank.evaluate(compare, { screenshot, words }).finally(() => blank.close());
  await page.bringToFront();

  const weak = measured.filter(x => x.ratio < x.needs - 0.1).sort((a, b) => a.ratio / a.needs - b.ratio / b.needs);
  return {
    weak: weak.map(({ text, ratio, needs, hasShadow }) =>
      `"${text}" (${ratio}:1 where it is weakest, needs ${needs}${hasShadow ? ', with a shadow behind it' : ''})`),
    left: unclear.map(({ name }) => name).filter(name => !measured.some(x => x.name === name)),
  };
}

module.exports = { runAxe, wordsOverPictures };
