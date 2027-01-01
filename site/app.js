// Draws the page. Everything is on one page. Answers live only in the variables below: refreshing or closing the page clears them.
// Nothing here writes to cookies, storage or the address bar, and the only request is for data.json,
// unless the AI help is switched on. ai.js then sends the text typed in an AI box, and nothing else.
import { matchAll, evaluate, emptyProfile, gradYearOptions, timing, byDeadline, deadlineMoment, join, classText, citizenshipText, gpaText, fieldText, CLASS_LABEL, FIELD_LABEL, TAG_LABEL, GPA_LABEL } from './match.js';
import { longDate, plainDate, datePieces, DEADLINE_LABEL, NOMINATION, looseDates, fixedDates, nextStep, isEarlyStep, calendarEvents, makeIcs, shortlistText, shortlistItem, profileLines } from './format.js';

import { HAS_AI, aiStatus, askAi, knownOnly, MAX_TEXT, TOPICS } from './ai.js';

const LIST_PAGE = 'https://www.hamilton.edu/academics/centers/fellowships/awards/national-awards';
const RECIPIENTS_PAGE = 'https://www.hamilton.edu/academics/centers/fellowships/recipients/home';
const NOMINATION_MEANS = 'Campus nomination means Hamilton has to put you forward, so you apply through the fellowships office first, with an earlier campus deadline.';
let data, ai = { on: HAS_AI }, // shown at once if the site has an AI address, then corrected by aiStatus
   profile = emptyProfile(), citizenshipSkipped = false, submitted = false;
const shortlist = new Set(), include = { gpa: false, citizenship: false };
let filters = freshFilters();
function freshFilters() { return { q: '', nomination: '', classYear: '', field: '', tag: '', citizenship: '', when: '', unknown: true, sort: 'deadline' }; }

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

