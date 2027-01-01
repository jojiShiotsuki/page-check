// Remembers the faults a page had before a change, so that later runs list only what the change brought or made worse.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// A forgotten state must not hide faults for good, so it counts for three days.
const THREE_DAYS = 3 * 24 * 60 * 60 * 1000;
const fileIn = folder => path.join(folder, 'before.json');

// Every page has a folder of its own. The name is there to be read, and the hash keeps two pages apart.
function folderName(address) {
  const { href } = new URL(address);
  const name = href.replace(/^https?:\/\//, '').replace(/[^\w.-]+/g, '_').slice(0, 70);
  return `${name}-${crypto.createHash('sha1').update(href).digest('hex').slice(0, 8)}`;
}

function remember(folder, { fail, look }) {
  fs.writeFileSync(fileIn(folder), JSON.stringify({ at: Date.now(), fail, look }));
}

function recall(folder) {
  if (!fs.existsSync(fileIn(folder))) return null;
  const before = JSON.parse(fs.readFileSync(fileIn(folder), 'utf8'));
  return Date.now() - before.at < THREE_DAYS ? before : null;
}

// What is wrong comes first, and how much and where stands in brackets at the end of a title or a detail:
//   .gray "Small print" (4.47:1, needs 4.5)        div.wide  [phone by 6px, 320x568 by 76px]
const IN_BRACKETS = /^(.*?)(?:\s+\((\d[^()]*)\))?(?:\s+\[([^[\]]*)\])?$/;

// The number in nth-child is left out, because it changes when something is added above.
const what = text => text.match(IN_BRACKETS)[1].replace(/nth-child\(\d+\)/g, 'nth-child');

// How bad it is, by place, and turned so that more is always worse: { how: -4.47 } or { phone: 6, '320x568': 76 }
function measure(text) {
  const [, , amount = '', places = ''] = text.match(IN_BRACKETS);
  const [, number = 0, unit] = amount.match(/^([\d.]+)(:1|x\d+| of | wide)?/) || [];
  // Less is worse for a contrast (4.47:1), a button (48x17), a share (2 of 9) and the width of a picture (200 wide).
  const bad = { how: unit ? -number : Number(number) };
  for (const place of places.split(', ').filter(Boolean)) {
    const [, name, pixels = 0] = place.match(/^(.*?)(?: by (\d+)px)?$/);
    bad[name] = Number(pixels);
  }
  return bad;
}

// Worse is a new place, or more than a tenth on top of what it was. Less than that can come from one run to the next.
function isWorse(now, before) {
  const old = measure(before);
  const limit = name => old[name] + Math.abs(old[name]) / 10;
  return Object.entries(measure(now)).some(([name, much]) => !(name in old) || much > limit(name));
}

function newIn(now, before) {
  return now.flatMap(([title, details]) => {
    const [oldTitle, oldDetails] = before.find(([old]) => what(old) === what(title)) || [];
    if (!oldTitle) return [[title, details]];
    if (!details.length) return isWorse(title, oldTitle) ? [['Worse than before: ' + title, []]] : [];

    const seen = {};
    const news = details.flatMap(detail => {
      const name = what(detail);
      const known = oldDetails.filter(old => what(old) === name);
      seen[name] = (seen[name] || 0) + 1;
      if (seen[name] > known.length) return [detail];
      return known.every(old => isWorse(detail, old)) ? ['Worse than before: ' + detail] : [];
    });
    return news.length ? [[title, news]] : [];
  });
}

function onlyNew(verdict, before) {
  const fail = newIn(verdict.fail, before.fail);
  const look = newIn(verdict.look, before.look);
  const known = verdict.fail.length + verdict.look.length - fail.length - look.length;
  return { ...verdict, fail, look, known };
}

module.exports = { folderName, remember, recall, onlyNew };
