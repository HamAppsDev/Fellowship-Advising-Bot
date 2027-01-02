// Draws the page: the AI search on top, then filters and a list of every award, which both narrow down. An award opens as its own page, and so do Terms and Privacy.
// Only saved awards open in the side panel.
// Choices live only in the variables below: refreshing or closing the page clears them.
// The one exception is the list of saved awards: their ids, and nothing else, are kept in this browser's storage until the student clears them.
// Nothing here writes to cookies or the address bar (the browser's Back button only knows which award was open), and the only request is for data.json,
// unless the AI help is switched on. ai.js then sends the text typed in the search box, and nothing else.
import { matchAll, evaluate, emptyProfile, gradYearOptions, classesAt, byDeadline, deadlineMoment, join, classText, citizenshipText, gpaText, fieldText, CLASS_LABEL, TAG_LABEL, GPA_LABEL } from './match.js';
import { longDate, plainDate, datePieces, DEADLINE_LABEL, NOMINATION, looseDates, fixedDates, fromOfficial, howToApply, goodLink, isEarlyStep, calendarEvents, makeIcs, shortlistText, shortlistItem, profileLines } from './format.js';
import { HAS_AI, aiStatus, askAi, knownOnly, MAX_TEXT, TOPICS } from './ai.js';

const LIST_PAGE = 'https://www.hamilton.edu/academics/centers/fellowships/awards/national-awards';
const RECIPIENTS_PAGE = 'https://www.hamilton.edu/academics/centers/fellowships/recipients/home';
const NOMINATION_MEANS = 'Campus nomination means Hamilton has to put you forward, so you apply through the fellowships office first, with an earlier campus deadline.';
let data, ai = { on: HAS_AI }, profile = emptyProfile();
const shortlist = new Set(), include = { gpa: false, citizenship: false };

const $ = s => document.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k in el && typeof v === 'boolean') el[k] = v; else el.setAttribute(k, v);
  }
  el.append(...kids.flat(9).filter(k => k != null && k !== false));
  return el;
}
const say = t => { $('#status').textContent = ''; setTimeout(() => { $('#status').textContent = t; }, 50); };
const ctx = () => ({ now: new Date(), concentrations: data.concentrations });
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
// Extra words for screen readers follow the visible text, so voice control still works.
const link = (href, text, extra) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text, h('span', { class: 'sr' }, `${extra ? ` ${extra}` : ''} (opens in a new tab)`));

const byId = id => data.awards.find(a => a.id === id);
const answered = () => Boolean(profile.gradYear || profile.citizenship.length || profile.gpa);

// ---------- Short labels for the cards ----------
function dueText(a, time) {
  if (time.state === 'unknown') return ['none', 'No date listed'];
  if (time.state === 'passed') return ['passed', 'Closed for this cycle'];
  const at = time.next || time.at, days = Math.ceil((at - new Date()) / 864e5), s = time.next ? fixedDates(a, new Date()).find(x => +deadlineMoment(x.date) === +at).date : a.deadline, d = datePieces(s);
  return [days <= 21 ? 'soon' : 'ahead', `Due ${d.month} ${d.day}`, days <= 1 ? 'less than a day left' : `${days} days left`];
}
const TO_CHECK = { class: 'class year', citizenship: 'citizenship', gpa: 'GPA', field: 'field of study', private: 'one requirement', other: 'one requirement' };
// Never "you are eligible": Hamilton's pages leave too much out to promise that.
function verdict(r) {
  if (r.group === 'fit') return ['yes', '✓', r.time.state === 'passed' ? 'Could fit you next cycle' : 'Looks like you can apply'];
  if (r.group === 'check') return ['maybe', '?', `Maybe. Check ${join([...new Set(r.confirm.map(c => TO_CHECK[c.topic]))].slice(0, 2))}`];
  const b = r.blockers[0];
  // Open to this student's year, but this round has closed and they'd be past it by the next one.
  if (b.topic === 'class' && r.time.state === 'passed' && !r.later && Number(profile.gradYear) && classesAt(profile.gradYear, new Date()).some(c => [].concat(r.award.class_years.value).includes(c))) return ['no', '✕', "Closed, and you'd be past it next year"];
  return ['no', '✕', b.topic === 'class' ? `${r.later ? 'Not yet: for' : 'For'} ${classText(r.award)}` : b.topic === 'citizenship' ? 'Not open to your citizenship' : b.topic === 'gpa' ? 'Needs a higher GPA' : 'For other fields'];
}
const badge = r => { const [k, icon, text] = verdict(r); return h('p', { class: `verdict ${k}` }, h('span', { 'aria-hidden': 'true', class: 'icon' }, icon), text); };