// ---------- Award card ----------
function dateTile(a, time) {
  if (!a.deadline) return h('div', { class: 'tile none' }, h('span', {}, 'No date listed'));
  const shown = time.state === 'late' ? fixedDates(a, new Date()).find(x => +deadlineMoment(x.date) === +time.next).date : a.deadline, d = datePieces(shown);
  return h('div', { class: `tile ${time.state}`, 'aria-hidden': 'true' }, h('span', { class: 'mon' }, d.month), h('span', { class: 'day' }, d.day), h('span', { class: 'yr' }, d.year));
}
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
const bullets = (title, items, tag = 'h5') => items.length ? [h(tag, { class: 'minor' }, title), h('ul', {}, items.map(t => h('li', {}, t)))] : [];
const fact = (k, v) => h('div', {}, h('dt', {}, k), h('dd', v ? {} : { class: 'unknown' }, v || "Hamilton's page doesn't say"));
function sources(a) {
  const rows = [['Nomination', a.nomination_required], ['Deadline', a.deadline_source && { sources: [a.deadline_source] }], ...a.other_dates.map(d => ['Date', d]), ['Class year', a.class_years], ['Citizenship', a.citizenship], ['GPA', a.gpa], ['Field', a.fields_of_study], ...a.other_requirements.map(r => ['Requirement', r])];
  return h('ul', { class: 'sources' }, rows.flatMap(([k, o]) => (o?.sources || []).map(s => h('li', {}, `${k}: `, s.url ? [`“${s.text}” `, link(s.url, s.url === LIST_PAGE ? 'Awards list' : 'Award page')] : s.text))));
}
function saveButton(a) {
  const b = h('button', { type: 'button', class: 'save', 'data-award': a.id, onclick: () => {
    shortlist.has(a.id) ? shortlist.delete(a.id) : shortlist.add(a.id);
    shortlistChanged(); say(`${a.name} ${shortlist.has(a.id) ? 'added to' : 'removed from'} your shortlist.`);
  } });
  paintSave(b, a.name);
  return b;
}
function paintSave(b, name) { const on = shortlist.has(b.dataset.award); b.classList.toggle('on', on); b.replaceChildren(on ? 'Remove from shortlist' : 'Add to shortlist', h('span', { class: 'sr' }, ` ${name}`)); }
// One award can appear in the chat, the results and the full list at once, so every button is updated together.
function shortlistChanged() {
  updateCount(); draw('shortlist');
  document.querySelectorAll('.save').forEach(b => paintSave(b, data.awards.find(a => a.id === b.dataset.award).name));
}
function card(a, r) {
  const time = r ? r.time : timing(a, new Date());
  const must = a.other_requirements.filter(x => x.kind === 'requirement'), prefers = a.other_requirements.filter(x => x.kind === 'preference').map(x => x.text);
  const facts = h('dl', { class: 'facts' },
    fact('Class year', classText(a) && classText(a)[0].toUpperCase() + classText(a).slice(1) + (a.class_years.note ? `. ${a.class_years.note}` : '')),
    fact('Citizenship', citizenshipText(a) && citizenshipText(a) + (a.citizenship.note ? ` ${a.citizenship.note}` : '')),
    fact('Minimum GPA', gpaText(a)), fact('Field of study', fieldText(a) && fieldText(a)[0].toUpperCase() + fieldText(a).slice(1) + (a.fields_of_study.note ? `. ${a.fields_of_study.note}` : '')));
  const about = [
    ...bullets('Requirements', must.map(x => x.private_check ? `${x.text} (check this privately)` : x.text)), ...bullets('Helpful to have', prefers),
    h('h5', { class: 'minor' }, 'Our labels'), h('p', { class: 'small' }, `${join(a.purpose_tags.map(t => TAG_LABEL[t]))}. These are HamApps' own labels.`),
    h('h5', { class: 'minor' }, "Hamilton's wording"), sources(a),
  ];
  return h('li', { class: 'card' }, dateTile(a, time), h('div', { class: 'body' },
    h('div', { class: 'head' }, h('h4', {}, a.name), saveButton(a)),
    h('p', { class: `nom ${a.nomination_required.value}` }, NOMINATION[a.nomination_required.value], a.nomination_required.value === 'unclear' ? `. ${a.nomination_required.note || ''}` : ''),
    deadlineLines(a, time),
    r ? [
      r.interests.length ? h('p', { class: 'small' }, `Matches your interest in ${join(r.interests.map(t => TAG_LABEL[t].toLowerCase()))}.`) : null,
      ...bullets('Why it may not fit', r.blockers.map(c => c.text)),
      ...bullets('Why it matched', r.why.map(c => c.text)), ...bullets('What to confirm', [...r.confirm.map(c => c.text), ...(r.silent && r.group !== 'unlikely' ? [r.silent] : [])]),
      ...(r.group !== 'unlikely' ? bullets("You'd also need", r.needs) : []),
      r.group !== 'unlikely' ? h('p', { class: 'next' }, h('strong', {}, 'Next step: '), nextStep(a, time)) : null,
      h('details', {}, h('summary', {}, 'About this award', h('span', { class: 'sr' }, `: ${a.name}`)), h('p', {}, a.description), facts, about),
    ] : [h('p', {}, a.description), facts, h('details', {}, h('summary', {}, 'Requirements and sources', h('span', { class: 'sr' }, ` for ${a.name}`)), h('p', { class: 'next' }, h('strong', {}, 'Next step: '), nextStep(a, time)), about)],
    h('p', { class: 'links' }, a.hamilton_url ? link(a.hamilton_url, 'Hamilton page', `for ${a.name}`) : link(LIST_PAGE, "Hamilton's awards list", `for ${a.name}`), a.official_url ? link(a.official_url, 'Official site', `for ${a.name}`) : null,
      a.link_problem ? h('span', { class: 'small' }, 'The official link may not open the right page.') : !a.official_url && !a.hamilton_url ? h('span', { class: 'small' }, "Hamilton's list has no working link for this award.") : null)));
}
// Long lists start short, with a button for the rest.
function cardList(results, first = Infinity, draw = r => card(r.award, r)) {
  const ul = h('ul', { class: 'cards' }, results.slice(0, first).map(draw)), rest = results.slice(first);
  if (!rest.length) return [ul];
  const b = h('button', { type: 'button', class: 'more', onclick: () => {
    const items = rest.map(draw); ul.append(...items); b.remove();
    const t = items[0].querySelector('h4'); t.tabIndex = -1; t.focus();
  } }, `Show ${rest.length} more`);
  return [ul, b];
}

