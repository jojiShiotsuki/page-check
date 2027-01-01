# page-check

Opens one web page in the engines of Chrome, Safari and Firefox, and reports what is broken, what needs a look and what
it did not test. I made it for the sites I build for clients, to run before a page goes live and after every change.

It finds sideways scrolling, links with something on top of them, missing focus rings, words too faint to read (over
photos too), text that stays hidden when motion is switched off, targets too small for a thumb, dead links and forgotten
placeholder text. Sideways scrolling and words that are cut off are looked for at 14 window sizes, the rest at the main
ones. It never sends a form. The only buttons it clicks close a cookie notice, or open and close a menu or a pop-up.

This is its report on [bad.html](test/pages/bad.html), a page with faults on purpose, shortened where you see `...`:

```
PAGE CHECK (whole, 15s)  http://127.0.0.1:4173/bad.html

FAIL 29
 ...
 3. The page scrolls sideways
      div.almost "This one is a few pixels wider tha"  [320x568 by 10px]
 ...
 10. Links or buttons that do not get the click (2)
      a "Covered link here" is covered by div.lid  [phone, computer, 1024x768, phone in Safari]
 ...

LOOK 18
 ...
 12. Words over a picture or a fade that may be hard to read
      "White words that are see-through" (2.7:1 where it is weakest, needs 4.5)  [phone, computer]
 ...

NOT TESTED 6
  - Clicks on what never came on show: in a closed menu, the next slide or below 60,000px (phone: 3, ...)
  - Forms: nothing was sent. A real send still has to be done by hand
  - At other widths: clicks (tested at 390, 1024, 1440 px), contrast (390, 1440 px), targets for a thumb (390 px)
  - A real iPhone: what is called Safari here is Playwright's WebKit
 ...
```

FAIL is a fault. LOOK is for a person to decide. A button under 44px on a phone is a FAIL here, a plain text link only a
LOOK. The exit code is 1 with a FAIL, 2 when the page or a part of it could not be tested, and 0 otherwise, so it can
stand in a deploy script.

## Run it

With Node 20 or newer. So far it has been tested on Windows 11 only. The browsers take about 0.9 GB.

```
npm install
npx playwright install --only-shell
node page-check.js https://example.com
```

- `--small` is the quick check after a small change: Chrome's engine only, 3 sizes.
- `--before` keeps the state before a change. For three days, later runs on that address list only what is new or worse,
  and only that counts for the exit code.
- `--out folder` says where the pictures and `result.json` go. Without it, that is the temp folder of the system.

A whole check took 11 to 36 seconds on ten public pages. It loads the page 9 times and asks for up to 40 of its links.
That shows up in your analytics.

## What it does not test

NOT TESTED is printed on every run, also when nothing is wrong. A check that did not run looks exactly like a check that
passed, unless the report says so.

- It is not an iPhone. Playwright's WebKit is [built from the sources of WebKit](https://playwright.dev/docs/browsers#webkit),
  not from Apple's Safari. Look at the page on a real phone before it goes live.
- It is not a full accessibility audit. It runs 16 rules of [axe-core](https://github.com/dequelabs/axe-core).
- It does not log in. When the address leads to another page, it says so and ends with exit code 2.
- It ignores certificate errors, because staging sites often have them.

## The code

Start at [lib/check.js](lib/check.js). `npm test` has to find everything planted in bad.html and nothing else. On
[good.html](test/pages/good.html), a page of correct things that fool a hasty check, it may not report anything.

I wrote this tool for my own work at the end of December 2026. The first commits here are that version, cut into parts.
Most of the later ones are fixes from a review.

[MIT](LICENSE), by [Joji Shiotsuki](https://jojishiotsuki.com)
