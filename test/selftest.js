// Proves the checks: every fault planted in bad.html has to be named, and good.html has to come out clean.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { check } = require('../lib/check');
const { judge } = require('../lib/judge');
const { report } = require('../lib/report');
const { serve, sendFile } = require('./server');

// What the verdict on bad.html has to hold: FAIL or LOOK, the title, and a piece of its details.
const PLANTED = [
  ['fail', 'Script errors on the page', 'planted script error'],
  ['fail', 'Files of this site that do not load', '404 image'],
  ['fail', 'Files of this site that do not load', 'no answer for script'],
  ['fail', 'The page scrolls sideways', 'div.wide'],
  ['fail', 'The page scrolls sideways', '[320x568 by 10px]'],
  ['fail', 'At 200% zoom the page scrolls sideways', 'div.zoomed'],
  ['fail', 'Pictures that do not show', 'missing.jpg'],
  ['fail', 'Pictures that do not show', 'elsewhere.jpg'],
  ['fail', 'Pictures with no alt text at all', 'pic.svg'],
  ['fail', 'Pictures stretched or squashed', 'pic.png'],
  ['fail', 'Drawn at no size on the computer in Firefox', 'img#picky'],
  ['fail', 'Buttons or controls under 44px on a phone', 'Tiny button'],
  ['fail', 'Links or buttons that do not get the click', 'Covered link here'],
  ['fail', 'Links or buttons that do not get the click', '"Covered on a tablet" is covered by div.lid  [1024x768]'],
  ['fail', 'Unfinished words on the page', 'lorem ipsum'],
  ['fail', 'Unfinished words on the page', 'NEED INFO'],
  ['fail', 'Unfinished words on the page', '{{first_name}}'],
  ['fail', 'More than one main heading (2 times h1)', 'title here'],
  ['fail', 'Empty headings', 'h5'],
  ['fail', 'Links that go nowhere', 'Dead link'],
  ['fail', 'Jump links with no target', '#nowhere'],
  ['fail', 'Phone, email or web addresses written wrong', 'tel:call-us'],
  ['fail', 'Links on this site that answer with an error', 'gone.html'],
  ['fail', 'Fields with no label', 'phone'],
  ['fail', 'Fields with text under 16px, so an iPhone zooms in', 'phone'],
  ['fail', 'Words too faint against what is behind them', '1.98:1, needs 4.5'],
  ['fail', 'Links with no words', 'other.html'],
  ['fail', 'Keyboard stops that show no focus ring', 'button.no-ring "No ring"'],
  ['fail', 'Keyboard stops that show no focus ring', 'button.no-ring.pulse'],
  ['fail', 'Tab gets stuck on button#trap'],
  ['fail', 'Menu button button#toggle "Menu" does not open'],
  ['fail', 'Menu button#more "More" does not close'],
  ['fail', 'With button#more "More" open the page scrolls sideways'],
  ['fail', 'Texts that stay hidden when motion is switched off', 'p.rise'],
  ['fail', 'No page title'],
  ['fail', 'The page does not name its language'],
  ['look', 'Words cut off by their own box', 'div.cut'],
  ['look', 'With the text alone doubled the page scrolls sideways', 'p.long'],
  ['look', 'Alt text that is a file name', 'IMG_2041.jpg'],
  ['look', 'Pictures smaller than the space they fill, so they look soft', 'pic.png (400 wide, shown at 600)'],
  ['look', 'Heavy pictures: over 200 KB, or 300 for the heaviest', 'heavy.png (401 KB)'],
  ['look', 'Stand-alone text links under 44px on a phone', 'Low text link'],
  ['look', 'Phone screens in a row with no way to get in touch'],
  ['look', 'Heading levels that skip a step', 'h1 to h4'],
  ['look', 'Headings with one word alone on the last line', 'ends on "weather"'],
  ['look', 'Fields that open the wrong phone keyboard', 'phone'],
  ['look', 'Fields whose label only a screen reader gets', 'input#search'],
  ['look', 'Words over a picture or a fade that may be hard to read', 'Pale words over a picture'],
  ['look', 'Words over a picture or a fade that may be hard to read', 'White words that are see-through'],
  ['look', 'Keyboard stops you cannot see', 'button.buy'],
  ['look', 'Texts that only show under a mouse, or never', 'button.buy "Only under a mouse"'],
  ['look', 'No search description'],
  ['look', 'Hidden from Google (noindex)', 'robots tag: noindex'],
  ['look', 'Hidden from Google (noindex)', 'X-Robots-Tag header: noindex'],
  ['look', 'No sharing picture'],
  ['look', 'No browser tab icon'],
];

