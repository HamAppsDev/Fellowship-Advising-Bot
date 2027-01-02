// Draws the page: three one-tap questions, then the awards that fit. Details, saved awards and privacy open in a side panel.
// Choices live only in the variables below: refreshing or closing the page clears them.
// Nothing here writes to cookies, storage or the address bar (the browser's Back button only knows a step number), and the only request is for data.json,
// unless the AI help is switched on. ai.js then sends the question typed in the ask bar, and nothing else.
import { matchAll, evaluate, emptyProfile, gradYearOptions, classesAt, timing, byDeadline, deadlineMoment, join, classText, citizenshipText, gpaText, fieldText, CLASS_LABEL, TAG_LABEL, GPA_LABEL } from './match.js';
import { longDate, plainDate, datePieces, DEADLINE_LABEL, NOMINATION, looseDates, fixedDates, howToApply, goodLink, isEarlyStep, calendarEvents, makeIcs, shortlistText, shortlistItem, profileLines } from './format.js';
import { HAS_AI, aiStatus, askAi, knownOnly, MAX_TEXT, TOPICS } from './ai.js';

const LIST_PAGE = 'https://www.hamilton.edu/academics/centers/fellowships/awards/national-awards';
const RECIPIENTS_PAGE = 'https://www.hamilton.edu/academics/centers/fellowships/recipients/home';
const NOMINATION_MEANS = 'Campus nomination means Hamilton has to put you forward, so you apply through the fellowships office first, with an earlier campus deadline.';
let data, ai = { on: HAS_AI }, profile = emptyProfile(), step = 0, clearAnswer = () => {};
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
  // Open to this student's year, but this round has closed and they'd be past it by the next one.
  if (b.topic === 'class' && r.time.state === 'passed' && !r.later && Number(profile.gradYear) && classesAt(profile.gradYear, new Date()).some(c => [].concat(r.award.class_years.value).includes(c))) return ['no', '✕', "Closed, and you'd be past it next year"];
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
function shortlistChanged() { $('#count').textContent = shortlist.size; $('#open-shortlist').hidden = !shortlist.size; document.querySelectorAll('.save').forEach(paintSave); }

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
  } else out.push(h('p', { class: 'when' }, "Hamilton's page doesn't list a deadline. ", goodLink(a) ? ['Look on ', link(a.official_url, 'the official site', `for ${a.name}`), '.'] : 'Ask Melissa Welshans.'));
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
  const how = howToApply(a, r.time, new Date()), url = { official: a.official_url, hamilton: a.hamilton_url, meet: data.meta.compass_url }, go = { official: 'Official site', hamilton: "Hamilton's page", meet: 'Book a meeting' };
  const can = known ? [h('ul', { class: 'checks' }, r.blockers.map(c => line('no', '✕', 'Does not fit', c.text)), r.why.map(c => line('yes', '✓', 'Fits', c.text)), r.confirm.map(c => line('maybe', '?', 'To check', c.text))), r.silent ? h('p', { class: 'small' }, goodLink(a) ? r.silent : r.silent.replace('Check the official site', 'Ask Melissa Welshans')) : null]
    : [facts, h('p', { class: 'small' }, 'Answer the quick questions on the main page to check this against your year and citizenship.')];
  const checkFirst = known ? [] : a.other_requirements.filter(x => x.kind === 'requirement' && !x.plan).map(x => x.private_check ? `${x.text} (check this privately)` : x.text);
  openPanel(h('h2', { id: 'panel-title', tabindex: '-1' }, a.name), known ? badge(r) : null, h('p', {}, a.description),
    h('h3', {}, 'How to apply'), how.warning ? h('p', { class: 'warn' }, how.warning) : null,
    h('ol', { class: 'how' }, how.steps.map(([what, more, to]) => h('li', {}, h('strong', {}, what), more ? ` ${more}` : '', to && to !== how.main ? [' ', link(url[to], go[to], `for ${a.name}`)] : null))),
    h('div', { class: 'actions' }, h('a', { class: 'button', href: url[how.main], target: '_blank', rel: 'noopener noreferrer' }, how.label, h('span', { class: 'sr' }, ` for ${a.name} (opens in a new tab)`)), saveButton(a)),
    h('h3', {}, 'When is it due?'), deadlineLines(a, r.time),
    h('h3', {}, 'Can I apply?'), can, bullets('Before you apply, you need', [...checkFirst, ...r.needs]), bullets('Helpful to have', prefers),
    r.after.length ? [h('h3', {}, 'If you win'), h('p', {}, "This comes after you're chosen. You don't need it to apply."), h('ul', {}, r.after.map(t => h('li', {}, t)))] : null,
    h('h3', {}, 'More'), h('p', { class: 'small' }, `${NOMINATION[nom.value]}. ${nom.value === 'yes' ? NOMINATION_MEANS : nom.value === 'unclear' ? nom.note || '' : ''}`),
    h('p', {}, link(RECIPIENTS_PAGE, 'See which Hamilton students have won'), ' and what they did.'),
    h('details', {}, h('summary', {}, 'Full rules and sources'), known ? [facts, bullets('Requirements', must)] : null,
      h('p', { class: 'links' }, a.hamilton_url ? link(a.hamilton_url, 'Hamilton page', `for ${a.name}`) : link(LIST_PAGE, "Hamilton's awards list", `for ${a.name}`), a.official_url ? h('span', {}, link(a.official_url, a.link_problem ? "Link on Hamilton's list" : 'Official site', `for ${a.name}`), a.link_problem ? ' (may not open the right page)' : '') : null),
      h('h4', { class: 'minor' }, "Hamilton's wording"), sources(a), h('p', { class: 'small' }, `Our labels, not Hamilton's: ${join(a.purpose_tags.map(t => TAG_LABEL[t]))}.`)),
    h('p', { class: 'small' }, `Confirm details with the official site or the fellowships office. Data last checked on ${plainDate(data.meta.last_checked)}.`));
}

