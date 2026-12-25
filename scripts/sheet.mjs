// Spreadsheet for Melissa. node scripts/sheet.mjs export | import <file.xlsx> [--save]
// Import shows every change first and writes only with --save, and only if the result passes the checks.
import ExcelJS from 'exceljs';
import { CLASS_YEARS, CITIZEN, FIELDS, TAGS, loadData, saveData } from './lib.mjs';
import { checkData } from './check-data.mjs';
export const FILE = 'data/awards-for-review.xlsx';
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const lines = s => s.split(/\n/).map(x => x.trim()).filter(Boolean);
const list = s => s.split(/[,\n]/).map(x => x.trim().toLowerCase()).filter(Boolean);
const oneOf = (v, ok) => { const x = v.trim().toLowerCase(); if (!ok.includes(x)) throw new Error(`"${v}" must be one of: ${ok.join(', ')}`); return x; };
const manyOf = (v, ok) => { const x = list(v); if (x.length === 1 && x[0] === 'unknown') return 'unknown'; if (!x.length) throw new Error('cannot be blank; use "unknown"'); return x.map(y => oneOf(y, ok)); };
const src = () => [{ text: `Corrected by Melissa Welshans, ${today()}`, url: null, from: 'melissa' }];
const fixed = (o, value) => { const { note, ...rest } = o; return { ...rest, value, status: value === 'unknown' ? 'unknown' : 'stated', sources: value === 'unknown' ? [] : src() }; };
const cit = (label, key) => ({ h: label, w: 14, f: 'citizenship', pick: CITIZEN, get: a => a.citizenship[key], set: (a, v) => {
  const { note, ...c } = a.citizenship; c[key] = oneOf(v, CITIZEN);
  c.status = ['us_citizen', 'us_permanent_resident', 'other_citizen'].every(k => c[k] === 'unknown') ? 'unknown' : 'stated'; c.sources = c.status === 'unknown' ? [] : src(); a.citizenship = c; } });
