// Local preview: npm start, then open http://localhost:4173. Only this computer can reach it, and nothing is logged.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { siteData } from './site-data.mjs';
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
const root = path.resolve('site');
export const serve = port => new Promise((done, fail) => {
  const server = http.createServer((req, res) => {
    const send = (code, type, body) => { res.writeHead(code, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' }); res.end(body); };
    try {
      const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p === '/data.json') return send(200, 'application/json', JSON.stringify(siteData()));
      const file = path.join(root, p === '/' ? 'index.html' : p);
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(404, 'text/plain', 'Not found');
      send(200, TYPES[path.extname(file)] || 'application/octet-stream', fs.readFileSync(file));
    } catch (e) { send(500, 'text/plain', String(e.message)); }
  });
  server.on('error', fail);
  server.listen(port, '127.0.0.1', () => done(server));
});
if (process.argv[1].endsWith('serve.mjs')) {
  const port = Number(process.env.PORT) || 4173;
  serve(port).then(() => console.log(`Fellowship Finder is running. Open http://localhost:${port}\nPress Ctrl+C to stop.`),
    e => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy. It may already be running: http://localhost:${port}` : e.message); process.exit(1); });
}
