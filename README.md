# page-check

Opens one web page in the engines of Chrome, Safari and Firefox, at 21 window sizes, and reports what is broken, what
needs a look and what it did not test. I made it for the sites I build for clients, to run before a page goes live and
again after every change.

It finds sideways scrolling, links and buttons with something on top of them, missing focus rings, words that are too
faint to read (over photos too), text that stays hidden when motion is switched off, targets too small for a thumb, dead
links, fields without a label and forgotten placeholder text.

It is made to run on a live site. No form is ever sent. The only buttons it clicks are the one that closes a cookie
notice and the ones that open a menu or a pop-up.

This is its report on [bad.html](test/pages/bad.html), a page with faults on purpose, shortened where you see `...`:

```
PAGE CHECK (whole, 13s)  http://127.0.0.1:4173/bad.html

FAIL 24
 ...
 3. The page scrolls sideways
      div.wide "This strip is wider than any phone"  [320x568 by 1200px, 375x667 by 1145px, ...]
 9. Links or buttons that do not get the click (1)
      a "Covered link here" is covered by div.lid  [phone, computer, phone in Safari]
 18. Words too faint against what is behind them (1, phone and computer)
      .faint "This gray text is too faint to rea" (1.98:1, needs 4.5, #b8b8b8 on #ffffff)
 22. Texts that stay hidden when motion is switched off (1)
      p.wait "This only shows after you scroll t"
 ...

LOOK 12
 ...
 5. Headings with one word alone on the last line
      "Decks that stand up to all years weather" ends on "weather"  [phone, computer]
 ...

NOT TESTED 3
  - Forms: nothing was sent. A real send still has to be done by hand
  - Always by hand: hover, pop-ups outside the header, scrolling on a real screen, grayscale, print
  - A real iPhone: what is called Safari here is Playwright's WebKit

Fine: 51 checks, at 21 window sizes.
Look at the pictures before you call the page done: phone.jpg, computer.jpg, safari-phone.jpg, sizes.jpg
```

FAIL is a fault. LOOK is for a person to decide. NOT TESTED is not a pass.

## Run it

It needs Node 20 or newer, on Windows, macOS or Linux.

```
npm install
npx playwright install
node page-check.js https://example.com
```

| Option | What it does |
| --- | --- |
| `--small` | The quick check after a small change: Chrome's engine only, 3 sizes. |
| `--before` | Run it before a change. For three days, later runs on that address list only what is new. |
| `--out folder` | Where the pictures and `result.json` go. Without it: the temp folder of the system. |

The exit code is 0 without a FAIL, 1 with one, and 2 when the page or a part of it could not be tested. So it can stand
in a deploy script.

## What it does not test

NOT TESTED is printed on every run, also when nothing is wrong. A check that did not run looks exactly like a check that
passed, unless the report says so.

- It is not an iPhone. Playwright's WebKit is [built from the sources of WebKit](https://playwright.dev/docs/browsers#webkit),
  not from Apple's Safari. Look at the page on a real phone before it goes live.
- It is not a full accessibility audit. It runs 16 rules of [axe-core](https://github.com/dequelabs/axe-core) and adds
  the keyboard, the menus in the header and the contrast over pictures.
- It does not log in, so it cannot reach a page behind a login.
- It ignores certificate errors, because staging sites often have them.

One whole check loads the page 9 times and asks for up to 40 of its links. That shows up in your analytics.

## Test

`npm test` runs it on two pages. In [bad.html](test/pages/bad.html) it has to find all 39 planted faults. On
[good.html](test/pages/good.html) it may not report anything. To see both reports yourself, start `node test/server.js`.

[MIT](LICENSE), by [Joji Shiotsuki](https://jojishiotsuki.com). To read the code, start at [lib/check.js](lib/check.js).
