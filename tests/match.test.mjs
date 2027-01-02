import test from 'node:test';
import assert from 'node:assert/strict';
import { siteData } from '../scripts/site-data.mjs';
import { evaluate, matchAll, emptyProfile, classesAt, gradYearOptions, timing, deadlineMoment } from '../site/match.js';
import { howToApply, makeIcs, fromOfficial, shortlistText, calendarEvents, longDate } from '../site/format.js';

const { awards, concentrations, meta } = siteData();
const NOW = new Date('2026-12-25T17:00:00Z');
const get = id => awards.find(a => a.id === id);
const P = o => ({ ...emptyProfile(), ...o });
const run = (id, o, now = NOW) => evaluate(get(id), P(o), { now, concentrations });
const at = s => new Date(s);

test('Eastern deadlines, including daylight saving time', () => {
  assert.equal(deadlineMoment('2027-02-17T12:00').toISOString(), '2027-02-17T17:00:00.000Z');
  assert.equal(deadlineMoment('2026-07-01T12:00').toISOString(), '2026-07-01T16:00:00.000Z');
  assert.equal(deadlineMoment('2027-03-14T12:00').toISOString(), '2027-03-14T16:00:00.000Z');
  assert.equal(deadlineMoment('2027-10-15').toISOString(), '2027-10-16T03:59:00.000Z');
  assert.equal(longDate('2027-02-17T12:00'), 'Wednesday, February 17, 2027 at noon Eastern');
});

test('a noon deadline is open until noon Eastern and passed after', () => {
  assert.equal(timing(get('projects-for-peace'), at('2027-01-06T16:59:00Z')).state, 'upcoming');
  assert.equal(timing(get('projects-for-peace'), at('2027-01-06T17:01:00Z')).state, 'passed');
  assert.equal(timing(get('udall'), at('2027-02-03T17:01:00Z')).state, 'late'); // full application still open
  assert.equal(timing(get('udall'), at('2027-02-17T17:01:00Z')).state, 'passed');
});

test('class year follows graduation year and today', () => {
  assert.deepEqual([2027, 2028, 2029, 2030].map(y => classesAt(y, NOW)[0]), ['senior', 'junior', 'sophomore', 'first-year']);
  assert.deepEqual(classesAt(2028, at('2027-07-01T16:00:00Z')), ['senior']);
  assert.deepEqual(classesAt(2027, at('2027-07-01T16:00:00Z')), ['senior', 'recent-graduate']);
  assert.deepEqual(classesAt(2026, NOW), ['senior', 'recent-graduate']);
  assert.deepEqual(gradYearOptions(NOW).map(o => o.value), [2026, 2027, 2028, 2029, 2030]);
  assert.deepEqual(gradYearOptions(at('2027-02-01T17:00:00Z')).map(o => o.value), [2027, 2028, 2029, 2030]);
});

test('passed awards are judged for the next round', () => {
  assert.equal(run('watson', { gradYear: 2028, citizenship: ['us'] }).group, 'fit'); // junior now, senior next September
  assert.equal(run('truman', { gradYear: 2028, citizenship: ['us'] }).group, 'unlikely'); // junior now, but this year's date has passed
  assert.equal(run('truman', { gradYear: 2029, citizenship: ['us'] }).group, 'fit');
  assert.equal(run('fulbright-us-student', { gradYear: 2027, citizenship: ['us'], concentrations: ['History'] }).group, 'fit'); // as a recent graduate
  assert.equal(run('marshall', { gradYear: 2029, citizenship: ['us'], gpa: 'high' }).later, true);
});

