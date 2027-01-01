// Draws the page: an ask bar, a few choices, and the awards that fit them. Details, the shortlist and privacy open in a side panel.
// Choices live only in the variables below: refreshing or closing the page clears them.
// Nothing here writes to cookies, storage or the address bar, and the only request is for data.json,
// unless the AI help is switched on. ai.js then sends the question typed in the ask bar, and nothing else.
import { matchAll, evaluate, emptyProfile, gradYearOptions, classesAt, timing, byDeadline, deadlineMoment, join, classText, citizenshipText, gpaText, fieldText, CLASS_LABEL, TAG_LABEL, GPA_LABEL } from './match.js';
import { longDate, plainDate, datePieces, DEADLINE_LABEL, NOMINATION, looseDates, fixedDates, nextStep, isEarlyStep, calendarEvents, makeIcs, shortlistText, shortlistItem, profileLines } from './format.js';
import { HAS_AI, aiStatus, askAi, knownOnly, MAX_TEXT, TOPICS } from './ai.js';

const LIST_PAGE = 'https://www.hamilton.edu/academics/centers/fellowships/awards/national-awards';
const RECIPIENTS_PAGE = 'https://www.hamilton.edu/academics/centers/fellowships/recipients/home';
const NOMINATION_MEANS = 'Campus nomination means Hamilton has to put you forward, so you apply through the fellowships office first, with an earlier campus deadline.';
let data, ai = { on: HAS_AI }, profile = emptyProfile(), tab = 'fit', search = '';
const FIRST = 12; // cards shown in each part before "Show all"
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
const answered = () => Boolean(profile.gradYear || profile.citizenship.length || profile.concentrations.length || profile.gpa);

// ---------- Short labels for the cards ----------
function dueText(a, time) {
  if (time.state === 'unknown') return ['none', 'No date listed'];
  if (time.state === 'passed') return ['passed', 'Closed for this cycle'];
  const at = time.next || time.at, days = Math.ceil((at - new Date()) / 864e5), s = time.next ? fixedDates(a, new Date()).find(x => +deadlineMoment(x.date) === +at).date : a.deadline, d = datePieces(s);
  return [days <= 21 ? 'soon' : 'ahead', `Due ${d.month} ${d.day}`, days <= 1 ? 'less than a day left' : `${days} days left`];
}
const TO_CHECK = { class: 'class year', citizenship: 'citizenship', gpa: 'GPA', field: 'field of study', nomination: 'nomination', private: 'one requirement', other: 'one requirement' };
// Never "you are eligible": Hamilton's pages leave too much out to promise that.
function verdict(r) {
  if (r.group === 'fit') return ['yes', '✓', r.time.state === 'passed' ? 'Could fit you next cycle' : 'Looks like you can apply'];
  if (r.group === 'check') return ['maybe', '?', `Maybe. Check ${join([...new Set(r.confirm.map(c => TO_CHECK[c.topic]))].slice(0, 2))}`];
  const b = r.blockers[0];
  return ['no', '✕', b.topic === 'class' ? `${r.later ? 'Not yet: for' : 'For'} ${classText(r.award)}` : b.topic === 'citizenship' ? 'Not open to your citizenship' : b.topic === 'gpa' ? 'Needs a higher GPA' : 'For other fields'];
}
const badge = r => { const [k, icon, text] = verdict(r); return h('p', { class: `verdict ${k}` }, h('span', { 'aria-hidden': 'true', class: 'icon' }, icon), text); };

// ---------- Saving ----------
function saveButton(a) {
  const b = h('button', { type: 'button', class: 'save', 'data-award': a.id, onclick: () => {
    shortlist.has(a.id) ? shortlist.delete(a.id) : shortlist.add(a.id);
    shortlistChanged(); say(`${a.name} ${shortlist.has(a.id) ? 'saved to' : 'removed from'} your shortlist.`);
  } });
  paintSave(b); return b;
}
function paintSave(b) { const on = shortlist.has(b.dataset.award); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.replaceChildren(on ? 'Saved' : 'Save', h('span', { class: 'sr' }, ` ${byId(b.dataset.award).name}`)); }
// One award can show a button on its card, in an answer and in the panel, so all are updated together.
function shortlistChanged() { $('#count').textContent = shortlist.size; document.querySelectorAll('.save').forEach(paintSave); }

