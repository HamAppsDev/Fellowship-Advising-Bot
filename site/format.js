// Dates, calendar files and the plain-text shortlist. No page access, so it can be tested on its own.
import { classText, citizenshipText, gpaText, fieldText, deadlineMoment, join, GPA_LABEL } from './match.js';

const fmt = (d, o) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', ...o }).format(d);
export const longDate = s => {
  const d = deadlineMoment(s), day = fmt(d, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  if (!s.includes('T')) return day;
  const t = fmt(d, { hour: 'numeric', minute: '2-digit' });
  return `${day} at ${t === '12:00 PM' ? 'noon' : t} Eastern`;
};
export const plainDate = s => fmt(deadlineMoment(s), { month: 'long', day: 'numeric', year: 'numeric' });
export const datePieces = s => { const d = deadlineMoment(s); return { month: fmt(d, { month: 'short' }), day: fmt(d, { day: 'numeric' }), year: fmt(d, { year: 'numeric' }) }; };

export const DEADLINE_LABEL = { 'campus-intent-to-apply': 'Intent to apply due on campus', 'campus-preliminary-form': 'Preliminary form due on campus', external: 'Award deadline', unknown: 'Deadline' };
// Early campus steps that come before the full application.
export const isEarlyStep = type => type.startsWith('campus-') && type !== 'campus-application';
export const DATE_LABEL = { 'campus-application': 'Full campus application', national: 'National deadline', external: 'Award deadline', unspecified: 'Deadline (type not stated)' };
export const NOMINATION = { yes: 'Campus nomination required', no: 'No campus nomination', unclear: 'Nomination unclear' };

// Timing printed without a year is shown as a quote, never as a date. Very old pages are left out.
// Dates read on an award's own site are worded as such, never as Hamilton's.
export const fromOfficial = d => d?.sources?.[0]?.from === 'official-site';
export const looseDates = a => a.other_dates.filter(d => !d.date && !d.outdated).map(d => {
  const text = d.text.replace(/\s*\(no year given\)/, ''), label = DATE_LABEL[d.type];
  return { label, text, line: fromOfficial(d) ? `From the official site: ${text}.` : `${label}: Hamilton's page says “${text}” with no year.` };
});
const dateLabel = d => fromOfficial(d) ? d.text : DATE_LABEL[d.type];
export const fixedDates = (a, now) => a.other_dates.filter(d => d.date).map(d => ({ date: d.date, text: `${dateLabel(d)}: ${longDate(d.date)}${now > deadlineMoment(d.date) ? ' (passed)' : ''}` }));

export function nextStep(a, time) {
  const nom = a.nomination_required.value;
  if (time.state === 'late') return `The ${a.deadline_type === 'campus-preliminary-form' ? 'preliminary form' : 'intent-to-apply'} date has passed, but the full campus application is still open. Contact the Director of Student Fellowships right away.`;
  if (nom === 'yes' && time.state === 'upcoming') return `Meet with the Director of Student Fellowships as early as you can, before ${plainDate(a.deadline)}. The office gives you the campus forms to fill in.`;
  if (nom === 'yes') return 'Ask the Director of Student Fellowships when to start for next year.';
  if (nom === 'unclear') return 'Ask the Director of Student Fellowships whether Hamilton needs to nominate you, and check the deadline.';
  if (time.state === 'upcoming' && a.deadline_type === 'campus-preliminary-form') return `Read Hamilton's page and send the preliminary form by ${plainDate(a.deadline)}. The Director of Student Fellowships is happy to meet with applicants.`;
  if (time.state === 'upcoming') return `Read the official site and apply by ${plainDate(a.deadline)}. The Director of Student Fellowships is happy to meet with applicants.`;
  if (time.state === 'passed') return 'Check the official site for next year. The Director of Student Fellowships is happy to meet with applicants.';
  return goodLink(a) ? 'Check the official site for the deadline. The Director of Student Fellowships is happy to meet with applicants.' : 'Ask the Director of Student Fellowships where to apply and when it is due.';
}

// --- How to apply ---
// Steps for one award, built from its nomination rule, its dates and whether we have a link that works. Each step: [what to do, more detail, link].
// A link is 'official', 'hamilton' or 'meet'. The first link is also the main button.
const CALL = { official: 'Go to the official site', hamilton: "Open Hamilton's page", meet: 'Book a meeting with Melissa Welshans' };
export const goodLink = a => Boolean(a.official_url && !a.link_problem);
export function howToApply(a, time, now) {
  const nom = a.nomination_required.value, site = goodLink(a) ? 'official' : a.hamilton_url ? 'hamilton' : null, steps = [], add = (...s) => steps.push(s);
  const full = a.other_dates.filter(d => d.date && d.type === 'campus-application' && now <= deadlineMoment(d.date)).map(d => longDate(d.date))[0];
  const via = a.other_requirements.find(r => /^Apply through /.test(r.text));
  let warning = null;
  if (nom === 'yes') {
    if (time.state === 'late') add('Contact Melissa Welshans right away.', 'The first campus date has passed, but the full campus application is still open.', 'meet');
    else if (time.state === 'upcoming') { add('Meet with Melissa Welshans.', 'You apply through Hamilton first, and her office gives you the campus forms.', 'meet'); add(`Send your intent to apply by ${longDate(a.deadline)}.`, 'This tells Hamilton you want to be considered.'); }
    else { warning = time.state === 'passed' ? 'This round has closed. Here is how to get ready for the next one.' : null; add('Meet with Melissa Welshans.', 'You apply through Hamilton first. Ask when the next round starts.', 'meet'); add('Send the campus forms.', 'Her office gives them to you and sets the dates.'); }
    if (full) add(`Send the full campus application by ${full}.`);
    if (site) add('Read the full rules.', 'Hamilton has to nominate you before you can go further.', site); else add('Wait for the nomination.', 'Hamilton has to nominate you before you can go further.');
  } else if (nom === 'unclear') {
    add('Ask Melissa Welshans how to apply.', `She is the Director of Student Fellowships. ${a.nomination_required.status === 'conflict' ? "Hamilton's awards list says you don't need a campus nomination, but the award page says you do." : "Hamilton's page doesn't make clear whether the college has to nominate you first."}`, 'meet'); if (site) add('Read about the award.', '', site);
  } else {
    if (via) add(`${via.text}.`, 'Contact them first, because you apply through them.');
    if (site === 'official') add(time.state === 'unknown' ? 'Go to the official site and find the deadline.' : 'Go to the official site.', via ? 'Check what the club will ask for.' : "Hamilton doesn't have to nominate you, so look there for how to apply.", site);
    else if (site) add("Read Hamilton's page.", "Hamilton doesn't have to nominate you. This page is the best place to start.", site);
    else { warning = "We don't have a working link for this award, so check that it is still offered."; add('Ask Melissa Welshans where to apply.', 'Ask whether it still runs and when it is due.', 'meet'); }
    if (time.state === 'upcoming') add(a.deadline_type === 'campus-preliminary-form' ? `Send the preliminary form by ${longDate(a.deadline)}.` : `Apply by ${longDate(a.deadline)}.`);
    if (time.state === 'passed') warning = 'This round has closed. Here is how to get ready for the next one.';
    if (full) add(`Send the full application by ${full}.`);
    if (site) add('Get advice before you send it.', 'Melissa Welshans, Director of Student Fellowships, meets with applicants.', 'meet');
  }
  const main = steps.find(s => s[2])[2]; return { warning, steps, main, label: CALL[main] };
}

// --- Calendar ---
const stamp = d => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
const esc = s => s.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\r?\n/g, '\\n');
function fold(line) { // the format allows 75 bytes per line
  const enc = new TextEncoder(), out = []; let cur = '', size = 0;
  for (const ch of line) { const n = enc.encode(ch).length; if (size + n > 74) { out.push(cur); cur = ' '; size = 1; } cur += ch; size += n; }
  return [...out, cur].join('\r\n');
}
export function calendarEvents(awards, now) {
  return awards.flatMap(a => [
    ...(a.deadline ? [{ a, key: a.deadline_type, label: DEADLINE_LABEL[a.deadline_type], date: a.deadline }] : []),
    ...a.other_dates.filter(d => d.date).map(d => ({ a, key: d.type, label: dateLabel(d), date: d.date })),
  ]).filter(e => deadlineMoment(e.date) >= now);
}
export function makeIcs(awards, now) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//HamApps//Fellowship Finder//EN', 'CALSCALE:GREGORIAN'];
  for (const e of calendarEvents(awards, now)) {
    const allDay = !e.date.includes('T'), day = e.date.slice(0, 10).replace(/-/g, '');
    const notes = [`${e.label}: ${longDate(e.date)}.`, isEarlyStep(e.key) ? 'This is not the final application deadline.' : '', 'Confirm with the fellowships office or the official site.', e.a.hamilton_url || e.a.official_url || ''].filter(Boolean).join('\n');
    lines.push('BEGIN:VEVENT', `UID:${e.a.id}-${e.key}-${day}@fellowship-finder`, `DTSTAMP:${stamp(now)}`, allDay ? `DTSTART;VALUE=DATE:${day}` : `DTSTART:${stamp(deadlineMoment(e.date))}`,
      `SUMMARY:${esc(`${e.a.name}: ${e.label.toLowerCase()}`)}`, `DESCRIPTION:${esc(notes)}`, 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.a.name)}`, 'TRIGGER:-P7D', 'END:VALARM', 'END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}

// --- Shortlist to bring to a meeting ---
export function profileLines(p, include) {
  const out = [];
  if (p.gradYear) out.push(p.gradYear === 'graduated' ? 'Already graduated' : `Graduating in ${p.gradYear}`);
  if (p.concentrations.length) out.push(`Concentration: ${join(p.concentrations)}`);
  if (include.gpa && p.gpa) out.push(`GPA: ${GPA_LABEL[p.gpa]}`);
  if (include.citizenship && p.citizenship.length) out.push(`Citizenship: ${join(p.citizenship.map(k => ({ us: 'U.S. citizen', pr: 'U.S. permanent resident', other: 'citizen of another country' }[k])))}`);
  return out;
}
// Personal wording about GPA or citizenship is swapped for the award's own rule unless the student opts in.
export const shareable = (c, include) => (c.topic === 'gpa' && !include.gpa) || (c.topic === 'citizenship' && !include.citizenship) ? c.neutral : c.text;
export function shortlistItem(r, include, now) {
  const a = r.award;
  return {
    name: a.name, nomination: NOMINATION[a.nomination_required.value],
    deadline: a.deadline ? `${DEADLINE_LABEL[a.deadline_type]}: ${longDate(a.deadline)}${r.time.state === 'upcoming' ? '' : r.time.state === 'late' ? ' (passed)' : ' (passed for this cycle)'}` : 'Deadline not listed. Check the official site.',
    more: [...fixedDates(a, now).map(d => d.text), ...looseDates(a).map(d => d.line)],
    confirm: [...r.blockers, ...r.confirm].map(c => shareable(c, include)).concat(r.silent || []), needs: r.needs, after: r.after,
    next: nextStep(a, r.time), links: [a.hamilton_url, a.official_url].filter(Boolean),
  };
}
export function shortlistText(results, profile, include, meta, now) {
  const L = ['Fellowship shortlist', `Made ${fmt(now, { month: 'long', day: 'numeric', year: 'numeric' })}`, ...profileLines(profile, include), ''];
  results.forEach((r, i) => {
    const x = shortlistItem(r, include, now);
    L.push(`${i + 1}. ${x.name}`, `   ${x.nomination}`, `   ${x.deadline}`, ...x.more.map(m => `   ${m}`));
    if (x.confirm.length) L.push('   To confirm:', ...x.confirm.map(c => `   - ${c}`));
    if (x.needs.length) L.push('   You would also need:', ...x.needs.map(c => `   - ${c}`));
    if (x.after.length) L.push('   If you win:', ...x.after.map(c => `   - ${c}`));
    L.push(`   Next step: ${x.next}`, ...x.links.map(u => `   ${u}`), '');
  });
  L.push(`Award data last checked on ${plainDate(meta.last_checked)}. Confirm details with the official site or the fellowships office.`, `Book a meeting: ${meta.compass_url}`, '', 'An unofficial student project by HamApps, made at the request of the Director of Student Fellowships. Not an official Hamilton College website.');
  return L.join('\r\n') + '\r\n';
}
export { classText, citizenshipText, gpaText, fieldText };
