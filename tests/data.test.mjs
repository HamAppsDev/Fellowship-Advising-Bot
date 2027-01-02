import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { loadData } from '../scripts/lib.mjs';
import { checkData } from '../scripts/check-data.mjs';
import { exportSheet, importSheet } from '../scripts/sheet.mjs';

const data = loadData();
const get = (d, id) => d.awards.find(a => a.id === id);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-'));
test.after(() => fs.rmSync(dir, { recursive: true }));
async function edited(name, fn) {
  const f = path.join(dir, name + '.xlsx');
  await exportSheet(data, f);
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(f);
  const ws = wb.getWorksheet('Awards'), col = {};
  ws.getRow(1).eachCell((c, i) => col[c.value] = i);
  const rowOf = id => { let r; ws.eachRow(x => { if (x.getCell(1).value === id) r = x; }); return r; };
  fn({ ws, set: (id, h, v) => { assert.ok(col[h], h); rowOf(id).getCell(col[h]).value = v; }, col });
  await wb.xlsx.writeFile(f);
  return importSheet(data, f);
}

test('data passes every check', () => assert.deepEqual(checkData(data).errors, []));

test('checker catches wrong deadlines, invented quotes, bad values and missing awards', () => {
  const breaks = {
    'deadline differs': d => { get(d, 'beinecke').deadline = '2027-02-18T12:00'; },
    'quote not on page': d => { get(d, 'marshall').gpa.sources[0].text = 'Minimum GPA of B required'; },
    'is not allowed': d => { get(d, 'truman').class_years.value = ['juniors']; },
    'links back': d => { get(d, 'roothbert').official_url = data.meta.source_page; },
    'no source': d => { get(d, 'udall').citizenship.sources = []; },
    'not in the data': d => { d.awards.splice(3, 1); },
    'must be yes or no': d => { get(d, 'jet').nomination_required.value = 'unclear'; },
    'nomination_required differs': d => { get(d, 'microsoft').nomination_required.value = 'yes'; },
    'disagree': d => { get(d, 'microsoft').deadline_type = 'external'; },
    'only dates may come': d => { get(d, 'udall').citizenship.sources = [{ ...get(d, 'jet').deadline_source }]; },
    'needs text, url and checked': d => { delete get(d, 'jet').deadline_source.checked; },
  };
  for (const [want, fn] of Object.entries(breaks)) {
    const d = structuredClone(data); fn(d);
    assert.ok(checkData(d).errors.some(e => e.includes(want)), want);
  }
});

test('an untouched spreadsheet changes nothing', async () => {
  const r = await edited('same', () => {});
  assert.deepEqual([r.changes, r.errors, r.absent], [[], [], []]);
  assert.deepEqual(r.data, data);
});

test('spreadsheet corrections come through, are credited to Melissa, and touch nothing else', async () => {
  const r = await edited('fix', ({ ws, set }) => {
    set('goldwater', 'U.S. citizens can apply?', 'yes');
    set('goldwater', 'Checked and correct?', 'yes');
    set('jet', 'Deadline date', new Date('2027-11-15T00:00:00Z'));
    set('american-scandinavian-foundation', 'Deadline date', '10/15/2027');
    set('elie-wiesel-prize', 'Class years', 'junior, senior');
    set('marshall', 'Minimum GPA (number, none, or unknown)', 3.5);
    ws.addRow(['', 'Example New Award']);
    const n = ws.rowCount; ws.getRow(n).getCell(ws.getRow(1).values.indexOf('Campus nomination needed?')).value = 'no'; ws.getRow(n).getCell(18).value = 'research'; ws.getRow(n).getCell(19).value = 'Example.';
  });
  assert.deepEqual(r.errors, []);
  assert.equal(get(r.data, 'goldwater').citizenship.us_citizen, 'yes');
  assert.equal(get(r.data, 'goldwater').citizenship.sources[0].from, 'melissa');
  assert.equal(get(r.data, 'goldwater').verified_by_melissa, true);
  assert.equal(get(r.data, 'jet').deadline, '2027-11-15');
  assert.equal(get(r.data, 'jet').deadline_type, 'external');
  assert.equal(get(r.data, 'american-scandinavian-foundation').deadline, '2027-10-15');
  assert.deepEqual(get(r.data, 'elie-wiesel-prize').class_years.value, ['junior', 'senior']);
  assert.equal(get(r.data, 'marshall').gpa.minimum, 3.5);
  assert.equal(get(r.data, 'example-new-award').added_by_melissa, true);
  const touched = ['goldwater', 'jet', 'american-scandinavian-foundation', 'elie-wiesel-prize', 'marshall', 'example-new-award'];
  assert.deepEqual(r.data.awards.filter(a => !touched.includes(a.id)), data.awards.filter(a => !touched.includes(a.id)));
});

test('spreadsheet mistakes are reported instead of saved', async () => {
  const r = await edited('bad', ({ set }) => {
    set('jet', 'Deadline date', '2027-02-30'); set('truman', 'Class years', 'juniors');
    set('udall', 'U.S. citizens can apply?', 'maybe'); set('epik', 'Other requirements (one per line)', 'Native speaker');
  });
  assert.equal(r.errors.length, 4, r.errors.join('\n'));
});

test('an award needs nomination or it does not, and its own page wins over the list', () => {
  for (const a of data.awards) assert.match(a.nomination_required.value, /^(yes|no)$/, a.id);
  for (const id of ['daad-german-study', 'uncf-merck']) assert.equal(get(data, id).nomination_required.value, 'yes');
});