const url = v => { if (!v) return null; if (!/^https?:\/\/\S+$/.test(v)) throw new Error('must be a full web address starting with http'); return v; };
const deadlineParts = a => (a.deadline || '').split('T');
function setDeadline(a, date, time) {
  if (!date) { a.deadline = null; a.deadline_type = 'unknown'; a.deadline_source = null; return; }
  const us = date.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (us) date = `${us[3]}-${us[1].padStart(2, 0)}-${us[2].padStart(2, 0)}`;
  const d = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || isNaN(d) || d.toISOString().slice(0, 10) !== date) throw new Error('date must look like 2027-02-17 or 2/17/2027');
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('time must look like 12:00 or 17:00');
  a.deadline = time ? `${date}T${time}` : date; a.deadline_source = src()[0];
  if (a.deadline_type === 'unknown') a.deadline_type = a.nomination_required.value === 'yes' ? 'campus-intent-to-apply' : 'external';
}
const KIND = { 'MUST': ['requirement'], 'MUST (private)': ['requirement', 1], 'PREFERRED': ['preference'], 'PREFERRED (private)': ['preference', 1] };
const kindOf = r => (r.kind === 'requirement' ? 'MUST' : 'PREFERRED') + (r.private_check ? ' (private)' : '');
const COLS = [
  { h: 'ID (do not change)', w: 22, lock: 1, get: a => a.id },
  { h: 'Award', w: 28, f: 'name', get: a => a.name, set: (a, v) => { if (!v) throw new Error('cannot be blank'); a.name = v; } },
  { h: 'Checked and correct?', w: 12, pick: ['yes', 'no'], get: a => a.verified_by_melissa ? 'yes' : 'no', set: (a, v) => { a.verified_by_melissa = oneOf(v, ['yes', 'no']) === 'yes'; if (a.verified_by_melissa) a.last_checked = today(); } },
  { h: 'Our questions for you', w: 50, lock: 1, get: a => a.review_notes.map(q => `- ${q.text}`).join('\n') },
  { h: 'Campus nomination needed?', w: 13, f: 'nomination_required', pick: ['yes', 'no', 'unclear'], get: a => a.nomination_required.value, set: (a, v) => { a.nomination_required = fixed(a.nomination_required, oneOf(v, ['yes', 'no', 'unclear'])); } },
  { h: 'Deadline date', w: 13, f: 'deadline', get: a => deadlineParts(a)[0] || '', set: (a, v) => setDeadline(a, v, deadlineParts(a)[1]) },
  { h: 'Deadline time (Eastern, 24-hour)', w: 13, f: 'deadline', get: a => deadlineParts(a)[1] || '', set: (a, v) => { if (!a.deadline) { if (v) throw new Error('add a deadline date too'); return; } setDeadline(a, deadlineParts(a)[0], v); } },
  { h: 'What kind of deadline?', w: 22, f: 'deadline_type', pick: ['campus-intent-to-apply', 'external', 'unknown'], get: a => a.deadline_type, set: (a, v) => { a.deadline_type = oneOf(v, ['campus-intent-to-apply', 'external', 'unknown']); } },
  { h: 'Other dates on Hamilton pages', w: 36, lock: 1, get: a => a.other_dates.map(d => `- ${d.type.replace(/-/g, ' ')}: ${d.date ? d.date.replace('T', ' ') + ', ' : ''}${d.text}`).join('\n') },
  { h: 'Class years', w: 22, f: 'class_years', get: a => [].concat(a.class_years.value).join(', '), set: (a, v) => { a.class_years = fixed(a.class_years, manyOf(v, CLASS_YEARS)); } },
  cit('U.S. citizens can apply?', 'us_citizen'), cit('U.S. permanent residents?', 'us_permanent_resident'), cit('Citizens of other countries?', 'other_citizen'),
  { h: 'Which countries?', w: 28, f: 'citizenship', get: a => a.citizenship.countries || '', set: (a, v) => { a.citizenship = { ...a.citizenship, countries: v || undefined, sources: src() }; if (a.citizenship.status === 'unknown') a.citizenship.status = 'stated'; } },
  { h: 'Minimum GPA (number, none, or unknown)', w: 14, f: 'gpa', get: a => a.gpa.minimum === null ? 'none' : String(a.gpa.minimum), set: (a, v) => {
    const x = v.toLowerCase(), n = Number(x);
    if (x !== 'unknown' && x !== 'none' && !(n > 0 && n <= 4.3)) throw new Error('must be a number like 3.3, "none" or "unknown"');
    a.gpa = x === 'unknown' ? { minimum: 'unknown', minimum_text: 'unknown', status: 'unknown', sources: [] } : { minimum: x === 'none' ? null : n, minimum_text: x === 'none' ? 'No minimum' : v, status: 'stated', sources: src() }; } },
  { h: 'Fields of study', w: 28, f: 'fields_of_study', get: a => [].concat(a.fields_of_study.value).join(', '), set: (a, v) => { a.fields_of_study = fixed(a.fields_of_study, manyOf(v, FIELDS)); if (a.fields_of_study.applies_to === 'unknown' && v !== 'unknown') a.fields_of_study.applies_to = 'concentration'; } },
  { h: 'Other requirements (one per line)', w: 55, f: 'other_requirements', get: a => a.other_requirements.map(r => `${kindOf(r)}: ${r.text}`).join('\n'), set: (a, v) => {
    a.other_requirements = lines(v).map(l => {
      const m = l.match(/^(MUST|PREFERRED)( \(private\))?:\s*(.+)$/i); if (!m) throw new Error(`each line must start with MUST: or PREFERRED: ("${l.slice(0, 40)}")`);
      const key = m[1].toUpperCase() + (m[2] ? ' (private)' : ''), [kind, priv] = KIND[key];
      return a.other_requirements.find(r => kindOf(r) === key && r.text === m[3]) || { kind, text: m[3], ...(priv ? { private_check: true } : {}), sources: src() };
    }); } },
  { h: 'Our purpose labels', w: 26, get: a => a.purpose_tags.join(', '), set: (a, v) => { a.purpose_tags = [].concat(manyOf(v, TAGS)); } },
  { h: 'Description', w: 60, f: 'description', get: a => a.description, set: (a, v) => { a.description = v; } },
  { h: 'Official website', w: 34, f: 'official_url', get: a => a.official_url || '', set: (a, v) => { a.official_url = url(v); delete a.link_problem; } },
  { h: 'Hamilton page', w: 34, f: 'hamilton_url', get: a => a.hamilton_url || '', set: (a, v) => { a.hamilton_url = url(v); } },
  { h: 'Wording this came from', w: 70, lock: 1, get: a => [['Class year', a.class_years], ['Citizenship', a.citizenship], ['GPA', a.gpa], ['Fields', a.fields_of_study], ...a.other_requirements.map(r => ['Requirement', r])].filter(([, o]) => o.sources?.length).map(([l, o]) => `${l}: ${o.sources.map(s => `"${s.text}"`).join(' / ')}`).join('\n') },
];

