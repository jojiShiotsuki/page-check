// Readings in, verdict out. There is no browser in here: the same readings always give the same verdict.
//
//   must(good, title, details)     FAIL when it is not good: a fault
//   should(good, title, details)   LOOK when it is not good: a person has to decide
//   untested(text)                 NOT TESTED: said every time, because it is not a pass
//
// Whatever varies, such as counts, sizes and places, stands in brackets at the end. There --before looks for what got worse.

const unique = list => [...new Set(list)];

// Joins pairs of [what, where] into one line for each what: div.wide "Our work"  [phone, 320x568]
function byPlace(pairs) {
  const places = new Map();
  for (const [what, where] of pairs) places.set(what, [...(places.get(what) || []), where]);
  return [...places].map(([what, where]) => `${what}  [${unique(where).join(', ')}]`);
}

// The same for lists of names: [['phone', ['a "Home"']], ['computer', ['a "Home"', 'a "Menu"']]]
const namesByPlace = lists => byPlace(lists.flatMap(([place, names]) => names.map(name => [name, place])));

// The visits that read the page from top to bottom and came to their end.
const pages = ({ phone, computer, safariPhone, safariComputer, firefox }) =>
  [phone, computer, safariPhone, safariComputer, firefox].filter(run => run && !run.failed);

// Everything that was read under one name, with its place: [['phone', ...], ['320x568', ...], ['768x1024 in Safari', ...]]
function everywhere(runs, name) {
  const sizes = pages(runs).flatMap(run => [
    [run.name, run],
    ...Object.entries(run.sizes).map(([size, x]) => [run.engine ? `${size} in ${run.engine}` : size, x]),
  ]);
  return sizes.filter(([, x]) => x[name] !== undefined).map(([place, x]) => [place, x[name]]);
}

// The first few of a list in one line.
const some = list => list.slice(0, 4).join(', ') + (list.length > 4 ? ` and ${list.length - 4} more` : '');

function visits(runs, { untested }) {
  for (const { name, failed, gaps } of Object.values(runs)) {
    if (failed) untested(`The ${name} could not be tested: ${failed}`);
    gaps.forEach(untested);
  }
  const notices = unique(pages(runs).map(run => run.notice).filter(Boolean));
  if (notices.length) {
    untested(`The cookie notice (${notices.join(', ')}) was closed first, so the notice itself was not tested`);
  }
}

function loading(runs, { must, should, untested }) {
  const status = runs.computer.status || runs.phone.status;
  const errors = unique(Object.values(runs).flatMap(run => run.errors));
  const lost = unique(Object.values(runs).flatMap(run => run.lost));
  // A connection can break, so a file without an answer counts as lost only when no visit got it.
  const unanswered = unique(pages(runs).flatMap(run => run.unanswered));
  const isLost = file => pages(runs).every(run => run.unanswered.includes(file));
  lost.push(...unanswered.filter(isLost).map(file => `no answer for ${file}`));
  const sometimes = unanswered.filter(file => !isLost(file));
  if (sometimes.length) untested(`Files that came in one visit and not in another: ${some(sometimes)}`);
  const neverCame = unique(Object.values(runs).flatMap(run => run.neverCame || []));
  must(!status || status < 400, `The page answers with an error (${status})`);
  must(!errors.length, 'Script errors on the page', errors);
  must(!lost.length, 'Files of this site that do not load', lost);
  should(!neverCame.length, 'Files that had not come after 15 seconds, so the page never finished loading', neverCame);
}

function widths(runs, { must, should }) {
  const sideways = everywhere(runs, 'sideways');
  const tooWide = ([place, { by, widest }]) => (by ? [[widest || 'something without a name', `${place} by ${by}px`]] : []);
  const wide = sideways.flatMap(tooWide);
  const wideAfter = new Set(sideways.filter(([, { by }]) => by).map(([place]) => place));
  const atLoad = everywhere(runs, 'sidewaysAtLoad').filter(([place]) => !wideAfter.has(place)).flatMap(tooWide);
  const cut = namesByPlace(everywhere(runs, 'pastTheEdge'));
  const clipped = namesByPlace(everywhere(runs, 'clipped'));
  must(!wide.length, 'The page scrolls sideways', byPlace(wide));
  should(!atLoad.length, 'Scrolls sideways until the page has been scrolled once', byPlace(atLoad));
  should(!cut.length, 'Words that run past the edge of the window', cut);
  should(!clipped.length, 'Words cut off by their own box', clipped);
}