// ---------- Saving ----------
// Kept in this browser only. If the browser blocks storage, saving still works until the page closes.
const SAVED = 'saved-awards';
function loadSaved() {
  let ids = []; try { ids = JSON.parse(localStorage.getItem(SAVED)); } catch { /* blocked or unreadable: start empty */ }
  shortlist.clear(); if (Array.isArray(ids)) ids.filter(byId).forEach(id => shortlist.add(id));
}
function keepSaved() { try { shortlist.size ? localStorage.setItem(SAVED, JSON.stringify([...shortlist])) : localStorage.removeItem(SAVED); } catch { /* blocked */ } }
// Saving in one tab shows in the others.
addEventListener('storage', e => { if (data && (e.key === SAVED || e.key === null)) { loadSaved(); paintSaved(); if (panel.open) shortlistPanel(); } });
function saveButton(a) {
  const b = h('button', { type: 'button', class: 'save', 'data-award': a.id, onclick: () => {
    shortlist.has(a.id) ? shortlist.delete(a.id) : shortlist.add(a.id);
    shortlistChanged(); say(`${a.name} ${shortlist.has(a.id) ? 'saved to' : 'removed from'} your shortlist.`);
  } });
  paintSave(b); return b;
}
function paintSave(b) { const on = shortlist.has(b.dataset.award); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.replaceChildren(on ? 'Saved' : 'Save', h('span', { class: 'sr' }, ` ${byId(b.dataset.award).name}`)); }
// One award can show a button on its card, in an answer and in the panel, so all are updated together.
function shortlistChanged() { keepSaved(); paintSaved(); }
function paintSaved() { $('#count').textContent = shortlist.size; $('#open-shortlist').hidden = !shortlist.size; document.querySelectorAll('.save').forEach(paintSave); }

// ---------- Side panel ----------
const panel = $('#panel');
function openPanel(...body) {
  $('#panel-body').replaceChildren(...body.flat(9).filter(Boolean));
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0; $('#panel-title').focus({ preventScroll: true });
}
$('#panel-close').addEventListener('click', () => panel.close());
panel.addEventListener('click', e => { if (e.target === panel) panel.close(); }); // a click outside it