// ---------- Side panel ----------
const panel = $('#panel');
function openPanel(...body) {
  $('#panel-body').replaceChildren(...body.flat(9).filter(Boolean));
  if (!panel.open) panel.showModal();
  panel.scrollTop = 0; $('#panel-title').focus({ preventScroll: true });
}
$('#panel-close').addEventListener('click', () => panel.close());
panel.addEventListener('click', e => { if (e.target === panel) panel.close(); }); // a click outside it

function deadlineLines(a, time) {
  const out = [];
  if (a.deadline) {
    const what = `${DEADLINE_LABEL[a.deadline_type]}: ${longDate(a.deadline)}`;
    out.push(h('p', { class: 'when' }, time.state === 'upcoming' ? h('strong', {}, what) : [what, ' ', h('span', { class: 'tag past' }, time.state === 'late' ? 'First campus date passed' : 'Passed for this cycle: plan for next year')]));
    if (isEarlyStep(a.deadline_type) && time.state === 'upcoming') out.push(h('p', { class: 'small' }, 'This is an early step, not the final application deadline.'));
  } else out.push(h('p', { class: 'when' }, 'Deadline: ', a.official_url ? ['check ', link(a.official_url, 'the official site', `for ${a.name}`)] : 'ask the fellowships office'));
  for (const d of fixedDates(a, new Date())) out.push(h('p', { class: 'small' }, time.state === 'late' ? h('strong', {}, d.text) : d.text));
  for (const d of looseDates(a)) out.push(h('p', { class: 'small' }, `${d.label}: Hamilton's page says “${d.text}” with no year. Check the official site.`));
  return out;
}
const bullets = (title, items, tag = 'h4') => items.length ? [h(tag, { class: 'minor' }, title), h('ul', {}, items.map(t => h('li', {}, t)))] : [];
const fact = (k, v) => h('div', {}, h('dt', {}, k), h('dd', v ? {} : { class: 'unknown' }, v || "Hamilton's page doesn't say"));
function sources(a) {
  const rows = [['Nomination', a.nomination_required], ['Deadline', a.deadline_source && { sources: [a.deadline_source] }], ...a.other_dates.map(d => ['Date', d]), ['Class year', a.class_years], ['Citizenship', a.citizenship], ['GPA', a.gpa], ['Field', a.fields_of_study], ...a.other_requirements.map(r => ['Requirement', r])];
  return h('ul', { class: 'sources' }, rows.flatMap(([k, o]) => (o?.sources || []).map(s => h('li', {}, `${k}: `, s.url ? [`“${s.text}” `, link(s.url, s.url === LIST_PAGE ? 'Awards list' : 'Award page')] : s.text))));
}
function awardPanel(a) {
  const r = evaluate(a, profile, ctx()), known = answered(), prefers = a.other_requirements.filter(x => x.kind === 'preference').map(x => x.text);
  const line = (k, icon, label, text) => h('li', { class: k }, h('span', { class: 'icon', 'aria-hidden': 'true' }, icon), h('span', {}, h('span', { class: 'sr' }, `${label}: `), text));
  const facts = h('dl', { class: 'facts' },
    fact('Class year', classText(a) && classText(a)[0].toUpperCase() + classText(a).slice(1) + (a.class_years.note ? `. ${a.class_years.note}` : '')),
    fact('Citizenship', citizenshipText(a) && citizenshipText(a) + (a.citizenship.note ? ` ${a.citizenship.note}` : '')),
    fact('Minimum GPA', gpaText(a)), fact('Field of study', fieldText(a) && fieldText(a)[0].toUpperCase() + fieldText(a).slice(1) + (a.fields_of_study.note ? `. ${a.fields_of_study.note}` : '')));
  const must = a.other_requirements.filter(x => x.kind === 'requirement').map(x => x.private_check ? `${x.text} (check this privately)` : x.text), nom = a.nomination_required;
  openPanel(h('h2', { id: 'panel-title', tabindex: '-1' }, a.name), known ? badge(r) : null, h('p', {}, a.description),
    h('div', { class: 'actions' }, saveButton(a), a.official_url ? link(a.official_url, 'Official site', `for ${a.name}`) : null, a.hamilton_url ? link(a.hamilton_url, 'Hamilton page', `for ${a.name}`) : link(LIST_PAGE, "Hamilton's awards list", `for ${a.name}`)),
    a.link_problem ? h('p', { class: 'small' }, 'The official link may not open the right page.') : null,
    h('h3', {}, 'Can I apply?'),
    known ? [h('ul', { class: 'checks' }, r.blockers.map(c => line('no', '✕', 'Does not fit', c.text)), r.why.map(c => line('yes', '✓', 'Fits', c.text)), r.confirm.map(c => line('maybe', '?', 'To check', c.text)), r.needs.map(t => line('maybe', '+', 'You would also need', `You'd also need: ${t}`))), r.silent ? h('p', { class: 'small' }, r.silent) : null]
      : [facts, bullets('Requirements', must), h('p', { class: 'small' }, 'Pick your year and citizenship on the main page to check this against your answers.')],
    bullets('Helpful to have', prefers),
    h('h3', {}, 'When is it due?'), deadlineLines(a, r.time),
    h('h3', {}, 'What do I do?'), h('ol', { class: 'steps-list' }, h('li', {}, nextStep(a, r.time)),
      h('li', {}, 'See ', link(RECIPIENTS_PAGE, 'which Hamilton students have won'), ' and what they did.'),
      h('li', {}, link(data.meta.compass_url, 'Book a meeting with Melissa Welshans', 'in Compass'), ', Director of Student Fellowships.')),
    h('p', { class: 'small' }, `${NOMINATION[nom.value]}. ${nom.value === 'yes' ? NOMINATION_MEANS : nom.value === 'unclear' ? nom.note || '' : ''}`),
    h('details', {}, h('summary', {}, 'Full rules and sources'), known ? [facts, bullets('Requirements', must)] : null, h('h4', { class: 'minor' }, "Hamilton's wording"), sources(a), h('p', { class: 'small' }, `Our labels, not Hamilton's: ${join(a.purpose_tags.map(t => TAG_LABEL[t]))}.`)),
    h('p', { class: 'small' }, `Confirm details with the official site or the fellowships office. Data last checked on ${plainDate(data.meta.last_checked)}.`));
}

