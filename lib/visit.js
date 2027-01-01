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
  'guard', 'tools', 'layout', 'pictures', 'text', 'controls', 'clicks', 'keyboard', 'links', 'inside', 'head',
  'consent',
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

const isFile = request => /image|stylesheet|script|font|media/.test(request.resourceType());
const fileName = request => `${request.resourceType()} ${request.url().split('?')[0].slice(-80)}`;

// Notes what goes wrong while the page loads, and what the pictures weigh. Returns what is still to be waited for.
function listen(page, address, readings) {
  const site = new URL(address).host.replace(/^www\./, '');
  const waiting = { requests: new Set(), weights: [] };
  const isOwnFile = request => {
    const { host } = new URL(request.url());
    return isFile(request) && (host === site || host.endsWith('.' + site));
  };
  const weigh = async request => {
    const response = await request.response();
    const { responseBodySize } = await request.sizes();
    if (response.ok()) readings.weights[request.url()] = responseBodySize;
  };

  page.on('pageerror', error => {
    const text = firstLine(error);
    if (!HARMLESS.test(text) && !readings.errors.includes(text)) readings.errors.push(text);
  });
  page.on('request', request => waiting.requests.add(request));
  page.on('response', response => {
    const request = response.request();
    if (response.status() >= 400 && isOwnFile(request)) readings.lost.push(`${response.status()} ${fileName(request)}`);
  });
  page.on('requestfinished', request => {
    waiting.requests.delete(request);
    if (request.resourceType() === 'image') waiting.weights.push(weigh(request));
  });
  page.on('requestfailed', request => {
    waiting.requests.delete(request);
    // A page that closes or moves on gives up what it no longer needs.
    const isGivenUp = /abort|cancel/i.test(request.failure().errorText);
    if (!isGivenUp && isOwnFile(request)) readings.unanswered.push(fileName(request));
  });
  return waiting;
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

// A connection can break, so there are two more tries, each a little later. A page that is too slow gets none.
async function goTo(page, address, pauses = [1000, 3000]) {
  try {
    return await page.goto(address, { waitUntil: 'domcontentloaded', timeout: 45000 });
  } catch (error) {
    if (error.name === 'TimeoutError' || !pauses.length) throw error;
    await page.waitForTimeout(pauses[0]);
    return goTo(page, address, pauses.slice(1));
  }
}

// One file that never comes must not cost the whole check, so the files get 15 seconds more than the page itself.
async function open(page, address, readings, { requests }) {
  const names = () => [...requests].filter(x => isFile(x) || x.resourceType() === 'document').map(fileName);
  const response = await goTo(page, address).catch(error => {
    const last = names()[0] || 'its own script';
    throw error.name === 'TimeoutError' ? new Error(`not open after 45 seconds, still waiting for ${last}`) : error;
  });
  await page.waitForLoadState('load', { timeout: 15000 }).catch(() => { readings.neverCame = names(); });
  return response;
}

// What Playwright says when a page leaves in the middle of a reading.
const LEFT = /Execution context was destroyed/;

// A visit that fails keeps what it has read so far and says why it stopped. The other visits go on.
// When a script sends the visitor on in the middle of a reading, the visit starts once more, on the page it leads to.
async function visit(name, browser, address, options, work, mayFollow = true) {
  const readings = { name, errors: [], lost: [], unanswered: [], weights: {}, gaps: [] };
  let context;
  let leadsTo;
  try {
    // A scale of 1 keeps the screenshots small. Certificate errors are ignored, because staging sites often have them.
    context = await browser.newContext({ ...options, deviceScaleFactor: 1, ignoreHTTPSErrors: true });
    await context.addInitScript(IN_PAGE);
    const page = await context.newPage();
    const waiting = listen(page, address, readings);
    const response = await open(page, address, readings, waiting);
    readings.status = response ? response.status() : 0;
    readings.robotsHeader = response?.headers()['x-robots-tag'] || '';
    // Noted at the end, because a script can send a visitor on a second after the page has opened.
    await work(page, readings).catch(async error => {
      if (mayFollow && LEFT.test(error.message)) {
        // The new address is known a moment later. A page that only loads itself again keeps the old one.
        await page.waitForURL(url => url.href !== address, { timeout: 5000 }).catch(() => {});
        leadsTo = page.url();
      }
      throw error;
    }).finally(() => { readings.address = page.url(); });
    await Promise.allSettled(waiting.weights);
  } catch (error) {
    readings.failed = firstLine(error);
  } finally {
    if (context) await within(8, 'closing', context.close()).catch(() => {});
  }
  return leadsTo ? visit(name, browser, leadsTo, options, work, false) : readings;
}

module.exports = { PHONE, IPHONE, COMPUTER, ask, firstLine, within, settled, settle, resize, attempt, visit };
