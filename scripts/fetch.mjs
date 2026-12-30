// Downloads the awards list and the Hamilton pages it links to, once each, into cache/.
// Follows robots.txt (checked 2026-12-25: Crawl-delay 5, these paths allowed).
// To refresh, delete cache/ and run again.
import fs from 'node:fs';
import * as cheerio from 'cheerio';
import { EXTRA_PAGES } from './lib.mjs';

export const LIST_URL = 'https://www.hamilton.edu/academics/centers/fellowships/awards/national-awards';
const UA = 'Mozilla/5.0 (compatible; award-data-check/1.0)';
const DELAY_MS = 6000;
const INDEX = 'cache/index.json';
fs.mkdirSync('cache', { recursive: true });
const index = fs.existsSync(INDEX) ? JSON.parse(fs.readFileSync(INDEX, 'utf8')) : {};
let first = true;

async function get(url) {
  if (index[url]) return index[url];
  if (!first) await new Promise(r => setTimeout(r, DELAY_MS));
  first = false;
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  const file = `${new URL(url).pathname.split('/').filter(Boolean).slice(-2).join('__')}.html`;
  fs.writeFileSync(`cache/${file}`, await res.text());
  index[url] = { file, status: res.status, final_url: res.url, fetched: new Date().toISOString() };
  fs.writeFileSync(INDEX, JSON.stringify(index, null, 2));
  console.log(res.status, url, res.url === url ? '' : `-> ${res.url}`);
  return index[url];
}

const list = await get(LIST_URL);
const $ = cheerio.load(fs.readFileSync(`cache/${list.file}`, 'utf8'));
const urls = new Set();
$('table.typography_table a').each((_, a) => {
  const u = new URL($(a).attr('href'), LIST_URL);
  if (u.hostname === 'www.hamilton.edu') urls.add(u.origin + u.pathname);
});
for (const u of [...urls, ...EXTRA_PAGES]) await get(u);
console.log(`${Object.keys(index).length} pages in cache`);
