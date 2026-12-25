// Prints the main text and links of cached detail pages: node scripts/text.mjs [name-part ...]
import fs from 'node:fs';
import * as cheerio from 'cheerio';
const index = JSON.parse(fs.readFileSync('cache/index.json', 'utf8'));
const want = process.argv.slice(2);
for (const [url, { file }] of Object.entries(index)) {
  if (url.endsWith('/national-awards') || (want.length && !want.some(w => url.includes(w)))) continue;
  const $ = cheerio.load(fs.readFileSync(`cache/${file}`, 'utf8'));
  console.log(`\n##### ${url}\nTITLE: ${$('h1').first().text().trim()} | ${$('#page_description').text().trim()}`);
  const m = $('.primary_content_cell').length ? $('.primary_content_cell') : $('.page_content');
  m.find('script,style,svg,nav').remove();
  m.find('a[href]').each((_, a) => { const h = $(a).attr('href'); if (!h.startsWith('#')) $(a).append(` <${h}>`); });
  m.find('p,li,h1,h2,h3,h4,h5,tr,br,div').after('\n');
  console.log(m.text().replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim());
}
