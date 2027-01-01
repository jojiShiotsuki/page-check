// Pictures: do they show, are they large enough, are they in shape, do they have alt text.
(() => {
  const { sleep, style, describe, opacity, isTrackingPixel } = window.__pageCheck;

  const source = i => i.currentSrc || i.src;
  const fileName = i => source(i).split('?')[0].split('/').pop().slice(0, 60) || describe(i);
  const isVector = i => /\.svg|image\/svg/.test(source(i));

  // With srcset a browser reports the width after its own sum for the screen, not the width of the file.
  // So the file is loaded once more on its own before a picture is called too small.
  async function widthOfFile(i) {
    const alone = new Image();
    alone.src = source(i);
    await Promise.race([alone.decode().catch(() => {}), sleep(4000)]);
    return alone.naturalWidth;
  }

  async function findSoft(images) {
    const soft = [];
    for (const i of images) {
      const shown = i.getBoundingClientRect().width;
      const looksFine = i.naturalWidth < 2 || i.naturalWidth >= shown * 0.9;
      if (looksFine || isVector(i) || shown <= 60 || style(i).objectFit === 'none') continue;
      const real = await widthOfFile(i);
      if (real > 1 && real < shown * 0.9) soft.push(`${fileName(i)} (${real} wide, shown at ${Math.round(shown)})`);
    }
    return soft;
  }

  function isSquashed(i) {
    const s = style(i);
    if (isVector(i) || !i.naturalWidth || s.objectFit !== 'fill' || s.transform !== 'none') return false;
    const box = i.getBoundingClientRect();
    const width = box.width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
    const height = box.height - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom);
    if (width < 20 || height < 20) return false;
    const stretch = (width / height) / (i.naturalWidth / i.naturalHeight);
    return stretch > 1.06 || stretch < 0.94;
  }

  async function pictures() {
    const shown = [...document.images].filter(i => opacity(i) > 0.05 && !isTrackingPixel(i));
    // A picture that does not load and has no alt text takes no room, so the broken ones are found before this.
    const images = shown.filter(i => {
      const box = i.getBoundingClientRect();
      return box.width > 1 && box.height > 1;
    });
    const isDecoration = i => /none|presentation/.test(i.getAttribute('role'));
    return {
      count: shown.length,
      broken: shown.filter(i => source(i) && i.complete && i.naturalWidth === 0).map(fileName),
      soft: await findSoft(images),
      squashed: images.filter(isSquashed).map(fileName),
      noAlt: images.filter(i => !i.hasAttribute('alt') && !isDecoration(i)).map(fileName),
      fileAlt: images.map(i => i.alt)
        .filter(alt => /\.(jpe?g|png|webp|svg|gif)$|^(img|dsc|image)[-_ ]?\d+/i.test(alt)),
    };
  }

  Object.assign(window.__pageCheck, { pictures });
})();
