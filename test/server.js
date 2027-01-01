// Serves the pages in test/pages and keeps a list of the forms that arrive. Under /phones-only/ it hangs up on
// computers, the way a connection breaks.
// It also runs by itself, to try page-check on a page full of faults:
//
//   node test/server.js
//   node page-check.js http://127.0.0.1:4173/bad.html      in a second window
const fs = require('fs');
const http = require('http');
const path = require('path');

const PAGES = path.join(__dirname, 'pages');
const TYPES = { '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };

async function serve(port) {
  const forms = [];
  const server = http.createServer((request, response) => {
    if (request.method === 'POST') forms.push(request.url);
    if (request.url.startsWith('/phones-only/') && !/Mobile/.test(request.headers['user-agent'])) {
      request.socket.destroy();
      return;
    }
    const file = path.join(PAGES, path.basename(request.url));
    const exists = path.extname(file) in TYPES && fs.existsSync(file);
    response.writeHead(exists ? 200 : 404, { 'content-type': exists ? TYPES[path.extname(file)] : 'text/plain' });
    response.end(exists ? fs.readFileSync(file) : 'There is no such page.');
  });
  await new Promise(done => server.listen(port, '127.0.0.1', done));
  return { address: `http://127.0.0.1:${server.address().port}`, forms, close: () => server.close() };
}

if (require.main === module) {
  serve(4173).then(({ address }) => console.log(`${address}/good.html and ${address}/bad.html`));
}

module.exports = { serve };