// ---------- AI help (optional) ----------
const AI_NOTICE = 'This text is sent to an AI service. Please leave out your name, GPA and other personal details.';
const AI_ERROR = { limit: 'AI help has reached its limit for now. Everything else on this site still works.', off: 'AI help is switched off right now. Everything else on this site still works.', failed: "The AI didn't answer. Try again, or carry on without it." };
const removedNote = list => list?.length ? h('p', { class: 'small' }, `Before sending, we removed what looked like: ${join(list)}.`) : null;
const demoNote = () => h('p', { class: 'demo', hidden: !ai.demo }, 'Demo mode: practice replies from simple keyword matching, not a real AI.');
function aiBox({ id, label, button, task, show, title }) {
  const area = h('textarea', { id, rows: 3, maxlength: MAX_TEXT, 'aria-describedby': `${id}-note` }), out = h('div', { class: 'ai-out' });
  const go = h('button', { type: 'button', onclick: async () => {
    if (area.value.trim().length < 3) { out.replaceChildren(h('p', {}, 'Type a few words first.')); say('Type a few words first.'); return area.focus(); }
    if (go.getAttribute('aria-disabled')) return;
    go.setAttribute('aria-disabled', 'true'); out.replaceChildren(h('p', {}, 'Asking the AI…')); say('Asking the AI.');
    const r = await askAi(task, area.value);
    go.removeAttribute('aria-disabled');
    if (r.error) { out.replaceChildren(...[h('p', {}, AI_ERROR[r.error]), removedNote(r.removed)].filter(Boolean)); say(AI_ERROR[r.error]); return; }
    const head = h('h3', { tabindex: '-1' }, title);
    out.replaceChildren(...[head, ...show(r, out), removedNote(r.removed)].filter(Boolean)); if (out.isConnected) head.focus();
  } }, button);
  return h('div', { class: 'ai' }, demoNote(),
    h('label', { for: id }, label), area, h('p', { id: `${id}-note`, class: 'small' }, `${AI_NOTICE} ${MAX_TEXT} characters at most.`), go, out);
}
const goalsBox = apply => aiBox({ id: 'goals', task: 'goals', label: 'Or describe your goals in a sentence or two', button: 'Suggest interests', title: 'Suggested interests', show: (r, out) => {
  const tags = knownOnly(r.tags, Object.keys(TAG_LABEL)), picked = new Set(tags);
  if (!tags.length) return [h('p', {}, 'The AI found no clear match. Choose from the list above instead.')];
  const close = text => { out.replaceChildren(h('p', {}, text)); say(text); $('#goals').focus(); };
  return [h('p', {}, 'Nothing changes until you add them. Untick any that are wrong.'),
    h('div', { class: 'choices' }, tags.map(t => choice('checkbox', 'suggested', t, TAG_LABEL[t], true, e => { e.target.checked ? picked.add(t) : picked.delete(t); }))),
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary', onclick: () => { const add = [...picked]; if (add.length) apply(add); close(add.length ? `Added ${join(add.map(t => TAG_LABEL[t].toLowerCase()))} to your interests.` : 'Nothing was added.'); } }, 'Add to my interests'),
      h('button', { type: 'button', onclick: () => close('Suggestions ignored.') }, 'Ignore'))];
} });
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
const ASK_TEXT = {
  not_in_data: () => ["The award data doesn't cover that. ", ASK_ELSE()], no_such_award: () => ["We couldn't match that to an award on Hamilton's list. Try its full name, or ", h('a', { href: '#browse' }, 'search the full list'), '.'],
  eligibility: () => ["This tool can't confirm that you're eligible. Here is what Hamilton's pages say, to go over with ", link(data.meta.compass_url, 'Melissa Welshans', 'in Compass'), '.'],
  chances: () => ["This tool can't predict anyone's chances. ", link(data.meta.compass_url, 'Melissa Welshans', 'in Compass'), ' can help you judge fit.'], essay: () => ["This tool doesn't write or edit applications. ", link(data.meta.compass_url, 'Melissa Welshans', 'in Compass'), ' can help with essays.'],
  browse: () => ['For a complete list, ', h('a', { href: '#match' }, 'answer a few quick questions'), ' to see awards that may fit you, or ', h('a', { href: '#browse' }, 'search and filter every award'), ' by deadline, class year and more.'], off_topic: () => ["This tool only answers questions about the awards on Hamilton's list."],
};
function showAnswer(r) {
  const awards = knownOnly(r.award_ids, data.awards.map(a => a.id)).map(id => data.awards.find(a => a.id === id)), topics = knownOnly(r.topics, TOPICS);
  if (r.kind === 'answer' && !awards.length) return [h('p', {}, topics.includes('nomination') ? NOMINATION_MEANS : ASK_TEXT.no_such_award())];
  const intro = r.kind === 'answer' ? ["From Hamilton's award data. The AI only chose which facts to show, so check that they answer your question."] : (ASK_TEXT[r.kind] || ASK_TEXT.not_in_data)();
  return [h('p', {}, intro), ...awards.map(a => h('div', { class: 'answer' }, h('div', { class: 'head' }, h('h2', {}, a.name), saveButton(a)), topics.length ? h('dl', {}, topics.map(t => factRow(a, t))) : null,
    h('p', { class: 'links' }, a.hamilton_url ? link(a.hamilton_url, 'Hamilton page', `for ${a.name}`) : null, a.official_url ? link(a.official_url, 'Official site', `for ${a.name}`) : null)))];
}
// The chat. Each question is sent on its own: earlier ones are only shown here, and are gone after a refresh.
const EXAMPLES = ['When is the Truman due?', 'What is the Watson Fellowship?', 'Do I need to be a U.S. citizen for the Udall?', 'What is there for sophomores?'];
function chatView() {
  const top = [h('h1', {}, 'Find fellowships worth asking about')];
  if (!HAS_AI) return [...top, h('p', { class: 'lede' }, 'Answer a few quick questions, or search every award, all on this page.')];
  if (!ai.on) return [...top, h('p', { class: 'lede' }, 'The chat is switched off right now. You can still ', h('a', { href: '#match' }, 'find your matches'), ' and ', h('a', { href: '#browse' }, 'search every award'), '.')];
  const log = h('div', { class: 'log', role: 'log', 'aria-label': 'Conversation', tabindex: '0', hidden: true });
  const area = h('textarea', { id: 'ask', rows: 2, maxlength: MAX_TEXT, placeholder: 'For example: When is the Goldwater due on campus?', 'aria-describedby': 'ask-note', onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } } });
  const go = h('button', { type: 'button', class: 'primary', onclick: () => send() }, 'Ask');
  const clear = h('button', { type: 'button', hidden: true, onclick: () => { log.replaceChildren(); log.hidden = clear.hidden = true; examples.hidden = false; area.value = ''; area.focus(); say('Chat cleared.'); } }, 'Clear chat');
  const examples = h('div', { class: 'examples' }, h('p', { class: 'small' }, 'Or try one of these:'), EXAMPLES.map(q => h('button', { type: 'button', onclick: () => { area.value = q; send(); area.focus(); } }, q)));
  async function send() {
    const q = area.value.trim();
    if (go.getAttribute('aria-disabled')) return;
    if (q.length < 3) { say('Type a question first.'); return area.focus(); }
    const mine = h('p', { class: 'you' }, h('span', { class: 'sr' }, 'You asked: '), q), reply = h('div', { class: 'reply' }, h('p', {}, 'Looking that up…'));
    log.hidden = clear.hidden = false; examples.hidden = true; log.append(mine, reply); area.value = '';
    const show = () => { log.scrollTop += mine.getBoundingClientRect().top - log.getBoundingClientRect().top - 12; };
    show(); go.setAttribute('aria-disabled', 'true');
    const r = await askAi('ask', q);
    go.removeAttribute('aria-disabled');
    reply.replaceChildren(...[...(r.error ? [h('p', {}, AI_ERROR[r.error])] : showAnswer(r)), removedNote(r.removed)].filter(Boolean)); show();
    if (r.error && !area.value) area.value = q; // so it can be sent again
  }
  return [...top, h('p', { class: 'lede' }, 'Ask a question here, or keep scrolling to find your matches and see every award.'),
    h('div', { class: 'ai chat' }, demoNote(), log, h('label', { for: 'ask' }, 'Ask about an award'), area,
      h('div', { class: 'actions' }, go, clear), examples,
      h('p', { id: 'ask-note', class: 'small' }, `${AI_NOTICE} Name the award each time, because the chat doesn't remember earlier questions.`))];
}
function fillAi() {
  const g = $('#goals-slot');
  if (!ai.on) return g?.replaceChildren();
  if (g && !g.children.length) g.append(goalsBox(add => { profile.interests = [...new Set([...profile.interests, ...add])]; document.querySelectorAll('[name=interest]').forEach(x => { x.checked = profile.interests.includes(x.value); }); if (submitted) drawResults($('#results')); }));
}

