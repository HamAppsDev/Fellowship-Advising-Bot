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
  await page.goto(base); await page.waitForSelector('.row'); return page;
}
const tap = (page, name) => page.getByRole('button', { name, exact: true }).click(), count = page => page.locator('#count-line').innerText(), pick = async (page, ...values) => { for (const v of values) await page.selectOption('#elig', v); };
const openAward = async (page, name) => { await page.fill('#ask', name); await page.keyboard.press('Enter'); await page.waitForSelector('#page:not([hidden])'); return page.locator('#page').innerText(); };
const row = (page, name) => page.locator('.row', { has: page.locator('.open', { hasText: name }) });

test('choices never leave the page or get saved', async () => {
  const page = await open(); await page.selectOption('#ask-year', 'sophomore'); await pick(page, 'cit:pr', 'gpa:low'); await page.selectOption('#goal', 'research'); await page.selectOption('#process', 'no');
  await openAward(page, 'international summer'); await page.locator('#page .save').click(); await page.locator('#open-shortlist').click(); await page.waitForSelector('.picks'); await tap(page, 'Close'); await page.goBack(); await page.fill('#ask', 'peace'); await page.waitForTimeout(200);
  const seen = page.requests.filter(r => !r.url().startsWith('blob:'));
  assert.ok(seen.every(r => r.url().startsWith(base) && r.method() === 'GET' && !r.postData()), 'only our own files');
  assert.deepEqual([...new Set(seen.map(r => new URL(r.url()).pathname + new URL(r.url()).search))].sort().filter(p => p !== '/icon.svg'), ['/', '/ai.js', '/app.js', '/commissioner.woff2', '/config.js', '/data.json', '/format.js', '/hamapps.png', '/match.js', '/redact.js', '/style.css']);
  assert.deepEqual(await page.evaluate(async () => [document.cookie, localStorage.length, sessionStorage.length, (await indexedDB.databases()).length, location.search, location.hash, JSON.stringify(history.state)]), ['', 0, 0, 0, '', '', 'null'], 'nothing is stored');
  await page.reload(); await page.waitForSelector('.row'); assert.match(await count(page), /^78 fellowships/); assert.equal(await page.locator('#ask-year').inputValue(), ''); assert.equal(await page.locator('#count').textContent(), '0'); assert.deepEqual(page.problems, []);
});