function enlarged({ calm }, { must, should }) {
  const details = ({ by, widest }) => [`${widest || 'something without a name'} (${by}px)`];
  if (calm?.zoomed) must(!calm.zoomed.by, 'At 200% zoom the page scrolls sideways', details(calm.zoomed));
  if (calm?.bigText) {
    should(!calm.bigText.by, 'With the text alone doubled the page scrolls sideways', details(calm.bigText));
  }
}

function pictures(runs, { must, should, untested }) {
  const shown = pages(runs);
  if (!shown.length) return;
  if (!shown.some(run => run.pictures.count)) untested('Pictures: there was no <img> to look at');
  const all = kind => unique(shown.flatMap(run => run.pictures[kind]));

  // Playwright's WebKit for Windows does not show AVIF. That is no fault of the page when the other engines do.
  const missing = shown.flatMap(run => run.pictures.broken.map(file => ({ file, run })));
  const isOnlyInSafari = file => missing.every(x => x.file !== file || x.run.engine === 'Safari');
  const avif = all('broken').filter(file => /\.avif$/i.test(file) && isOnlyInSafari(file));
  if (avif.length) untested(`AVIF pictures on an iPhone: the engine used here does not show them (${avif.length})`);
  const broken = missing.filter(x => !avif.includes(x.file)).map(x => [x.file, x.run.name]);

  must(!broken.length, 'Pictures that do not show', byPlace(broken));
  must(!all('noAlt').length, 'Pictures with no alt text at all', all('noAlt'));
  should(!all('fileAlt').length, 'Alt text that is a file name', all('fileAlt'));
  must(!all('squashed').length, 'Pictures stretched or squashed', all('squashed'));
  should(!all('soft').length, 'Pictures smaller than the space they fill, so they look soft', all('soft'));
}

function weight({ computer }, { should }) {
  if (computer.failed) return;
  const files = Object.entries(computer.weights)
    .map(([address, bytes]) => ({ name: address.split('/').pop().slice(0, 60), kb: Math.round(bytes / 1024) }))
    .sort((a, b) => b.kb - a.kb);
  // The heaviest one is taken to be the large picture at the top, which may weigh more.
  const heavy = files.filter(({ kb }, i) => kb > (i === 0 ? 300 : 200)).map(({ name, kb }) => `${name} (${kb} KB)`);
  const total = files.reduce((sum, { kb }) => sum + kb, 0);
  should(!heavy.length, 'Heavy pictures: over 200 KB, or 300 for the heaviest', heavy);
  should(total < 1100, `All pictures together are heavy on a computer (${total} KB, aim for about 1,000)`);
}

// The same page in the other engines: nothing may vanish, and the height should be about the same.
function engines({ phone, computer, safariPhone, safariComputer, firefox }, { must, should }) {
  const size = box => `${box.width}x${box.height}`;
  const shows = box => box.width > 20 && box.height > 20;
  const isGone = box => box.width < 2 || box.height < 2;
  for (const [chrome, other] of [[phone, safariPhone], [computer, safariComputer], [computer, firefox]]) {
    if (!other || chrome.failed || other.failed) continue;
    const gone = [];
    for (const [place, here] of Object.entries(chrome.boxes)) {
      const there = other.boxes[place];
      if (!there) continue;
      const isOnlyInOne = (shows(here) && isGone(there)) || (shows(there) && isGone(here));
      if (isOnlyInOne) gone.push(`${here.name} (${size(here)} in Chrome, ${size(there)} there)`);
    }
    must(!gone.length, `Drawn at no size on the ${other.name}`, gone);

    // Pictures that an engine cannot show take no room, and a page that is too wide has another height on every phone.
    // Then the height says nothing.
    const lacksAvif = other.engine === 'Safari' && other.pictures.broken.some(file => /\.avif$/i.test(file));
    if (lacksAvif || chrome.sideways.by || other.sideways.by) continue;
    const difference = (other.size.height - chrome.size.height) / chrome.size.height;
    const inWords = `${Math.round(Math.abs(difference) * 100)}% ${difference > 0 ? 'taller' : 'shorter'}`;
    const title = `Compare the pictures: the ${other.name} draws the page at another height than Chrome (${inWords})`;
    should(Math.abs(difference) <= 0.05, title);
  }
}