// ---------- Three quick questions ----------
const gradYearFor = cls => cls === 'graduated' ? cls : gradYearOptions(new Date()).map(o => o.value).filter(y => classesAt(y, new Date())[0] === cls).at(-1);
// Each option: key, words on the button, words in "I'm a ... and I want to ..." on the results page.
const GOAL_TAGS = { abroad: ['study-abroad', 'teaching-abroad', 'language-study'], research: ['research'], grad: ['graduate-study'], help: ['public-service'], money: ['undergraduate-support'], work: ['work-experience'], own: ['independent-project'], create: ['arts-and-writing'] };
const QUESTIONS = [
  { name: 'What you want to do', ask: 'What do you want to do?', note: () => `Hamilton lists ${data.awards.length} fellowships and scholarships. Three quick taps to find yours.`, skip: "I'm not sure yet", none: 'see everything',
    options: [['abroad', 'Go abroad', 'go abroad'], ['research', 'Do research', 'do research'], ['grad', 'Go to grad school', 'go to grad school'], ['help', 'Help people', 'help people'], ['money', 'Pay for college', 'pay for college'], ['work', 'Get work experience', 'get work experience'], ['own', 'Do my own project', 'do my own project'], ['create', 'Make art or write', 'make art or write']],
    get: () => Object.keys(GOAL_TAGS).find(k => GOAL_TAGS[k].join() === profile.interests.join()) || '', set: k => { profile.interests = GOAL_TAGS[k] || []; } },
  { name: 'Your year', ask: 'What year are you?', skip: 'Skip', none: 'student',
    options: [['first-year', 'First-year', 'first-year'], ['sophomore', 'Sophomore', 'sophomore'], ['junior', 'Junior', 'junior'], ['senior', 'Senior', 'senior'], ['graduated', 'Already graduated', 'graduate']],
    get() { return this.options.map(o => o[0]).find(k => profile.gradYear === gradYearFor(k)) || ''; }, set: k => { profile.gradYear = k ? gradYearFor(k) : null; } },
  { name: 'Your citizenship', ask: 'Are you a U.S. citizen?', note: () => 'Many awards depend on this. Your answer stays in this browser tab.', skip: 'Skip', none: 'any citizenship',
    options: [['us', 'Yes', 'a U.S. citizen'], ['us+other', 'Yes, and of another country', 'a dual U.S. citizen'], ['pr', 'No, I have a green card', 'a permanent resident'], ['other', 'No', 'not a U.S. citizen']],
    get: () => profile.citizenship.join('+'), set: k => { profile.citizenship = k ? k.split('+') : []; } },
];
const RESULTS = QUESTIONS.length;
function drawQuestion() {
  const q = QUESTIONS[step], pick = k => { q.set(k); go(step + 1); };
  $('#stage').replaceChildren(h('p', { class: 'small' }, goal ? `To find the best match for “${goal.q}”` : `Question ${step + 1} of ${RESULTS}`), h('h1', { id: 'question', tabindex: '-1' }, q.ask), q.note ? h('p', { class: 'note' }, q.note()) : '',
    h('div', { class: 'tiles', role: 'group', 'aria-labelledby': 'question' }, q.options.map(([k, label]) => h('button', { type: 'button', class: 'tile', onclick: () => pick(k) }, label)), h('button', { type: 'button', class: 'tile quiet', onclick: () => pick('') }, q.skip)),
    step ? h('button', { type: 'button', class: 'plain', onclick: () => history.back() }, 'Back') : '');
}
// The answers as one sentence. Each underlined part can be changed in place.
function drawSentence() {
  const pick = (id, label, options, value, set, cls) => [h('label', { for: id, class: cls || 'sr' }, label), h('select', { id, onchange: e => { set(e.target.value); drawResults(true); } }, options.map(([v, t]) => h('option', { value: v, selected: v === (value ?? '') }, t)))];
  const word = (i, id) => { const q = QUESTIONS[i]; return pick(id, q.name, [...q.options.map(o => [o[0], o[2]]), ['', q.none]], q.get(), k => q.set(k)); };
  $('#stage').replaceChildren(h('p', { class: 'sentence' }, "I'm a ", word(1, 'year'), ', ', word(2, 'citizen'), ', and I want to ', word(0, 'goal'), '.'),
    h('div', { class: 'tools' }, h('details', { class: 'extra', open: Boolean(profile.concentrations.length || profile.gpa) }, h('summary', {}, 'Add concentration or GPA'), h('div', { class: 'selects' },
      h('div', {}, pick('conc', 'Concentration', [['', 'Any'], ['Undecided', 'Undecided'], ...data.concentrations.map(c => [c.name, c.name])], profile.concentrations[0], v => { profile.concentrations = v ? [v] : []; }, 'field')),
      h('div', {}, pick('gpa', 'GPA', [['', 'Skip'], ...Object.entries(GPA_LABEL)], profile.gpa, v => { profile.gpa = v || null; }, 'field')))),
    h('button', { type: 'button', class: 'plain', id: 'reset', onclick: () => { profile = emptyProfile(); include.gpa = include.citizenship = false; go(0); } }, 'Start over')));
}
function show(n, focus = true) {
  const keep = n && goal; step = n; clearAnswer(); goal = keep; const done = step === RESULTS; $('#results').hidden = !done;
  if (done) { drawSentence(); drawResults(); } else drawQuestion();
  if (focus) { scrollTo(0, 0); $(done ? '#results-title' : '#question').focus({ preventScroll: true }); }
}
function go(n, focus) { if (n !== step) history.pushState({ step: n }, ''); show(n, focus); }
// The browser's Back button closes an open panel first, then goes back one question.
addEventListener('popstate', e => { if (panel.open) { panel.close(); history.pushState({ step }, ''); } else if (data) show(e.state?.step ?? 0); });

