// Serves the pages in test/pages and keeps a list of the forms that arrive. A test can add answers of its own.
// It also runs by itself, to try page-check on a page full of faults:
//
//   node test/server.js
//   node page-check.js http://127.0.0.1:4173/bad.html      in a second window
const fs = require('fs');
const http = require('http');
const path = require('path');

const PAGES = path.join(__dirname, 'pages');
const TYPES = { '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };

function sendFile(name, response, status = 200, headers = {}) {
  const file = path.join(PAGES, path.basename(name));
  const exists = path.extname(file) in TYPES && fs.existsSync(file);
  const type = exists ? TYPES[path.extname(file)] : 'text/plain';
  response.writeHead(exists ? status : 404, { 'content-type': type, ...headers });
  response.end(exists ? fs.readFileSync(file) : 'There is no such page.');
}

async function serve(port) {
  const forms = [];
  const answers = {};
  const server = http.createServer((request, response) => {
    if (request.method === 'POST') forms.push(request.url);
    const { pathname } = new URL(request.url, 'http://localhost');
    const answer = answers[pathname];
    if (answer) answer(request, response);
    else sendFile(pathname, response);
  });
  await new Promise(done => server.listen(port, '127.0.0.1', done));
  return { address: `http://127.0.0.1:${server.address().port}`, forms, answers, close: () => server.close() };
}

if (require.main === module) {
  serve(4173).then(({ address }) => console.log(`${address}/good.html and ${address}/bad.html`));
}

module.exports = { serve, sendFile };
