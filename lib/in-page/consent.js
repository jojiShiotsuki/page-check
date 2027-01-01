// A cookie notice lies on top of the page, so it is closed first, by turning it down where that is possible.
// The report says that it was closed.
(() => {
  const { sleep, parents, textOf, isVisible, isPinned } = window.__pageCheck;

  // Name, the notice itself, and the buttons that close it in the order to try them.
  const KNOWN = [
    ['Complianz', '.cmplz-cookiebanner', ['.cmplz-deny', '.cmplz-close', '.cmplz-accept']],
    ['CookieYes', '.cky-consent-container', ['.cky-btn-reject', '.cky-banner-btn-close']],
    ['OneTrust', '#onetrust-banner-sdk', ['#onetrust-reject-all-handler', '#onetrust-close-btn-container button']],
    ['Cookiebot', '#CybotCookiebotDialog', ['#CybotCookiebotDialogBodyButtonDecline']],
    ['Cookie Notice', '#cookie-notice', ['#cn-refuse-cookie', '#cn-close-notice']],
    ['Cookie Law Info', '#cookie-law-info-bar', ['#cookie_action_close_header_reject', '.cli_action_button']],
    ['of an unknown kind',
      '[id*=cookie][class*=banner],[class*=cookie-banner],[class*=cookie-notice],[class*=cookie-consent],'
      + '[id*=cookie-consent],[aria-label*="cookie" i][role=dialog]',
      ['button[class*=reject]', 'button[class*=deny]', 'button[class*=close]']],
  ];

  // Some themes put "cookie-notice" on the body or on a wrapper around everything. That is not the notice.
  function isNotice(e) {
    const words = textOf(e, 2500);
    return e !== document.body && isVisible(e) && !e.querySelector('h1,main,header')
      && [e, ...parents(e)].some(isPinned) && words.length < 2000 && /cookie|consent|privacy/i.test(words);
  }

  const lengthOfPage = () => document.body.innerText.length;

  // Returns the name of the notice that was closed, or null.
  async function closeCookieNotice() {
    for (const [name, box, buttons] of KNOWN) {
      const notice = [...document.querySelectorAll(box)].find(isNotice);
      if (!notice) continue;
      const lengthWithout = lengthOfPage() - textOf(notice, 2500).length;
      const button = buttons.flatMap(selector => [...notice.querySelectorAll(selector)]).find(isVisible);
      if (button) {
        button.click();
        await sleep(700);
      }
      if (isVisible(notice)) {
        notice.style.setProperty('display', 'none', 'important');
        // When most of the page went with it, it was not a notice after all.
        if (lengthOfPage() < lengthWithout * 0.6) {
          notice.style.removeProperty('display');
          return null;
        }
      }
      return name;
    }
    return null;
  }

  Object.assign(window.__pageCheck, { closeCookieNotice });
})();