// ---------- Your choices ----------
const YEARS = { 'first-year': 'First-year', sophomore: 'Sophomore', junior: 'Junior', senior: 'Senior' };
const gradYearFor = cls => gradYearOptions(new Date()).map(o => o.value).filter(y => classesAt(y, new Date())[0] === cls).at(-1);
const CITIZEN = { us: 'U.S. citizen', pr: 'Permanent resident', other: 'International' };
function chips(legend, options, isOn, toggle) {
  const list = Object.entries(options).map(([k, label]) => h('button', { type: 'button', class: 'chip', 'data-key': k, onclick: () => { toggle(k); list.forEach(paint); changed(); } }, label));
  const paint = b => b.setAttribute('aria-pressed', isOn(b.dataset.key)); list.forEach(paint);
  return h('div', { class: 'choice-row', role: 'group', 'aria-label': legend }, h('span', { class: 'row-label', 'aria-hidden': 'true' }, legend), h('div', { class: 'chips' }, list));
}
function select(id, label, options, value, onchange) {
  return h('div', { class: 'field' }, h('label', { for: id }, label), h('select', { id, onchange: e => { onchange(e.target.value); changed(); } }, options.map(([v, t]) => h('option', { value: v, selected: v === (value ?? '') }, t))));
}
function drawPicker() {
  const year = k => k === 'graduated' ? k : gradYearFor(k), set = (k, v) => { profile[k] = v ? [v] : []; };
  const extra = h('details', { class: 'extra', open: !matchMedia('(max-width: 44rem)').matches || Boolean(profile.interests.length || profile.concentrations.length || profile.gpa) }, h('summary', {}, 'Add interest, concentration or GPA'), h('div', { class: 'selects' },
      select('interest', 'Looking for', [['', 'Anything'], ...Object.entries(TAG_LABEL)], profile.interests[0], v => set('interests', v)),
      select('conc', 'Concentration', [['', 'Any'], ['Undecided', 'Undecided'], ...data.concentrations.map(c => [c.name, c.name])], profile.concentrations[0], v => set('concentrations', v)),
      select('gpa', 'GPA', [['', 'Skip'], ...Object.entries(GPA_LABEL)], profile.gpa, v => { profile.gpa = v || null; })));
  $('#picker').replaceChildren(h('h2', { id: 'picker-title' }, 'See what fits you'),
    chips('I am a', { ...YEARS, graduated: 'Graduate' }, k => profile.gradYear === year(k), k => { profile.gradYear = profile.gradYear === year(k) ? null : year(k); }),
    chips('Citizenship', CITIZEN, k => profile.citizenship.includes(k), k => { profile.citizenship = profile.citizenship.includes(k) ? profile.citizenship.filter(x => x !== k) : [...profile.citizenship, k]; }),
    extra);
}
function changed() { tab = 'fit'; drawResults(true); }

