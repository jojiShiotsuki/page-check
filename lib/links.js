// Asks once for the links that lead to the same site, and sorts the answers.
const { within } = require('./visit');

async function openLinks(browser, links, most) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const waiting = links.slice(0, most);
  const bad = [];
  const unclear = [];

  async function open(address) {
    try {
      // Some servers refuse HEAD or hang up on it. So without a good answer there is a second try with GET.
      const head = await context.request.head(address, { timeout: 10000 }).catch(() => null);
      const response = head && head.ok() ? head : await context.request.get(address, { timeout: 10000 });
      const status = response.status();
      if (status === 404 || status === 410 || status >= 500) bad.push(`${status} ${address}`);
      // 401, 403 or 429 can be a login or a firewall that does not like tests. That is no proof of a broken link.
      else if (status >= 400) unclear.push(`${status} ${address}`);
    } catch {
      unclear.push(address);
    }
  }

  // Three at a time, because a firewall counts them. After a minute the rest is left and reported as not opened.
  const deadline = Date.now() + 60 * 1000;
  await Promise.all([1, 2, 3].map(async () => {
    while (waiting.length && Date.now() < deadline) await open(waiting.shift());
  }));
  await within(8, 'closing', context.close()).catch(() => {});
  return { bad, unclear, skipped: Math.max(0, links.length - most) + waiting.length };
}

module.exports = { openLinks };
