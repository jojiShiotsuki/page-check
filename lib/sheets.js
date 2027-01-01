// Joins the screenshots into sheets to look at in one go: a long page cut into columns, the sizes side by side.
const fs = require('fs');
const path = require('path');

const dataUri = file => 'data:image/jpeg;base64,' + fs.readFileSync(file).toString('base64');

async function draw(browser, file, html, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.setContent(`<body style="margin:0;background:#555;font:14px sans-serif;color:#fff">${html}`);
  await page.screenshot({ path: file, type: 'jpeg', quality: 76 });
  await page.close();
  return file;
}

async function columns(browser, file, run, { scale, slice, perSheet }) {
  const gap = 12;
  const width = Math.round(run.asked.width * scale);
  const height = Math.round(slice * scale);
  const count = Math.ceil(run.size.height / slice);
  const picture = dataUri(run.shot);
  const column = i => `<div style="position:absolute;left:${(i % perSheet) * (width + gap)}px;width:${width}px;
    height:${height}px;background:url(${picture}) 0 ${-i * height}px/${width}px auto no-repeat"></div>`;

  const sheets = [];
  for (let first = 0; first < count; first += perSheet) {
    const some = Array.from({ length: Math.min(perSheet, count - first) }, (_, i) => column(first + i));
    const name = file + (first ? `-${first / perSheet + 1}` : '') + '.jpg';
    sheets.push(await draw(browser, name, some.join(''), some.length * (width + gap) - gap, height));
  }
  return sheets;
}

function sizes(browser, file, shots) {
  const figure = ([size, shot]) => `<div><div>${size}</div>
    <img src="${dataUri(shot)}" style="height:330px;max-width:760px;object-fit:contain"></div>`;
  const html = `<div style="display:flex;flex-wrap:wrap;gap:12px;padding:12px">${shots.map(figure).join('')}</div>`;
  return draw(browser, file, html, 1900, 1480);
}

async function makeSheets(browser, folder, { phone, computer, safariPhone }) {
  const sheets = [];
  const add = async (name, run, layout) => {
    if (run && run.shot) sheets.push(...await columns(browser, path.join(folder, name), run, layout));
  };
  await add('phone', phone, { scale: 1, slice: 1400, perSheet: 5 });
  await add('computer', computer, { scale: 0.5, slice: 2700, perSheet: 3 });
  await add('safari-phone', safariPhone, { scale: 0.6, slice: 2300, perSheet: 8 });
  const shots = Object.entries(computer.sizeShots || {}).filter(([, shot]) => shot);
  if (shots.length) sheets.push(await sizes(browser, path.join(folder, 'sizes.jpg'), shots));
  return sheets;
}

module.exports = { makeSheets };
