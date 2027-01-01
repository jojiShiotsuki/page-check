// The verdict as text. Long lists are cut here. result.json has all of them.
const path = require('path');

const MOST_LINES = 8;
const MOST_PLACES = 5;

// div.wide  [phone by 12px, 320x568 by 82px, 375x667 by 27px, 900x900, 1024x768 and 7 more]
function shorten(detail) {
  return detail.replace(/\[([^[\]]*)\]$/, (all, list) => {
    const places = list.split(', ');
    const more = places.length - MOST_PLACES;
    return more > 0 ? `[${places.slice(0, MOST_PLACES).join(', ')} and ${more} more]` : all;
  });
}

function list(name, findings) {
  if (!findings.length) return [];
  const lines = findings.flatMap(([title, details], i) => {
    const more = details.length - MOST_LINES;
    return [
      ` ${i + 1}. ${title}`,
      ...details.slice(0, MOST_LINES).map(detail => '      ' + shorten(detail)),
      ...(more > 0 ? [`      and ${more} more`] : []),
    ];
  });
  return ['', `${name} ${findings.length}`, ...lines];
}

// How many window sizes came to their end in each engine.
function countSizes(runs) {
  const counts = {};
  for (const { engine = 'Chrome', sizes, failed } of Object.values(runs)) {
    if (sizes && !failed) counts[engine] = (counts[engine] || 0) + 1 + Object.keys(sizes).length;
  }
  return Object.entries(counts).map(([engine, count]) => `${count} in ${engine}'s engine`).join(', ') || 'none';
}

function report({ address, sentTo, whole, seconds, folder, sheets, verdict, runs }) {
  const { fail, look, untested, known } = verdict;
  const lines = [
    `PAGE CHECK (${whole ? 'whole' : 'small'}, ${seconds}s)  ${address}`,
    ...(sentTo ? [`SENT ON to ${sentTo}. This report is about that page, not about the one you asked for.`] : []),
    ...list('FAIL', fail),
    ...list('LOOK', look),
    '',
    `NOT TESTED ${untested.length}`,
    ...untested.map(text => '  - ' + text),
    '',
  ];
  if (known !== undefined) {
    const hasNews = fail.length + look.length > 0;
    const news = hasNews ? 'Listed above is only what is new or worse' : 'Nothing new and nothing worse';
    lines.push(`${news} since the run before the change. Older ones that are not repeated: ${known}.`);
  }
  const pictures = sheets.map(file => path.basename(file)).join(', ');
  lines.push(
    `Window sizes: ${countSizes(runs)}.`,
    `Look at the pictures before you call the page done: ${pictures || 'none could be made'}`,
    `They are in ${folder}, next to result.json with every detail.`,
  );
  return lines.join('\n');
}

module.exports = { report };