// ---------- Find my matches ----------
function question(title, why, ...body) {
  return h('fieldset', {}, h('legend', {}, title), h('p', { class: 'why' }, `Why we ask: ${why}`), ...body);
}
const choice = (type, name, value, label, checked, onchange) => h('label', { class: 'choice' }, h('input', { type, name, value, checked, onchange }), h('span', {}, label));
function select(id, label, options, value, onchange) {
  return h('div', { class: 'field' }, h('label', { for: id }, label), h('select', { id, onchange }, options.map(([v, t]) => h('option', { value: v, selected: String(v) === String(value ?? '') }, t))));
}
function matchView() {
  const names = data.concentrations.map(c => c.name), conc = [['', 'Skip this'], ['Undecided', 'Undecided'], ...names.map(n => [n, n])];
  const results = h('section', { id: 'results', 'aria-labelledby': 'results-title' });
  const changed = () => { if (submitted) drawResults(results); draw('shortlist'); };
  const setConc = () => { profile.concentrations = [...new Set([$('#conc1').value, $('#conc2').value].filter(Boolean))]; changed(); };
  const cit = (k, label) => choice('checkbox', 'citizenship', k, label, profile.citizenship.includes(k), e => {
    profile.citizenship = e.target.checked ? [...profile.citizenship, k] : profile.citizenship.filter(x => x !== k);
    citizenshipSkipped = false; form.querySelector('[value=skip]').checked = false; changed();
  });
  const form = h('form', { autocomplete: 'off', onsubmit: e => { e.preventDefault(); submitted = true; drawResults(results); draw('shortlist'); const t = $('#results-title'); t.scrollIntoView(); t.focus({ preventScroll: true }); } },
    question('When do you expect to graduate?', 'most awards are for certain class years.',
      select('grad', 'Graduation year', [['', 'Skip this'], ...gradYearOptions(new Date()).map(o => [o.value, o.label]), ['graduated', 'Already graduated']], profile.gradYear, e => { const v = e.target.value; profile.gradYear = v === '' ? null : v === 'graduated' ? v : Number(v); changed(); })),
    question('What is your concentration?', 'some awards are for certain fields.', h('div', { class: 'row' },
      select('conc1', 'Concentration', conc, profile.concentrations[0], setConc), select('conc2', 'Second concentration, if any', [['', 'None'], ...names.map(n => [n, n])], profile.concentrations[1], setConc))),
    question('What interests you?', 'we list awards with these purposes first. Choose any number.', h('div', { class: 'choices' },
      Object.entries(TAG_LABEL).map(([k, l]) => choice('checkbox', 'interest', k, l, profile.interests.includes(k), e => { profile.interests = e.target.checked ? [...profile.interests, k] : profile.interests.filter(x => x !== k); changed(); }))), h('div', { id: 'goals-slot' })),
    question('What is your citizenship?', 'many awards are limited by citizenship. Choose all that apply.', h('div', { class: 'choices' },
      cit('us', 'U.S. citizen'), cit('pr', 'U.S. permanent resident'), cit('other', 'Citizen of another country'),
      choice('checkbox', 'citizenship', 'skip', 'Prefer not to say', citizenshipSkipped, e => { citizenshipSkipped = e.target.checked; if (e.target.checked) { profile.citizenship = []; form.querySelectorAll('[name=citizenship]:not([value=skip])').forEach(x => { x.checked = false; }); } changed(); }))),
    question('What is your GPA? (optional)', 'a few awards have a minimum. A range is enough.', h('div', { class: 'choices' },
      [...Object.entries(GPA_LABEL), ['', 'Prefer not to say']].map(([k, l]) => choice('radio', 'gpa', k, l, k === '' ? false : profile.gpa === k, () => { profile.gpa = k || null; changed(); })))),
    h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'primary' }, 'Show my matches'),
      h('button', { type: 'button', onclick: () => { profile = emptyProfile(); citizenshipSkipped = false; submitted = false; include.gpa = include.citizenship = false; draw('match'); draw('shortlist'); $('#match h2').focus(); say('Your answers are cleared.'); } }, 'Clear my answers')));
  return [h('h2', { class: 'title', tabindex: '-1' }, 'Find my matches'),
    h('p', { class: 'lede' }, 'Five quick questions, and you can skip any of them. Your answers stay in this browser tab and disappear when you refresh or close it. ', h('a', { href: '#privacy' }, 'Where your answers go'), '.'), form, results];
}
// What to do once there is a list, in the order the fellowships office suggests.
const whatNow = () => h('section', { class: 'now', 'aria-labelledby': 'now-title' }, h('h3', { id: 'now-title' }, 'What to do next'), h('ol', {},
  h('li', {}, 'Add the awards you like to your ', h('a', { href: '#shortlist' }, 'shortlist'), '. It lists their deadlines, and you can print it or add the dates to your calendar.'),
  h('li', {}, "Read each award's own page, then see ", link(RECIPIENTS_PAGE, 'which Hamilton students have won'), ' and what they did.'),
  h('li', {}, link(data.meta.compass_url, 'Book a meeting with Melissa Welshans', 'in Compass'), ', Director of Student Fellowships, and bring your shortlist. For awards that need campus nomination, you have to go through the fellowships office.'),
  h('li', {}, 'For awards that need no nomination, the Writing Center and your professors can help too.')));