test('skipped answers and unknown rules never rule an award out', () => {
  assert.equal(matchAll(awards, emptyProfile(), { now: NOW, concentrations }).filter(r => r.group === 'unlikely').length, 0);
  for (const a of awards) for (const gradYear of [2026, 2027, 2028, 2029, 2030, 'graduated']) for (const c of ['us', 'pr', 'other']) for (const conc of ['History', 'Physics']) {
    const r = evaluate(a, P({ gradYear, citizenship: [c], concentrations: [conc], gpa: 'low' }), { now: NOW, concentrations }), topics = r.blockers.map(b => b.topic);
    if (a.class_years.value === 'unknown') assert.ok(!topics.includes('class'), a.id);
    if (a.gpa.status === 'unknown') assert.ok(!topics.includes('gpa'), a.id);
    if (a.fields_of_study.value === 'unknown') assert.ok(!topics.includes('field'), a.id);
    const key = { us: 'us_citizen', pr: 'us_permanent_resident', other: 'other_citizen' }[c];
    assert.equal(topics.includes('citizenship'), a.citizenship[key] === 'no', `${a.id} ${c}`);
    if (r.group === 'fit') assert.ok(a.class_years.value !== 'unknown' && a.citizenship.status !== 'unknown', a.id);
  }
});

test('adding a citizenship never makes a result worse', () => {
  const rank = { unlikely: 0, check: 1, fit: 2 };
  for (const a of awards) for (const [x, y] of [['us', 'other'], ['pr', 'other'], ['us', 'pr']]) {
    const g = c => rank[evaluate(a, P({ gradYear: 2027, citizenship: c }), { now: NOW, concentrations }).group];
    assert.ok(g([x, y]) >= Math.max(g([x]), g([y])), a.id);
  }
  assert.equal(run('american-scandinavian-foundation', { gradYear: 2027, citizenship: ['us', 'other'] }).group, 'check');
});

test('GPA cutoffs', () => {
  const us = { gradYear: 2028, citizenship: ['us'] }, topic = (id, gpa) => ['why', 'confirm', 'blockers'].find(k => run(id, { ...us, gpa })[k].some(c => c.topic === 'gpa'));
  assert.deepEqual(['high', 'mid', 'low', null].map(g => topic('marshall', g)), ['why', 'confirm', 'confirm', 'confirm']); // "A-" is our conversion
  assert.deepEqual(['high', 'mid', 'low'].map(g => topic('st-andrews-society', g)), ['why', 'why', 'confirm']);
  assert.deepEqual(['high', 'mid', 'low'].map(g => topic('uncf-merck', g)), ['why', 'why', 'blockers']); // 3.3 is printed as a number
});

test('concentration rules out an award only when the source says concentration', () => {
  const g = c => run('goldwater', { concentrations: [c] }).blockers.length;
  assert.deepEqual(['Philosophy', 'Biology', 'Computer Science', 'Interdisciplinary Concentration', 'Undecided'].map(g), [1, 0, 0, 0, 0]);
  assert.equal(run('beinecke', { gradYear: 2028, citizenship: ['us'], concentrations: ['Physics'] }).group, 'check');
});

test('summer research: rising juniors and seniors, any citizenship, two campus dates', () => {
  const g = (gradYear, now) => run('isrf', { gradYear, citizenship: ['other'], concentrations: ['Music'] }, now);
  assert.deepEqual([2028, 2029, 2030].map(y => g(y).group), ['fit', 'fit', 'unlikely']); assert.equal(g(2030).later, true);
  assert.match(g(2027).blockers[0].text, /not graduate before December 2027/); // someone finishing that December can see the exact rule
  assert.equal(timing(get('isrf'), at('2027-02-10T17:01:00Z')).state, 'late'); assert.equal(timing(get('isrf'), at('2027-02-22T17:01:00Z')).state, 'passed');
});

test('Goldwater follows what the fellowships office told us', () => {
  const g = (citizenship, gpa) => run('goldwater', { gradYear: 2029, concentrations: ['Biology'], citizenship: [citizenship], gpa }).group;
  assert.deepEqual([g('us', 'high'), g('pr', 'high'), g('other', 'high'), g('us', 'low')], ['fit', 'check', 'unlikely', 'check']); // "below 3.3" can still be above 3.0
  assert.equal(run('goldwater', { gpa: 'mid' }).why.find(c => c.topic === 'gpa').text, 'GPA: 3.0 minimum. Your range meets it.');
});

test('sensitive requirements are notes for the student, not questions', () => {
  assert.ok(run('gilman', { gradYear: 2029, citizenship: ['us'] }).confirm.some(c => c.text === 'Check privately: Requires a Pell Grant.'));
  for (const a of awards) if (a.other_requirements.some(r => r.private_check && r.kind === 'requirement')) assert.notEqual(run(a.id, { gradYear: 2028, citizenship: ['us'], gpa: 'high' }).group, 'fit', a.id);
});