// Rules that no page here breaks. Each one gets the readings of good.html with one thing changed.
const CHANGED = [
  ['fail', 'No main heading (h1)', x => { x.computer.headings.h1 = []; }],
  ['fail', 'No viewport line, so phones show the computer page', x => { x.computer.head.viewport = null; }],
  ['fail', 'The viewport line has a fixed width, so phones draw the page 1200px', x => { x.phone.size.width = 1200; }],
  ['look', 'Scrolls sideways until the page has been scrolled once', x => {
    x.phone.sidewaysAtLoad = { by: 90, widest: 'p.slides-in' };
  }],
  ['look', 'Words that run past the edge of the window', x => { x.phone.pastTheEdge.push('b.end'); }],
  ['look', 'All pictures together are heavy on a computer (1170 KB', x => {
    for (let i = 0; i < 6; i++) x.computer.weights[`/photo-${i}.jpg`] = 200000;
  }],
  ['look', 'Compare the pictures: the computer in Firefox draws the page', x => { x.firefox.size.height *= 2; }],
  ['look', 'Bars that stay put take much of a phone screen (40%)', x => { x.phone.pinnedShare = 40; }],
  ['look', 'No way to get in touch was found', x => { x.phone.contactGap = { ways: 0, screens: 1, from: 0 }; }],
  ['look', 'Links that still use http', x => { x.computer.links.http.push('http://example.com/'); }],
  ['look', 'Lists built wrong (1, phone)', x => { x.phone.contrast.faults.push({ id: 'list', where: ['ul'] }); }],
  ['look', 'Menu button button#toggle "Menu" opens another page', x => { x.menu.menus.tried[0].leadsAway = true; }],
  ['look', 'Escape does not close button#toggle', x => { x.menu.menus.tried[0].closesOnEscape = false; }],
  ['look', 'After Escape the focus does not return', x => { x.menu.menus.tried[0].givesFocusBack = false; }],
  ['look', 'Many words are missing without scripts (5 of', x => { x.noScripts.wording.count = 5; }],
  ['look', 'Its canonical address is another page', x => { x.computer.head.canonical = 'https://example.com/other'; }],
  ['look', 'More than one main area (2)', x => { x.computer.head.mains = 2; }],
  ['untested', 'The computer in Firefox could not be tested: no answer', x => { x.firefox.failed = 'no answer'; }],
  ['untested', 'Files that came in one visit and not in another: /a.js', x => { x.phone.unanswered = ['/a.js']; }],
  ['untested', 'Picture of the phone: too late', x => { x.phone.gaps.push('Picture of the phone: too late'); }],
  ['untested', 'Pictures: there was no <img> to look at', x => {
    [x.phone, x.computer, x.safariPhone, x.safariComputer, x.firefox].forEach(run => { run.pictures.count = 0; });
  }],
  ['untested', 'AVIF pictures on an iPhone', x => { x.safariPhone.pictures.broken.push('deck.avif'); }],
  ['untested', 'Clicks: nothing to click was found (phone)', x => { x.phone.clicks.tested = 0; }],
  ['untested', 'Clicks on what never lay free in the window: a.low', x => { x.phone.clicks.unreached.push('a.low'); }],
  ['untested', 'Links that may change something were not', x => { x.computer.links.risky.push('/logout'); }],
  ['untested', 'More links on this site were not opened (7)', x => { x.computer.linkCheck.skipped = 7; }],
  ['untested', 'Links that gave no clear answer: 403 /x', x => { x.computer.linkCheck.unclear.push('403 /x'); }],
  ['untested', 'Forms: no fields on this page', x => { x.phone.fields = x.computer.fields = []; }],
  ['untested', 'Keyboard: Tab reached nothing', x => { x.keyboard.walk = { count: 0, inside: 0 }; }],
  ['untested', 'Keyboard: only the first', x => { x.keyboard.walk.end = 'limit'; }],
  ['untested', 'Menus and pop-ups: none', x => { x.menu.menus.tried = []; }],
  ['untested', 'Menu buttons in the header that were not tried (2)', x => { x.menu.menus.skipped = 2; }],
  ['untested', 'Menu button#toggle "Menu": it went away', x => { x.menu.menus.tried[0].failed = 'it went away'; }],
];