function drawResults(box) {
  const all = matchAll(data.awards, profile, ctx()), of = g => all.filter(r => r.group === g), fit = of('fit'), check = of('check'), no = of('unlikely');
  const later = no.filter(r => r.later), never = no.filter(r => !r.later), picked = profile.interests.length > 0;
  // With interests chosen, other awards stay one click away instead of being mixed in.
  const block = (list, first) => {
    if (!picked) return cardList(list, first);
    const yes = list.filter(r => r.interests.length), rest = list.filter(r => !r.interests.length);
    return [yes.length ? cardList(yes, first) : h('p', {}, 'None of these match the interests you chose.'), rest.length ? h('details', { class: 'fold' }, h('summary', {}, `${rest.length} more outside the interests you chose`), cardList(rest, first)) : null];
  };
  const group = (id, title, text, list, first) => h('section', { class: `group ${id}`, 'aria-labelledby': `g-${id}` }, h('h3', { id: `g-${id}` }, `${title} (${list.length})`), h('p', {}, text), list.length ? block(list, first) : h('p', {}, 'None with your current answers.'));
  box.replaceChildren(h('h2', { id: 'results-title', tabindex: '-1', class: 'title' }, 'Your results'),
    h('p', {}, `${plural(fit.length, 'award')} may fit, ${fit.length ? 'and ' : ''}${check.length} ${check.length === 1 ? 'is' : 'are'} worth checking. `, h('strong', {}, 'Confirm details with the official site or the fellowships office.'), ` Data last checked on ${plainDate(data.meta.last_checked)}.`),
    h('p', {}, NOMINATION_MEANS), whatNow(),
    group('fit', 'Looks like a fit', 'Your answers match every requirement we could check. Read "You\'d also need" for the rest.', fit, SHORT),
    group('check', 'Worth checking', "Something is unknown, skipped or close to a cutoff. Don't rule these out yet.", check, SHORT),
    h('section', { class: 'group unlikely', 'aria-labelledby': 'g-unlikely' }, h('h3', { id: 'g-unlikely' }, `Likely not a match (${no.length})`),
      later.length ? h('details', { class: 'fold' }, h('summary', {}, `Not yet: ${plural(later.length, 'award')} you could apply for in a later year`), cardList(later, 10)) : null,
      never.length ? h('details', { class: 'fold' }, h('summary', {}, `${plural(never.length, 'award')} that ${never.length === 1 ? "doesn't" : "don't"} seem to fit, with the reasons`), cardList(never, 10)) : null,
      no.length ? null : h('p', {}, 'None with your current answers.')));
  say(`${fit.length} look like a fit, ${check.length} worth checking, ${no.length} likely not a match.`);
}

