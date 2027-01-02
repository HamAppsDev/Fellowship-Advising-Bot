// Matching rules. Plain code, no AI, no page access, so it can be tested on its own.
// Rule of thumb: when unsure, the answer is "check", never "unlikely".

const TZ = 'America/New_York';
export const CLASS_LABEL = { any: 'any class year', 'first-year': 'first-years', sophomore: 'sophomores', junior: 'juniors', senior: 'seniors', 'recent-graduate': 'recent graduates', 'graduate-student': 'graduate students' };
export const FIELD_LABEL = { any: 'any field', arts: 'arts', humanities: 'humanities', 'social-sciences': 'social sciences', 'natural-sciences': 'natural sciences', mathematics: 'mathematics', 'computer-science': 'computer science', engineering: 'engineering', 'environmental-studies': 'environmental studies', journalism: 'journalism', 'medicine-health': 'medicine and health', 'business-law': 'business and law' };
export const TAG_LABEL = { 'graduate-study': 'Graduate study', research: 'Research', 'public-service': 'Public service', 'language-study': 'Language study', 'study-abroad': 'Study abroad', 'teaching-abroad': 'Teaching abroad', 'independent-project': 'Independent project', 'work-experience': 'Work experience', 'undergraduate-support': 'Money for college', 'arts-and-writing': 'Arts and writing' };
export const GPA_LABEL = { high: '3.7 or above', mid: '3.3 to 3.69', low: 'Below 3.3' };
const GPA_RANGE = { high: [3.7, Infinity], mid: [3.3, 3.69], low: [0, 3.29] };
const SINGULAR = { 'first-year': 'a first-year', sophomore: 'a sophomore', junior: 'a junior', senior: 'a senior', 'recent-graduate': 'a recent graduate' };
const UNDERGRAD = ['first-year', 'sophomore', 'junior', 'senior'];
const STEM = ['natural-sciences', 'mathematics', 'computer-science', 'engineering', 'environmental-studies', 'medicine-health'];

export const join = (a, w = 'and') => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')}${a.length > 2 ? ',' : ''} ${w} ${a.at(-1)}`;

// --- Dates (deadlines are Eastern time) ---
const parts = d => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(d).map(p => [p.type, Number(p.value)]));
// "2027-02-17T12:00" -> the exact moment. A date with no time lasts until the end of that day.
export function deadlineMoment(s) {
  const [date, time = '23:59'] = s.split('T'), [y, m, d] = date.split('-').map(Number), [hh, mm] = time.split(':').map(Number);
  const want = Date.UTC(y, m - 1, d, hh, mm);
  let t = want;
  for (let i = 0; i < 2; i++) { const p = parts(new Date(t)); t += want - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute); }
  return new Date(t);
}
export function timing(award, now) {
  if (!award.deadline) return { state: 'unknown' };
  const at = deadlineMoment(award.deadline);
  if (now <= at) return { state: 'upcoming', at };
  // The first campus date can pass while the full campus application is still ahead.
  const next = award.other_dates.filter(d => d.date && d.type === 'campus-application').map(d => deadlineMoment(d.date)).find(d => now <= d);
  return next ? { state: 'late', at, next } : { state: 'passed', at };
}

// --- Class year ---
// The class changes on June 1: a student graduating in 2028 counts as a (rising) senior from June 2027.
export function classesAt(gradYear, date) {
  const { year, month } = parts(date);
  const diff = gradYear - (month >= 6 ? year + 1 : year);
  if (diff >= 0) return [UNDERGRAD[3 - Math.min(diff, 3)]];
  return gradYear === year && month >= 6 ? ['senior', 'recent-graduate'] : ['recent-graduate']; // may be finishing in December
}
export function gradYearOptions(now) {
  const { year, month } = parts(now);
  const last = (month >= 6 ? year + 1 : year) + 3;
  return Array.from({ length: last - year + 1 }, (_, i) => ({ value: year + i, label: i === 0 && month >= 6 ? `${year} (this December)` : String(year + i) }));
}
const addYears = (d, n) => { const x = new Date(d); x.setUTCFullYear(x.getUTCFullYear() + n); return x; };
const listed = v => [].concat(v);
const meets = (list, classes) => classes.some(c => list.includes(c) || (list.includes('any') && UNDERGRAD.includes(c)));
const describeClass = classes => join(classes.map(c => SINGULAR[c]), 'or');
export const classText = a => a.class_years.value === 'unknown' ? null : join(listed(a.class_years.value).map(c => CLASS_LABEL[c]));

