// One visit: opens the page in a fresh, silent window, notes what goes wrong while it loads, and closes it again.
const fs = require('fs');
const path = require('path');
const { devices } = require('playwright');

// 390 x 664 is what an iPhone 13 shows of a page while the bars of Safari are on the screen.
const PHONE = { ...devices['Pixel 7'], viewport: { width: 390, height: 664 } };
const IPHONE = { ...devices['iPhone 13'], viewport: { width: 390, height: 664 } };
const COMPUTER = { viewport: { width: 1440, height: 900 } };

// The files in lib/in-page run inside the page, before its own scripts. They go in as one, the guard first.
const PARTS = [
  'guard', 'tools', 'layout', 'pictures', 'text', 'controls', 'clicks', 'keyboard', 'links', 'head', 'consent',
];
const IN_PAGE = PARTS.map(part => fs.readFileSync(path.join(__dirname, 'in-page', part + '.js'), 'utf8')).join('\n');

// Calls one of the functions of lib/in-page in the open page.
const ask = (page, name) => page.evaluate(n => window.__pageCheck[n](), name);

const firstLine = error => error.message.split('\n')[0].slice(0, 160);

// Gives up on a step that takes too long, so that it cannot hold up the rest.
function within(seconds, what, step) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} took over ${seconds}s`)), seconds * 1000);
  });
  return Promise.race([step, limit]).finally(() => clearTimeout(timer));
}

const settled = (page, ms) => page.waitForLoadState('networkidle', { timeout: ms }).catch(() => {});

async function settle(page) {
  await settled(page, 6000);
  await ask(page, 'walk');
  await settled(page, 3000);
  await page.waitForTimeout(500);
}

async function resize(page, [width, height], wait = 380) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(wait);
}

// Left out: an embed that may not look at the page around it, a layout that is one frame late, and errors in scripts
// from elsewhere, which the browser does not explain.
const HARMLESS = /from accessing a (?:cross-origin )?frame|ResizeObserver loop|^Script error\.?$/i;

function listen(page, address, readings) {
  const site = new URL(address).host.replace(/^www\./, '');
  page.on('pageerror', error => {
    const text = firstLine(error);
    if (!HARMLESS.test(text) && !readings.errors.includes(text)) readings.errors.push(text);
  });
  page.on('response', response => {
    const kind = response.request().resourceType();
    const file = response.url().split('?')[0];
    const host = new URL(response.url()).host;
    const isOwnFile = /image|stylesheet|script|font|media/.test(kind) && (host === site || host.endsWith('.' + site));
    if (isOwnFile && response.status() >= 400) readings.lost.push(`${response.status()} ${kind} ${file.slice(-80)}`);
    const bytes = Number(response.headers()['content-length']);
    if (kind === 'image' && bytes) readings.weights[file] = bytes;
  });
}

// A step that may fail without ending the visit. What went wrong is reported as not tested.
async function attempt(gaps, what, step) {
  try {
    return await step;
  } catch (error) {
    gaps.push(`${what}: ${firstLine(error)}`);
    return null;
  }
}

// A connection can break once, so there is a second try a moment later. A page that is too slow gets none.
async function open(page, address) {
  const go = () => page.goto(address, { waitUntil: 'load', timeout: 45000 });
  try {
    return await go();
  } catch (error) {
    if (error.name === 'TimeoutError') throw error;
    await page.waitForTimeout(1000);
    return go();
  }
}

// A visit that fails keeps what it has read so far and says why it stopped. The other visits go on.
async function visit(name, browser, address, options, work) {
  const readings = { name, errors: [], lost: [], weights: {}, gaps: [] };
  let context;
  try {
    // A scale of 1 keeps the screenshots small. Certificate errors are ignored, because staging sites often have them.
    context = await browser.newContext({ ...options, deviceScaleFactor: 1, ignoreHTTPSErrors: true });
    await context.addInitScript(IN_PAGE);
    const page = await context.newPage();
    listen(page, address, readings);
    const response = await open(page, address);
    readings.status = response ? response.status() : 0;
    // Noted at the end, because a script can send a visitor on a second after the page has opened.
    await work(page, readings).finally(() => { readings.address = page.url(); });
  } catch (error) {
    readings.failed = firstLine(error);
  } finally {
    if (context) await within(8, 'closing', context.close()).catch(() => {});
  }
  return readings;
}

module.exports = { PHONE, IPHONE, COMPUTER, ask, firstLine, within, settled, settle, resize, attempt, visit };