function thumbs({ phone }, { must, should }) {
  if (!phone.smallTargets || !phone.contactGap) return;
  const { buttons, links: textLinks } = phone.smallTargets;
  must(!buttons.length, `Buttons or controls under 44px on a phone (${buttons.length})`, buttons);
  should(!textLinks.length, `Stand-alone text links under 44px on a phone (${textLinks.length})`, textLinks);
  should(phone.pinnedShare <= 14, `Bars that stay put take much of a phone screen (${phone.pinnedShare}%)`);
  const { isAlwaysThere, ways, screens, from } = phone.contactGap;
  const gap = `Phone screens in a row with no way to get in touch (${screens}, from ${from}px down)`;
  should(isAlwaysThere || (ways && screens <= 3), ways ? gap : 'No way to get in touch was found on the phone page');
}

function clicks(runs, { must, untested }) {
  const tried = everywhere(runs, 'clicks');
  const covered = namesByPlace(tried.map(([place, x]) => [place, x.covered]));
  must(!covered.length, `Links or buttons that do not get the click (${covered.length})`, covered);

  const empty = tried.filter(([, x]) => !x.tested).map(([place]) => place);
  if (empty.length) untested(`Clicks: nothing to click was found (${some(empty)})`);
  const unreached = namesByPlace(tried.map(([place, x]) => [place, x.unreached]));
  if (unreached.length) untested(`Clicks on what never lay free in the window: ${some(unreached)}`);
  const hidden = tried.filter(([, x]) => x.notOnShow).map(([place, x]) => `${place}: ${x.notOnShow}`);
  if (hidden.length) {
    untested(`Clicks on what never came on show: in a closed menu, in the next slide, below 60,000px (${some(hidden)})`);
  }
}

function words(runs, { must, should }) {
  const { headings, wording } = runs.computer;
  if (!headings || !wording) return;
  const { unfinished } = wording;
  const { h1, skips, empty } = headings;
  const lone = namesByPlace(everywhere(runs, 'loneWords'));
  must(!unfinished.length, 'Unfinished words on the page', unfinished);
  must(h1.length === 1, h1.length ? `More than one main heading (${h1.length} times h1)` : 'No main heading (h1)', h1);
  should(!skips.length, 'Heading levels that skip a step', skips);
  must(!empty.length, 'Empty headings', empty);
  should(!lone.length, 'Headings with one word alone on the last line', lone);
}

function links({ computer }, { must, should, untested }) {
  if (computer.insides?.length) untested(`The inside of embeds and web components: ${some(computer.insides)}`);
  if (!computer.links) return;
  const { dead, jumps, wrong, http, risky, elsewhere } = computer.links;
  must(!dead.length, 'Links that go nowhere', dead);
  must(!jumps.length, 'Jump links with no target', jumps);
  must(!wrong.length, 'Phone, email or web addresses written wrong', wrong);
  should(!http.length, 'Links that still use http', http);
  if (elsewhere.length) untested(`Links to other sites were not opened (${elsewhere.length})`);
  if (risky.length) untested(`Links that may change something were not opened: ${some(risky)}`);
  if (!computer.linkCheck) return;
  const { bad, unclear, skipped } = computer.linkCheck;
  must(!bad.length, 'Links on this site that answer with an error', bad);
  if (skipped) untested(`More links on this site were not opened (${skipped})`);
  if (unclear.length) untested(`Links that gave no clear answer: ${some(unclear)}`);
}