// ---------- The awards ----------
function card(r) {
  const a = r.award, [kind, due, left] = dueText(a, r.time);
  return h('li', { class: 'card' }, left || r.group === 'unlikely' ? h('p', { class: `due ${kind}` }, due, left ? h('span', {}, ` · ${left}`) : null) : null,
    h('h4', {}, h('button', { type: 'button', class: 'open', onclick: () => awardPanel(a) }, a.name)),
    h('p', { class: 'tags' }, a.purpose_tags.slice(0, 3).map(t => TAG_LABEL[t]).join(' · ')),
    h('div', { class: 'foot' }, answered() ? badge(r) : h('p', { class: 'verdict' }, classText(a) ? `For ${classText(a)}` : NOMINATION[a.nomination_required.value]), saveButton(a)));
}
// On a phone, a button leads to the awards while they are still below the screen.
function placeJump() { $('#jump').hidden = !answered() || $('#results-title').getBoundingClientRect().top < innerHeight - 90; }
function drawResults(announce) {
  const all = matchAll(data.awards, profile, ctx()).filter(r => !profile.interests.length || r.interests.length);
  // Soonest deadline first, and where there is no date ahead, the best fits first.
  const rank = r => ['upcoming', 'late'].includes(r.time.state) ? 0 : r.group === 'fit' ? 1 : 2;
  const groups = { fit: all.filter(r => r.group !== 'unlikely').sort((x, y) => rank(x) - rank(y) || byDeadline(x, y)), no: all.filter(r => r.group === 'unlikely').sort((x, y) => y.later - x.later || byDeadline(x, y)), all: [...all].sort(byDeadline) };
  const known = answered(), now = known ? tab : 'all', words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = groups[now].filter(({ award: a }) => { const hay = [a.name, a.description, a.citizenship.countries || '', fieldText(a) || '', ...a.purpose_tags.map(t => TAG_LABEL[t])].join(' ').toLowerCase(); return words.every(w => hay.includes(w)); });
  const title = now === 'all' ? `All ${plural(rows.length, 'award')}`.replace(/^All (1 |0 )/, '$1') : now === 'fit' ? `${plural(rows.length, 'award')} might fit you` : `${plural(rows.length, 'award')} probably ${rows.length === 1 ? "doesn't" : "don't"} fit`;
  $('#results-title').textContent = title;
  $('#hint').textContent = now === 'fit' ? `${rows.filter(r => r.group === 'fit').length} match every rule we could check. The rest need a quick check first.` : now === 'no' ? 'The ones you could apply for in a later year come first.' : 'Pick your year and citizenship above to see which might fit you.';
  $('#hint').hidden = now === 'all' && known;
  $('#tabs').hidden = $('#reset').hidden = !known && !profile.interests.length; $('#tabs').hidden ||= !known;
  for (const [k, label] of [['fit', 'Might fit'], ['no', 'Probably not'], ['all', 'All']]) { const b = $(`#tab-${k}`); b.textContent = `${label} (${groups[k].length})`; b.setAttribute('aria-pressed', k === now); }
  // Awards with a date coming up are shown. The rest wait behind a bar, so the page stays short.
  const is = (...x) => rows.filter(r => x.includes(r.time.state)), parts = (now === 'no' ? [['Awards', '', rows]] : [
    ['Deadline coming up', '', is('upcoming', 'late')], ['No deadline listed', 'Check the official site for dates.', is('unknown')], ['Closed for this cycle', 'Plan ahead for next year.', is('passed')]]).filter(p => p[2].length);
  $('#cards').replaceChildren(...parts.map(([name, text, list], i) => {
    const ul = h('ul', { class: 'cards' }, list.slice(0, FIRST).map(card)), fits = list.filter(r => r.group === 'fit').length;
    const more = list.length <= FIRST ? null : h('button', { type: 'button', class: 'more', onclick: () => { more.remove(); ul.append(...list.slice(FIRST).map(card)); ul.children[FIRST].querySelector('.open').focus(); } }, `Show all ${list.length}`);
    if (!i) return h('div', { class: 'part' }, h('h3', { class: now === 'no' ? 'sr' : false }, name), ul, more);
    return h('details', { class: 'part', open: words.length > 0 }, h('summary', {}, h('h3', {}, `${name} (${list.length})`), h('span', { class: 'small' }, known && fits ? `${fits} ${fits === 1 ? 'looks' : 'look'} like a fit. ` : '', text)), ul, more);
  }));
  $('#none').hidden = rows.length > 0; $('#jump').textContent = `See ${plural(rows.length, 'award')}`; placeJump();
  if (announce) say(title);
}

