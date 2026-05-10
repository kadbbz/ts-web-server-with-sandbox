import { createServer } from 'node:http';

const host = process.env.HOST ?? '127.0.0.1';
const port = Number.parseInt(process.env.PORT ?? '3000', 10);

createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(
    JSON.stringify({
      ok: true,
      url: req.url,
      basePath: process.env.SITE_BASE_PATH
    })
  );
}).listen(port, host);