function forms({ phone, computer }, { must, should, untested }) {
  const onPhone = phone.fields || [];
  const fields = [...onPhone, ...(computer.fields || [])];
  if (!fields.length) {
    untested('Forms: no fields on this page');
    return;
  }
  const names = (list, test) => unique(list.filter(test).map(field => field.name));
  const unnamed = names(fields, f => f.showsText && !f.hasLabel && !f.hasHiddenLabel);
  const hidden = names(fields, f => f.showsText && !f.hasLabel && f.hasHiddenLabel);
  const small = names(onPhone, f => f.showsText && f.fontSize < 16);
  const plain = names(fields, f => f.asksFor && f.keyboard === 'text');
  must(!unnamed.length, 'Fields with no label', unnamed);
  should(!hidden.length, 'Fields whose label only a screen reader gets', hidden);
  must(!small.length, 'Fields with text under 16px, so an iPhone zooms in', small);
  should(!plain.length, 'Fields that open the wrong phone keyboard', plain);
  untested('Forms: nothing was sent. A real send still has to be done by hand');
}

const IN_PLAIN_WORDS = {
  'color-contrast': 'Words too faint against what is behind them',
  label: 'Fields a screen reader cannot name',
  'select-name': 'Drop-downs with no name',
  'link-name': 'Links with no words',
  'button-name': 'Buttons with no words',
  'meta-viewport': 'The page stops people zooming in',
  'frame-title': 'Embeds with no title',
  'aria-hidden-focus': 'Hidden parts the Tab key still reaches',
  'nested-interactive': 'A button or link inside another',
  'duplicate-id-aria': 'Two parts share one id that a label points to',
  list: 'Lists built wrong',
  listitem: 'List items outside a list',
  'input-image-alt': 'Picture buttons with no words',
};
const ONLY_A_LOOK = ['list', 'listitem', 'nested-interactive'];

function contrastAndLabels({ phone, computer }, { must, should, untested }) {
  const measured = [phone, computer].filter(run => run.contrast);
  for (const id of unique(measured.flatMap(run => run.contrast.faults.map(fault => fault.id)))) {
    const places = measured.filter(run => run.contrast.faults.some(fault => fault.id === id));
    const faults = places.map(run => run.contrast.faults.find(fault => fault.id === id));
    const most = Math.max(...faults.map(fault => fault.where.length));
    const title = `${IN_PLAIN_WORDS[id] || faults[0].help} (${most}, ${places.map(run => run.name).join(' and ')})`;
    (ONLY_A_LOOK.includes(id) ? should : must)(false, title, unique(faults.flatMap(fault => fault.where)));
  }

  const tried = measured.filter(run => run.overPictures);
  const faint = namesByPlace(tried.map(run => [run.name, run.overPictures.weak]));
  should(!faint.length, 'Words over a picture or a fade that may be hard to read', faint);
  const left = namesByPlace(tried.map(run => [run.name, run.overPictures.left]));
  if (left.length) untested(`Contrast that could not be measured: ${some(left)}`);
}

function keyboard({ keyboard: run }, { must, should, untested }) {
  if (!run?.walk) return;
  const { count, inside, end, last, noRing, unseen } = run.walk;
  if (inside) untested(`Keyboard: ${inside} stops were not judged, such as those inside an embed`);
  if (!count) {
    untested('Keyboard: Tab reached nothing, so nothing was tested');
    return;
  }
  must(end !== 'stuck', `Tab gets stuck on ${last}`);
  must(!noRing.length, `Keyboard stops that show no focus ring (${noRing.length} of ${count})`, noRing);
  should(!unseen.length, 'Keyboard stops you cannot see', unseen);
  if (end !== 'left the page') untested(`Keyboard: only the first ${count} stops were tested, up to ${last}`);
}

function menus({ menu }, { must, should, untested }) {
  if (!menu?.menus) return;
  const { tried, skipped } = menu.menus;
  if (!tried.length) untested('Menus and pop-ups: none with an open or closed mark was found in the header');
  if (skipped) untested(`Menu buttons in the header that were not tried (${skipped})`);
  for (const { name, failed, leadsAway, opens, closesOnEscape, closes, givesFocusBack, sidewaysBy } of tried) {
    if (failed) {
      untested(`Menu ${name}: ${failed}`);
      continue;
    }
    should(!leadsAway, `Menu button ${name} opens another page`);
    if (leadsAway) continue;
    must(opens, `Menu button ${name} does not open`);
    if (!opens) continue;
    must(closes, `Menu ${name} does not close, not with Escape, not with its button and not with a cross`);
    if (closes) should(closesOnEscape, `Escape does not close ${name}`);
    if (closesOnEscape) should(givesFocusBack, `After Escape the focus does not return to ${name}`);
    must(!sidewaysBy, `With ${name} open the page scrolls sideways (${sidewaysBy}px)`);
  }
}