// ---------- Ask (optional AI) ----------
const AI_NOTICE = 'This text is sent to an AI service. Please leave out your name, GPA and other personal details.';
const AI_ERROR = { limit: 'AI help has reached its limit for now. Everything else on this site still works.', off: 'AI help is switched off right now. Everything else on this site still works.', failed: "The AI didn't answer. Try again, or carry on without it." };
const removedNote = list => list?.length ? h('p', { class: 'small' }, `Before sending, we removed what looked like: ${join(list)}.`) : null;
// The AI only chooses awards and topics. Every fact below, including dates, comes from the award data.
const ASK_ELSE = () => ['Check the official site or ask ', link(data.meta.compass_url, 'Melissa Welshans', 'in Compass'), '.'];
const TOPIC = {
  description: a => ['About', a.description, [{ text: '', url: LIST_PAGE }]],
  deadline: a => ['Deadline', deadlineLines(a, timing(a, new Date())), [a.deadline_source, ...a.other_dates.filter(d => !d.outdated).flatMap(d => d.sources)]],
  nomination: a => ['Campus nomination', `${NOMINATION[a.nomination_required.value]}.${a.nomination_required.note ? ` ${a.nomination_required.note}` : ''}`, a.nomination_required.sources],
  class_year: a => ['Class year', classText(a) && `Open to ${classText(a)}.${a.class_years.note ? ` ${a.class_years.note}` : ''}`, a.class_years.sources],
  citizenship: a => ['Citizenship', citizenshipText(a) && `${citizenshipText(a)}${a.citizenship.note ? ` ${a.citizenship.note}` : ''}`, a.citizenship.sources],
  gpa: a => ['Minimum GPA', gpaText(a), a.gpa.sources],
  field: a => ['Field of study', fieldText(a) && `${fieldText(a)}.${a.fields_of_study.note ? ` ${a.fields_of_study.note}` : ''}`, a.fields_of_study.sources],
  requirements: a => ['Other requirements', a.other_requirements.length ? h('ul', {}, a.other_requirements.map(r => h('li', {}, `${r.text}${r.kind === 'preference' ? ' (preferred)' : ''}${r.private_check ? ' (check this privately)' : ''}`))) : null, a.other_requirements.flatMap(r => r.sources)],
};
function factRow(a, topic) {
  const [name, value, from] = TOPIC[topic](a), seen = new Set(), src = (from || []).filter(s => s?.url && !seen.has(s.url + s.text) && seen.add(s.url + s.text));
  return h('div', {}, h('dt', {}, name), h('dd', {}, value || ["Hamilton's page doesn't say. ", ASK_ELSE()]),
    value && src.length ? h('dd', { class: 'small' }, 'Source: ', src.map((s, i) => [i ? '; ' : '', s.text ? `“${s.text}” ` : '', link(s.url, s.url === LIST_PAGE ? 'Awards list' : 'Award page', `for ${a.name}`)])) : null);
}
const meet = () => link(data.meta.compass_url, 'Melissa Welshans', 'in Compass');
const ASK_TEXT = {
  not_in_data: () => ["The award data doesn't cover that. ", ASK_ELSE()], no_such_award: () => ["We couldn't match that to an award on Hamilton's list. Try its full name, or search the list below."],
  eligibility: () => ["This tool can't confirm that you're eligible. Here is what Hamilton's pages say, to go over with ", meet(), '.'],
  chances: () => ["This tool can't predict anyone's chances. ", meet(), ' can help you judge fit.'], essay: () => ["This tool doesn't write or edit applications. ", meet(), ' can help with essays.'],
  browse: () => ['Every award is in the list below. Pick your year, citizenship and what you are looking for to narrow it down.'], off_topic: () => ["This tool only answers questions about the awards on Hamilton's list."],
};
// "What is there for sophomores?" sets the matching choices, so the student gets the complete list instead of a few picks. No AI is involved.
const SAID = { 'first-year': /first[- ]?years?\b|freshm[ae]n/i, sophomore: /sophomores?/i, junior: /juniors?\b/i, senior: /seniors?\b/i };
function applyQuestion(q) {
  const years = Object.keys(SAID).filter(k => SAID[k].test(q)), abroad = /international students?/i.test(q);
  if (years.length !== 1 && !abroad) return null;
  if (years.length === 1) profile.gradYear = gradYearFor(years[0]);
  if (abroad) profile.citizenship = ['other'];
  drawPicker(); changed();
  return `The list below now shows awards that might fit ${join([...(abroad ? ['international students'] : []), ...(years.length === 1 ? [CLASS_LABEL[years[0]]] : [])])}.`;
}
function showAnswer(r, q) {
  const awards = knownOnly(r.award_ids, data.awards.map(a => a.id)).map(byId), topics = knownOnly(r.topics, TOPICS);
  if (r.kind === 'browse') return [h('p', {}, applyQuestion(q) || ASK_TEXT.browse())];
  if (r.kind === 'answer' && !awards.length) return [h('p', {}, topics.includes('nomination') ? NOMINATION_MEANS : ASK_TEXT.no_such_award())];
  return [r.kind === 'answer' ? null : h('p', {}, (ASK_TEXT[r.kind] || ASK_TEXT.not_in_data)()),
    ...awards.map(a => h('div', { class: 'answer' }, h('div', { class: 'head' }, h('h2', {}, a.name), saveButton(a)), topics.length ? h('dl', {}, topics.map(t => factRow(a, t))) : null,
      h('p', {}, h('button', { type: 'button', class: 'plain', onclick: () => awardPanel(a) }, 'Can I apply, and what do I do?', h('span', { class: 'sr' }, ` ${a.name}`))))),
    awards.length ? h('p', { class: 'small' }, "Facts come from Hamilton's award data. The AI only chose which to show.") : null];
}
function setUpAsk() {
  const box = $('#ask'), out = $('#answer'), go = $('#ask-go');
  const clear = () => { out.hidden = true; $('#answer-body').replaceChildren(); };
  async function send() {
    const q = box.value.trim();
    if (go.getAttribute('aria-disabled')) return;
    if (q.length < 3) { say('Type a question first.'); return box.focus(); }
    go.setAttribute('aria-disabled', 'true'); out.hidden = false; $('#answer-body').replaceChildren(h('p', {}, 'Looking that up…'));
    const r = await askAi('ask', q);
    go.removeAttribute('aria-disabled');
    $('#answer-body').replaceChildren(...[h('p', { class: 'asked' }, `“${q}”`), ...(r.error ? [h('p', {}, AI_ERROR[r.error])] : showAnswer(r, q)), removedNote(r.removed)].filter(Boolean));
  }
  box.maxLength = MAX_TEXT; $('#ask-note').textContent = AI_NOTICE;
  $('#ask-form').addEventListener('submit', e => { e.preventDefault(); send(); });
  $('#answer-close').addEventListener('click', () => { clear(); box.value = ''; box.focus(); });
  document.querySelectorAll('.try button').forEach(b => b.addEventListener('click', () => { box.value = b.textContent; send(); }));
}

