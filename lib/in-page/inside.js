// Embeds and web components have a document of their own, which the other files in this folder cannot look into.
(() => {
  const { describe, isDrawn, isVisible } = window.__pageCheck;

  function insides() {
    const all = [...document.querySelectorAll('body *')];
    const embeds = all.filter(e => e.matches('iframe, frame, object, embed') && isVisible(e));
    const components = all.filter(e => e.shadowRoot && isDrawn(e));
    return [...embeds.map(e => `${describe(e)} "${e.title || e.src || e.data}"`), ...components.map(describe)];
  }

  Object.assign(window.__pageCheck, { insides });
})();
