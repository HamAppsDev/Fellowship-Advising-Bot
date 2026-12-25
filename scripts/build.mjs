// Writes the finished static site to dist/, ready to host anywhere. Refuses to build if the data fails its checks.
// The AI stays off unless AI_ENDPOINT is set to the function's https address.
import fs from 'node:fs';
import { siteData } from './site-data.mjs';
import { loadData } from './lib.mjs';
import { checkData } from './check-data.mjs';
const { errors } = checkData(loadData());
if (errors.length) { console.error(`Not built. Fix the data first:\n${errors.join('\n')}`); process.exit(1); }
fs.rmSync('dist', { recursive: true, force: true });
fs.cpSync('site', 'dist', { recursive: true });
fs.writeFileSync('dist/data.json', JSON.stringify(siteData()));
const endpoint = process.env.AI_ENDPOINT;
if (endpoint) {
  const u = new URL(endpoint);
  if (u.protocol !== 'https:') { console.error('AI_ENDPOINT must start with https://'); process.exit(1); }
  fs.writeFileSync('dist/config.js', `export const AI_ENDPOINT = ${JSON.stringify(u.href)};\n`);
  fs.writeFileSync('dist/index.html', fs.readFileSync('dist/index.html', 'utf8').replace("connect-src 'self'", `connect-src 'self' ${u.origin}`));
}
console.log(`Built dist/ with AI ${endpoint ? 'pointing at the function' : 'off'}`);