function checkClass(a, gradYear, now, time) {
  const cy = a.class_years, neutral = classText(a) ? `Open to ${classText(a)}.` : "Class year: Hamilton's page doesn't say.";
  const r = (result, text, extra) => ({ topic: 'class', result, text, neutral, ...extra });
  if (cy.value === 'unknown') return r('check', "Hamilton's page doesn't say which class years can apply.");
  const list = listed(cy.value), forWhom = `Open to ${classText(a)}.`;
  if (!gradYear) return r('check', `${forWhom} You skipped graduation year.`);
  const conflict = cy.status === 'conflict' ? ` ${cy.note || "Hamilton's pages disagree about class year."}` : '';
  if (gradYear === 'graduated') {
    if (list.some(c => ['recent-graduate', 'any', 'graduate-student'].includes(c))) return r('check', `${forWhom} Check that it fits how long ago you graduated and what you're doing now.${conflict}`);
    return r('no', `${forWhom} You've already graduated.`);
  }
  // Which class counts: at the coming deadline, at the next round if this one has passed, or now if no date is listed.
  let ref = time.state === 'upcoming' ? time.at : time.state === 'late' ? time.next : now;
  if (time.state === 'passed') { let n = 1; while ((ref = addYears(time.at, n)) < now) n++; }
  const classes = classesAt(gradYear, ref), who = describeClass(classes);
  const when = time.state === 'passed' ? `If it runs on a similar schedule next year, you'd be ${who} then.` : time.state === 'unknown' ? `You're ${who} now.` : `You'll be ${who} at the deadline.`;
  if (meets(list, classes)) return conflict ? r('check', forWhom + conflict) : r('ok', `${forWhom} ${when}`);
  const near = classes.some(c => c === 'senior' || c === 'recent-graduate');
  if (near && list.includes('recent-graduate')) return r('check', `${forWhom} You could start it after you graduate. Check whether you can apply as a senior.`);
  if (near && list.includes('graduate-student') && !cy.late_stage) return r('check', `${forWhom} Check whether you can apply before you start graduate school.`);
  if (classes.includes('recent-graduate') && list.includes('any')) return r('check', `${forWhom} ${when} Check whether graduates count.`);
  if (time.state === 'unknown') {
    const next = classesAt(gradYear, addYears(now, 1));
    if (meets(list, next)) return r('check', `${forWhom} You'd be ${describeClass(next)} next year. No deadline is listed, so check when to apply.`, { nextYear: true });
  }
  if (list.some(c => c !== 'graduate-student')) for (let n = 1; n <= 5; n++) {
    const then = addYears(ref, n), c = classesAt(gradYear, then);
    if (meets(list, c)) return r('no', `${forWhom} You could be ${describeClass(c)} for the ${parts(then).year} round.`, { later: true });
  }
  return r('no', `${forWhom} ${when}${cy.note && !conflict ? ` ${cy.note}` : ''}`);
}

// --- Citizenship ---
const CIT = { us: ['us_citizen', 'U.S. citizens'], pr: ['us_permanent_resident', 'U.S. permanent residents'], other: ['other_citizen', 'citizens of other countries'] };
export function citizenshipText(a) {
  const c = a.citizenship;
  if (c.status === 'unknown') return null;
  const pick = v => Object.values(CIT).filter(([k]) => c[k] === v).map(([, l]) => l), out = [];
  if (pick('yes').length) out.push(`Open to ${join(pick('yes'))}.`);
  if (pick('some').length) out.push(`Open to some ${join(pick('some'))}${c.countries ? `: ${c.countries}` : ''}.`);
  if (pick('unclear').length) out.push(`Unclear for ${join(pick('unclear'))}.`);
  if (pick('unknown').length) out.push(`Not stated for ${join(pick('unknown'))}.`);
  if (pick('no').length) out.push(`Not open to ${join(pick('no'), 'or')}.`);
  return out.join(' ');
}
function checkCitizenship(a, chosen) {
  const c = a.citizenship, all = citizenshipText(a);
  const neutral = all ? `Citizenship: ${all}` : "Citizenship: Hamilton's page doesn't say.";
  const r = (result, text) => ({ topic: 'citizenship', result, text, neutral });
  if (!all) return r('check', "Hamilton's page doesn't state a citizenship rule.");
  if (!chosen.length) return r(Object.values(CIT).every(([k]) => c[k] === 'yes') ? 'ok' : 'check', `${all}`);
  const yes = chosen.filter(k => c[CIT[k][0]] === 'yes');
  if (yes.length && (c.status !== 'conflict' || yes.includes('us'))) return r('ok', `Open to ${join(yes.map(k => CIT[k][1]))}.`);
  if (chosen.every(k => c[CIT[k][0]] === 'no')) return r('no', all + (c.other_citizen === 'some' ? " If you're also a citizen of one of these places, add that to your answers." : ''));
  return r('check', `${all}${c.note ? ` ${c.note}` : ''}`);
}

