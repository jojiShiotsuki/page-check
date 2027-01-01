// Runs before the page's own scripts: the test makes no sound and sends no form.
// The form part matters because a menu button without type="button" that sits in a form sends it when clicked.
(() => {
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    this.muted = true;
    return play.call(this);
  };

  addEventListener('submit', event => {
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  HTMLFormElement.prototype.submit = () => {};
})();