export async function exportSheet(data, file = FILE) {
  const wb = new ExcelJS.Workbook();
  const help = wb.addWorksheet('How to use');
  help.getColumn(1).width = 110;
  [ 'Fellowship Finder: award data for review', '', 'Go to the "Awards" tab. Each row is one award, and awards with questions for you are listed first.',
    'White columns can be edited. Gray columns are for reference, and changes there are ignored.', 'When a row is right, set "Checked and correct?" to yes.',
    '"unknown" means Hamilton\'s pages do not say. Please replace it if you know the answer, or leave it.',
    '"unclear" means the page says something we could not interpret with confidence.', 'Citizenship: "some" means only certain countries. List them under "Which countries?".',
    'Requirements: start each line with MUST: or PREFERRED:. Use MUST (private): for topics the tool should never ask about, such as Pell Grants or ancestry.',
    'New award: add a row at the bottom and leave the ID blank. To remove an award, tell HamApps; deleting the row does not remove it.',
    `Class years: ${CLASS_YEARS.join(', ')}`, `Fields of study: ${FIELDS.join(', ')}`, `Purpose labels: ${TAGS.join(', ')}`,
    'When you finish, save the file and send it back to HamApps. We load it, check it, and show you what changed.',
  ].forEach((t, i) => { const c = help.getCell(i + 1, 1); c.value = t; c.alignment = { wrapText: true, vertical: 'top' }; if (!i) c.font = { bold: true, size: 14 }; });
  const ws = wb.addWorksheet('Awards', { views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }] });
  ws.columns = COLS.map(c => ({ header: c.h, width: c.w }));
  const rank = a => Math.min(9, ...a.review_notes.map(q => ['urgent', 'high', 'normal', 'low'].indexOf(q.priority)));
  [...data.awards].sort((a, b) => rank(a) - rank(b)).forEach(a => ws.addRow(COLS.map(c => c.get(a))));
  ws.eachRow((row, n) => COLS.forEach((c, i) => {
    const cell = row.getCell(i + 1); cell.numFmt = '@';
    cell.alignment = { wrapText: true, vertical: 'top' };
    if (n === 1) { cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F3A5F' } }; }
    else {
      if (c.lock) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEDEDED' } };
      if (c.pick) cell.dataValidation = { type: 'list', allowBlank: false, formulae: [`"${c.pick.join(',')}"`], showErrorMessage: true };
    }
  }));
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLS.length } };
  await wb.xlsx.writeFile(file);
}

