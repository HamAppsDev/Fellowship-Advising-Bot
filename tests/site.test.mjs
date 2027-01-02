// Opens the real site in Edge or Chrome: privacy, accessibility and the main path.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import AxeBuilder from '@axe-core/playwright';
import { serve } from '../scripts/serve.mjs';

const server = await serve(0), base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'msedge' }).catch(() => chromium.launch({ channel: 'chrome' }));
test.after(async () => { await browser.close(); server.close(); });
async function open(opts = {}) {
  const context = await browser.newContext({ viewport: { width: 1200, height: 900 }, ...opts }), page = await context.newPage();
  page.setDefaultTimeout(5000); page.requests = []; page.problems = [];
  page.on('request', r => page.requests.push(r)); page.on('pageerror', e => page.problems.push(e.message)); page.on('console', m => m.type() === 'error' && page.problems.push(m.text()));
  await page.clock.setFixedTime(new Date('2026-12-25T17:00:00Z'));
  await page.goto(base); await page.waitForSelector('.tile'); return page;
}
const tap = (page, name) => page.getByRole('button', { name, exact: true }).click(), title = page => page.locator('#results-title').innerText();
const answer = async (page, ...names) => { for (const n of names) await tap(page, n); await page.waitForSelector('.sentence'); };
const openAward = async (page, name) => { await page.fill('#ask', name); await page.keyboard.press('Enter'); await page.waitForSelector('#answer .card'); return page.locator('#answer .card').innerText(); };

test('choices never leave the page or get saved', async () => {
  const page = await open(); await answer(page, 'Do research', 'Sophomore', 'No, I have a green card'); await page.locator('.extra summary').click(); await page.selectOption('#gpa', 'low'); await page.selectOption('#conc', 'Biology');
  await page.locator('.save').first().click(); await page.locator('#open-shortlist').click(); await page.waitForSelector('.picks'); await tap(page, 'Close'); await page.fill('#ask', 'peace'); await page.waitForTimeout(200);
  const seen = page.requests.filter(r => !r.url().startsWith('blob:'));
  assert.ok(seen.every(r => r.url().startsWith(base) && r.method() === 'GET' && !r.postData()), 'only our own files');
  assert.deepEqual([...new Set(seen.map(r => new URL(r.url()).pathname + new URL(r.url()).search))].sort().filter(p => p !== '/icon.svg'), ['/', '/ai.js', '/app.js', '/config.js', '/data.json', '/format.js', '/match.js', '/redact.js', '/style.css']);
  assert.deepEqual(await page.evaluate(async () => [document.cookie, localStorage.length, sessionStorage.length, (await indexedDB.databases()).length, location.search, location.hash, JSON.stringify(history.state)]), ['', 0, 0, 0, '', '', '{"step":3}'], 'history holds a step number and no answers');
  await page.reload(); await page.waitForSelector('.tile'); assert.equal(await page.locator('#question').innerText(), 'What do you want to do?'); assert.equal(await page.locator('#count').textContent(), '0');
  await answer(page, "I'm not sure yet", 'Skip', 'Skip'); assert.equal(await title(page), '78 awards'); assert.deepEqual(page.problems, []);
});

