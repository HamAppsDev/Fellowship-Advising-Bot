// Writes gaps-report.md for Melissa from data/awards.json and cache/links.json.
import fs from 'node:fs';
import { loadData } from './lib.mjs';
const { awards, meta } = loadData();
const links = fs.existsSync('cache/links.json') ? JSON.parse(fs.readFileSync('cache/links.json', 'utf8')) : {};
const blocked = Object.entries(links).filter(([, r]) => r.error || r.status >= 400);
const notes = [...awards].sort((a, b) => (a.deadline || '9').localeCompare(b.deadline || '9')).flatMap(a => a.review_notes.map(q => ({ ...q, a })));
const pick = f => notes.filter(f).map(n => `- **${n.a.name}:** ${n.text}`).join('\n');
const rest = n => n.priority !== 'urgent';
const known = o => o.status !== 'unknown';
const none = awards.filter(a => !a.deadline);
const dated = none.filter(a => a.other_dates.length), silent = none.filter(a => !a.other_dates.length);
const cell = o => known(o) ? 'stated' : '**missing**';
const from = awards.filter(a => a.citizenship.note?.startsWith('The list says who the award is for'));
const missing = k => awards.filter(a => !known(a[k])).length;
fs.writeFileSync('gaps-report.md', `# Award data: gaps and questions

For Melissa Welshans. Based on the Award Opportunities page, the Hamilton pages it links to and the International Summer Research Fellowship page, first read on ${meta.last_checked}.

We read ${awards.length} awards, ${awards.filter(a => !a.off_list).length} of them on the list: ${awards.filter(a => a.nomination_required.sources[0].text === 'Campus Nomination Required').length} listed as needing campus nomination and ${awards.filter(a => !a.off_list && a.nomination_required.sources[0].text !== 'Campus Nomination Required').length} listed as not. Where a page was silent we recorded "unknown" and did not look elsewhere.

You can answer in the spreadsheet \`awards-for-review.xlsx\`, which has these questions next to each award. If time is short, start with sections 1 and 2.

## 1. Time-sensitive: a deadline may fall within about eight weeks

${pick(n => n.priority === 'urgent' && n.a.deadline)}
${pick(n => n.priority === 'urgent' && !n.a.deadline)}

## 2. The list and the award page disagree, or a page disagrees with itself

${pick(n => rest(n) && n.type === 'contradiction' && n.priority !== 'low')}

Small wording points:

${pick(n => n.type === 'contradiction' && n.priority === 'low')}

## 3. Links to fix

${pick(n => rest(n) && n.type === 'link')}

We could not test these links because the site blocked or dropped our automatic check. They may work normally in a browser:

${blocked.map(([u, r]) => `- ${u} (${[...new Set(r.from.map(f => f.text.replace(/^(visit the|Learn more about) /, '')))].join(', ')})`).join('\n')}

## 4. Pages that look out of date

${pick(n => rest(n) && n.type === 'outdated')}

## 5. Please confirm how we read these

${pick(n => rest(n) && (n.type === 'confirm' || n.type === 'missing'))}
- **Awards described as for people "from" a place** (${from.map(a => a.name).join('; ')}): must applicants be citizens of those places, or could a U.S. citizen from there apply?

## 6. Missing deadlines

${none.length} awards have no full date on the list. None were filled in.

**${dated.length} have an award page that mentions timing, but without a year.** A date with its year would let us show these properly.

| Award | What the award page says |
|---|---|
${dated.map(a => `| ${a.name} | ${a.other_dates.map(d => d.text).join('; ')} |`).join('\n')}

**${silent.length} have no deadline information on any Hamilton page we read:** ${silent.map(a => a.name).join('; ')}.

## 7. Missing eligibility

Of ${awards.length} awards, Hamilton's pages do not state: class year for ${missing('class_years')}, citizenship for ${missing('citizenship')}, field of study for ${missing('fields_of_study')}, and minimum GPA for ${missing('gpa')}. The tool will tell students to check these and will not assume there is no restriction. GPA is left out of the table because it is missing almost everywhere.

| Award | Class year | Citizenship | Field of study |
|---|---|---|---|
${awards.filter(a => ![a.class_years, a.citizenship, a.fields_of_study].every(known)).map(a => `| ${a.name} | ${cell(a.class_years)} | ${cell(a.citizenship)} | ${cell(a.fields_of_study)} |`).join('\n')}
`);
console.log('Wrote gaps-report.md');