// ---------- Shortlist ----------
function download(name, type, text) {
  const url = URL.createObjectURL(new Blob([text], { type })), a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function shortlistPanel() {
  const now = new Date(), rows = data.awards.filter(a => shortlist.has(a.id)).map(a => evaluate(a, profile, ctx())).sort(byDeadline), title = h('h2', { id: 'panel-title', tabindex: '-1' }, 'Your shortlist');
  if (!rows.length) return openPanel(title, h('p', {}, 'Nothing saved yet. Press Save on any award, then bring the list to a meeting with Melissa Welshans, Director of Student Fellowships.'));
  const events = calendarEvents(rows.map(r => r.award), now), sheet = h('div', { class: 'sheet' });
  const fill = () => {
    const who = profileLines(profile, include);
    sheet.replaceChildren(who.length ? h('p', { class: 'who' }, who.join(' · ')) : '', h('ol', { class: 'picks' }, rows.map(r => {
      const x = shortlistItem(r, include, now);
      return h('li', {}, h('div', { class: 'head' }, h('h3', {}, x.name), h('button', { type: 'button', class: 'noprint plain', onclick: () => { shortlist.delete(r.award.id); shortlistChanged(); shortlistPanel(); say(`${x.name} removed.`); } }, 'Remove', h('span', { class: 'sr' }, ` ${x.name}`))),
        h('p', {}, h('strong', {}, x.deadline)), x.more.map(m => h('p', { class: 'small' }, m)), h('p', {}, x.nomination), h('p', {}, h('strong', {}, 'Next step: '), x.next),
        bullets('To confirm', x.confirm), bullets("You'd also need", x.needs),
        h('p', { class: 'links' }, x.links.map((u, i) => link(u, u, `, ${i || !r.award.hamilton_url ? 'official site' : 'Hamilton page'} for ${x.name}`))));
    })), h('p', { class: 'small' }, `Award data last checked on ${plainDate(data.meta.last_checked)}. Confirm details with the official site or the fellowships office.`));
  };
  fill();
  const opt = (k, label) => h('label', { class: 'tick' }, h('input', { type: 'checkbox', checked: include[k], onchange: e => { include[k] = e.target.checked; fill(); } }), label);
  openPanel(title, h('div', { class: 'noprint' }, h('p', {}, 'Bring this to ', link(data.meta.compass_url, 'a meeting with Melissa Welshans', 'in Compass'), ', Director of Student Fellowships.'),
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary', onclick: () => print() }, 'Print or save as PDF'),
      events.length ? h('button', { type: 'button', onclick: () => download('fellowship-deadlines.ics', 'text/calendar;charset=utf-8', makeIcs(rows.map(r => r.award), new Date())) }, `Add ${plural(events.length, 'date')} to calendar`) : null,
      h('button', { type: 'button', onclick: () => download('fellowship-shortlist.txt', 'text/plain;charset=utf-8', shortlistText(rows, profile, include, data.meta, new Date())) }, 'Download as text')),
    h('p', { class: 'ticks' }, opt('gpa', 'Include my GPA range'), opt('citizenship', 'Include my citizenship'))), sheet);
}