// What the report on good.html has to admit.
const ADMITTED = [
  'The cookie notice (of an unknown kind) was closed first',
  'Clicks on what never came on show: in a closed menu, the next slide or below 60,000px (phone: 7, ',
  'The inside of embeds and web components: iframe "Opening hours", opening-hours',
  'Links to other sites were not opened (1)',
  'Forms: nothing was sent',
  'Contrast that could not be measured: footer > p',
  'Keyboard stops that were not judged, such as those inside an embed (2)',
  'At other widths: clicks (tested at 390, 1024, 1440 px), contrast (390, 1440 px), targets for a thumb (390 px)',
  'Always by hand',
  'A real iPhone',
];

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'page-check-test-'));
let server, bad, good, stalled;

before(async () => {
  server = await serve(0);
  // This one mostly waits, so it runs beside the others.
  server.answers['/never.png'] = () => {};
  server.answers['/stalled.html'] = (request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end('<!doctype html><h1>Words</h1><img src="/never.png" alt="">');
  };
  stalled = commandLine('stalled', '--small', server.address + '/stalled.html');
  bad = await check(server.address + '/bad.html', path.join(folder, 'bad'), true);
  good = await check(server.address + '/good.html', path.join(folder, 'good'), true);
});

after(() => {
  server.close();
  fs.rmSync(folder, { recursive: true, force: true });
});

// Runs page-check.js the way a deploy script does.
function commandLine(out, ...words) {
  const file = path.join(__dirname, '..', 'page-check.js');
  return new Promise(done => {
    execFile(process.execPath, [file, '--out', path.join(folder, out), ...words], (error, text) => {
      done({ exitCode: error ? error.code : 0, text });
    });
  });
}

for (const [kind, title, detail] of PLANTED) {
  test(`bad page, ${kind.toUpperCase()}: ${title}${detail ? ` (${detail})` : ''}`, () => {
    const found = bad.verdict[kind].filter(([name]) => name.startsWith(title));
    assert.ok(found.length, `not reported. Reported were: ${bad.verdict[kind].map(([name]) => name).join(' | ')}`);
    const details = found.flatMap(([, lines]) => lines);
    assert.ok(!detail || details.some(line => line.includes(detail)), `reported without it: ${details.join(' | ')}`);
  });
}

test('bad page: nothing is reported that was not planted', () => {
  for (const kind of ['fail', 'look']) {
    for (const [title, details] of bad.verdict[kind]) {
      const planted = PLANTED.filter(([k, name]) => k === kind && title.startsWith(name));
      assert.ok(planted.length, `${kind}: ${title}`);
      for (const line of details) {
        assert.ok(planted.some(([, , detail]) => line.includes(detail)), `${kind}: ${title}: ${line}`);
      }
    }
  }
});

test('good page: no FAIL and no LOOK', () => {
  assert.deepEqual({ fail: good.verdict.fail, look: good.verdict.look }, { fail: [], look: [] });
});

test('good page: the report says what was not tested', () => {
  const { untested } = good.verdict;
  for (const text of ADMITTED) assert.ok(untested.some(line => line.startsWith(text)), `missing: ${text}`);
  assert.equal(untested.length, ADMITTED.length, untested.join('\n'));
});

for (const [kind, text, change] of CHANGED) {
  test(`changed readings, ${kind.toUpperCase()}: ${text}`, () => {
    const runs = JSON.parse(JSON.stringify(good.runs));
    change(runs);
    const verdict = judge(runs, true);
    const found = verdict[kind].map(x => (kind === 'untested' ? x : x[0]));
    assert.ok(found.some(line => line.startsWith(text)), `reported were: ${found.join(' | ')}`);
    if (kind !== 'untested') assert.equal(verdict.fail.length + verdict.look.length, 1);
  });
}

