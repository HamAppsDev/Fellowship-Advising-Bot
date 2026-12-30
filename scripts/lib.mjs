// Shared helpers: vocabulary, cached-page reading, and list-page extraction.
import fs from 'node:fs';
import * as cheerio from 'cheerio';

export const LIST_URL = 'https://www.hamilton.edu/academics/centers/fellowships/awards/national-awards';
export const DATA = 'data/awards.json';
export const CLASS_YEARS = ['any', 'first-year', 'sophomore', 'junior', 'senior', 'recent-graduate', 'graduate-student'];
export const CITIZEN = ['yes', 'no', 'some', 'unclear', 'unknown'];
export const FIELDS = ['any', 'arts', 'humanities', 'social-sciences', 'natural-sciences', 'mathematics', 'computer-science', 'engineering', 'environmental-studies', 'journalism', 'medicine-health', 'business-law'];
export const TAGS = ['graduate-study', 'research', 'public-service', 'language-study', 'study-abroad', 'teaching-abroad', 'independent-project', 'work-experience', 'undergraduate-support', 'arts-and-writing'];
export const DEADLINE_TYPES = ['campus-intent-to-apply', 'campus-preliminary-form', 'external', 'unknown'];
// Hamilton awards with their own page that are not on the Award Opportunities list. Marked off_list in the data.
export const EXTRA_PAGES = ['https://www.hamilton.edu/academics/centers/fellowships/new-hamilton-international-summer-research-funding/international-summer-research-fellowship'];

export const norm = s => s.replace(/[\s\u00a0]+/g, ' ').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').trim();
export const loadData = () => JSON.parse(fs.readFileSync(DATA, 'utf8'));
export const saveData = d => fs.writeFileSync(DATA, JSON.stringify(d, null, 2) + '\n');

export function cachedHtml(url) {
  const index = JSON.parse(fs.readFileSync('cache/index.json', 'utf8'));
  if (!index[url]) throw new Error(`Not in cache: ${url}. Run npm run fetch.`);
  return fs.readFileSync(`cache/${index[url].file}`, 'utf8');
}
export function pageText(url) {
  const $ = cheerio.load(cachedHtml(url));
  $('script,style').remove();
  $('p,li,h1,h2,h3,h4,td,th,br,div').after(' ');
  return norm($('.page_content').text());
}
// "2/17/27 at noon" -> "2027-02-17T12:00" (Eastern; see meta.timezone)
export function parseListDate(s) {
  const m = s.match(/^(\d+)\/(\d+)\/(\d\d) at noon$/);
  if (!m) throw new Error(`Unrecognized deadline: ${s}`);
  return `20${m[3]}-${m[1].padStart(2, 0)}-${m[2].padStart(2, 0)}T12:00`;
}
export function listRows() {
  const $ = cheerio.load(cachedHtml(LIST_URL));
  const rows = [];
  $('table.typography_table').each((t, table) => $(table).find('tbody tr').each((_, tr) => {
    const td = $(tr).find('td');
    td.find('br').replaceWith(' ');
    rows.push({
      name: norm(td.eq(0).text()), href: td.eq(0).find('a').attr('href'),
      description: norm(td.eq(1).text()), class_text: norm(td.eq(2).text()),
      nomination: t === 0 ? 'yes' : 'no', deadline_text: t === 0 ? norm(td.eq(3).text()) : null,
    });
  }));
  return rows;
}
