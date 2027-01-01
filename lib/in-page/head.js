// What a search engine, a shared link and the browser tab get to see.
(() => {
  function head() {
    const meta = name => {
      const e = document.querySelector(`meta[name="${name}"],meta[property="${name}"]`);
      return e ? e.content.trim() : null;
    };
    const canonical = document.querySelector('link[rel=canonical]');
    return {
      title: document.title,
      language: document.documentElement.lang,
      viewport: meta('viewport'),
      description: meta('description'),
      robots: meta('robots'),
      canonical: canonical && canonical.href,
      sharingPicture: meta('og:image'),
      hasIcon: Boolean(document.querySelector('link[rel~=icon]')),
      mains: document.querySelectorAll('main,[role=main]').length,
    };
  }

  Object.assign(window.__pageCheck, { head });
})();