const bullets = (title, items, tag = 'h4') => items.length ? [h(tag, { class: 'minor' }, title), h('ul', {}, items.map(t => h('li', {}, t)))] : [];
const sourceName = s => s.from === 'official-site' ? 'Official site' : s.url === LIST_PAGE ? 'Awards list' : 'Award page';
function sources(a) {
  const rows = [['Nomination', a.nomination_required], ['Deadline', a.deadline_source && { sources: [a.deadline_source] }], ...a.other_dates.map(d => ['Date', d]), ['Class year', a.class_years], ['Citizenship', a.citizenship], ['GPA', a.gpa], ['Field', a.fields_of_study], ...a.other_requirements.map(r => ['Requirement', r])];
  return h('ul', { class: 'sources' }, rows.flatMap(([k, o]) => (o?.sources || []).map(s => h('li', {}, `${k}: `, s.url ? [`“${s.text}” `, link(s.url, sourceName(s))] : s.text))));
}
// ---------- Everything about one award ----------
const cap = t => t[0].toUpperCase() + t.slice(1);
function citizenshipShort(a) {
  const c = a.citizenship, key = c.status === 'conflict' ? '' : [c.us_citizen, c.us_permanent_resident, c.other_citizen].join();
  return { 'yes,yes,yes': 'Any citizenship', 'yes,no,no': 'U.S. citizens only', 'yes,yes,no': 'U.S. citizens and permanent residents' }[key] || citizenshipText(a);
}
const MARK = { ok: ['yes', '✓', 'Fits'], no: ['no', '✕', 'Does not fit'], check: ['maybe', '?', 'To check'] };
// One rule on a card. Once the student has answered that question, it also gets a mark and, when needed, the reason.
function rule(r, topic, label, text, note, asked) {
  const c = text && asked && [...r.blockers, ...r.why, ...r.confirm].find(x => x.topic === topic), m = c && MARK[c.result];
  let more = c && topic !== 'citizenship' ? [c.neutral, `For ${text}.`, `Open to ${text}.`].reduce((t, x) => t.replace(x, ''), c.text).trim() : '';
  if (note && !more.includes(note)) more = `${more} ${note}`.trim();
  return h('div', { class: m ? m[0] : null }, h('dt', {}, label), h('dd', { class: text ? null : 'unknown' }, m ? h('span', { class: 'icon' }, h('span', { 'aria-hidden': 'true' }, m[1]), h('span', { class: 'sr' }, `${m[2]}: `)) : null, text ? cap(text) : 'Not listed'), more ? h('dd', { class: 'small' }, more) : null);
}
const exact = s => longDate(s).replace(/^\w+, /, '');
function dueLine(r) {
  const a = r.award, now = new Date(), [kind, , left] = dueText(a, r.time), dated = fixedDates(a, now), loose = looseDates(a)[0];
  // With no main deadline, show another date we do have: one still ahead, then one with no year, then one that has passed.
  const other = dated.find(d => now <= deadlineMoment(d.date))?.text || loose?.line || dated[0]?.text || 'Not listed';
  const text = r.time.state === 'passed' ? `Closed for this cycle (was ${plainDate(a.deadline)})` : r.time.state === 'unknown' ? other
    : `${exact(r.time.next ? a.other_dates.find(d => d.date && +deadlineMoment(d.date) === +r.time.next).date : a.deadline)}, ${left}`;
  return h('p', { class: `by ${kind}` }, h('strong', {}, 'Deadline: '), text);
}
const openButton = a => h('button', { type: 'button', class: 'open', 'data-open': a.id, onclick: () => goAward(a) }, a.name);
function row(r) {
  const a = r.award, years = a.class_years.value === 'unknown' ? ['Class year not listed'] : [].concat(a.class_years.value).map(c => cap(CLASS_LABEL[c]));
  const cell = (label, lines, extra) => h('div', { class: 'cell' }, h('span', { class: 'label' }, label), lines.map(t => h('span', { class: 'line' }, t)), extra);
  return h('li', { class: 'row' }, h('div', {}, h('div', { class: 'head' }, h('h3', {}, openButton(a)), saveButton(a)), h('p', {}, a.description), found && fieldText(a) ? h('p', { class: 'field' }, h('strong', {}, 'Field: '), fieldText(a)) : null, dueLine(r)),
    cell('Eligibility', [...years, citizenshipShort(a) || 'Citizenship not listed'], answered() ? badge(r) : null), cell('Purpose', a.purpose_tags.map(t => TAG_LABEL[t])), cell('Application Process', [NOMINATION[a.nomination_required.value]]));
}
// The deadline section of an award page: the date to remember in large type, then what it is and any other dates.
function deadlineSection(a, time, now) {
  const [, , left] = dueText(a, time), fixed = a.other_dates.filter(d => d.date), loose = a.other_dates.filter(d => !d.date && !d.outdated), fixedText = fixedDates(a, now), looseText = looseDates(a);
  const ask = a.official_url ? 'Ask Melissa Welshans or check the official site for the exact date.' : 'Ask Melissa Welshans for the exact date.', lines = [];
  let head, used = null; // used: the other date already shown in large type
  if (time.state === 'upcoming') { head = longDate(a.deadline); lines.push(`${DEADLINE_LABEL[a.deadline_type]}: ${left}.`); if (isEarlyStep(a.deadline_type)) lines.push('This is an early step, not the final application deadline.'); }
  else if (time.state === 'late') { used = fixed.find(d => +deadlineMoment(d.date) === +time.next); head = longDate(used.date); lines.push(`Full campus application: ${left}.`, `First campus date passed: ${longDate(a.deadline)}.`); }
  else if (time.state === 'passed') { head = 'Closed for this cycle'; lines.push(`${DEADLINE_LABEL[a.deadline_type]} was ${longDate(a.deadline)}. Plan for next year.`); }
  else if ((used = fixed.find(d => now <= deadlineMoment(d.date)))) { head = longDate(used.date); lines.push(`${fixedText[fixed.indexOf(used)].text.split(': ')[0]}.`); }
  else if ((used = loose[0])) { const d = looseText[0]; head = cap(d.text); lines.push(fromOfficial(used) ? `From the award's own site, checked ${plainDate(used.sources[0].checked)}. Check there for changes.` : `${used.type === 'unspecified' ? '' : `${d.label}: `}Hamilton's page says “${d.text}” with no year. ${ask}`); }
  else { head = 'Not listed'; lines.push(["Hamilton's page doesn't list a deadline. ", goodLink(a) ? ['Look on ', link(a.official_url, 'the official site', `for ${a.name}`), '.'] : 'Ask Melissa Welshans.']); }
  if (a.deadline_source?.from === 'official-site') lines.push(`This date is from the award's own site, checked ${plainDate(a.deadline_source.checked)}. Hamilton's page doesn't list one.`);
  return [h('p', { class: 'due' }, head), lines.map(t => h('p', {}, t)), fixed.map((d, i) => d === used ? null : h('p', { class: 'note' }, fixedText[i].text)), loose.map((d, i) => d === used ? null : h('p', { class: 'note' }, looseText[i].line))];
}
function awardPage(a) {
  const now = new Date(), r = evaluate(a, profile, ctx()), nom = a.nomination_required, how = howToApply(a, r.time, now), events = calendarEvents([a], now), url = { official: a.official_url, hamilton: a.hamilton_url, meet: data.meta.compass_url };
  const ul = l => h('ul', {}, l.map(t => h('li', {}, t))), fact = (label, l) => l.length ? h('div', {}, h('dt', {}, label), h('dd', {}, l.length > 1 ? ul(l) : l[0])) : null;
  const must = a.other_requirements.filter(x => x.kind === 'requirement' && !x.after_award).map(x => x.private_check ? `${x.text} (check this privately)` : x.text);
  const LINK = { official: 'Official site', hamilton: "Hamilton's page for this award", meet: 'Book a meeting' }, main = how.steps.findIndex(s => s[2]);
  // The first step with a link gets the button. Later ones get a plain link.
  const step = ([what, more, to], i) => h('li', {}, h('strong', {}, what), more ? ` ${more}` : '', i === main ? [h('br'), h('a', { class: 'button', href: url[to], target: '_blank', rel: 'noopener noreferrer' }, how.label, h('span', { class: 'sr' }, ` for ${a.name} (opens in a new tab)`))] : to ? [' ', link(url[to], LINK[to], `for ${a.name}`)] : null);
  const sections = [
    ['About', h('p', {}, a.description), h('p', { class: 'note' }, h('strong', {}, 'Purpose: '), a.purpose_tags.map(t => TAG_LABEL[t]).join(', '))],
    ['Who can apply', answered() ? badge(r) : null, h('dl', { class: 'facts' }, rule(r, 'class', 'Class year', classText(a), a.class_years.note, profile.gradYear), rule(r, 'citizenship', 'Citizenship', citizenshipShort(a), a.citizenship.note, profile.citizenship.length),
      rule(r, 'field', 'Field of study', fieldText(a), a.fields_of_study.note, false), fact('Requirements', must), fact('Helpful to have', r.prefers), rule(r, 'gpa', 'Minimum GPA', gpaText(a), null, profile.gpa))],
    ['Deadline', deadlineSection(a, r.time, now), events.length ? h('button', { type: 'button', onclick: () => download(`${a.id}.ics`, 'text/calendar;charset=utf-8', makeIcs([a], new Date())) }, 'Add to calendar') : null],
    ['How to apply', how.warning ? h('p', { class: 'warn' }, how.warning) : null, nom.note ? h('p', {}, nom.note) : null, h('ol', { class: 'how' }, how.steps.map(step)),
      r.after.length ? [h('h3', {}, 'If you win'), h('p', {}, "This comes after you're chosen. You don't need it to apply."), ul(r.after)] : null],
    ['Links', h('ul', {}, h('li', {}, a.hamilton_url ? link(a.hamilton_url, LINK.hamilton) : link(LIST_PAGE, "Hamilton's awards list")),
      a.official_url ? h('li', {}, link(a.official_url, a.link_problem ? "Link on Hamilton's list" : LINK.official, `for ${a.name}`), a.link_problem ? ' (may not open the right page)' : '') : null, h('li', {}, link(RECIPIENTS_PAGE, 'Hamilton students who have won'))),
      h('details', {}, h('summary', {}, 'Exact wording and sources'), sources(a)), h('p', { class: 'note' }, `Data last checked on ${plainDate(data.meta.last_checked)}. Confirm details before you rely on them.`)]];
  const id = title => `part-${title.split(' ')[0].toLowerCase()}`;
  return [h('div', { class: 'award-top' }, h('div', { class: 'col' }, h('h1', { tabindex: '-1', id: 'page-title' }, a.name))),
    h('nav', { class: 'jump', 'aria-label': 'On this page' }, h('ul', { class: 'col' }, sections.map(([t]) => h('li', {}, h('a', { href: `#${id(t)}`, onclick: jump }, t))))),
    h('div', { class: 'col' }, sections.map(([t, ...body]) => h('section', { id: id(t), tabindex: '-1', 'aria-labelledby': `${id(t)}-title` }, h('h2', { id: `${id(t)}-title` }, t), body)))];
}
// The menu on an award page. It scrolls without touching the address bar, where awards never appear.
let picked = null; // a chosen link stays marked until the student scrolls again by hand
function jump(e) {
  e.preventDefault(); picked = e.currentTarget; const to = $(picked.hash);
  to.focus({ preventScroll: true }); to.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); markJump();
}
function markJump() {
  const links = [...document.querySelectorAll('.jump a')]; if (!links.length || $('#page').hidden) return;
  const line = $('.jump').offsetHeight + innerHeight * .2, atEnd = scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
  const now = links.includes(picked) ? picked : atEnd ? links.at(-1) : links.findLast(l => $(l.hash).getBoundingClientRect().top <= line) || links[0], strip = $('.jump ul');
  links.forEach(l => l === now ? l.setAttribute('aria-current', 'true') : l.removeAttribute('aria-current'));
  strip.scrollLeft = now.offsetLeft - (strip.clientWidth - now.offsetWidth) / 2;
}
for (const t of ['wheel', 'touchmove', 'keydown']) addEventListener(t, e => { if (e.key !== 'Enter') picked = null; }, { passive: true });
for (const t of ['scroll', 'resize']) addEventListener(t, markJump, { passive: true });
// An award or a site page replaces the list. Back returns to the same place in the list.
let openId = null, place = 0;
function showPage(id, title, body) {
  document.body.classList.toggle('on-award', Boolean(id && !SITE_PAGES[id]));
  if (id && !openId) place = scrollY;
  openId = id || null; $('#app').hidden = Boolean(id); $('#page').hidden = !id; document.title = id ? `${title} | Fellowship Finder` : 'Fellowship Finder';
  if (id) { $('#page').replaceChildren(...body); scrollTo(0, 0); $('#page-title').focus({ preventScroll: true }); picked = null; markJump(); }
}
const showAward = a => showPage(a.id, a.name, awardPage(a));
const back = () => h('button', { type: 'button', class: 'plain back', onclick: () => history.state?.award ? history.back() : goHome() }, '← All fellowships');
function goHome() { history.pushState(null, '', location.pathname + location.search); showPage(null); scrollTo(0, 0); $('#hero-title').focus({ preventScroll: true }); }
function goAward(a) { history.pushState({ award: a.id }, '', location.pathname + location.search); showAward(a); }

