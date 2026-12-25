// Checks whether outside links on the list and detail pages open. Records status and page title only;
// no award facts are taken from outside sites. Writes cache/links.json. Takes under a minute.
import fs from 'node:fs';
import * as cheerio from 'cheerio';
const index = JSON.parse(fs.readFileSync('cache/index.json', 'utf8'));
const found = new Map();
for (const [page, { file }] of Object.entries(index)) {
  const $ = cheerio.load(fs.readFileSync(`cache/${file}`, 'utf8'));
  const list = page.endsWith('/national-awards');
  if (page.includes('/levitt')) continue;
  $(list ? 'table.typography_table a' : '.primary_content_cell .typography a').each((_, a) => {
    const href = $(a).attr('href');
    if (!href) return;
    let u; try { u = new URL(href.trim(), page); } catch { return; }
    if (!/^http/.test(u.protocol) || u.hostname.endsWith('hamilton.edu')) return;
    const clean = u.hostname.includes('schwarzman') ? u.origin + u.pathname : u.href;
    if (!found.has(clean)) found.set(clean, []);
    found.get(clean).push({ page: page.split('/').pop(), text: $(a).text().trim() });
  });
}
const out = {};
const queue = [...found];
await Promise.all(Array.from({ length: 12 }, async () => {
  for (let j; (j = queue.shift());) {
    const [url, from] = j;
    const r = { from };
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; link-check/1.0)' } });
      r.status = res.status; r.final_url = res.url;
      r.title = cheerio.load(await res.text())('title').first().text().replace(/\s+/g, ' ').trim().slice(0, 100);
    } catch (e) { r.error = e.cause?.code || e.name; }
    out[url] = r;
  }
}));
fs.writeFileSync('cache/links.json', JSON.stringify(out, null, 2));
for (const [u, r] of Object.entries(out).sort())
  console.log(`${r.status || r.error} | ${u} | ${r.final_url && r.final_url !== u ? '-> ' + r.final_url.slice(0, 110) : ''} | ${r.title || ''} | ${r.from.map(f => f.page + ':' + f.text).join('; ').slice(0, 110)}`);