test('calendar file has only listed, upcoming dates in the right zone', () => {
  const hamilton = awards.filter(a => a.deadline_source?.from !== 'official-site' && !a.other_dates.some(fromOfficial));
  const ics = makeIcs(hamilton, NOW), flat = ics.replace(/\r\n /g, '');
  assert.equal(calendarEvents(hamilton, NOW).length, 7);
  assert.equal((flat.match(/BEGIN:VEVENT/g) || []).length, 7);
  assert.deepEqual(flat.match(/DTSTART:\S+/g).sort(), ['DTSTART:20270106T170000Z', 'DTSTART:20270203T170000Z', 'DTSTART:20270210T170000Z', 'DTSTART:20270217T170000Z', 'DTSTART:20270217T170000Z', 'DTSTART:20270222T170000Z', 'DTSTART:20270303T170000Z']);
  assert.ok(ics.split('\r\n').every(l => Buffer.byteLength(l) <= 75));
  assert.match(flat, /not the final application deadline/);
});

test('dates from an official site are used, and are never credited to Hamilton', () => {
  const text = id => shortlistText([run(id, {}, NOW)], P({}), {}, meta, NOW);
  assert.match(text('mandela-rhodes'), /Award deadline: Wednesday, April 14, 2027 at 5:59 PM Eastern/);
  assert.match(text('joint-japan-world-bank'), /Application window 2 closes: Friday, May 21, 2027/);
  assert.match(text('davis-putter'), /From the official site: April 1 each year\./);
  for (const a of awards.filter(a => a.deadline_source?.from === 'official-site')) assert.doesNotMatch(text(a.id), /Hamilton's page says/, a.id);
  assert.ok(calendarEvents(awards, NOW).some(e => e.a.id === 'samuel-huntington' && e.date === '2027-02-09'));
});

test('GPA and citizenship stay out of the shortlist unless added', () => {
  const rows = p => awards.map(a => evaluate(a, p, { now: NOW, concentrations }));
  const base = { gradYear: 2028, concentrations: ['Biology'] };
  const text = (p, inc) => shortlistText(rows(P({ ...base, ...p })), P({ ...base, ...p }), inc, meta, NOW);
  const off = { gpa: false, citizenship: false };
  assert.doesNotMatch(text({ gpa: 'low', citizenship: ['pr'] }, off), /Your range|GPA: Below|Citizenship: U\.S\. perm/);
  assert.match(text({ gpa: 'low', citizenship: ['pr'] }, { gpa: true, citizenship: true }), /GPA: Below 3\.3[\s\S]*Citizenship: U\.S\. permanent resident/);
});

test('a second campus date that has gone by is marked as passed', () => {
  const text = now => shortlistText([run('goldwater', {}, now)], P({}), {}, meta, now);
  assert.match(text(NOW), /Full campus application: Wednesday, December 2, 2026 at noon Eastern \(passed\)/);
  assert.match(text(at('2026-11-25T17:00:00Z')), /December 2, 2026 at noon Eastern\r\n/);
});

test('public data leaves out internal review questions', () => assert.doesNotMatch(JSON.stringify(siteData()), /review_notes|melissa_edits/));

test('every award has steps, a main button that goes somewhere, and no button to a link known to be wrong', () => {
  for (const a of awards) for (const now of [NOW, at('2027-02-05T17:00:00Z'), at('2027-06-05T17:00:00Z')]) {
    const how = howToApply(a, timing(a, now), now), url = { official: a.official_url, hamilton: a.hamilton_url, meet: meta.compass_url }; assert.ok(how.steps.length, a.id);
    for (const [, , to] of how.steps) if (to) { assert.ok(url[to], `${a.id} ${to}`); assert.ok(to !== 'official' || !a.link_problem, a.id); }
    if (a.nomination_required.value !== 'no') assert.equal(how.main, 'meet', a.id);
  }
  for (const a of awards) for (const r of a.other_requirements) if (r.after_award) assert.ok(r.plan, a.id);
});