// ---------- Choices ----------
const gradYearFor = cls => cls === 'graduated' ? cls : gradYearOptions(new Date()).map(o => o.value).filter(y => classesAt(y, new Date())[0] === cls).at(-1);
// The same purposes, in the same words, as on every award.
const PURPOSE = { options: Object.entries(TAG_LABEL), get: () => profile.interests[0] || '', set: k => { profile.interests = k ? [k] : []; } };
const YEAR = {
  options: [['first-year', 'First-year'], ['sophomore', 'Sophomore'], ['junior', 'Junior'], ['senior', 'Senior'], ['graduated', 'Already graduated']],
  get: () => YEAR.options.map(o => o[0]).find(k => profile.gradYear === gradYearFor(k)) || '', set: k => { profile.gradYear = k ? gradYearFor(k) : null; } };
const CITIZEN = { us: 'U.S. citizen', pr: 'U.S. permanent resident', other: 'Citizen of another country' };

// ---------- Filters ----------
// Each filter also shows as a tag inside the AI box, and can be removed from either place.
let process = '';
const refresh = announce => { drawFilters(); drawResults(announce); };
function drawFilters() {
  const changed = () => refresh(true), year = YEAR.get(), purpose = PURPOSE.get(), group = (label, list) => list.length ? h('optgroup', { label }, list.map(([v, t]) => h('option', { value: v }, t))) : null;
  const chip = (to, [text, off]) => h('button', { type: 'button', class: 'chip', onclick: () => { off(); changed(); $(to).focus({ preventScroll: true }); } }, text, h('span', { class: 'sr' }, ', remove filter'), h('span', { class: 'x', 'aria-hidden': 'true' }, '×'));
  const eligibility = [...profile.citizenship.map(k => [CITIZEN[k], () => { profile.citizenship = profile.citizenship.filter(x => x !== k); }]), ...(profile.gpa ? [[`GPA ${GPA_LABEL[profile.gpa]}`, () => { profile.gpa = null; }]] : [])];
  const active = [...(year ? [[YEAR.options.find(o => o[0] === year)[1], () => YEAR.set('')]] : []), ...eligibility, ...(purpose ? [[TAG_LABEL[purpose], () => PURPOSE.set('')]] : []), ...(process ? [[NOMINATION[process], () => { process = ''; }]] : [])];
  $('#chips').replaceChildren(...eligibility.map(x => chip('#elig', x)));
  $('#top-chips').replaceChildren(h('span', {}, 'Filters:'), ...active.map(x => chip('#ask', x))); $('#top-chips').hidden = !active.length; $('#examples').hidden = !ai.on || active.length > 0;
  $('#elig').replaceChildren(...[h('option', { value: '' }, eligibility.length ? 'Add another' : '- Any -'), group('Citizenship', Object.entries(CITIZEN).filter(([k]) => !profile.citizenship.includes(k)).map(([k, t]) => [`cit:${k}`, t])),
    group('GPA', Object.entries(GPA_LABEL).filter(([k]) => k !== profile.gpa).map(([k, t]) => [`gpa:${k}`, t]))].filter(Boolean));
  $('#elig').onchange = e => { const [kind, v] = e.target.value.split(/:(.*)/); ({ cit: () => { profile.citizenship = Object.keys(CITIZEN).filter(k => k === v || profile.citizenship.includes(k)); }, gpa: () => { profile.gpa = v; } })[kind]?.(); changed(); };
  const fill = (id, list, value, set) => { const s = $(id); s.replaceChildren(...[['', '- Any -'], ...list].map(([v, t]) => h('option', { value: v, selected: v === value }, t))); s.onchange = e => { set(e.target.value); changed(); }; };
  fill('#year', YEAR.options, year, YEAR.set); fill('#goal', PURPOSE.options, purpose, PURPOSE.set); fill('#process', Object.entries(NOMINATION), process, v => { process = v; });
  $('#clear').hidden = !(active.length || found);
  $('#clear').onclick = () => { profile = emptyProfile(); process = ''; include.gpa = include.citizenship = false; clearSearch(); $('#ask').focus({ preventScroll: true }); };
}
// The browser's Back button closes an open panel first, then an open page. Site pages have their own address, such as #privacy; awards and choices never go in the address bar.
addEventListener('popstate', e => {
  if (panel.open) { // stay on the page behind the panel
    const site = SITE_PAGES[openId]; panel.close(); history.pushState(openId ? { [site ? 'page' : 'award']: openId } : null, '', site ? `#${openId}` : location.pathname + location.search); return;
  }
  if (!data) return;
  const name = location.hash.slice(1), was = openId;
  if (SITE_PAGES[name]) { if (!e.state) history.replaceState({ page: name }, ''); return showPage(name, ...SITE_PAGES[name]()); }
  if (e.state?.award) return showAward(byId(e.state.award));
  if (!was) return;
  showPage(null); scrollTo(0, place); const from = document.querySelector(`[data-open="${was}"]`); (from?.closest('details:not([open])')?.querySelector('summary') || from)?.focus({ preventScroll: true });
});
$('#home-link').addEventListener('click', e => { e.preventDefault(); if (data) goHome(); });
$('.skip').addEventListener('click', e => { e.preventDefault(); $('#main').focus(); });