test('the questions sit on top with every award below, and three taps put the best first', async () => {
  for (const viewport of [{ width: 1200, height: 900 }, { width: 390, height: 800 }]) {
    const page = await open({ viewport }); assert.equal(await page.locator('#cards .card:visible').count(), 78, 'every award shows from the start'); const last = await page.locator('.tile').last().boundingBox(); assert.ok(last.y + last.height < viewport.height, 'every choice is on the first screen');
    await answer(page, "I'm not sure yet", 'Sophomore', 'Yes'); assert.match(await title(page), /^\d+ awards might fit you$/); assert.equal(await page.evaluate(() => scrollY), 0);
    assert.ok((await page.locator('.card').first().boundingBox()).y < viewport.height - 200, 'awards start on the first screen'); assert.equal(await page.locator('.card:visible').count(), 78, 'every award shows without a click');
    assert.match(await page.locator('.card').first().innerText(), /Projects for Peace/, 'the nearest deadline is first');
    const cards = await page.locator('#cards > .cards .card').allInnerTexts(); assert.equal(cards.length, Number((await title(page)).match(/\d+/)[0])); assert.ok(cards.some(c => /Looks like you can apply/.test(c)));
    const closed = cards.map(c => /Closed for this cycle/.test(c)); assert.ok(closed.indexOf(true) > closed.lastIndexOf(false), 'closed awards come last'); assert.ok(cards.every(c => !/Closed for this cycle/.test(c) || !/Looks like you can apply/.test(c)));
    assert.match(await page.locator('.nofit .card').first().innerText(), /Not yet: for/); assert.equal(await page.locator('.card').count(), 78);
    assert.doesNotMatch(await page.locator('body').innerText(), /you are eligible|you're eligible/i); assert.deepEqual(page.problems, []);
  }
});

test('any answer can be changed in the sentence, and Start over clears them', async () => {
  const page = await open(); await answer(page, 'Go abroad', 'Junior', 'Yes, and of another country'); const n = async () => Number((await title(page)).match(/^\d+/)[0]), few = await n(); assert.ok(few > 0 && few < 25, String(few));
  assert.deepEqual(await page.locator('.sentence select').evaluateAll(l => l.map(s => s.selectedOptions[0].textContent)), ['junior', 'a dual U.S. citizen', 'go abroad']);
  await page.selectOption('#goal', ''); assert.ok(await n() > few); await page.selectOption('#citizen', 'other'); assert.match(await page.locator('.nofit').innerText(), /Not open to your citizenship/);
  await tap(page, 'Start over'); await answer(page, "I'm not sure yet", 'Skip', 'Skip'); assert.equal(await title(page), '78 awards'); assert.deepEqual(page.problems, []);
});

test('a junior sees why the closed Goldwater no longer fits', async () => {
  const page = await open(); await answer(page, 'Do research', 'Junior', 'Yes'); assert.match(await page.locator('.nofit .card', { hasText: 'Goldwater' }).innerText(), /Closed, and you'd be past it next year/); assert.match(await page.locator('.nofit .card', { hasText: 'Spencer' }).innerText(), /For graduate students/); assert.deepEqual(page.problems, []);
});

test('Back closes an open panel first, then goes back one question', async () => {
  const page = await open(); await tap(page, 'Do research'); await tap(page, 'Junior'); await tap(page, 'Back'); assert.equal(await page.locator('#question').innerText(), 'What year are you?');
  await answer(page, 'Junior', 'Yes'); await page.locator('#open-privacy').click(); await page.goBack(); assert.equal(await page.locator('#panel').isVisible(), false); assert.equal(await page.locator('#results').isVisible(), true);
  await page.goBack(); assert.equal(await page.locator('#question').innerText(), 'Are you a U.S. citizen?'); assert.deepEqual(page.problems, []);
});

test('typing part of a name finds the award without any AI', async () => {
  const page = await open(); await page.fill('#ask', 'fulbright'); assert.ok(await page.locator('#hits button').count() > 1); await page.fill('#ask', 'udall'); await page.locator('#hits button').click(); assert.match(await page.locator('#answer .card').innerText(), /Udall Scholarship/); assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Udall Scholarship');
  await page.fill('#ask', 'zzzz'); await page.keyboard.press('Enter'); assert.match(await page.locator('#answer-body').innerText(), /No award matches/); assert.equal(await page.locator('#ask-go').innerText(), 'Search'); assert.deepEqual(page.problems, []);
});

test('a card holds everything, so no award opens the side panel', async () => {
  const page = await open(); await answer(page, 'Help people', 'Sophomore', 'Yes'); const udall = page.locator('#cards .card', { hasText: 'Udall Scholarship' }), text = await udall.innerText();
  assert.match(text, /Due February 3, 2027 at noon Eastern\s+\d+ days left for the intent to apply, an early step[\s\S]*Class year\s+✓[\s\S]*Sophomores and juniors\s+You'll be a sophomore at the deadline[\s\S]*Citizenship\s+✓[\s\S]*U\.S\. citizens and permanent residents[\s\S]*Minimum GPA\s+Not listed[\s\S]*You also need[\s\S]*Helpful to have/);
  assert.match(text, /How to apply[\s\S]*Meet with Melissa Welshans\.[\s\S]*Send your intent to apply by Wednesday, February 3, 2027 at noon Eastern\.[\s\S]*full campus application by Wednesday, February 17, 2027[\s\S]*Apply\s+Book a meeting with Melissa Welshans/);
  assert.match(await udall.locator('.apply').getAttribute('href'), /starfish/); assert.equal(await udall.getByRole('link', { name: /^Official site/ }).count(), 1); assert.equal(await udall.getByRole('link', { name: /^Hamilton's page/ }).count(), 1);
  const [d] = await Promise.all([page.waitForEvent('download'), udall.getByRole('button', { name: /Add to calendar/ }).click()]); assert.match(fs.readFileSync(await d.path(), 'utf8'), /DTSTART:20270203T170000Z/);
  await tap(page, 'Start over'); assert.ok(await page.locator('#cards .card').evaluateAll(l => l.every(c => /^https?:/.test(c.querySelector('.apply').getAttribute('href')) && /How to apply/.test(c.innerText) && /Class year/.test(c.innerText) && !/undefined|null|\[object/.test(c.innerText))), 'every card is complete');
  assert.equal(await page.locator('#panel').isVisible(), false); assert.deepEqual(page.problems, []);
});

test('a broken link leads to a person, and what comes after winning is not a requirement to apply', async () => {
  const page = await open(); await answer(page, "I'm not sure yet", 'Junior', 'Yes'); const text = await openAward(page, 'microsoft');
  assert.match(text, /If you win \(not needed to apply\)\s+Complete a paid summer internship[\s\S]*How to apply\s+We don't have a working link[\s\S]*Ask Melissa Welshans where to apply[\s\S]*Ask how to apply\s+Book a meeting/); assert.doesNotMatch(text, /You also need/); assert.match(await page.locator('#answer .apply').getAttribute('href'), /starfish/);
  assert.match(await openAward(page, 'gates cambridge'), /You also need[\s\S]*Gain admission to Cambridge[\s\S]*Get ready for next time\s+Opens the official site/); assert.match(await openAward(page, 'goldwater'), /Closed for this cycle[\s\S]*Get ready for next time/); assert.deepEqual(page.problems, []);
});

test('saved awards have deadlines and next steps, and can be printed or downloaded', async () => {
  const page = await open({ acceptDownloads: true }); assert.equal(await page.locator('#open-shortlist').isVisible(), false);
  await answer(page, "I'm not sure yet", 'Sophomore', 'No'); await page.locator('.extra summary').click(); await page.selectOption('#conc', 'Biology');
  for (const [q, name] of [['international summer', 'International Summer Research Fellowship (ISRF)'], ['beinecke', 'Beinecke Memorial Scholarship'], ['udall', 'Udall Scholarship']]) { await openAward(page, q); await page.locator('#answer').getByRole('button', { name: `Save ${name}` }).click(); }
  await page.locator('#open-shortlist').click(); assert.match(await page.locator('#count').innerText(), /3/);
  const get = async name => { const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#panel').getByRole('button', { name }).click()]); return fs.readFileSync(await d.path(), 'utf8'); };
  const text = await get(/text/); assert.match(text, /No campus nomination\r\n   Preliminary form due on campus: Wednesday, February 10, 2027 at noon Eastern\r\n   Full campus application: Monday, February 22, 2027 at noon Eastern/);
  assert.match(text, /Campus nomination required\r\n   Intent to apply due on campus: Wednesday, February 17, 2027/); assert.doesNotMatch(text, /Citizenship: citizen of another/); assert.match(await get(/calendar/), /DTSTART:20270203T170000Z/);
  assert.doesNotMatch(await page.locator('.who').innerText(), /Citizenship/); await page.getByLabel('Include my citizenship').check(); assert.match(await page.locator('.who').innerText(), /Citizenship/);
  await tap(page, 'Remove Udall Scholarship'); assert.equal(await page.locator('.picks > li').count(), 2); assert.equal(await page.locator('#count').textContent(), '2');
  await page.emulateMedia({ media: 'print' }); assert.equal(await page.locator('#app').isVisible(), false); assert.equal(await page.locator('.picks').isVisible(), true); assert.deepEqual(page.problems, []);
});

test('privacy and the draft warning are easy to find', async () => {
  const page = await open(); assert.match(await page.locator('header').innerText(), /Unofficial student project[\s\S]*not yet checked by the fellowships office/);
  await page.locator('#open-privacy').click(); const text = await page.locator('#panel').innerText(); assert.match(text, /None of it is sent anywhere/); assert.match(text, /AI help is off/); assert.match(text, /privacy contact has not been named/); assert.deepEqual(page.problems, []);
});

test('it works with only a keyboard', async () => {
  const page = await open(), k = page.keyboard, focused = () => page.evaluate(() => document.activeElement.textContent.trim());
  await k.press('Tab'); assert.equal(await page.evaluate(() => document.activeElement.className), 'skip'); await k.press('Enter'); assert.ok(await page.evaluate(() => document.activeElement.id === 'app'));
  for (const want of ['Do research', 'Sophomore', 'Yes']) { for (let i = 0; i < 12 && await focused() !== want; i++) await k.press('Tab'); await k.press('Enter'); }
  assert.match(await title(page), /might fit you/); assert.equal(await page.evaluate(() => document.activeElement.id), 'results-title'); for (let i = 0; i < 5 && !/^Save/.test(await focused()); i++) await k.press('Tab');
  await k.press('Enter'); assert.match(await focused(), /^Saved/); await k.press('Tab'); assert.match(await focused(), /^(Apply|Ask how|Get ready)/);
});

for (const [name, viewport] of [['desktop', { width: 1200, height: 900 }], ['small phone', { width: 320, height: 640 }]])
  test(`no WCAG 2.2 AA problems found by axe, and no sideways scrolling: ${name}`, async () => {
    const page = await open({ viewport });
    const check = async where => {
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      assert.deepEqual(violations.map(v => `${where}: ${v.id} ${v.nodes[0].html.slice(0, 150)}`), []);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${where} scrolls sideways`);
    };
    await check('start'); await page.fill('#ask', 'fulbright'); await check('name matches'); await tap(page, 'Do research'); await check('question 2'); await answer(page, 'Junior', 'Yes'); await page.locator('.save').first().click(); await page.locator('.extra summary').click(); await check('results');
    await openAward(page, 'udall'); await page.evaluate(() => document.querySelectorAll('#answer details').forEach(d => { d.open = true; })); await page.waitForTimeout(250); await check('award');
    await page.locator('#open-shortlist').click(); await page.waitForTimeout(250); await check('shortlist'); await tap(page, 'Close'); await page.locator('#open-privacy').click(); await page.waitForTimeout(250); await check('privacy');
  });