// Words that never show for anybody wait for a mouse or for nothing. Words that are missing only for a visitor who has
// switched motion off were left behind by the rule that takes the motion out.
function withoutExtras({ calm, noScripts, computer }, { must, should }) {
  const never = computer.hiddenTexts;
  if (never) should(!never.length, 'Texts that only show under a mouse, or never', never);
  if (never && calm?.hiddenTexts) {
    const withoutMotion = calm.hiddenTexts.filter(text => !never.includes(text));
    must(!withoutMotion.length, 'Texts that stay hidden when motion is switched off', withoutMotion);
  }
  if (noScripts?.wording && computer.wording) {
    const [without, all] = [noScripts.wording.count, computer.wording.count];
    should(without >= all * 0.6, `Many words are missing without scripts (${without} of ${all} show)`);
  }
}

// What a search engine, a shared link and the browser tab get to see.
function head({ computer, phone }, { must, should }) {
  if (!computer.head) return;
  const { title, language, viewport, description, canonical, sharingPicture, hasIcon, mains } = computer.head;
  const robots = [['robots tag', computer.head.robots], ['X-Robots-Tag header', computer.robotsHeader]]
    .filter(([, rule]) => /noindex|\bnone\b/i.test(rule)).map(([place, rule]) => `${place}: ${rule}`);
  const bare = address => address.split('#')[0].replace(/\/$/, '');
  const itself = [computer.address, computer.address.split('?')[0]].map(bare);
  must(title, 'No page title');
  must(language, 'The page does not name its language');
  must(viewport, 'No viewport line, so phones show the computer page');
  const isFixed = viewport && phone.size && phone.size.width !== phone.asked.width;
  must(!isFixed, `The viewport line has a fixed width, so phones draw the page ${phone.size?.width}px wide`);
  should(description, 'No search description');
  should(!robots.length, 'Hidden from Google (noindex)', robots);
  should(!canonical || itself.includes(bare(canonical)), 'Its canonical address is another page', [canonical]);
  should(sharingPicture, 'No sharing picture');
  should(hasIcon, 'No browser tab icon');
  should(mains === 1, mains ? `More than one main area (${mains})` : 'No <main> area');
}

// Only the width of the page is read at every window size. The rest is read at the main ones.
function otherWidths(runs, { untested }) {
  const at = name => {
    const read = pages(runs).flatMap(run => [[run.asked.width, run], ...Object.entries(run.sizes)]);
    const widths = unique(read.filter(([, x]) => x[name]).map(([size]) => parseInt(size))).sort((a, b) => a - b);
    return widths.length ? `tested at ${widths.join(', ')} px` : 'not tested at all';
  };
  untested(`At other widths: clicks (${at('clicks')}), contrast (${at('contrast')}) `
    + `and targets for a thumb (${at('smallTargets')})`);
}

function judge(runs, whole) {
  const verdict = { fail: [], look: [], untested: [] };
  const say = {
    must: (good, title, details = []) => good || verdict.fail.push([title, details]),
    should: (good, title, details = []) => good || verdict.look.push([title, details]),
    untested: text => verdict.untested.push(text),
  };
  const topics = [
    visits, loading, widths, enlarged, pictures, weight, engines, thumbs, clicks, words, links, forms,
    contrastAndLabels, keyboard, menus, withoutExtras, head, otherWidths,
  ];
  for (const topic of topics) topic(runs, say);

  if (!whole) {
    say.untested('This was the small check. It leaves out Safari, Firefox, most window sizes, 200% zoom, doubled text, the Tab '
      + 'key, menus, whether links open, motion switched off, scripts switched off, and contrast on a computer');
  }
  say.untested('Always by hand: hover, pop-ups outside the header, scrolling on a real screen, grayscale, print');
  say.untested('A real iPhone: what is called Safari here is Playwright\'s WebKit');
  return verdict;
}

module.exports = { judge };