// ---------- Privacy ----------
// Every statement here has to stay true. Check it again if the hosting, the AI or the data handling changes.
function privacyView() {
  const part = (title, ...body) => [h('h3', {}, title), ...body];
  return [h('h2', { id: 'panel-title', tabindex: '-1' }, 'Where your answers go'),
    h('p', { class: 'lede' }, "Your answers stay in this browser tab. They aren't sent to HamApps, Hamilton, the fellowships office or other students."),
    ...part('Your answers and shortlist', h('ul', {},
      h('li', {}, 'Your class year, concentration, interests, citizenship and GPA range are matched to awards by code running in your browser. None of it is sent anywhere.'),
      h('li', {}, 'We never ask for your name, email or student ID, and you can skip any question, including GPA.'),
      h('li', {}, 'Nothing is saved. Refreshing or closing the page clears your answers and your shortlist. There are no accounts, cookies or visitor tracking.'),
      h('li', {}, 'If you print or download your shortlist, that copy is yours. Your GPA range and citizenship are left out unless you choose to add them.'))),
    ...part('AI help', ai.on
      ? h('ul', {}, h('li', {}, "AI help is on. When you press Ask, your question is sent to an AI model run by Amazon Web Services. The year, citizenship, interest, concentration and GPA you pick are never sent."),
        h('li', {}, "We don't save what you type, and the AI service is set not to keep it. Amazon's one stated exception is content its systems flag as possible child sexual abuse material."),
        h('li', {}, 'Before sending, we remove what looks like an email address, phone number, ID number or GPA. That can miss things, so leave out personal details.'), h('li', {}, 'You never have to use it. Everything else works without it.'))
      : h('p', {}, 'AI help is off, so nothing you type is sent to an AI.')),
    ...part('Loading the site', h('p', {}, "The site is hosted on Amazon Web Services. Like any website, it receives your internet address in order to send you the page. We don't keep a log of visits. Links to Hamilton and award sites open those sites, which have their own privacy rules.")),
    ...part('Questions', h('p', { class: 'draft' }, h('strong', {}, 'Draft. '), 'A privacy contact has not been named yet. One will be listed here before launch.'))];
}