test('every award shows from the start, with the soonest deadline first', async () => {
  for (const viewport of [{ width: 1200, height: 900 }, { width: 390, height: 800 }]) {
    const page = await open({ viewport }); assert.equal(await page.locator('.row:visible').count(), 78); assert.match(await page.locator('.row').first().innerText(), /Projects for Peace/); const ask = await page.locator('#ask').boundingBox(); assert.ok(ask.y < 400, 'the ask box is on the first screen');
    const rows = await page.locator('.row').allInnerTexts(), closed = rows.map(t => /Closed for this cycle/.test(t)); assert.ok(closed.indexOf(true) > closed.lastIndexOf(false), 'closed awards come last');
    assert.ok(rows.every(t => /Deadline: \S/.test(t) && !/undefined|null|\[object/.test(t))); assert.doesNotMatch(await page.locator('body').innerText(), /you are eligible|you're eligible\b(?!, please ask)/i); assert.deepEqual(page.problems, []);
  }
});

test('filters narrow the list, can be removed one at a time, and agree with the year in the ask box', async () => {
  const page = await open(); await page.selectOption('#ask-year', 'junior'); await pick(page, 'cit:us'); await page.selectOption('#goal', 'research'); assert.deepEqual(await page.locator('.chip').evaluateAll(l => l.map(c => c.firstChild.textContent)), ['Junior', 'U.S. citizen']);
  assert.match(await count(page), /^\d+ fellowships might fit you/); const few = Number((await count(page)).match(/^\d+/)[0]); assert.ok(few > 0 && few < 25); assert.equal(await page.locator('#cards > .rows .row').count(), few);
  assert.match(await row(page, 'International Summer').innerText(), /Looks like you can apply/); assert.match(await page.locator('.nofit').innerText(), /probably don't fit[\s\S]*Goldwater/); assert.match(await row(page, 'Goldwater').innerText(), /Closed, and you'd be past it next year/); assert.match(await row(page, 'Spencer').innerText(), /For graduate students/);
  await page.locator('.chip').first().click(); assert.equal(await page.locator('#ask-year').inputValue(), ''); await pick(page, 'cit:other'); await page.locator('.chip', { hasText: 'U.S. citizen' }).click(); assert.match(await page.locator('.nofit').innerText(), /Not open to your citizenship/);
  await tap(page, 'Clear filters'); await page.selectOption('#process', 'yes'); assert.ok((await page.locator('.row').allInnerTexts()).every(t => /Through Hamilton first/.test(t))); await tap(page, 'Clear filters'); assert.match(await count(page), /^78 /); assert.equal(await page.locator('#clear').isVisible(), false);
  assert.deepEqual(await page.locator('#elig optgroup').evaluateAll(l => l.map(g => g.label)), ['Class year', 'Citizenship', 'GPA']); assert.deepEqual(page.problems, []);
});

test('Back closes an open panel first, then returns to the same place in the list', async () => {
  const page = await open(); await row(page, 'Goldwater').locator('.open').click(); assert.equal(await page.locator('#app').isVisible(), false); await page.locator('#page .save').click(); await page.locator('#open-shortlist').click(); await page.goBack(); assert.equal(await page.locator('#panel').isVisible(), false); assert.match(await page.locator('#page-title').innerText(), /Goldwater/);
  await page.locator('footer').getByRole('link', { name: 'Terms' }).click(); await page.waitForFunction(() => document.querySelector('#page-title').textContent === 'Terms'); await page.goBack(); await page.waitForFunction(() => /Goldwater/.test(document.querySelector('#page-title').textContent));
  await page.goBack(); await page.waitForSelector('#app:not([hidden])'); assert.ok(await page.evaluate(() => scrollY > 1000)); assert.match(await page.evaluate(() => document.activeElement.textContent), /Goldwater/); assert.deepEqual(page.problems, []);
});

test('typing part of a name finds the award without any AI', async () => {
  const page = await open(); await page.fill('#ask', 'fulbright'); assert.ok(await page.locator('#hits button').count() > 1); await page.fill('#ask', 'udall'); await page.locator('#hits button').click(); assert.equal(await page.locator('#page-title').innerText(), 'Udall Scholarship'); assert.equal(await page.evaluate(() => document.activeElement.id), 'page-title'); await page.goBack();
  await page.fill('#ask', 'zzzz'); await page.keyboard.press('Enter'); assert.match(await page.locator('#answer-body').innerText(), /No award matches/); assert.equal(await page.locator('#ask-go').innerText(), 'Search'); assert.deepEqual(page.problems, []);
});

test('an award page has everything: rules, steps, dates and links', async () => {
  const page = await open(); await page.selectOption('#ask-year', 'sophomore'); await pick(page, 'cit:us'); const text = await openAward(page, 'udall');
  assert.match(text, /Application Process\s+Through Hamilton first[\s\S]*Class Year\s+✓[\s\S]*Sophomores and juniors\s+You'll be a sophomore at the deadline[\s\S]*Citizenship\s+✓[\s\S]*U\.S\. citizens and permanent residents[\s\S]*Minimum GPA\s+Not listed/);
  assert.match(text, /How to Apply[\s\S]*Meet with Melissa Welshans\.[\s\S]*Send your intent to apply by Wednesday, February 3, 2027 at noon Eastern\.[\s\S]*full campus application by Wednesday, February 17, 2027[\s\S]*Book a meeting with Melissa Welshans[\s\S]*Deadlines[\s\S]*Requirements[\s\S]*Helpful to have[\s\S]*Links/);
  assert.match(await page.locator('#page .button').getAttribute('href'), /starfish/); assert.equal(await page.locator('#page').getByRole('link', { name: /Hamilton students who have won/ }).getAttribute('href'), 'https://www.hamilton.edu/academics/centers/fellowships/recipients/home');
  const [d] = await Promise.all([page.waitForEvent('download'), tap(page, 'Add to calendar')]); assert.match(fs.readFileSync(await d.path(), 'utf8'), /DTSTART:20270203T170000Z/); await page.goBack();
  const bad = []; for (let i = 0; i < 78; i++) { await page.locator('.row .open').nth(i).evaluate(e => e.click()); const t = await page.locator('#page').innerText(); if (!/How to Apply[\s\S]*Deadlines[\s\S]*Links/.test(t) || /undefined|null|\[object/.test(t) || !/^https?:/.test(await page.locator('#page .button').getAttribute('href'))) bad.push(i); await page.goBack(); await page.waitForSelector('#app:not([hidden])'); }
  assert.deepEqual(bad, [], 'every award page is complete'); assert.deepEqual(page.problems, []);
});

test('a date from an official site is never credited to Hamilton', async () => {
  const page = await open(); assert.match(await row(page, 'Davis-Putter').innerText(), /From the official site: April 1 each year/); assert.match(await openAward(page, 'mandela'), /Deadlines[\s\S]*from the award's own site, checked January 1, 2027/); assert.deepEqual(page.problems, []);
});

test('a broken link leads to a person, and what comes after winning is not a requirement to apply', async () => {
  const page = await open(), text = await openAward(page, 'microsoft');
  assert.match(text, /How to Apply\s+We don't have a working link[\s\S]*Ask Melissa Welshans where to apply[\s\S]*If You Win\s+This comes after you're chosen\. You don't need it to apply\.\s+Complete a paid summer internship/); assert.doesNotMatch(text, /Requirements/); assert.match(await page.locator('#page .button').getAttribute('href'), /starfish/); await page.goBack();
  assert.match(await openAward(page, 'gates cambridge'), /Requirements[\s\S]*Gain admission to Cambridge/); assert.match(await page.locator('#page .button').innerText(), /official site/); assert.deepEqual(page.problems, []);
});

test('saved awards have deadlines and next steps, and can be printed or downloaded', async () => {
  const page = await open({ acceptDownloads: true }); assert.equal(await page.locator('#open-shortlist').isVisible(), false);
  await pick(page, 'year:sophomore', 'cit:other');
  for (const [q, name] of [['international summer', 'International Summer Research Fellowship (ISRF)'], ['beinecke', 'Beinecke Memorial Scholarship'], ['udall', 'Udall Scholarship']]) { await openAward(page, q); await page.locator('#page').getByRole('button', { name: `Save ${name}` }).click(); await page.goBack(); }
  await page.locator('#open-shortlist').click(); assert.match(await page.locator('#count').innerText(), /3/);
  const get = async name => { const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#panel').getByRole('button', { name }).click()]); return fs.readFileSync(await d.path(), 'utf8'); };
  const text = await get(/text/); assert.match(text, /No campus nomination\r\n   Preliminary form due on campus: Wednesday, February 10, 2027 at noon Eastern\r\n   Full campus application: Monday, February 22, 2027 at noon Eastern/);
  assert.match(text, /Campus nomination required\r\n   Intent to apply due on campus: Wednesday, February 17, 2027/); assert.doesNotMatch(text, /Citizenship: citizen of another/); assert.match(await get(/calendar/), /DTSTART:20270203T170000Z/);
  assert.doesNotMatch(await page.locator('.who').innerText(), /Citizenship/); await page.getByLabel('Include my citizenship').check(); assert.match(await page.locator('.who').innerText(), /Citizenship/);
  await tap(page, 'Remove Udall Scholarship'); assert.equal(await page.locator('.picks > li').count(), 2); assert.equal(await page.locator('#count').textContent(), '2');
  await page.emulateMedia({ media: 'print' }); assert.equal(await page.locator('#app').isVisible(), false); assert.equal(await page.locator('.picks').isVisible(), true); assert.deepEqual(page.problems, []);
});

test('Terms and Privacy have their own pages and addresses', async () => {
  const page = await open(); await page.goto(`${base}#privacy`); await page.waitForSelector('#page:not([hidden])'); const text = await page.locator('#page').innerText(); assert.match(text, /None of it is sent anywhere/); assert.match(text, /AI help is off/); assert.match(text, /it\.admin@hamapps\.dev/);
  await page.locator('footer').getByRole('link', { name: 'Terms' }).click(); await page.waitForFunction(() => document.querySelector('#page-title').textContent === 'Terms'); assert.match(await page.locator('#page').innerText(), /not an official Hamilton College website[\s\S]*hasn't checked the award information yet[\s\S]*never means you are definitely eligible/);
  await tap(page, '← All fellowships'); assert.equal(await page.locator('#app').isVisible(), true); assert.equal(await page.evaluate(() => location.hash), ''); assert.match(await page.locator('footer').innerText(), /not an official Hamilton College website/); assert.deepEqual(page.problems, []);
});

test('it works with only a keyboard', async () => {
  const page = await open(), k = page.keyboard, id = () => page.evaluate(() => document.activeElement.id), until = async f => { for (let i = 0; i < 20 && !await f(); i++) await k.press('Tab'); assert.ok(await f()); };
  await k.press('Tab'); assert.equal(await page.evaluate(() => document.activeElement.className), 'skip'); await k.press('Enter'); assert.equal(await id(), 'main');
  await until(async () => await id() === 'ask'); await until(async () => await id() === 'elig'); await until(() => page.evaluate(() => document.activeElement.className === 'open')); await k.press('Enter'); assert.equal(await id(), 'page-title');
});

for (const [name, viewport] of [['desktop', { width: 1200, height: 900 }], ['small phone', { width: 320, height: 640 }]])
  test(`no WCAG 2.2 AA problems found by axe, and no sideways scrolling: ${name}`, async () => {
    const page = await open({ viewport });
    const check = async where => {
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      assert.deepEqual(violations.map(v => `${where}: ${v.id} ${v.nodes[0].html.slice(0, 150)}`), []);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${where} scrolls sideways`);
    };
    await check('start'); await page.fill('#ask', 'fulbright'); await check('name matches'); await pick(page, 'year:junior', 'cit:us'); await check('filtered');
    await openAward(page, 'udall'); await page.evaluate(() => document.querySelectorAll('#page details').forEach(d => { d.open = true; })); await page.locator('#page .save').click(); await check('award');
    await page.locator('#open-shortlist').click(); await page.waitForTimeout(250); await check('shortlist'); await tap(page, 'Close');
    for (const name of ['Terms', 'Privacy']) { await page.locator('footer').getByRole('link', { name }).click(); await page.waitForFunction(n => document.querySelector('#page-title').textContent === n, name); await check(name); }
  });