// --- GPA ---
// "3.0" and 3 are the same number; "A-" is our own conversion.
const asPrinted = g => Number(g.minimum_text) === g.minimum;
export const gpaText = a => a.gpa.status === 'unknown' ? null : a.gpa.minimum === null ? 'No minimum' : asPrinted(a.gpa) || a.verified ? `${a.gpa.minimum_text} minimum` : `${a.gpa.minimum_text} minimum (we read this as about ${a.gpa.minimum.toFixed(1)})`;
function checkGpa(a, range) {
  if (a.gpa.status === 'unknown') return null;
  const min = a.gpa.minimum, neutral = `GPA: ${gpaText(a)}.`, r = (result, text) => ({ topic: 'gpa', result, text, neutral });
  if (min === null) return r('ok', 'No minimum GPA.');
  const g = GPA_RANGE[range];
  if (!g) return r('check', `${neutral} You didn't give a range.`);
  if (g[0] >= min) return r('ok', `${neutral} Your range meets it.`);
  // Letter-grade cutoffs are our own conversion, so they never rule anyone out until Melissa confirms the award.
  const exact = asPrinted(a.gpa) || a.verified;
  return g[1] < min && exact ? r('no', `${neutral} Your range is below it.`) : r('check', `${neutral} Your range is near or below it. Ask before ruling it out.`);
}

// --- Field ---
export const fieldText = a => a.fields_of_study.value === 'unknown' ? null : listed(a.fields_of_study.value).includes('any') ? 'Any field' : join(listed(a.fields_of_study.value).map(f => FIELD_LABEL[f]));
function checkField(a, names, concentrations) {
  const f = a.fields_of_study;
  if (f.value === 'unknown') return null;
  const list = listed(f.value), note = f.note ? ` ${f.note}` : '';
  const neutral = `Field: ${fieldText(a)}.${note}`, r = (result, text) => ({ topic: 'field', result, text, neutral });
  if (list.includes('any')) return r('ok', `Open to any field.${note}`);
  if (!names.length || names.includes('Undecided')) return r('check', `For ${fieldText(a)}.${note}`);
  const mine = names.map(n => concentrations.find(c => c.name === n)?.fields || []);
  const have = new Set(mine.flat());
  if (list.some(x => have.has(x))) return r('ok', `For ${fieldText(a)}.${note}`);
  if (f.applies_to !== 'concentration') return r('check', `For ${fieldText(a)}. Your plans or interests may count here, not just your concentration.${note}`);
  const taught = new Set(concentrations.flatMap(c => c.fields));
  const unsure = mine.some(m => !m.length) || !list.some(x => taught.has(x)) || (list.some(x => STEM.includes(x)) && [...have].some(x => STEM.includes(x)));
  return unsure ? r('check', `For ${fieldText(a)}. Check whether your concentration counts.${note}`) : r('no', `For ${fieldText(a)}, which doesn't seem to match your concentration.`);
}

export const emptyProfile = () => ({ gradYear: null, concentrations: [], interests: [], citizenship: [], gpa: null });

// Returns the group ("fit", "check" or "unlikely") and the reasons behind it.
export function evaluate(a, p, { now, concentrations }) {
  const time = timing(a, now);
  const checks = [checkClass(a, p.gradYear, now, time), checkCitizenship(a, p.citizenship), checkGpa(a, p.gpa), checkField(a, p.concentrations, concentrations)].filter(Boolean);
  const plain = (topic, text) => ({ topic, result: 'check', text, neutral: text });
  if (a.nomination_required.value === 'unclear') checks.push(plain('nomination', a.nomination_required.note || 'Ask whether campus nomination is needed.'));
  const must = a.other_requirements.filter(r => r.kind === 'requirement');
  for (const r of must) if (r.private_check) checks.push(plain('private', `Check privately: ${r.text}.`)); else if (!r.plan) checks.push(plain('other', `${r.text}.`));
  const silent = [a.gpa.status === 'unknown' && 'a minimum GPA', a.fields_of_study.value === 'unknown' && 'a required field'].filter(Boolean);
  const no = checks.filter(c => c.result === 'no');
  return {
    award: a, time,
    group: no.length ? 'unlikely' : checks.some(c => c.result === 'check') ? 'check' : 'fit',
    later: no.length > 0 && no.every(c => c.later),
    why: checks.filter(c => c.result === 'ok'), confirm: checks.filter(c => c.result === 'check'), blockers: no,
    // Things to have or plan before applying, kept apart from what a winner has to do afterwards.
    needs: must.filter(r => r.plan && !r.after_award).map(r => r.text), after: must.filter(r => r.after_award).map(r => r.text), prefers: a.other_requirements.filter(r => r.kind === 'preference').map(r => r.text),
    silent: silent.length ? `Hamilton's page doesn't mention ${join(silent, 'or')}. Check the official site.` : null,
    interests: a.purpose_tags.filter(t => p.interests.includes(t)),
  };
}
const ORDER = { upcoming: 0, late: 0, unknown: 1, passed: 2 };
export const byDeadline = (x, y) => ORDER[x.time.state] - ORDER[y.time.state] || (x.time.next || x.time.at || 0) - (y.time.next || y.time.at || 0) || x.award.name.localeCompare(y.award.name);
export const matchAll = (awards, p, ctx) => awards.map(a => evaluate(a, p, ctx)).sort((x, y) => !!y.interests.length - !!x.interests.length || byDeadline(x, y));