// ---------- Start ----------
try {
  const res = await fetch('data.json'); if (!res.ok) throw new Error();
  data = await res.json();
  const done = data.awards.filter(a => a.verified).length;
  if (done < data.awards.length) $('#draft').textContent = done ? `Draft: ${done} of ${data.awards.length} awards checked by the fellowships office so far.` : 'Draft: not yet checked by the fellowships office.';
  $('#checked').textContent = `Data last checked on ${plainDate(data.meta.last_checked)}.`;
  $('#todo').replaceChildren(h('li', {}, h('strong', {}, 'Save a few awards.'), ' Your shortlist keeps their deadlines together.'),
    h('li', {}, h('strong', {}, 'See who has won.'), ' Look at ', link(RECIPIENTS_PAGE, 'past Hamilton recipients'), ' and what they did.'),
    h('li', {}, h('strong', {}, 'Book a meeting.'), ' ', link(data.meta.compass_url, 'Meet Melissa Welshans', 'in Compass'), ', Director of Student Fellowships. If an award needs campus nomination, you must go through the fellowships office.'));
  for (const k of ['fit', 'no', 'all']) $(`#tab-${k}`).addEventListener('click', () => { tab = k; drawResults(true); });
  $('#q').addEventListener('input', e => { search = e.target.value; drawResults(true); });
  $('#jump').addEventListener('click', () => { $('#results-title').scrollIntoView(); $('#results-title').focus({ preventScroll: true }); });
  for (const e of ['scroll', 'resize']) addEventListener(e, placeJump, { passive: true });
  $('#reset').addEventListener('click', () => { profile = emptyProfile(); include.gpa = include.citizenship = false; search = $('#q').value = ''; drawPicker(); changed(); $('#picker .chip').focus(); say('Your answers are cleared.'); });
  $('#open-shortlist').addEventListener('click', shortlistPanel); $('#open-privacy').addEventListener('click', () => openPanel(privacyView()));
  drawPicker(); drawResults(); $('#app').hidden = false; $('#loading').remove();
  if (HAS_AI) {
    $('#ask-area').hidden = false; setUpAsk();
    aiStatus().then(s => { ai = s; $('#demo').hidden = !ai.demo; if (!ai.on) { $('#ask-area').replaceChildren(h('p', {}, 'Questions are switched off right now. Everything below still works.')); } }); // the page never waits for this
  }
} catch {
  $('#loading')?.replaceChildren('The award list could not load. Refresh the page, or use ', link(LIST_PAGE, "Hamilton's Award Opportunities page"), '.');
}
