// Remembers the faults a page had before a change, so that later runs list only what the change brought.
const fs = require('fs');
const path = require('path');

// A forgotten state must not hide faults for good, so it counts for three days.
const THREE_DAYS = 3 * 24 * 60 * 60 * 1000;
const fileIn = folder => path.join(folder, 'before.json');

function remember(folder, { fail, look }) {
  fs.writeFileSync(fileIn(folder), JSON.stringify({ at: Date.now(), fail, look }));
}

function recall(folder) {
  if (!fs.existsSync(fileIn(folder))) return null;
  const before = JSON.parse(fs.readFileSync(fileIn(folder), 'utf8'));
  return Date.now() - before.at < THREE_DAYS ? before : null;
}

// What is wrong, without how much and where: that stands in brackets at the end of every title and detail.
// The number in nth-child is left out as well, because it changes when something is added above.
const stable = text => text
  .replace(/\s+\[[^\]]*\]$/, '')
  .replace(/\s+\([^()]*\)$/, '')
  .replace(/nth-child\(\d+\)/g, 'nth-child');

function newIn(now, before) {
  const known = new Map(before.map(([title, details]) => [stable(title), new Set(details.map(stable))]));
  return now.flatMap(([title, details]) => {
    const old = known.get(stable(title));
    if (!old) return [[title, details]];
    const added = details.filter(detail => !old.has(stable(detail)));
    return added.length ? [[title, added]] : [];
  });
}

function onlyNew(verdict, before) {
  const fail = newIn(verdict.fail, before.fail);
  const look = newIn(verdict.look, before.look);
  const known = verdict.fail.length + verdict.look.length - fail.length - look.length;
  return { ...verdict, fail, look, known };
}

module.exports = { remember, recall, onlyNew };