// ---------- The awards ----------
function card(r) {
  const a = r.award, [kind, due, left] = dueText(a, r.time);
  return h('li', { class: 'card' }, h('p', { class: `due ${kind}` }, due, left ? h('span', {}, ` · ${left}`) : null),
    h('h2', {}, h('button', { type: 'button', class: 'open', onclick: () => awardPanel(a) }, a.name)),
    h('p', { class: 'tags' }, a.purpose_tags.slice(0, 3).map(t => TAG_LABEL[t]).join(' · ')),
    h('div', { class: 'foot' }, answered() ? badge(r) : h('p', { class: 'verdict' }, classText(a) ? `For ${classText(a)}` : NOMINATION[a.nomination_required.value]), saveButton(a)));
}
const isOpen = r => ['upcoming', 'late'].includes(r.time.state);
function drawResults(announce) {
  const all = matchAll(data.awards, profile, ctx()).filter(r => !profile.interests.length || r.interests.length), known = answered();
  // What a student can act on comes first: a date ahead, then no date (best fits first), then closed for this cycle.
  const rank = r => isOpen(r) ? 0 : r.time.state === 'passed' ? 3 : r.group === 'fit' ? 1 : 2;
  const rows = all.filter(r => !known || r.group !== 'unlikely').sort((x, y) => rank(x) - rank(y) || byDeadline(x, y)), no = known ? all.filter(r => r.group === 'unlikely').sort((x, y) => y.later - x.later || byDeadline(x, y)) : [];
  const title = `${rows.length || 'No'} award${rows.length === 1 ? '' : 's'}${known ? ' might fit you' : ''}`, ul = h('ul', { class: 'cards' }, rows.map(card));
  $('#results-title').textContent = title;
  $('#hint').textContent = !rows.length ? 'Try changing a word in the sentence above.' : isOpen(rows[0]) ? 'Soonest deadlines first.' : 'None has an upcoming deadline listed. Open one to see what to check.';
  $('#cards').replaceChildren(rows.length ? ul : '', no.length ? h('div', { class: 'nofit' }, h('h2', {}, `${plural(no.length, 'award')} probably ${no.length === 1 ? "doesn't" : "don't"} fit`), h('ul', { class: 'cards' }, no.map(card))) : '');
  if (goal) paintGoal(); // changing the sentence updates the recommendation too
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
  not_in_data: () => ["The award data doesn't cover that. ", ASK_ELSE()], no_such_award: () => ["We couldn't match that to an award on Hamilton's list. Try its full name, or type part of it in the box above."],
  eligibility: () => ["This tool can't confirm that you're eligible. Here is what Hamilton's pages say, to go over with ", meet(), '.'],
  chances: () => ["This tool can't predict anyone's chances. ", meet(), ' can help you judge fit.'], essay: () => ["This tool doesn't write or edit applications. ", meet(), ' can help with essays.'],
  browse: () => ['The list is below. Change the words in the sentence above to narrow it down.'], off_topic: () => ["This tool only answers questions about the awards on Hamilton's list."],
};
// "What is there for sophomores?" sets the matching choices, so the student gets the complete list instead of a few picks. No AI is involved.
const SAID = { 'first-year': /first[- ]?years?\b|freshm[ae]n/i, sophomore: /sophomores?/i, junior: /juniors?\b/i, senior: /seniors?\b/i };
function applyQuestion(q) {
  const years = Object.keys(SAID).filter(k => SAID[k].test(q)), abroad = /international students?/i.test(q);
  if (years.length !== 1 && !abroad) return null;
  if (years.length === 1) profile.gradYear = gradYearFor(years[0]);
  if (abroad) profile.citizenship = ['other'];
  go(RESULTS, false);
  return `The list below now shows awards that might fit ${join([...(abroad ? ['international students'] : []), ...(years.length === 1 ? [CLASS_LABEL[years[0]]] : [])])}.`;
}
// A goal, such as "I want to do black hole research". The AI only picks awards on that subject. Whether this student can get them,
// and every reason shown, comes from the matching rules in the browser, so the AI is never told the student's year or citizenship.
let goal = null;
function paintGoal() { $('#answer').hidden = false; $('#answer-body').replaceChildren(h('p', { class: 'asked' }, goal.q), h('div', { class: 'reply' }, spark(), h('div', {}, goalAnswer()))); }
function goalAnswer() {
  if (!goal.awards.length) return [h('p', {}, "Nothing on Hamilton's list clearly matches that. Ask ", meet(), ' for ideas', answered() ? ', or look through the list below.' : ', or answer the quick questions to see what might fit.')];
  const note = h('p', { class: 'small' }, "The AI picked these awards by subject and can miss some. The reasons come from Hamilton's pages, not the AI.");
  if (!answered()) return [h('p', {}, h('strong', {}, `${plural(goal.awards.length, 'award')} could suit that.`), ' Tell us your year and citizenship to see which you can get, and why.'),
    h('p', {}, h('button', { type: 'button', class: 'primary', onclick: () => go(1) }, 'See which ones I can get')), h('ul', { class: 'cards' }, goal.awards.map(a => card(evaluate(a, profile, ctx())))), note];
  const rows = goal.awards.map(a => evaluate(a, profile, ctx())), later = r => r.time.state === 'passed' || r.confirm.some(c => c.nextYear);
  const no = rows.filter(r => r.group === 'unlikely'), next = rows.filter(r => r.group !== 'unlikely' && later(r)), now = rows.filter(r => r.group !== 'unlikely' && !later(r)).sort((x, y) => (y.group === 'fit') - (x.group === 'fit'));
  const why = (k, icon, label, text) => h('li', { class: k }, h('span', { class: 'icon', 'aria-hidden': 'true' }, icon), h('span', {}, h('span', { class: 'sr' }, `${label}: `), text));
  const item = (r, best) => { const [kind, due, left] = dueText(r.award, r.time); return h('li', { class: best ? 'match best' : 'match' }, best ? h('p', { class: 'pill' }, r.group === 'fit' ? 'Best match for you' : 'Closest match for you') : null,
    h('div', { class: 'head' }, h('h3', {}, h('button', { type: 'button', class: 'plain name', onclick: () => awardPanel(r.award) }, r.award.name)), saveButton(r.award)), h('p', { class: `due ${kind}` }, due, left ? h('span', {}, ` · ${left}`) : null), best ? h('p', {}, r.award.description) : null,
    h('ul', { class: 'checks' }, r.blockers.map(c => why('no', '✕', 'Why not', c.text)), r.group === 'unlikely' ? null : [r.why.map(c => why('yes', '✓', 'Why it fits', c.text)), r.confirm.slice(0, 3).map(c => why('maybe', '?', 'To check', c.text))])); };
  const part = (title, list, best) => list.length ? [h('h2', {}, title), h('ul', { class: 'matches' }, list.map((r, i) => item(r, best && !i)))] : [];
  return [now.length ? null : h('p', {}, 'None of the awards on that subject is open to you right now. Here is what comes closest.'), part('Start here', now, true), part('Good for later', next), part("Strong match, but you can't apply", no), note];
}
function showAnswer(r, q) {
  const awards = knownOnly(r.award_ids, data.awards.map(a => a.id)).map(byId), topics = knownOnly(r.topics, TOPICS);
  if (r.kind === 'browse') { const text = applyQuestion(q); if (!text) go(RESULTS, false); return [h('p', {}, text || ASK_TEXT.browse())]; }
  if (r.kind === 'goal') { goal = { q, awards }; return goalAnswer(); }
  if (r.kind === 'answer' && !awards.length) return [h('p', {}, topics.includes('nomination') ? NOMINATION_MEANS : ASK_TEXT.no_such_award())];
  return [r.kind === 'answer' ? null : h('p', {}, (ASK_TEXT[r.kind] || ASK_TEXT.not_in_data)()),
    ...awards.map(a => h('div', { class: 'answer' }, h('div', { class: 'head' }, h('h2', {}, a.name), saveButton(a)), topics.length ? h('dl', {}, topics.map(t => factRow(a, t))) : null,
      h('p', {}, h('button', { type: 'button', class: 'plain', onclick: () => awardPanel(a) }, 'How do I apply?', h('span', { class: 'sr' }, ` ${a.name}`))))),
    awards.length ? h('p', { class: 'small' }, "Facts come from Hamilton's award data. The AI only chose which to show.") : null];
}
// One box for both: typing part of a name lists matching awards right here, and a question goes to the AI.
function findAwards(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (q.length < 3 || words.length > 3 || q.includes('?')) return [];
  const has = text => words.every(w => text.toLowerCase().includes(w)), named = data.awards.filter(a => has(a.name));
  return named.length ? named : data.awards.filter(a => has([a.name, a.description, a.citizenship.countries || '', fieldText(a) || '', ...a.purpose_tags.map(t => TAG_LABEL[t])].join(' ')));
}
const spark = () => $('#ask-label .spark').cloneNode(true);
function setUpAsk() {
  const box = $('#ask'), out = $('#answer'), go = $('#ask-go'), body = $('#answer-body'), hits = $('#hits');
  clearAnswer = () => { goal = null; out.hidden = true; body.replaceChildren(); hits.replaceChildren(); box.value = ''; };
  const list = max => { const found = findAwards(box.value.trim()); hits.replaceChildren(...found.slice(0, max).map(a => h('li', {}, h('button', { type: 'button', onclick: () => awardPanel(a) }, a.name)))); return found; };
  async function send() {
    const q = box.value.trim();
    if (go.getAttribute('aria-disabled')) return;
    if (q.length < 3) { say('Type a name or a question first.'); return box.focus(); }
    const found = list(Infinity);
    if (found.length === 1) return awardPanel(found[0]);
    if (found.length) return say(`${found.length} awards match.`);
    goal = null; out.hidden = false;
    if (!ai.on) return body.replaceChildren(h('p', {}, 'No award matches that. Try part of its name.'));
    go.setAttribute('aria-disabled', 'true'); body.replaceChildren(h('p', { class: 'asked' }, q), h('div', { class: 'reply thinking' }, spark(), h('div', {}, h('p', {}, 'Looking that up…'), h('span', { class: 'bar1' }), h('span', { class: 'bar2' }))));
    const r = await askAi('ask', q), reply = r.error ? [h('p', {}, AI_ERROR[r.error])] : showAnswer(r, q);
    go.removeAttribute('aria-disabled'); out.hidden = false;
    body.replaceChildren(h('p', { class: 'asked' }, q), h('div', { class: 'reply' }, spark(), h('div', {}, reply, removedNote(r.removed))));
  }
  box.maxLength = MAX_TEXT; document.querySelectorAll('#examples button').forEach(b => b.addEventListener('click', () => { box.value = b.textContent; send(); }));
  box.addEventListener('input', () => { const n = list(5).length; if (n) say(`${plural(n, 'award')} ${n === 1 ? 'matches' : 'match'}.`); });
  $('#ask-form').addEventListener('submit', e => { e.preventDefault(); send(); });
  $('#answer-close').addEventListener('click', () => { clearAnswer(); box.focus(); });
}
function paintAsk() {
  $('#ask-area').classList.toggle('ai', ai.on); $('#examples').hidden = !ai.on;
  $('#ask-title').textContent = ai.on ? 'Or ask AI' : 'Or search by name'; $('#ask-go .sr').textContent = ai.on ? 'Ask' : 'Search';
  $('#ask').placeholder = ai.on ? 'Tell me what you want to do' : 'Truman'; $('#ask-note').textContent = ai.on ? AI_NOTICE : ''; $('#demo').hidden = !ai.demo;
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
        bullets('To confirm', x.confirm), bullets("You'd also need", x.needs), bullets('If you win', x.after),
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
  $('#todo').replaceChildren(h('strong', {}, 'Found one?'), ' Save it, then ', link(data.meta.compass_url, 'meet Melissa Welshans', 'in Compass'), '.');
  $('#open-shortlist').addEventListener('click', shortlistPanel); $('#open-privacy').addEventListener('click', () => openPanel(privacyView()));
  history.replaceState(null, ''); setUpAsk(); paintAsk(); show(0, false); $('#app').hidden = false; $('#loading').remove();
  if (HAS_AI) aiStatus().then(s => { ai = s; paintAsk(); }); // the page never waits for this
} catch {
  $('#loading')?.replaceChildren('The award list could not load. Refresh the page, or use ', link(LIST_PAGE, "Hamilton's Award Opportunities page"), '.');
}
