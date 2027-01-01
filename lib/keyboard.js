// Uses the page as somebody without a mouse does: Tab from stop to stop, then the menus of the header.
const { ask, firstLine } = require('./visit');

async function walkWithTab(page, most) {
  await ask(page, 'startTabWalk');
  const stops = [];
  const seen = new Set();
  let end = 'limit';
  while (stops.length < most) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(110);
    let stop = await ask(page, 'tabStop');
    if (stop && !stop.isEmbed && !(stop.hasRing && stop.isSeen)) {
      // A ring may fade in and a page may still be scrolling to the stop, so it gets a second look.
      await page.waitForTimeout(420);
      stop = await ask(page, 'tabStop') || stop;
    }
    if (!stop) {
      end = 'left the page';
      break;
    }
    if (!stop.isEmbed && seen.has(stop.key)) {
      const isStuck = stops.length > 1 && stops[stops.length - 1].key === stop.key;
      end = isStuck ? `stuck on ${stop.name}` : 'came round';
      break;
    }
    seen.add(stop.key);
    stops.push(stop);
  }
  const own = stops.filter(stop => !stop.isEmbed);
  return {
    count: stops.length,
    end,
    noRing: own.filter(stop => !stop.hasRing).map(stop => stop.name),
    unseen: own.filter(stop => !stop.isSeen).map(stop => stop.name),
  };
}

async function tryMenu(page, button) {
  const address = page.url().split('#')[0];
  const before = await ask(page, 'linksOnScreen');
  // It is open when the button says so, or when at least two more links have come into view.
  const isOpen = async () => await button.getAttribute('aria-expanded') === 'true'
    || await ask(page, 'linksOnScreen') >= before + 2;

  await button.click();
  await page.waitForTimeout(900);
  if (page.url().split('#')[0] !== address) return { leadsAway: true };

  const opens = await isOpen();
  const { by } = await ask(page, 'sideways');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  const closes = !await isOpen();
  const givesFocusBack = await button.evaluate(e => e.contains(document.activeElement));
  if (!closes) {
    await button.click().catch(() => {});
    await page.waitForTimeout(500);
  }
  return { opens, closes, givesFocusBack, scrollsSideways: by > 0 };
}

async function tryMenus(page, most) {
  page.setDefaultTimeout(4000);
  const buttons = await ask(page, 'menuButtons');
  const tried = [];
  for (const { key, name } of buttons.slice(0, most)) {
    const button = page.locator(`[data-page-check="${key}"]`).first();
    const result = await tryMenu(page, button).catch(error => ({ failed: firstLine(error) }));
    tried.push({ name, ...result });
    if (result.leadsAway) break;
  }
  return { tried, skipped: buttons.length - tried.length };
}

module.exports = { walkWithTab, tryMenus };
