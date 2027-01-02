// Cuts the award list down before the AI reads any of it. Plain code, so it costs nothing.
import { FIELD_LABEL, TAG_LABEL } from '../site/match.js';
import { knownOnly } from '../site/ai.js';

export const PURPOSES = Object.keys(TAG_LABEL), FIELDS = Object.keys(FIELD_LABEL).filter(f => f !== 'any');
export const YEARS = ['first-year', 'sophomore', 'junior', 'senior', 'recent-graduate', 'graduate-student'];
export const CITIZENSHIPS = { us: 'us_citizen', permanent_resident: 'us_permanent_resident', other: 'other_citizen' };
export const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
export const NOMINATION = ['yes', 'no'];

// Only values we know are kept from the model's form.
export const readPicks = form => ({
  purposes: knownOnly(form.purposes, PURPOSES), fields: knownOnly(form.fields, FIELDS), class_years: knownOnly(form.class_years, YEARS),
  citizenship: knownOnly(form.citizenship, Object.keys(CITIZENSHIPS)), months: knownOnly(form.months, MONTHS), nomination: knownOnly(form.nomination, NOMINATION),
});
export const anyPicked = picks => Object.values(picks).some(v => v.length);

// An award leaves the list only when its own data rules it out. Missing facts keep it in.
export function narrow(awards, p) {
  const overlap = (want, has) => !want.length || want.some(w => has.includes(w)), open = (want, value) => { const has = [].concat(value); return has.includes('unknown') || has.includes('any') || overlap(want, has); };
  return awards.filter(a => overlap(p.purposes, a.purpose_tags) && open(p.fields, a.fields_of_study.value) && open(p.class_years, a.class_years.value)
    && (!p.citizenship.length || p.citizenship.some(c => a.citizenship[CITIZENSHIPS[c]] !== 'no')) && overlap(p.nomination, [a.nomination_required.value])
    && (!p.months.length || Boolean(a.deadline) && p.months.includes(MONTHS[Number(a.deadline.slice(5, 7)) - 1])));
}

// Finds the awards a student named. Every telling word has to match, so "Churchill" never turns into a similar award.
const COMMON = new Set('the of for and in a an at to s fellowship fellowships fellow fellows scholarship scholarships scholar scholars award awards grant grants program programs prize student students international national foundation fund graduate undergraduate junior research study science education public service summer society american united states annual college'.split(' '));
const words = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[a-z0-9]+/g) || [];
export function named(awards, names) {
  const found = new Set();
  for (const name of Array.isArray(names) ? names.filter(n => typeof n === 'string').slice(0, 5) : []) {
    const all = words(name), telling = all.filter(w => !COMMON.has(w)), want = telling.length ? telling : all.filter(w => w.length > 2);
    if (!telling.length && want.length < 2) continue; // just "scholarship" names nothing
    const short = telling.length || all.length < 3 ? null : all.slice(0, 3).map(w => w[0]).join(''); // "National Science Foundation ..." is also NSF
    for (const a of awards) { const has = [...words(a.name), ...words(a.id)]; if (want.every(w => has.includes(w)) || short && has.includes(short)) found.add(a.id); }
  }
  return awards.filter(a => found.has(a.id));
}