// ---------- The awards ----------
let showPast = false; // whether the student opened the past deadlines, kept when a filter redraws the list. A search always opens them, so a match is never hidden
const isOpen = r => ['upcoming', 'late'].includes(r.time.state);
function drawResults(announce) {
  const all = matchAll(data.awards, profile, ctx()).filter(r => (!profile.interests.length || r.interests.length) && (!process || r.award.nomination_required.value === process) && (!found || found.has(r.award.id))), known = answered();
  // What a student can act on comes first: a date ahead, then no date (best fits first), then closed for this cycle.
  const rank = r => isOpen(r) ? 0 : r.time.state === 'passed' ? 3 : r.group === 'fit' ? 1 : 2;
  const rows = all.filter(r => !known || r.group !== 'unlikely').sort((x, y) => rank(x) - rank(y) || byDeadline(x, y)), no = known ? all.filter(r => r.group === 'unlikely').sort((x, y) => y.later - x.later || byDeadline(x, y)) : [];
  const past = rows.filter(r => r.time.state === 'passed'), current = rows.filter(r => r.time.state !== 'passed');
  const title = `${rows.length || 'No'} ${found ? 'matching ' : ''}fellowship${rows.length === 1 ? '' : 's'}${known ? ' might fit you' : ''}`;
  $('#count-line').textContent = `${title}${!rows.length ? (no.length ? '. See the ones below that probably don\'t fit.' : '. Try removing a filter or changing your search.') : isOpen(rows[0]) ? ', soonest deadline first.' : '. None has an upcoming deadline listed.'}${past.length ? ` ${past.length} with past deadlines ${past.length === 1 ? 'is' : 'are'} in the menu ${current.length ? 'at the end' : 'below'}.` : ''}`;
  $('#cards').replaceChildren(current.length ? h('ul', { class: 'rows' }, current.map(row)) : '',
    past.length ? h('details', { class: 'past-list', open: showPast || Boolean(found), ontoggle: e => { if (e.target.isConnected && !found) showPast = e.target.open; } }, h('summary', {}, `Past deadlines (${past.length})`), h('p', { class: 'small' }, 'These have closed for this cycle. Open one to get ready for the next round.'), h('ul', { class: 'rows' }, past.map(row))) : '', no.length ? h('div', { class: 'nofit' }, h('h2', {}, `${plural(no.length, 'fellowship')} probably ${no.length === 1 ? "doesn't" : "don't"} fit`), h('ul', { class: 'rows' }, no.map(row))) : '');
  if (announce) say(title);
}

