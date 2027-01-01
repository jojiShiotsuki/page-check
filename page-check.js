// Opens web pages the way visitors do and says what is broken, what needs a look and what was not tested.
// This file is the command line. To see how a check is made, start at lib/check.js.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseArgs } = require('util');
const { check } = require('./lib/check');
const { folderName, remember, recall, onlyNew } = require('./lib/before');
const { report } = require('./lib/report');

const USAGE = `
  node page-check.js https://example.com            the whole check; more than one address is fine
  node page-check.js --small https://example.com    the quick one, after a small change
  node page-check.js --before https://example.com   before a change: for three days, later runs list what got worse
  node page-check.js --out folder https://...       where the pictures go; without it, the temp folder of the system

  Exit code: 0 without a FAIL, 1 with one, 2 when a page or a part of it could not be tested. The run with --before ends
  with 0 when it could keep the state. In the runs after it only a FAIL that is new or worse counts.`;

function readArguments() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      small: { type: 'boolean' },
      before: { type: 'boolean' },
      out: { type: 'string', default: path.join(os.tmpdir(), 'page-check') },
    },
  });
  if (!positionals.length) throw new Error('Which page? Give one or more addresses.');
  const odd = positionals.find(address => !/^https?:\/\//.test(address));
  if (odd) throw new Error(`An address starts with http:// or https://. This one does not: ${odd}`);
  return { ...values, addresses: positionals };
}

// Checks one page, prints the report and returns the exit code for it.
async function checkPage(address, { small, before, out }) {
  const folder = path.resolve(out, folderName(address));
  // The state before a change comes from a whole check. After a small one, old faults would look new.
  const result = await check(address, folder, before || !small);
  fs.writeFileSync(path.join(folder, 'result.json'), JSON.stringify(result, null, 1));

  const { fail, look } = result.verdict;
  const broken = Object.values(result.runs).find(run => run.failed);
  if (before) {
    if (result.sentTo) throw new Error(`nothing was kept, because it leads to another page: ${result.sentTo}`);
    if (broken) throw new Error(`nothing was kept, because a visit failed (${broken.name}: ${broken.failed})`);
    remember(folder, result.verdict);
    console.log(`Kept as the state before the change: ${fail.length} FAIL, ${look.length} LOOK.  ${address}`);
    return 0;
  }
  const old = recall(folder);
  const verdict = old ? onlyNew(result.verdict, old) : result.verdict;
  console.log(report({ ...result, verdict }) + '\n');
  // Then the page that was asked for has not been seen, whatever the other one is like.
  if (result.sentTo) return 2;
  if (verdict.fail.length) return 1;
  // Checks that did not run are no pass, so a visit that failed must not let a deploy script go on.
  return broken ? 2 : 0;
}

async function main() {
  let options;
  try {
    options = readArguments();
  } catch (error) {
    console.error(error.message + '\n' + USAGE);
    return 2;
  }

  // A deploy script must not hang on a page that never finishes.
  const seconds = 60 + 120 * options.addresses.length;
  let current;
  setTimeout(() => {
    console.error(`Stopped after ${seconds} seconds, and ${current} was not finished: this is not a pass.`);
    process.exit(2);
  }, seconds * 1000);

  let worst = 0;
  for (const address of options.addresses) {
    current = address;
    try {
      worst = Math.max(worst, await checkPage(address, options));
    } catch (error) {
      const needsBrowsers = error.message.includes("Executable doesn't exist");
      const install = 'a browser is missing. Run: npx playwright install --only-shell';
      console.error(`COULD NOT TEST ${address}: ${needsBrowsers ? install : error.message.split('\n')[0]}`);
      worst = 2;
    }
  }
  return worst;
}

main().then(exitCode => process.exit(exitCode));