// ---------- Browse ----------
const CIT_KEY = { us: 'us_citizen', pr: 'us_permanent_resident', other: 'other_citizen' };
function keep(a, time) {
  const f = filters, list = v => [].concat(v), silent = v => v === 'unknown' && f.unknown;
  if (f.q) { const hay = [a.name, a.description, ...a.other_requirements.map(r => r.text), ...a.purpose_tags.map(t => TAG_LABEL[t]), fieldText(a) || '', a.citizenship.countries || ''].join(' ').toLowerCase(); if (!f.q.toLowerCase().split(/\s+/).every(w => hay.includes(w))) return false; }
  if (f.nomination && a.nomination_required.value !== f.nomination && a.nomination_required.value !== 'unclear') return false;
  if (f.classYear) { const v = a.class_years.value, under = !['recent-graduate', 'graduate-student'].includes(f.classYear); if (!silent(v) && !list(v).includes(f.classYear) && !(under && list(v).includes('any'))) return false; }
  if (f.field) { const v = a.fields_of_study.value; if (!silent(v) && !list(v).includes(f.field) && !list(v).includes('any')) return false; }
  if (f.tag && !a.purpose_tags.includes(f.tag)) return false;
  if (f.citizenship) { const v = a.citizenship[CIT_KEY[f.citizenship]]; if (v === 'no' || (['unknown', 'unclear'].includes(v) && !f.unknown)) return false; }
  if (f.when && f.when !== ({ late: 'upcoming' }[time.state] || time.state)) return false;
  return true;
}
const SHORT = 5; // each part of the list starts short, so the rest of the page stays easy to reach
function browseView() {
  const out = h('div', { id: 'list' });
  const fill = announce => {
    const now = new Date(), rows = data.awards.map(a => ({ award: a, time: timing(a, now) })).filter(r => keep(r.award, r.time)).sort(byDeadline), c = r => card(r.award);
    const part = (title, text, list) => list.length ? h('section', {}, h('h3', {}, `${title} (${list.length})`), h('p', {}, text), cardList(list, SHORT, c)) : null;
    const is = (...s) => rows.filter(r => s.includes(r.time.state));
    out.replaceChildren(h('p', { class: 'total' }, `Showing ${rows.length} of ${data.awards.length} awards.`),
      ...(!rows.length ? [h('p', {}, 'No awards match. Try removing a filter.')] : filters.sort === 'name'
        ? [h('h3', {}, 'All awards, A to Z'), ...cardList([...rows].sort((x, y) => x.award.name.localeCompare(y.award.name)), SHORT, c)]
        : [part('Coming up', 'Soonest first.', is('upcoming', 'late')), part('Passed this cycle', 'Plan ahead for next year. Dates for next year are not known yet.', is('passed')), part('Deadline not listed', "Hamilton's list has no date for these. Check each official site.", is('unknown'))].filter(Boolean)));
    if (announce) say(`Showing ${rows.length} of ${data.awards.length} awards.`);
  };
  const set = k => e => { filters[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; fill(true); };
  let wait;
  const wide = matchMedia('(min-width: 56rem)').matches, opts = o => [['', 'Any'], ...Object.entries(o)];
  const without = (o, k) => Object.fromEntries(Object.entries(o).filter(([x]) => x !== k).map(([x, l]) => [x, l[0].toUpperCase() + l.slice(1)]));
  const panel = h('details', { class: 'filters', open: wide }, h('summary', {}, 'Filters'), h('div', { class: 'filter-grid' },
    select('f-nom', 'Campus nomination', opts({ yes: 'Required', no: 'Not required' }), filters.nomination, set('nomination')),
    select('f-when', 'Deadline', opts({ upcoming: 'Coming up', passed: 'Passed this cycle', unknown: 'Not listed' }), filters.when, set('when')),
    select('f-class', 'Class year', opts(without(CLASS_LABEL, 'any')), filters.classYear, set('classYear')),
    select('f-field', 'Field of study', opts(without(FIELD_LABEL, 'any')), filters.field, set('field')),
    select('f-tag', 'Purpose', opts(TAG_LABEL), filters.tag, set('tag')),
    select('f-cit', 'Open to', opts({ us: 'U.S. citizens', pr: 'U.S. permanent residents', other: 'Citizens of other countries' }), filters.citizenship, set('citizenship')),
    select('f-sort', 'Sort by', [['deadline', 'Deadline'], ['name', 'Name']], filters.sort, set('sort')),
    choice('checkbox', 'unknown', '1', "Include awards where Hamilton's page doesn't say", filters.unknown, set('unknown')),
    h('button', { type: 'button', onclick: () => { filters = freshFilters(); draw('browse'); $('#q').focus(); say('Filters cleared.'); } }, 'Clear filters')));
  fill();
  return [h('h2', { class: 'title' }, 'Browse all awards'), h('p', { class: 'lede' }, NOMINATION_MEANS),
    h('div', { class: 'browse' }, h('form', { class: 'side', role: 'search', autocomplete: 'off', onsubmit: e => e.preventDefault() },
      h('div', { class: 'field' }, h('label', { for: 'q' }, 'Search by name or keyword'), h('input', { id: 'q', type: 'search', value: filters.q, oninput: e => { filters.q = e.target.value.trim(); clearTimeout(wait); wait = setTimeout(() => fill(true), 200); } })), panel), out)];
}

// ---------- Shortlist ----------
function download(name, type, text) {
  const url = URL.createObjectURL(new Blob([text], { type })), a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function shortlistView() {
  const now = new Date(), rows = data.awards.filter(a => shortlist.has(a.id)).map(a => evaluate(a, profile, ctx())).sort(byDeadline);
  const title = h('h2', { class: 'title', tabindex: '-1' }, 'Your shortlist'), compass = link(data.meta.compass_url, 'Book a meeting in Compass');
  if (!rows.length) {
    const fit = submitted ? matchAll(data.awards, profile, ctx()).filter(r => r.group === 'fit') : [];
    return [title, h('p', { class: 'lede' }, 'Nothing here yet. Add awards from your matches or the full list, then print them for a meeting with Melissa Welshans, Director of Student Fellowships.'),
      h('div', { class: 'actions' }, fit.length ? h('button', { type: 'button', class: 'primary', onclick: () => { fit.forEach(r => shortlist.add(r.award.id)); shortlistChanged(); $('#shortlist h2').focus(); } }, `Add the ${plural(fit.length, 'award')} that ${fit.length === 1 ? 'looks' : 'look'} like a fit`) : h('a', { class: 'button primary', href: '#match' }, 'Find my matches'), h('a', { class: 'button', href: '#browse' }, 'Browse all awards'))];
  }
  const events = calendarEvents(rows.map(r => r.award), now), sheet = h('div', { class: 'sheet' });
  const fill = () => {
    const who = profileLines(profile, include);
    sheet.replaceChildren(who.length ? h('p', { class: 'who' }, who.join(' · ')) : '', h('ol', { class: 'picks' }, rows.map(r => {
      const x = shortlistItem(r, include, now);
      return h('li', {}, h('div', { class: 'head' }, h('h3', {}, x.name), h('button', { type: 'button', class: 'noprint', 'aria-label': `Remove ${x.name}`, onclick: () => { shortlist.delete(r.award.id); shortlistChanged(); $('#shortlist h2').focus(); say(`${x.name} removed.`); } }, 'Remove')),
        h('p', {}, h('strong', {}, x.deadline)), x.more.map(m => h('p', { class: 'small' }, m)), h('p', {}, x.nomination),
        bullets('To confirm', x.confirm, 'h4'), bullets("You'd also need", x.needs, 'h4'), h('p', {}, h('strong', {}, 'Next step: '), x.next),
        h('p', { class: 'links' }, x.links.map((u, i) => link(u, u, `, ${i || !r.award.hamilton_url ? 'official site' : 'Hamilton page'} for ${x.name}`))));
    })), h('p', { class: 'small' }, `Award data last checked on ${plainDate(data.meta.last_checked)}. Confirm details with the official site or the fellowships office.`));
  };
  fill();
  const opt = (k, label) => choice('checkbox', `inc-${k}`, k, label, include[k], e => { include[k] = e.target.checked; fill(); });
  return [title, h('div', { class: 'noprint' }, h('p', { class: 'lede' }, 'Take this to Melissa Welshans, Director of Student Fellowships. ', compass, '.'),
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary', onclick: () => print() }, 'Print or save as PDF'),
      h('button', { type: 'button', onclick: () => download('fellowship-shortlist.txt', 'text/plain;charset=utf-8', shortlistText(rows, profile, include, data.meta, new Date())) }, 'Download as text'),
      events.length ? h('button', { type: 'button', onclick: () => download('fellowship-deadlines.ics', 'text/calendar;charset=utf-8', makeIcs(rows.map(r => r.award), new Date())) }, `Add ${plural(events.length, 'date')} to calendar`) : null),
    events.length ? null : h('p', { class: 'small' }, 'None of these awards has a listed date still ahead, so there is nothing to add to a calendar yet.'),
    h('fieldset', { class: 'plain' }, h('legend', {}, 'Left out unless you add them'), h('div', { class: 'choices' }, opt('gpa', 'Include my GPA range'), opt('citizenship', 'Include my citizenship')))), sheet];
}

// ---------- Privacy ----------
// Every statement here has to stay true. Check it again if the hosting, the AI or the data handling changes.
function privacyView() {
  const part = (title, ...body) => [h('h3', {}, title), ...body];
  return [h('h2', { class: 'title' }, 'Where your answers go'),
    h('p', { class: 'lede' }, "Your answers stay in this browser tab. They aren't sent to HamApps, Hamilton, the fellowships office or other students."),
    ...part('Your answers and shortlist', h('ul', {},
      h('li', {}, 'Your class year, concentration, interests, citizenship and GPA range are matched to awards by code running in your browser. None of it is sent anywhere.'),
      h('li', {}, 'We never ask for your name, email or student ID, and you can skip any question, including GPA.'),
      h('li', {}, 'Nothing is saved. Refreshing or closing the page clears your answers and your shortlist. There are no accounts, cookies or visitor tracking.'),
      h('li', {}, 'If you print or download your shortlist, that copy is yours. Your GPA range and citizenship are left out unless you choose to add them.'))),
    ...part('AI help', ai.on
      ? h('ul', {}, h('li', {}, "AI help is on. What you type in the chat or the goals box is sent to an AI model run by Amazon Web Services. Your answers under “Find my matches” are never sent."),
        h('li', {}, "We don't save what you type, and the AI service is set not to keep it. Amazon's one stated exception is content its systems flag as possible child sexual abuse material."),
        h('li', {}, 'Before sending, we remove what looks like an email address, phone number, ID number or GPA. That can miss things, so leave out personal details.'), h('li', {}, 'You never have to use it. Everything else works without it.'))
      : h('p', {}, 'AI help is off, so nothing you type is sent to an AI.')),
    ...part('Loading the site', h('p', {}, "The site is hosted on Amazon Web Services. Like any website, it receives your internet address in order to send you the page. We don't keep a log of visits. Links to Hamilton and award sites open those sites, which have their own privacy rules.")),
    ...part('Questions', h('p', { class: 'draft' }, h('strong', {}, 'Draft. '), 'A privacy contact has not been named yet. One will be listed here before launch.'))];
}

// ---------- The page ----------
const SECTIONS = { chat: chatView, match: matchView, browse: browseView, shortlist: shortlistView, privacy: privacyView };
function draw(id) { $(`#${id}`).replaceChildren(...SECTIONS[id]().flat(9).filter(Boolean)); if (id === 'match') fillAi(); }
function updateCount() {
  const c = $('#count'); c.hidden = !shortlist.size; c.replaceChildren(String(shortlist.size), h('span', { class: 'sr' }, ' saved'));
  document.body.classList.toggle('has-picks', shortlist.size > 0); // printing then gives the shortlist alone
}
try {
  const res = await fetch('data.json'); if (!res.ok) throw new Error();
  data = await res.json();
  const done = data.awards.filter(a => a.verified).length, d = $('#draft');
  if (done < data.awards.length) { d.hidden = false; d.append(h('strong', {}, 'Draft. '), done ? `The fellowships office has checked ${done} of ${data.awards.length} awards so far.` : 'The fellowships office has not checked these awards yet.'); }
  $('#checked').textContent = `Data last checked on ${plainDate(data.meta.last_checked)}.`;
  $('#view').replaceChildren(...Object.keys(SECTIONS).map(id => h('section', { id })));
  Object.keys(SECTIONS).forEach(draw); $('#nav-ask').hidden = !HAS_AI;
  if (SECTIONS[location.hash.slice(1)]) $(location.hash).scrollIntoView();
  // The page never waits for this, and nothing already typed is lost unless the AI turns out to be off.
  if (HAS_AI) aiStatus().then(s => { ai = s; if (!ai.on) { draw('chat'); fillAi(); draw('privacy'); } document.querySelectorAll('.demo').forEach(d => { d.hidden = !ai.demo; }); });
} catch {
  $('#view').replaceChildren(h('p', {}, 'The award list could not load. Refresh the page, or use ', link(LIST_PAGE, "Hamilton's Award Opportunities page"), '.'));
}