// ---------- Search ----------
// The AI only narrows the list below. It picks awards; every fact shown, and who each award might fit, comes from the award data and the matching rules.
let found = null, said = null; // found: ids from the search, or null for every award. said: filters set from the words of a search
const SAID = { 'first-year': /first[- ]?years?\b|freshm[ae]n/i, sophomore: /sophomores?/i, junior: /juniors?\b/i, senior: /seniors?\b/i };
const SENTENCE = /^(i|i['’]?m|i['’]?d|im|what|when|where|which|who|how|can|could|does|do|is|are|am|any|show|find|list|want|looking|something)\b/i;
const note = (...t) => { $('#search-note').hidden = !t.length; $('#search-note').replaceChildren(...t); };
// "research as a junior" also picks Junior under Class Year. No AI is involved. A new search takes it back, unless the student has changed it.
function readFilters(q) {
  const years = Object.keys(SAID).filter(k => SAID[k].test(q)), abroad = /international students?/i.test(q), before = { year: YEAR.get(), citizenship: profile.citizenship };
  if (years.length !== 1 && !abroad) return;
  if (years.length === 1) YEAR.set(years[0]);
  if (abroad) profile.citizenship = ['other'];
  said = { before, year: YEAR.get(), citizenship: profile.citizenship };
}
function undoFilters() {
  if (said?.year !== said?.before.year && YEAR.get() === said.year) YEAR.set(said.before.year);
  if (said && profile.citizenship === said.citizenship) profile.citizenship = said.before.citizenship;
  said = null;
}
// Part of a name or a topic filters the list as it is typed, in the browser.
function byName(q) {
  const words = q.toLowerCase().split(/[^a-z0-9.'-]+/).filter(Boolean); if (q.length < 3 || !words.length || words.length > 4 || q.includes('?') || SENTENCE.test(q)) return [];
  const has = text => { const t = ` ${text.toLowerCase().replace(/[^a-z0-9.'-]+/g, ' ')}`; return words.every(w => t.includes(` ${w}`)); }, named = data.awards.filter(a => has(a.name));
  return named.length ? named : data.awards.filter(a => has([a.name, a.description, a.citizenship.countries || '', fieldText(a) || '', ...a.purpose_tags.map(t => TAG_LABEL[t])].join(' ')));
}
const meet = () => link(data.meta.compass_url, 'Melissa Welshans', 'in Compass');
const AI_ERROR = { limit: 'AI search has reached its limit for now. Names and filters still work.', off: 'AI search is switched off right now. Names and filters still work.', failed: "The AI didn't answer. Try again, or use the filters." };
const REPLY = {
  eligibility: () => ["Open an award to check its rules. This tool can't confirm that you're eligible, so go over them with ", meet(), '.'],
  chances: () => ["This tool can't predict anyone's chances. ", meet(), ' can help you judge fit.'], essay: () => ["This tool doesn't write or edit applications. ", meet(), ' can help with essays.'],
  off_topic: () => ["This only finds awards on Hamilton's list. Try what you want to study or do."],
};
let clearSearch = () => {};
function setUpAsk() {
  const box = $('#ask'), busy = on => document.body.classList.toggle('busy', on); let turn = 0; // only the newest search may change the page
  const stop = () => { turn++; busy(false); undoFilters(); note(); };
  // If the results are off screen, as on a phone, move to them.
  const show = ids => { found = ids.length ? new Set(ids) : null; refresh(true); const y = $('#cards').getBoundingClientRect().top; if (y < 0 || y > innerHeight - 140) $('.count').scrollIntoView(); };
  clearSearch = () => { stop(); found = null; box.value = ''; refresh(true); };
  async function send() {
    const q = box.value.trim(); if (q.length < 3) { say('Type a name or what you want to do first.'); return box.focus(); }
    stop(); const mine = turn, named = byName(q); if (named.length) return show(named.map(a => a.id));
    if (!ai.on) { found = null; refresh(); return note('No award matches that. Try part of its name.'); }
    busy(true); say('Searching.'); const r = await askAi('ask', q); if (mine !== turn) return; busy(false);
    const ids = knownOnly(r.award_ids, data.awards.map(a => a.id)); readFilters(q); show(ids);
    const topics = knownOnly(r.topics, TOPICS), text = r.error ? [AI_ERROR[r.error]] : REPLY[r.kind] ? REPLY[r.kind]() : ids.length || said ? [] : r.kind === 'answer' && topics.includes('nomination') ? [NOMINATION_MEANS] : [r.kind === 'browse' ? 'Every award is listed below. Use the filters to narrow it down.' : 'The AI found no match, so every award is listed. Try other words.'];
    if (r.removed?.length) text.push(` Before sending, we removed what looked like: ${join(r.removed)}.`);
    if (text.length) note(...text);
  }
  box.maxLength = MAX_TEXT;
  box.addEventListener('input', () => { stop(); const q = box.value.trim(), named = byName(q); found = named.length ? new Set(named.map(a => a.id)) : null; refresh(); if (named.length) say(`${plural(named.length, 'award')} ${named.length === 1 ? 'matches' : 'match'}.`); else if (q.length > 2) note(ai.on ? 'Press Enter to search with AI.' : 'No award matches that. Try part of its name.'); });
  document.querySelectorAll('#examples button').forEach(b => b.addEventListener('click', () => { box.value = b.textContent; box.focus({ preventScroll: true }); send(); }));
  $('#ask-form').addEventListener('submit', e => { e.preventDefault(); send(); });
}
function paintAsk() {
  $('#ask-area').classList.toggle('ai', ai.on); $('#examples').hidden = !ai.on || !$('#top-chips').hidden;
  $('#ask-go .sr').textContent = 'Search'; $('#ask-label').textContent = ai.on ? "Ask AI: say what you want to do, or type an award's name" : 'Search fellowships by name';
  $('#hero-note').textContent = `Hamilton lists ${data.awards.length} fellowships and scholarships. ${ai.on ? 'Tell the AI what you want to do' : 'Search by name'}, or browse them all below.`;
  $('#ask').placeholder = ai.on ? 'Ask AI' : 'Search by name';
}

// ---------- Shortlist ----------
function download(name, type, text) {
  const url = URL.createObjectURL(new Blob([text], { type })), a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function shortlistPanel() {
  const now = new Date(), rows = data.awards.filter(a => shortlist.has(a.id)).map(a => evaluate(a, profile, ctx())).sort(byDeadline), title = h('h2', { id: 'panel-title', tabindex: '-1' }, 'Your shortlist');
  if (!rows.length) return openPanel(title, h('p', {}, 'Nothing saved yet. Press Save beside any award in the list, then bring the list to a meeting with Melissa Welshans, Director of Student Fellowships.'));
  const events = calendarEvents(rows.map(r => r.award), now), sheet = h('div', { class: 'sheet' });
  const fill = () => {
    const who = profileLines(profile, include);
    sheet.replaceChildren(who.length ? h('p', { class: 'who' }, who.join(' · ')) : '', h('ol', { class: 'picks' }, rows.map(r => {
      const x = shortlistItem(r, include, now);
      return h('li', {}, h('div', { class: 'head' }, h('h3', {}, x.name), h('button', { type: 'button', class: 'noprint plain', onclick: () => { shortlist.delete(r.award.id); shortlistChanged(); shortlistPanel(); say(`${x.name} removed.`); } }, 'Remove', h('span', { class: 'sr' }, ` ${x.name}`))),
        h('p', {}, h('strong', {}, x.deadline)), x.more.map(m => h('p', { class: 'small' }, m)), h('p', {}, x.nomination), h('p', {}, h('strong', {}, 'Next step: '), x.next),
        bullets('To confirm', x.confirm), bullets("You'd also need", x.needs), bullets('If you win', x.after),
        h('p', { class: 'links' }, x.links.map((u, i) => link(u, u, `, ${i || !r.award.hamilton_url ? 'official site' : 'Hamilton page'} for ${x.name}`))));
    })), h('p', { class: 'small' }, `Award data last checked on ${plainDate(data.meta.last_checked)}. Confirm details with the official site or the fellowships office.`));
  };
  fill();
  const opt = (k, label) => h('label', { class: 'tick' }, h('input', { type: 'checkbox', checked: include[k], onchange: e => { include[k] = e.target.checked; fill(); } }), label);
  openPanel(title, h('div', { class: 'noprint' }, h('p', {}, 'Bring this to ', link(data.meta.compass_url, 'a meeting with Melissa Welshans', 'in Compass'), ', Director of Student Fellowships.'),
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary', onclick: () => print() }, 'Print or save as PDF'),
      events.length ? h('button', { type: 'button', onclick: () => download('fellowship-deadlines.ics', 'text/calendar;charset=utf-8', makeIcs(rows.map(r => r.award), new Date())) }, `Add ${plural(events.length, 'date')} to calendar`) : null,
      h('button', { type: 'button', onclick: () => download('fellowship-shortlist.txt', 'text/plain;charset=utf-8', shortlistText(rows, profile, include, data.meta, new Date())) }, 'Download as text'),
      h('button', { type: 'button', onclick: () => { if (!confirm('Remove every award from your saved list?')) return; shortlist.clear(); shortlistChanged(); shortlistPanel(); say('Your saved list is empty.'); } }, 'Clear saved awards')),
    h('p', { class: 'small' }, 'This list is kept only in this browser on this device. On a shared computer, clear it when you finish.'),
    h('p', { class: 'ticks' }, opt('gpa', 'Include my GPA range'), opt('citizenship', 'Include my citizenship'))), sheet);
}

// ---------- Site pages ----------
const CONTACT = 'it.admin@hamapps.dev', UPDATED = 'January 2, 2027';
const mail = () => h('a', { href: `mailto:${CONTACT}?subject=Fellowship%20Finder` }, CONTACT), list = (...items) => h('ul', {}, items.map(t => h('li', {}, t)));
const part = (title, ...body) => h('section', {}, h('h2', {}, title), body), p = (...kids) => h('p', {}, kids);
const sitePage = (title, ...body) => [title, [back(), h('div', { class: 'mast' }, h('h1', { tabindex: '-1', id: 'page-title' }, title)), h('div', { class: 'body text' }, h('p', { class: 'small' }, `Last updated: ${UPDATED}`), body)]];
const checkedLine = () => { const n = data.awards.filter(a => a.verified).length; return n === data.awards.length ? 'The fellowships office has checked every award.' : n ? `The fellowships office has checked ${n} of ${data.awards.length} awards so far.` : "This is a draft. The fellowships office hasn't checked the award information yet."; };
const SITE_PAGES = {
  terms: () => sitePage('Terms',
    p('By using Fellowship Finder you agree to these terms and the ', h('a', { href: '#privacy' }, 'Privacy page'), ". They're short on purpose."),
    part('What Fellowship Finder is', p('Fellowship Finder is a student project by HamApps, made at the request of the Director of Student Fellowships. It is not an official Hamilton College website. It is free, and it may change or shut down at any time.')),
    part('Award information', p("Details come from Hamilton's fellowship pages, and some deadlines from the awards' own sites. They can be incomplete, out of date or wrong. Before you rely on a date or a rule, confirm it with the award's official site or the fellowships office."), p(checkedLine(), ` Data last checked on ${plainDate(data.meta.last_checked)}.`), p('A match is a suggestion. It never means you are definitely eligible or that you will win.')),
    part('The AI', p('The AI only picks which awards to list. It can pick wrong or leave something out, so use it as a starting point, not as advice. Please leave out personal details, and don’t try to misuse or overload it. It stops when it reaches its monthly limit.')),
    part('Links to other sites', p("Links open sites that HamApps doesn't run. Those sites have their own terms and privacy rules.")),
    part('No guarantees', p("Fellowship Finder is provided as is. It may be down, slow or wrong at times, and HamApps isn't responsible for decisions or missed deadlines based on it.")),
    part('Changes', p('If these terms change, the date at the top changes too. Using Fellowship Finder after that means you accept the new terms.')), part('Contact', p('HamApps, ', mail()))),
  // Every statement here has to stay true. Check it again if the hosting, the AI or the data handling changes.
  privacy: () => sitePage('Privacy',
    p(h('strong', {}, 'The short version: '), "your choices and saved awards stay in this browser. They aren't sent to HamApps, Hamilton, the fellowships office or other students.", ai.on ? ' If you search with the AI, what you type is sent to an AI service.' : ''),
    part('Your choices and saved awards', list('The year, citizenship, GPA range, purpose and application process you pick are matched to awards by code running in your browser. None of it is sent anywhere.',
      'We never ask for your name, email or student ID, and every filter is optional, including GPA.', 'Refreshing or closing the page clears the choices you picked.', 'Awards you save are kept in this browser, on this device, so they are still there when you come back. Only the list of awards is kept, never your year, citizenship or GPA. Anyone who uses the same browser can see it. To erase it, open Saved and press Clear saved awards, or clear your browser data.',
      'There are no accounts, cookies or visitor tracking.',
      'If you print or download your saved awards, that copy is yours. Your GPA range and citizenship are left out unless you choose to add them.')),
    part('AI help', ai.on ? list('AI help is on. When you search for something other than an award’s name, what you typed is sent to an AI model run by Amazon Web Services. The filters you pick are never sent, even though they show inside the search box.',
      "We don't save what you type, and the AI service is set not to keep it. Amazon's one stated exception is content its systems flag as possible child sexual abuse material.",
      'Before sending, we remove what looks like an email address, phone number, ID number or GPA. That can miss things, so leave out personal details.', 'You never have to use it. Everything else works without it.')
      : p('AI help is off, so nothing you type is sent to an AI.')),
    part('Loading the site', p("The site is hosted on Amazon Web Services. Like any website, it receives your internet address in order to send you the page. We don't keep a log of visits. Links to Hamilton and award sites open those sites, which have their own privacy rules.")),
    part('If you email us', p('We receive your email address and whatever you write, and use it only to reply and fix the site.')),
    part('Questions', p('Email HamApps at ', mail(), '.'))),
};

// ---------- Back to top ----------
addEventListener('scroll', () => { $('#top').hidden = scrollY < 900; }, { passive: true });
$('#top').addEventListener('click', () => { scrollTo(0, 0); (openId ? $('#page-title') : $('#hero-title')).focus({ preventScroll: true }); });

// ---------- Start ----------
history.scrollRestoration = 'manual';
try {
  const res = await fetch('data.json'); if (!res.ok) throw new Error();
  data = await res.json();
  $('#open-shortlist').addEventListener('click', shortlistPanel); loadSaved(); paintSaved();
  const first = SITE_PAGES[location.hash.slice(1)]; history.replaceState(null, ''); setUpAsk(); paintAsk(); refresh(); $('#app').hidden = false; $('#loading').remove(); if (first) showPage(location.hash.slice(1), ...first());
  if (HAS_AI) aiStatus().then(s => { ai = s; paintAsk(); if (openId === 'privacy') $('#page').replaceChildren(...SITE_PAGES.privacy()[1]); }); // the page never waits for this
} catch {
  $('#loading')?.replaceChildren('The award list could not load. Refresh the page, or use ', link(LIST_PAGE, "Hamilton's Award Opportunities page"), '.');
}
