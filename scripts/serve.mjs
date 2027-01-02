// Local preview: npm start, then open http://localhost:4173. "npm run start:demo" adds the AI boxes with a stand-in.
// Only this computer can reach it, and nothing is logged.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { siteData } from './site-data.mjs';
import { demoHandler } from '../server/demo.js';
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const root = path.resolve('site');
export const serve = (port, { ai } = {}) => new Promise((done, fail) => {
  const server = http.createServer(async (req, res) => {
    const send = (code, type, body) => { res.writeHead(code, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store' }); res.end(body); };
    try {
      const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (ai && p === '/config.js') return send(200, 'text/javascript', "export const AI_ENDPOINT = '/ai';");
      if (ai && p === '/ai') {
        let body = ''; for await (const c of req) if (body.length < 1e5) body += c;
        const r = await ai({ method: req.method, body }); return send(r.status, 'application/json', JSON.stringify(r.body));
      }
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
  const demo = process.argv.includes('--demo');
  serve(port, demo ? { ai: demoHandler(siteData().awards) } : {}).then(() => console.log(`Fellowship Finder is running${demo ? ' with demo AI' : ', AI off'}. Open http://localhost:${port}\nPress Ctrl+C to stop.`),
    e => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy. It may already be running: http://localhost:${port}` : e.message); process.exit(1); });
}
