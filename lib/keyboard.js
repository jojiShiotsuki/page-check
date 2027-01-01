// Uses the page as somebody without a mouse does: Tab from stop to stop, then the menus of the header.
const { ask, firstLine } = require('./visit');

// A field for date and time has up to nine stops of its own, and the focus stays on the field all the while.
const MOST_ON_ONE = 10;

async function walkWithTab(page, most) {
  await ask(page, 'startTabWalk');
  const stops = [];
  const seen = new Set();
  let end = 'limit';
  let onSame = 1;
  while (stops.length < most) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(110);
    let stop = await ask(page, 'tabStop');
    if (stop && !stop.isInside && !(stop.hasRing && stop.isSeen)) {
      // A ring may fade in and a page may still be scrolling to the stop, so it gets a second look.
      await page.waitForTimeout(420);
      stop = await ask(page, 'tabStop') || stop;
    }
    if (!stop) {
      end = 'left the page';
      break;
    }
    if (!stop.isInside && stop.key === stops.at(-1)?.key) {
      if (++onSame < MOST_ON_ONE) continue;
      end = 'stuck';
      break;
    }
    if (!stop.isInside && seen.has(stop.key)) {
      end = 'came round';
      break;
    }
    onSame = 1;
    seen.add(stop.key);
    stops.push(stop);
  }
  const own = stops.filter(stop => !stop.isInside);
  return {
    count: own.length,
    inside: stops.length - own.length,
    end,
    last: own.at(-1)?.name,
    noRing: own.filter(stop => !stop.hasRing).map(stop => stop.name),
    unseen: own.filter(stop => !stop.isSeen).map(stop => stop.name),
  };
}

const marked = (page, { key }) => page.locator(`[data-page-check="${key}"]`).first();

async function tryMenu(page, button) {
  await button.scrollIntoViewIfNeeded();
  const address = page.url().split('#')[0];
  // New ones are counted, because a menu can push the links of the page off the screen.
  const before = await ask(page, 'linksOnScreen');
  const showsLinks = async () => (await ask(page, 'linksOnScreen')).filter(link => !before.includes(link)).length >= 2;
  const saysOpen = async () => await button.getAttribute('aria-expanded') === 'true';

  await button.click();
  await page.waitForTimeout(900);
  if (page.url().split('#')[0] !== address) return { leadsAway: true };

  // What a visitor sees counts. Only a menu that brings no links is judged by what its button says.
  const isOpen = await showsLinks() ? showsLinks : saysOpen;
  if (!await isOpen()) return { opens: false };
  const { by } = await ask(page, 'sideways');

  // Some menus take their time to fade out.
  const closesAfter = async step => {
    await step.catch(() => {});
    for (let i = 0; i < 8; i++) {
      await page.waitForTimeout(250);
      if (!await isOpen()) return true;
    }
    return false;
  };
  const closesOnEscape = await closesAfter(page.keyboard.press('Escape'));
  const givesFocusBack = await button.evaluate(e => e.contains(document.activeElement));
  let closes = closesOnEscape || await closesAfter(button.click({ timeout: 2000 }));
  for (const cross of closes ? [] : (await ask(page, 'closeButtons')).slice(0, 2)) {
    closes ||= await closesAfter(marked(page, cross).click({ timeout: 2000 }));
  }
  return { opens: true, closesOnEscape, closes, givesFocusBack, sidewaysBy: by };
}

async function tryMenus(page, most) {
  page.setDefaultTimeout(4000);
  const buttons = await ask(page, 'menuButtons');
  const tried = [];
  for (const button of buttons.slice(0, most)) {
    const result = await tryMenu(page, marked(page, button)).catch(error => ({ failed: firstLine(error) }));
    tried.push({ name: button.name, ...result });
    if (result.leadsAway) break;
  }
  return { tried, skipped: buttons.length - tried.length };
}

module.exports = { walkWithTab, tryMenus };