test('every visit in all three engines comes to its end', () => {
  for (const { name, failed, gaps } of [...Object.values(bad.runs), ...Object.values(good.runs)]) {
    assert.deepEqual({ name, failed, gaps }, { name, failed: undefined, gaps: [] });
  }
});

test('every size that was asked for was opened', () => {
  const widths = run => [run.size, ...Object.values(run.sizes).map(x => x.size)].map(size => size.width);
  for (const run of Object.values(good.runs).filter(x => x.sizes)) {
    assert.deepEqual(widths(run), [run.asked.width, ...Object.keys(run.sizes).map(size => parseInt(size))]);
  }
  assert.match(report(good), /Window sizes: 14 in Chrome's engine, 4 in Safari's engine, 3 in Firefox's engine\./);
});

test('the pictures are made', () => {
  const names = bad.sheets.map(file => path.basename(file));
  assert.deepEqual(names, ['phone.jpg', 'computer.jpg', 'safari-phone.jpg', 'sizes.jpg']);
  for (const file of bad.sheets) assert.ok(fs.statSync(file).size > 5000, `${file} is empty`);
});

test('a picture shows no more of the page than a visitor sees', () => {
  // The circle on good.html ends 60px beside the window. In a JPEG the width stands 7 bytes after the mark FF C0.
  const picture = fs.readFileSync(good.runs.computer.shot);
  assert.equal(picture.readUInt16BE(picture.indexOf(Buffer.from([0xff, 0xc0])) + 7), 1440);
});

test('exit code: 1 with a FAIL, 0 without one, 2 when the page or a part of it could not be tested', async () => {
  const exitCode = async page => (await commandLine('codes', '--small', page)).exitCode;
  assert.equal(await exitCode(server.address + '/bad.html'), 1);
  assert.equal(await exitCode(server.address + '/good.html'), 0);
  // Hangs up on computers, the way a connection breaks.
  server.answers['/phones-only.html'] = (request, response) => {
    if (/Mobile/.test(request.headers['user-agent'])) sendFile('good.html', response);
    else request.socket.destroy();
  };
  assert.equal(await exitCode(server.address + '/phones-only.html'), 2);
  assert.equal(await exitCode('http://127.0.0.1:1'), 2);
  // An error page is a fault, however well it is made.
  server.answers['/error.html'] = (request, response) => sendFile('good.html', response, 404);
  assert.equal(await exitCode(server.address + '/error.html'), 1);
});

test('one file that never comes does not cost the check', async () => {
  const { exitCode, text } = await stalled;
  assert.match(text, /Files that had not come after 15 seconds.*\n.*never\.png/);
  assert.match(text, /No page title/);
  assert.equal(exitCode, 1);
});

test('a page that sends the visitor on is not taken for a pass, also when a script does it later', async () => {
  const sendOn = '<!doctype html><script>setTimeout(() => { location.href = "/good.html"; }, 1200)</script>';
  server.answers['/moved.html'] = (request, response) => response.writeHead(302, { location: '/good.html' }).end();
  server.answers['/later.html'] = (request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' }).end(sendOn);
  };
  // This one leaves as soon as the tool scrolls, so always in the middle of a reading.
  const sendOnScroll = `<!doctype html><body style="height: 5000px">
    <script>addEventListener('scroll', () => { location.href = '/good.html'; }, { once: true })</script>`;
  server.answers['/while-reading.html'] = (request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' }).end(sendOnScroll);
  };
  for (const page of ['/moved.html', '/later.html', '/while-reading.html']) {
    const { exitCode, text } = await commandLine('moved', '--small', server.address + page);
    assert.match(text, /SENT ON to http\S+\/good\.html\. This report is about that page/);
    assert.equal(exitCode, 2);
  }
});

test('--before: an unchanged page has nothing new, even when the second run is the small one', async () => {
  await commandLine('before', '--before', server.address + '/bad.html');
  const { exitCode, text } = await commandLine('before', '--small', server.address + '/bad.html');
  assert.match(text, /Nothing new and nothing worse since the run before the change/);
  assert.equal(exitCode, 0);
});

// Last, because every test before it could have sent one. The menu button of bad.html sits in a form.
test('no form was sent', () => {
  assert.deepEqual(server.forms, []);
});
