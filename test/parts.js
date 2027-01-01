// Single readings on a few lines of HTML: correct pages that a hasty check would report, and faults it would miss.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { PHONE, COMPUTER, ask, visit } = require('../lib/visit');
const { walkWithTab, tryMenus } = require('../lib/keyboard');
const { readPage } = require('../lib/readings');
const { serve, sendFile } = require('./server');

let server, browser;

before(async () => {
  server = await serve(0);
  browser = await chromium.launch();
});

after(async () => {
  await browser.close();
  server.close();
});

function serveBody(body) {
  server.answers['/part.html'] = (request, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">${body}`);
  };
  return server.address + '/part.html';
}

// Opens a page with this body and returns what the work with it gives.
async function onPage(body, window, work) {
  const run = await visit('part', browser, serveBody(body), window, async (page, x) => {
    x.result = await work(page);
  });
  assert.equal(run.failed, undefined);
  return run.result;
}

// What one function of lib/in-page says about a page with this body.
const reading = (name, body, window = COMPUTER) => onPage(body, window, page => ask(page, name));

async function swipe(page, from, to) {
  const session = await page.context().newCDPSession(page);
  const touch = (type, ...touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
  await touch('touchStart', { x: from, y: 300 });
  for (let i = 1; i <= 10; i++) await touch('touchMove', { x: from + (to - from) * i / 10, y: 300 });
  await touch('touchEnd');
}

// Tries to move the page to both sides, with the wheel or with a finger, and says whether it moved.
async function movesByHand(page, isPhone) {
  const place = () => page.evaluate(() => visualViewport.pageLeft);
  const start = await place();
  await page.mouse.move(200, 300);
  for (const distance of [150, -150]) {
    await (isPhone ? swipe(page, 200 + distance, 200 - distance) : page.mouse.wheel(distance, 0));
    await page.waitForTimeout(300);
    if (await place() !== start) return true;
  }
  return false;
}

const WIDE = '<div class="wide" style="width: 1800px; height: 30px"></div>';

for (const [what, body] of [
  ['that is too wide', WIDE],
  ['from right to left that is too wide', `<body dir="rtl">${WIDE}`],
  ['that hides it on <html>', `<style>html { overflow-x: hidden }</style>${WIDE}`],
  ['that hides it on <body>', `<style>body { overflow-x: hidden }</style>${WIDE}`],
  ['that hides it on both', `<style>html, body { overflow-x: hidden }</style>${WIDE}`],
  ['that fits', '<p>Words</p>'],
]) {
  test(`sideways agrees with a wheel and with a finger on a page ${what}`, async () => {
    for (const window of [COMPUTER, PHONE]) {
      const [{ by }, moves] = await onPage(body, window, async page => [
        await ask(page, 'sideways'), await movesByHand(page, window === PHONE),
      ]);
      assert.equal(by > 0, moves, `${window === PHONE ? 'finger' : 'wheel'}: ${by}px were read`);
    }
  });
}

test('sideways names what sticks out, also when it is a long word or a hidden tooltip', async () => {
  const word = '<p class="address">https://example.com/an/address/without/any/space/that/does/not/fit/on/a/phone</p>';
  const tooltip = `<style>.tip { display: inline-block; position: relative }
    .tip::after { content: "Name"; position: absolute; width: 500px; opacity: 0 }</style>
    <main><p><a class="tip">Logo</a></p></main>`;
  const wideWithin = WIDE.replace('></div>', '><p class="inner">In it</p></div>');
  assert.match((await reading('sideways', word, PHONE)).widest, /^p\.address "https/);
  assert.equal((await reading('sideways', tooltip, PHONE)).widest, 'a.tip "Logo"');
  assert.equal((await reading('sideways', `<body dir="rtl"><main>${WIDE}</main>`)).widest, 'div.wide');
  assert.equal((await reading('sideways', wideWithin)).widest, 'div.wide "In it"');
});

test('clicks leaves out what is closed, scrolled away or beside the window, and counts it', async () => {
  const shut = 'overflow: hidden; max-height: 0';
  const slide = '<a href="/" style="flex: 0 0 200px; height: 48px">Slide</a>';
  const body = `<p><a href="/">Free</a></p>
    <details><summary>Question</summary><a href="/">In closed details</a></details>
    <div style="${shut}"><a href="/">In a panel without height</a></div>
    <div style="display: grid; grid-template-rows: 0fr"><div style="${shut}"><a href="/">In a closed row</a></div></div>
    <div style="display: flex; width: 340px; overflow-x: auto">${slide.repeat(4)}</div>
    <a href="/" style="position: absolute; left: 3000px">Beside the window</a><p>Words below</p>`;
  // On show are the free link, the question, one slide and the larger part of the next one.
  assert.deepEqual(await reading('clicks', body), { tested: 4, covered: [], unreached: [], notOnShow: 6 });
});

test('clicks waits for a footer that lies under the page until the page ends', async () => {
  const body = `<style>body { margin: 0 }
    main { position: relative; z-index: 1; height: 2000px; margin-bottom: 200px; background: #fff }
    footer { position: fixed; bottom: 0; height: 200px; width: 100% }</style>
    <main>Page</main><footer><a href="/">Contact</a></footer>`;
  assert.deepEqual(await reading('clicks', body), { tested: 1, covered: [], unreached: [], notOnShow: 0 });
  // Here it never comes out.
  const buried = await reading('clicks', body.replace('margin-bottom: 200px', ''));
  assert.deepEqual(buried.covered, ['a "Contact" is covered by main']);
});

test('clicks waits until a chat button no longer lies over a link', async () => {
  const body = top => `<body style="height: 3000px"><a href="/" style="position: absolute; top: ${top}px">Link</a>
    <button style="position: fixed; left: 0; bottom: 0; width: 200px; height: 200px">Chat</button>`;
  assert.deepEqual((await reading('clicks', body(800))).covered, []);
  // At the end of the page there is nothing left to scroll.
  assert.deepEqual((await reading('clicks', body(2950))).covered, ['a "Link" is covered by button']);
});

test('clicks tries a button that touches the top of the window', async () => {
  const body = '<body style="margin: 0"><header><button style="display: block">Menu</button></header>';
  assert.equal((await reading('clicks', body)).tested, 1);
});

test('clicks lets two links overlap a little at the edge', async () => {
  const link = left => `<a href="/" style="position: absolute; left: ${left}px; width: 200px; height: 48px">Link</a>`;
  assert.deepEqual((await reading('clicks', link(0) + link(190))).covered, []);
  assert.deepEqual((await reading('clicks', link(0) + link(150))).covered, ['a "Link" is covered by a']);
});

test('clipped leaves out a logo that stands in place of its words', async () => {
  const logo = indent => `<style>a { display: block; width: 90px; height: 24px; overflow: hidden }</style>
    <a style="text-indent: ${indent}">A name that is long</a>`;
  assert.deepEqual(await reading('clipped', logo('-9999px')), []);
  assert.deepEqual(await reading('clipped', logo('0')), ['a "A name that is long"']);
});

test('clicks looks twice before it calls a link covered', async () => {
  const lid = '<div id="lid" style="position: absolute; inset: 0"></div>';
  const body = `<p><a href="/">Link in a slide</a></p>${lid}`;
  assert.equal((await reading('clicks', body)).covered.length, 1);
  const passing = `${body}<script>setTimeout(() => document.getElementById('lid').remove(), 500)</script>`;
  assert.deepEqual((await reading('clicks', passing)).covered, []);
});

test('linksOnScreen does not count links in a menu that is closed by its height', async () => {
  const menu = height => `<nav style="overflow: hidden; max-height: ${height}">
    <a href="/">One</a> <a href="/">Two</a></nav>`;
  assert.equal((await reading('linksOnScreen', menu('0'))).length, 0);
  assert.equal((await reading('linksOnScreen', menu('none'))).length, 2);
});

test('wording reads the words as they were typed, not as CSS draws them', async () => {
  const body = '<p>If you need information, call us.</p><p style="text-transform: uppercase">Ver todo</p>';
  assert.deepEqual((await reading('wording', body)).unfinished, []);
  assert.deepEqual((await reading('wording', '<p>Price: TODO</p>')).unfinished, ['TODO or TBD: "...Price: TODO..."']);
});

test('links knows the ways to write a phone number and an email', async () => {
  const fine = ['tel:311', 'tel:(202)%20555-0123', 'tel:+12025550123;ext=45', 'tel:202.555.0123,45',
    'mailto:hello@example.com?subject=Hi', 'mailto:?subject=A%20page%20for%20you&body=Look'];
  const wrong = ['tel:call-us', 'tel:', 'mailto:hello', 'mailto:?cc=hello'];
  const body = [...fine, ...wrong].map(address => `<p><a href="${address}">Link</a></p>`).join('');
  assert.deepEqual((await reading('links', body)).wrong, wrong.map(address => `a "Link" ${address}`));
});

test('links lets # stand for the top of the page when the link says so', async () => {
  const body = '<p><a href="#">Back to top</a> <a href="#" class="scroll-top">^</a> <a href="#">Desktop</a></p>';
  assert.deepEqual((await reading('links', body)).dead, ['a "Desktop" goes to "#"']);
});

test('links follows a <base> tag, and keeps apart what is not opened', async () => {
  const body = `<base href="/sub/"><p><a href="page.html">Own</a> <a href="/delete?id=1">Delete</a>
    <a href="https://example.com/">Elsewhere</a></p>`;
  const { own, risky, elsewhere } = await reading('links', body);
  assert.deepEqual([own, risky, elsewhere], [
    [server.address + '/sub/page.html'], [server.address + '/delete?id=1'], ['https://example.com/'],
  ]);
});

test('fields finds a label that only a screen reader gets, and the keyboard a field asks for', async () => {
  const body = `<label for="phone" style="position: absolute; width: 1px; height: 1px; overflow: hidden">Phone</label>
    <input id="phone" inputmode="tel">`;
  const [field] = await reading('fields', body);
  assert.deepEqual([field.hasLabel, field.hasHiddenLabel, field.keyboard], [false, true, 'tel']);
  const [unnamed] = await reading('fields', body.replace('position: absolute', 'display: none'));
  assert.equal(unnamed.hasHiddenLabel, false);
});

test('smallTargets tells a button from a plain text link', async () => {
  const body = `<p><a href="/">About us</a></p>
    <p><a href="/" style="background: #17324d; padding: 2px 6px">Buy</a></p>`;
  const { buttons, links } = await reading('smallTargets', body, PHONE);
  assert.match(links.join(), /^a "About us"/);
  assert.match(buttons.join(), /^a "Buy"/);
});

test('pinnedShare counts bars that lie on the page, not a footer under it', async () => {
  const bar = place => `<div style="position: fixed; left: 0; right: 0; ${place}; height: 133px">Bar</div>`;
  const page = '<main style="position: relative; height: 3000px; background: #fff">Page</main>';
  assert.equal(await reading('pinnedShare', page + bar('top: 0') + bar('bottom: 0'), PHONE), 41);
  assert.equal(await reading('pinnedShare', bar('bottom: 0') + page, PHONE), 0);
});

test('contactGap does not take facebook.com for a place to book', async () => {
  const link = address => `<p><a href="${address}">Our page</a></p>`;
  assert.equal((await reading('contactGap', link('https://www.facebook.com/page'), PHONE)).ways, 0);
  assert.equal((await reading('contactGap', link('/request-a-quote'), PHONE)).ways, 1);
});

test('a page without an icon tag has the icon that browsers ask for by themselves', async () => {
  const hasIcon = async () => {
    const plan = { name: 'part', window: COMPUTER, reads: ['head'], sizes: [] };
    return (await readPage(browser, serveBody('<p>Words</p>'), '', plan)).head.hasIcon;
  };
  assert.equal(await hasIcon(), false);
  server.answers['/favicon.ico'] = (request, response) => sendFile('pic.png', response);
  assert.equal(await hasIcon(), true);
});

test('a field that suggests words is no menu button', async () => {
  const body = `<header><input role="combobox" aria-expanded="false">
    <button aria-expanded="false">Menu</button></header>`;
  assert.deepEqual((await reading('menuButtons', body)).map(button => button.name), ['button "Menu"']);
});

test('a menu that fades out slowly does close', async () => {
  const body = `<style>nav { visibility: hidden; transition: visibility 1.2s } nav.open { visibility: visible }</style>
    <header><button onclick="menu.classList.toggle('open')">Menu</button></header>
    <nav id="menu"><a href="/">One</a> <a href="/">Two</a></nav>`;
  const { tried: [menu] } = await onPage(body, PHONE, page => tryMenus(page, 1));
  assert.deepEqual([menu.opens, menu.closesOnEscape, menu.closes], [true, false, true]);
});

test('a menu opens also when it pushes the links of the page off the screen', async () => {
  const body = `<header><button onclick="menu.hidden = false">Menu</button></header>
    <nav id="menu" hidden style="height: 900px"><a href="/">One</a> <a href="/">Two</a></nav>
    <main>${'<a href="/">Link</a> '.repeat(5)}</main>`;
  const { tried: [menu] } = await onPage(body, PHONE, page => tryMenus(page, 1));
  assert.equal(menu.opens, true);
});

test('the walk with Tab copes with a page that glides, and with a focus that only shows as opacity', async () => {
  const body = `<style>html { scroll-behavior: smooth }
    .arrow { outline: 0; opacity: .5 } .arrow:focus { opacity: .9 }</style>
    <button class="arrow">Next</button><div style="height: 9000px"></div><a href="/">Back to top</a>`;
  const { count, noRing, unseen } = await onPage(body, COMPUTER, page => walkWithTab(page, 5));
  assert.deepEqual({ count, noRing, unseen }, { count: 2, noRing: [], unseen: [] });
});

test('a menu that covers its own button is closed with its cross', async () => {
  const body = `<header><button onclick="menu.hidden = false">Menu</button></header>
    <nav id="menu" hidden style="position: fixed; inset: 0; background: #fff"><a href="/">One</a> <a href="/">Two</a>
    <button aria-label="Close menu" onclick="menu.hidden = true">x</button></nav>`;
  const { tried: [menu] } = await onPage(body, PHONE, page => tryMenus(page, 1));
  assert.deepEqual([menu.opens, menu.closesOnEscape, menu.closes], [true, false, true]);
});

test('pastTheEdge finds words that the window itself cuts off', async () => {
  const body = gap => `<style>body { overflow-x: hidden }</style>
    <p style="width: 2000px">One line.<b class="end" style="margin-left: ${gap}px">The end of it</b></p>`;
  assert.deepEqual(await reading('pastTheEdge', body(10)), []);
  assert.deepEqual(await reading('pastTheEdge', body(1340)), ['b.end "The end of it"']);
});

test('pastTheEdge leaves out words for screen readers, also when the hiding box is around them', async () => {
  const body = words => `<style>body { overflow-x: hidden } i { position: absolute; clip-path: inset(50%) }</style>
    <a style="position: absolute; right: 0">Mail<i>${words}</i></a>`;
  assert.deepEqual(await reading('pastTheEdge', body('Write to us by email')), []);
  assert.deepEqual(await reading('pastTheEdge', body('<span>Write to us by email</span>')), []);
});
