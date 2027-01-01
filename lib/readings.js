// The visits a check is made of, and what each of them reads. Nothing is judged here.
// Every reading has the name of its function in lib/in-page.
const path = require('path');
const { COMPUTER, PHONE, ask, within, settled, settle, resize, attempt, visit } = require('./visit');
const { runAxe, wordsOverPictures } = require('./contrast');
const { walkWithTab, tryMenus } = require('./keyboard');

const AT_EVERY_SIZE = ['sideways', 'pastTheEdge', 'clipped'];
const IN_EVERY_ENGINE = ['size', 'pictures', 'boxes', ...AT_EVERY_SIZE];

async function read(page, names, readings = {}) {
  for (const name of names) readings[name] = await within(60, `reading "${name}"`, ask(page, name));
  return readings;
}

// Browsers ask for this file themselves when a page names no icon.
async function hasIconFile(page) {
  const response = await page.request.get(new URL('/favicon.ico', page.url()).href, { timeout: 5000 }).catch(() => null);
  return Boolean(response?.ok()) && !/html/.test(response.headers()['content-type']);
}

// The page in one engine, as a phone or as a computer, then at more sizes of the window.
function readPage(browser, address, folder, plan) {
  const shoot = async (page, name, options) => {
    const file = path.join(folder, name + '.jpg');
    await page.screenshot({ path: file, type: 'jpeg', quality: 72, animations: 'disabled', ...options });
    return file;
  };

  return visit(plan.name, browser, address, plan.window, async (page, x) => {
    const { viewport, isMobile } = plan.window;
    Object.assign(x, { engine: plan.engine, isPhone: isMobile, asked: viewport, sizes: {}, sizeShots: {} });
    x.sidewaysAtLoad = await ask(page, 'sideways');
    // Some notices wait for the first scroll, so there are two tries.
    x.notice = await ask(page, 'closeCookieNotice');
    await settle(page);
    x.notice ||= await ask(page, 'closeCookieNotice');

    await read(page, [...IN_EVERY_ENGINE, ...plan.reads], x);
    if (x.head) x.head.hasIcon ||= await hasIconFile(page);
    if (plan.shot) {
      // What sticks out of a page that does not scroll sideways is cut off, because no visitor sees it either.
      const clip = x.sideways.by ? undefined : { x: 0, y: 0, width: viewport.width, height: x.size.height };
      x.shot = await attempt(x.gaps, `Picture of the ${x.name}`, shoot(page, plan.shot, { fullPage: true, clip }));
    }
    if (plan.contrast) {
      const axe = within(40, 'axe-core', runAxe(page));
      x.contrast = await attempt(x.gaps, `Contrast and labels (${x.name})`, axe);
      const measuring = within(40, 'measuring', wordsOverPictures(page, x.contrast?.unclear || [], 80));
      x.overPictures = await attempt(x.gaps, `Words over a picture or a fade (${x.name})`, measuring);
    }
    for (const size of plan.sizes) {
      const name = size.join('x');
      await resize(page, size);
      x.sizes[name] = await read(page, name === plan.clickedSize ? [...AT_EVERY_SIZE, 'clicks'] : AT_EVERY_SIZE);
      if (!plan.shootSizes) continue;
      x.sizeShots[name] = await attempt(x.gaps, `Picture at ${name}`, shoot(page, `size-${name}`));
    }
  });
}

// The page for somebody who has switched motion off, then at 200% zoom, then with the text alone at double size.
function readCalm(browser, address) {
  const options = { ...COMPUTER, reducedMotion: 'reduce' };
  return visit('page without motion and at 200% zoom', browser, address, options, async (page, x) => {
    await ask(page, 'closeCookieNotice');
    await settle(page);
    await read(page, ['hiddenTexts'], x);

    // At 200% zoom a window of 1440 x 900 has room for half the width and half the height.
    await resize(page, [720, 450], 700);
    x.zoomed = await ask(page, 'sideways');
    await resize(page, [1440, 900]);
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await page.waitForTimeout(500);
    x.bigText = await ask(page, 'sideways');
  });
}

function readWithoutScripts(browser, address) {
  const options = { ...COMPUTER, javaScriptEnabled: false };
  return visit('page without scripts', browser, address, options, async (page, x) => {
    x.wording = await ask(page, 'wording');
  });
}

function readTabWalk(browser, address) {
  return visit('keyboard', browser, address, COMPUTER, async (page, x) => {
    await ask(page, 'closeCookieNotice');
    await settle(page);
    await ask(page, 'closeCookieNotice');
    x.walk = await within(50, 'the walk with Tab', walkWithTab(page, 60));
  });
}

function readMenus(browser, address) {
  return visit('menu', browser, address, PHONE, async (page, x) => {
    await settled(page, 5000);
    await ask(page, 'closeCookieNotice');
    x.menus = await within(40, 'the menu test', tryMenus(page, 6));
  });
}

module.exports = { readPage, readCalm, readWithoutScripts, readTabWalk, readMenus };
