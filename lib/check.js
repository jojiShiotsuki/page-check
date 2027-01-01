// One check from start to end: opens the browsers, makes the visits, joins the pictures and asks for the verdict.
const fs = require('fs');
const { chromium, webkit, firefox } = require('playwright');
const { PHONE, IPHONE, COMPUTER, within, attempt } = require('./visit');
const { readPage, readCalm, readWithoutScripts, readTabWalk, readMenus } = require('./readings');
const { openLinks } = require('./links');
const { makeSheets } = require('./sheets');
const { judge } = require('./judge');

// Hidden and silent. WebKit has no switch for the sound: there the guard in lib/in-page has to do.
const ENGINES = [
  [chromium, { args: ['--mute-audio'] }],
  [webkit, {}],
  [firefox, { firefoxUserPrefs: { 'media.volume_scale': '0.0' } }],
];

// 14 window sizes in Chrome's engine, and the main ones again in Safari's (4) and in Firefox's (3).
// The odd heights are what is left of common laptop screens under the bars of a browser.
const MORE_PHONES = [[320, 568], [375, 667], [768, 1024]];
const MORE_COMPUTERS = [
  [900, 900], [1024, 768], [1100, 800], [1240, 800], [1280, 632], [1366, 657], [1536, 730], [1920, 1080], [2560, 1080],
];

const ON_A_PHONE = ['smallTargets', 'pinnedShare', 'contactGap', 'loneWords', 'fields', 'clicks'];
const ON_A_COMPUTER = [
  'headings', 'wording', 'links', 'insides', 'head', 'loneWords', 'fields', 'clicks', 'hiddenTexts',
];

const PLANS = {
  phone: { name: 'phone', window: PHONE, reads: ON_A_PHONE, contrast: true, shot: 'phone-full', sizes: MORE_PHONES },
  computer: {
    name: 'computer', window: COMPUTER, reads: ON_A_COMPUTER, contrast: true, shot: 'computer-full',
    sizes: MORE_COMPUTERS, shootSizes: true, clickedSize: '1024x768',
  },
  safariPhone: {
    name: 'phone in Safari', engine: 'Safari', window: IPHONE, reads: ['clicks'], shot: 'safari-phone-full',
    sizes: [[768, 1024]],
  },
  safariComputer: { name: 'computer in Safari', engine: 'Safari', window: COMPUTER, reads: [], sizes: [[1024, 768]] },
  firefox: {
    name: 'computer in Firefox', engine: 'Firefox', window: COMPUTER, reads: [], sizes: [[390, 664], [1024, 768]],
  },
};

// The quick check after a small change: Chrome's engine only, three sizes.
const SMALL_PLANS = {
  phone: { ...PLANS.phone, sizes: [] },
  computer: { ...PLANS.computer, contrast: false, sizes: [[1024, 768]], shootSizes: false },
};

// The lanes run side by side. Visits in the same lane follow each other, to spare the computer and the server.
async function makeVisits([chrome, safari, fox], address, folder, whole) {
  const plans = whole ? PLANS : SMALL_PLANS;
  const lanes = [
    async () => ({ phone: await readPage(chrome, address, folder, plans.phone) }),
    async () => ({ computer: await readPage(chrome, address, folder, plans.computer) }),
  ];
  if (whole) {
    lanes.push(
      async () => ({
        safariPhone: await readPage(safari, address, folder, plans.safariPhone),
        safariComputer: await readPage(safari, address, folder, plans.safariComputer),
      }),
      async () => ({ firefox: await readPage(fox, address, folder, plans.firefox) }),
      async () => ({ calm: await readCalm(chrome, address), noScripts: await readWithoutScripts(chrome, address) }),
      async () => ({ keyboard: await readTabWalk(chrome, address), menu: await readMenus(chrome, address) }),
    );
  }
  return Object.assign({}, ...await Promise.all(lanes.map(lane => lane())));
}

// Two addresses are one page when they differ in http or https, in www, in a last slash or in the place on the page.
function plain(address) {
  const { host, pathname, search } = new URL(address);
  return host.replace(/^www\./, '') + pathname.replace(/\/$/, '') + search;
}

// Where the visits ended that did not stay on the page that was asked for, such as a login. Null when all of them did.
function sentElsewhere(address, runs) {
  const readers = Object.values(runs).filter(run => run.sizes);
  const sent = readers.filter(run => plain(run.address) !== plain(address));
  if (!sent.length) return null;
  const who = sent.length < readers.length ? ` (${sent.map(run => run.name).join(', ')})` : '';
  return [...new Set(sent.map(run => run.address))].join(' and ') + who;
}

async function check(address, folder, whole) {
  fs.mkdirSync(folder, { recursive: true });
  const started = Date.now();
  const browsers = [];
  try {
    for (const [engine, options] of whole ? ENGINES : ENGINES.slice(0, 1)) browsers.push(await engine.launch(options));
    const runs = await makeVisits(browsers, address, folder, whole);
    const { phone, computer } = runs;
    // When nothing could be read there is no verdict to give.
    if (!Object.values(runs).some(run => run.size)) throw new Error(phone.failed);

    if (whole && computer.links) computer.linkCheck = await openLinks(browsers[0], computer.links.own, 40);
    const sheets = await attempt(computer.gaps, 'Sheets of pictures', makeSheets(browsers[0], folder, runs)) || [];
    const verdict = judge(runs, whole);
    const seconds = Math.round((Date.now() - started) / 1000);
    const sentTo = sentElsewhere(address, runs);
    return { address, sentTo, whole, seconds, folder, sheets, verdict, runs };
  } finally {
    await Promise.all(browsers.map(browser => within(8, 'closing', browser.close()).catch(() => {})));
  }
}

module.exports = { check };