const cellText = v => {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (v.richText) return v.richText.map(t => t.text).join('').trim();
  if (typeof v === 'object') return String(v.text?.richText ? v.text.richText.map(t => t.text).join('') : v.text ?? v.result ?? '').trim();
  return String(v).replace(/\r/g, '').trim();
};
export async function importSheet(data, file) {
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(file);
  const ws = wb.getWorksheet('Awards'); if (!ws) throw new Error('No "Awards" tab in this file');
  const pos = {}; ws.getRow(1).eachCell((c, i) => pos[cellText(c.value)] = i);
  const missing = COLS.filter(c => !pos[c.h]).map(c => c.h); if (missing.length) throw new Error(`Missing columns: ${missing.join('; ')}`);
  const out = structuredClone(data), changes = [], errors = [], seen = new Set();
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const val = c => { let raw = row.getCell(pos[c.h]).value;
      // Excel sometimes stores dates and times as plain numbers (days since 1899-12-30).
      if (typeof raw === 'number' && (c.h === 'Deadline date' || c.h.startsWith('Deadline time'))) raw = new Date(Math.round((raw - 25569) * 86400) * 1000);
      return c.h.startsWith('Deadline time') && raw instanceof Date ? raw.toISOString().slice(11, 16) : cellText(raw); };
    if (COLS.every(c => !val(c))) return;
    const id = val(COLS[0]), name = val(COLS[1]);
    let a = out.awards.find(x => x.id === id);
    if (id && (!a || seen.has(id))) return errors.push(`Row ${n}: ${a ? 'repeated' : 'unknown'} ID "${id}"`);
    if (!a) {
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      if (!slug || out.awards.some(x => x.id === slug)) return errors.push(`Row ${n}: a new award needs a name that is not already used`);
      const u = () => ({ value: 'unknown', status: 'unknown', sources: [] });
      a = { id: slug, name: '', description: '', official_url: null, hamilton_url: null, nomination_required: { value: 'unclear', status: 'stated', sources: src() }, deadline: null, deadline_type: 'unknown', deadline_source: null, other_dates: [], class_years: u(), citizenship: { us_citizen: 'unknown', us_permanent_resident: 'unknown', other_citizen: 'unknown', status: 'unknown', sources: [] }, gpa: { minimum: 'unknown', minimum_text: 'unknown', status: 'unknown', sources: [] }, fields_of_study: { ...u(), applies_to: 'unknown' }, other_requirements: [], purpose_tags: [], review_notes: [], source_url: null, last_checked: today(), verified_by_melissa: false, added_by_melissa: true };
      out.awards.push(a); changes.push(`${name}: new award`);
    }
    seen.add(a.id);
    const before = new Map(COLS.map(c => [c, c.get(a)])); // compare with the original row, not the half-edited one
    for (const c of COLS) {
      if (c.lock) continue;
      const now = val(c), was = before.get(c);
      if (now === was || (a.added_by_melissa && !now)) continue;
      try { c.set(a, now); } catch (x) { errors.push(`Row ${n}, ${name}, "${c.h}": ${x.message}`); continue; }
      if (c.get(a) === was) continue;
      if (c.f) a.melissa_edits = [...new Set([...(a.melissa_edits || []), c.f])];
      changes.push(`${name}, ${c.h}: "${was}" -> "${c.get(a)}"`);
    }
  });
  const absent = data.awards.filter(a => !seen.has(a.id)).map(a => a.name);
  if (!errors.length) errors.push(...checkData(out).errors);
  return { data: out, changes, errors, absent };
}

if (process.argv[1].endsWith('sheet.mjs')) {
  const [, , cmd, file] = process.argv;
  if (cmd === 'export') { await exportSheet(loadData()); console.log(`Wrote ${FILE}`); }
  else if (cmd === 'import' && file) {
    const r = await importSheet(loadData(), file);
    console.log(r.changes.join('\n') || 'No changes.');
    if (r.absent.length) console.log(`Rows missing from the sheet (kept in the data): ${r.absent.join('; ')}`);
    if (r.errors.length) { console.error(`\nNothing saved. Problems:\n${r.errors.join('\n')}`); process.exit(1); }
    if (process.argv.includes('--save')) { saveData(r.data); console.log(`\nSaved ${r.changes.length} changes.`); } else console.log('\nPreview only. Add --save to keep these changes.');
  } else console.log('Usage: node scripts/sheet.mjs export | import <file.xlsx> [--save]');
}
