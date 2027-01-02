// Checks data/awards.json: allowed values, quotes really on the cited page, and list-page fields matching the source.
// Fields Melissa corrected (melissa_edits) are not compared with the website.
import { LIST_URL, DATA, CLASS_YEARS, CITIZEN, FIELDS, TAGS, DEADLINE_TYPES, loadData, listRows, pageText, parseListDate, norm } from './lib.mjs';

export function checkData(data, { rows = listRows() } = {}) {
  const e = [], text = {}, ids = new Set();
  const page = u => text[u] ??= pageText(u);
  const byName = new Map(rows.map(r => [r.name, r]));
  let quotes = 0;
  for (const a of data.awards) {
    const err = m => e.push(`${a.id}: ${m}`), edited = f => a.melissa_edits?.includes(f);
    if (!/^[a-z0-9-]+$/.test(a.id) || ids.has(a.id)) err('missing or duplicate id');
    ids.add(a.id);
    if (!a.name || !a.description) err('missing name or description');
    const vocab = (v, ok, f) => { if (v !== 'unknown') for (const x of [].concat(v)) if (!ok.includes(x)) err(`${f}: "${x}" is not allowed`); };
    vocab(a.class_years.value, CLASS_YEARS, 'class_years'); vocab(a.fields_of_study.value, FIELDS, 'fields_of_study'); vocab(a.purpose_tags, TAGS, 'purpose_tags');
    for (const k of ['us_citizen', 'us_permanent_resident', 'other_citizen']) if (!CITIZEN.includes(a.citizenship[k])) err(`citizenship.${k}: "${a.citizenship[k]}"`);
    if (!['yes', 'no'].includes(a.nomination_required.value)) err('nomination_required must be yes or no');
    if (!DEADLINE_TYPES.includes(a.deadline_type)) err('deadline_type');
    if (a.deadline && !/^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$/.test(a.deadline)) err('deadline format');
    if (!!a.deadline !== (a.deadline_type !== 'unknown')) err('deadline and deadline_type disagree');
    if (!a.purpose_tags.length) err('no purpose tag');
    for (const [k, u] of [['official_url', a.official_url], ['hamilton_url', a.hamilton_url]]) if (u && (!/^https?:\/\//.test(u) || u.startsWith(LIST_URL))) err(`${k} is invalid or links back to the list`);
    // Every known value needs a source, and every quote must be on its page.
    const parts = { nomination_required: a.nomination_required, class_years: a.class_years, citizenship: a.citizenship, gpa: a.gpa, fields_of_study: a.fields_of_study };
    a.other_requirements.forEach((r, i) => parts[`other_requirements ${i + 1}`] = r);
    a.other_dates.forEach((d, i) => parts[`other_dates ${i + 1}`] = d);
    if (a.deadline) parts.deadline = { sources: [a.deadline_source] };
    for (const [f, p] of Object.entries(parts)) {
      if (p.status !== 'unknown' && !p.sources?.length) err(`${f}: no source`);
      for (const s of p.sources || []) {
        if (s.from === 'melissa') continue;
        // Dates from an award's own site are not cached, so only their form is checked. Nothing else may use that source.
        if (s.from === 'official-site') {
          if (!/^(deadline$|other_dates )/.test(f)) err(`${f}: only dates may come from an official site`);
          if (!s.text || !/^https:\/\//.test(s.url || '') || !/^\d{4}-\d\d-\d\d$/.test(s.checked || '')) err(`${f}: official-site source needs text, url and checked date`);
          continue;
        }
        quotes++;
        if (!s.url || !page(s.url).includes(norm(s.text))) err(`${f}: quote not on page: "${s.text}"`);
      }
    }
    const r = byName.get(a.name);
    if (!r) { if (!edited('name') && !a.added_by_melissa && !a.off_list) err('not on the list page'); continue; }
    byName.delete(a.name);
    const same = (f, got, want) => { if (!edited(f) && got !== want) err(`${f} differs from list page: "${got}" / "${want}"`); };
    same('description', a.description, r.description);
    // An award's own page wins over the list when it says Hamilton must nominate.
    const pageSaysYes = a.nomination_required.value === 'yes' && a.nomination_required.sources.some(s => s.url === a.hamilton_url && /^Nomination by Hamilton College (is )?required/.test(s.text));
    if (!pageSaysYes) same('nomination_required', a.nomination_required.value, r.nomination);
    if (r.deadline_text || (!edited('deadline') && a.deadline_source?.from !== 'official-site')) same('deadline', a.deadline, r.deadline_text ? parseListDate(r.deadline_text) : null);
    if (!edited('class_years') && !a.class_years.sources.some(s => s.text === r.class_text)) err('class year text differs from list page');
  }
  for (const n of byName.keys()) if (!data.awards.some(a => a.melissa_edits?.includes('name'))) e.push(`On the list page but not in the data: ${n}`);
  return { errors: e, quotes, count: data.awards.length };
}
if (process.argv[1].endsWith('check-data.mjs')) {
  const r = checkData(loadData());
  console.log(r.errors.join('\n') || 'No problems found.');
  console.log(`${r.count} awards, ${r.quotes} quotes checked, ${r.errors.length} errors`);
  process.exit(r.errors.length ? 1 : 0);
}
