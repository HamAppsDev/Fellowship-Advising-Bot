// Opens the real site in Edge or Chrome: privacy, accessibility and the main path.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import AxeBuilder from '@axe-core/playwright';
import { serve } from '../scripts/serve.mjs';
import { siteData } from '../scripts/site-data.mjs';
import { demoHandler } from '../server/demo.js';
import { TAG_LABEL } from '../site/match.js';

const server = await serve(0), base = `http://127.0.0.1:${server.address().port}/`;
// The same site with the practice AI.
const aiServer = await serve(0, { ai: demoHandler(siteData().awards) }), aiBase = `http://127.0.0.1:${aiServer.address().port}/`;
const browser = await chromium.launch({ channel: 'msedge' }).catch(() => chromium.launch({ channel: 'chrome' }));
test.after(async () => { await browser.close(); server.close(); aiServer.close(); });
async function open(opts = {}, at = base) {
  const context = await browser.newContext({ viewport: { width: 1200, height: 900 }, ...opts }), page = await context.newPage();
  page.setDefaultTimeout(5000); page.requests = []; page.problems = [];
  page.on('request', r => page.requests.push(r)); page.on('pageerror', e => page.problems.push(e.message)); page.on('console', m => m.type() === 'error' && page.problems.push(m.text()));
  await page.clock.setFixedTime(new Date('2026-12-25T17:00:00Z'));
  await page.goto(at); await page.waitForSelector('.row'); if (at === aiBase) await page.waitForSelector('#ask-area.ai'); return page;
}
const tap = (page, name) => page.getByRole('button', { name, exact: true }).click(), count = page => page.locator('#count-line').innerText(), pick = async (page, ...values) => { for (const v of values) await page.selectOption('#elig', v); };
const openAward = async (page, name) => { await page.fill('#ask', name); await page.keyboard.press('Enter'); await page.locator('.row .open').first().click(); await page.waitForSelector('#page:not([hidden])'); return page.locator('#page').innerText(); };
const save = async (page, q, name) => { await page.fill('#ask', q); await page.keyboard.press('Enter'); await page.locator('.row').getByRole('button', { name: `Save ${name}` }).click(); await page.fill('#ask', ''); };
const openSaved = async page => { await page.locator('#account').click(); await page.waitForFunction(() => document.querySelector('#page-title')?.textContent === 'Saved awards'); }, savedCount = page => page.locator('.save[aria-pressed=true]').count();
const row = (page, name) => page.locator('.row', { has: page.locator('.open', { hasText: name }) });

test('choices never leave the page or get saved', async () => {
  const page = await open(); await page.selectOption('#year', 'sophomore'); await pick(page, 'cit:pr', 'gpa:low'); await page.selectOption('#goal', 'research'); await page.selectOption('#process', 'no');
  await openAward(page, 'international summer'); await page.locator('.jump a').last().click(); await page.goBack(); await row(page, 'International Summer').locator('.save').click(); await openSaved(page); await page.goBack(); await page.waitForSelector('#app:not([hidden])'); await page.fill('#ask', 'peace'); await page.waitForTimeout(200);
  const seen = page.requests.filter(r => !r.url().startsWith('blob:'));
  assert.ok(seen.every(r => r.url().startsWith(base) && r.method() === 'GET' && !r.postData()), 'only our own files');
  assert.deepEqual([...new Set(seen.map(r => new URL(r.url()).pathname + new URL(r.url()).search))].sort().filter(p => p !== '/icon.svg'), ['/', '/ai.js', '/app.js', '/commissioner.woff2', '/config.js', '/data.json', '/format.js', '/hamapps.png', '/match.js', '/names.js', '/redact.js', '/style.css']);
  assert.deepEqual(await page.evaluate(async () => [document.cookie, JSON.stringify(localStorage), sessionStorage.length, (await indexedDB.databases()).length, location.search, location.hash, JSON.stringify(history.state)]), ['', JSON.stringify({ 'saved-awards': '["isrf"]' }), 0, 0, '', '', 'null'], 'only the saved award is stored');
  await page.reload(); await page.waitForSelector('.row'); assert.match(await count(page), /^78 fellowships/); assert.equal(await page.locator('#year').inputValue(), ''); assert.equal(await page.locator('.chip').count(), 0); assert.equal(await savedCount(page), 1); assert.deepEqual(page.problems, []);
});

test('every award shows from the start, with the soonest deadline first', async () => {
  for (const viewport of [{ width: 1200, height: 900 }, { width: 390, height: 800 }]) {
    const page = await open({ viewport }); assert.equal(await page.locator('.row').count(), 78); const past = await page.locator('.past-list .row').count(); assert.ok(past > 0); assert.equal(await page.locator('.row:visible').count(), 78 - past, 'past deadlines start closed'); assert.match(await page.locator('.row').first().innerText(), /Projects for Peace/); const ask = await page.locator('#ask').boundingBox(); assert.ok(ask.y < 400, 'the ask box is on the first screen');
    const rows = await page.locator('.row').allTextContents(), closed = rows.map(t => /Closed for this cycle/.test(t)); assert.ok(closed.indexOf(true) > closed.lastIndexOf(false), 'closed awards come last');
    assert.ok(rows.every(t => /Deadline: \S/.test(t) && !/undefined|null|\[object/.test(t))); assert.doesNotMatch(await page.locator('body').innerText(), /you are eligible|you're eligible\b(?!, please ask)/i); assert.deepEqual(page.problems, []);
  }
});

test('awards with past deadlines are in their own menu, which stays open when a filter changes', async () => {
  const page = await open(), menu = page.locator('.past-list'), summary = menu.locator('summary'); assert.match(await summary.innerText(), /^Past deadlines \(\d+\)$/);
  await summary.click(); const texts = await menu.locator('.row').allInnerTexts(); assert.ok(texts.every(t => /Closed for this cycle/.test(t))); assert.match(await summary.innerText(), new RegExp(`\\(${texts.length}\\)`)); assert.ok((await page.locator('#cards > .rows .row').allInnerTexts()).every(t => !/Closed for this cycle/.test(t)));
  await page.waitForTimeout(100); await page.selectOption('#goal', 'research'); assert.equal(await menu.locator('.row').first().isVisible(), true); await menu.locator('.open').first().click(); await page.waitForSelector('#page:not([hidden])'); await page.goBack(); await page.waitForSelector('#app:not([hidden])'); assert.equal(await menu.locator('.row').first().isVisible(), true); assert.deepEqual(page.problems, []);
});

test('filters narrow the list, and can be removed one at a time or together', async () => {
  const page = await open(), tags = id => page.locator(`${id} .chip`).evaluateAll(l => l.map(c => c.firstChild.textContent)); await page.selectOption('#year', 'junior'); await pick(page, 'cit:us'); await page.selectOption('#goal', 'research'); await page.selectOption('#process', 'no');
  assert.deepEqual(await tags('#chips'), ['U.S. citizen']);
  await page.selectOption('#process', '');
  assert.match(await count(page), /^\d+ fellowships might fit you/); const few = Number((await count(page)).match(/^\d+/)[0]); assert.ok(few > 0 && few < 25); assert.equal(await page.locator('#cards > .rows .row, .past-list .row').count(), few);
  assert.match(await row(page, 'International Summer').innerText(), /Looks like you can apply/); assert.match(await page.locator('.nofit').innerText(), /probably don't fit[\s\S]*Goldwater/); assert.match(await row(page, 'Goldwater').innerText(), /Closed, and you'd be past it next year/); assert.match(await row(page, 'Spencer').innerText(), /For graduate students/);
  await page.selectOption('#year', ''); await pick(page, 'cit:other'); await page.locator('#chips .chip', { hasText: 'U.S. citizen' }).click(); assert.deepEqual(await tags('#chips'), ['Citizen of another country']); assert.match(await page.locator('.nofit').innerText(), /Not open to your citizenship/);
  await tap(page, 'Clear filters'); await page.selectOption('#process', 'yes'); assert.ok((await page.locator('.row').allTextContents()).every(t => /Nomination required/.test(t))); await tap(page, 'Clear filters'); assert.match(await count(page), /^78 /); assert.equal(await page.locator('#clear').isVisible(), false);
  assert.deepEqual(await page.locator('#elig optgroup').evaluateAll(l => l.map(g => g.label)), ['Citizenship', 'GPA']); assert.deepEqual(page.problems, []);
});

test('the site name is underlined on hover, but not on the home page', async () => {
  const page = await open(), line = async () => { await page.hover('#home-link'); return page.locator('#home-link').evaluate(e => getComputedStyle(e).textDecorationLine); };
  assert.equal(await line(), 'none'); await openAward(page, 'udall'); assert.equal(await line(), 'underline'); await openSaved(page); assert.equal(await line(), 'underline');
  await page.click('#home-link'); await page.waitForSelector('#app:not([hidden])'); assert.equal(await line(), 'none'); assert.deepEqual(page.problems, []);
});

test('Back steps through the pages, then returns to the same place in the list', async () => {
  const page = await open({}, aiBase); await save(page, 'Goldwater', 'Goldwater Scholarship'); await page.locator('.past-list summary').click(); await row(page, 'Goldwater').locator('.open').click(); assert.equal(await page.locator('#app').isVisible(), false); await openSaved(page); await page.locator('#page .open').click(); await page.goBack(); await page.waitForFunction(() => document.activeElement.textContent === 'Goldwater Scholarship' && document.querySelector('#page-title').textContent === 'Saved awards'); await page.goBack(); await page.waitForFunction(() => /Goldwater/.test(document.querySelector('#page-title').textContent));
  await page.locator('footer').getByRole('link', { name: 'Terms' }).click(); await page.waitForFunction(() => document.querySelector('#page-title').textContent === 'Terms'); await page.goBack(); await page.waitForFunction(() => /Goldwater/.test(document.querySelector('#page-title').textContent));
  await page.goBack(); await page.waitForSelector('#app:not([hidden])'); assert.ok(await page.evaluate(() => scrollY > 1000)); assert.match(await page.evaluate(() => document.activeElement.textContent), /Goldwater/); assert.deepEqual(page.problems, []);
});

test('with the AI off, Enter finds names and topics', async () => {
  const page = await open(); await page.fill('#ask', 'fulbright'); await page.keyboard.press('Enter'); assert.ok(await page.locator('.row').count() > 1); assert.ok((await page.locator('.row').allTextContents()).every(t => /fulbright/i.test(t)));
  await page.fill('#ask', 'goldwater'); await page.keyboard.press('Enter'); assert.match(await count(page), /^1 matching fellowship\./); assert.equal(await row(page, 'Goldwater').isVisible(), true, 'a match with a past deadline is not hidden in its menu'); await page.fill('#ask', ''); assert.equal(await page.locator('.past-list .row').first().isVisible(), false);
  await page.fill('#ask', 'udall'); await page.keyboard.press('Enter'); await row(page, 'Udall').locator('.open').click(); assert.equal(await page.evaluate(() => document.activeElement.id), 'page-title'); await page.goBack(); assert.match(await count(page), /^1 matching/); await tap(page, 'Clear filters'); assert.match(await count(page), /^78 /); assert.equal(await page.locator('#ask').inputValue(), '');
  await page.fill('#ask', 'zzzz'); await page.keyboard.press('Enter'); assert.match(await page.locator('#search-note').innerText(), /No award matches/); assert.match(await count(page), /^78 /); assert.equal(await page.locator('#ask-go').innerText(), 'Search'); assert.deepEqual(page.problems, []);
});

test('an award page has everything: rules, steps, dates and links', async () => {
  const page = await open(); await page.selectOption('#year', 'sophomore'); await pick(page, 'cit:us'); await row(page, 'Udall').locator('.open').click(); await page.waitForSelector('#page:not([hidden])'); const text = await page.locator('#page').innerText();
  assert.match(text, /About[\s\S]*Purpose: Public service, Money for college\s+Who can apply[\s\S]*Class year\s+✓[\s\S]*Sophomores and juniors\s+You'll be a sophomore at the deadline[\s\S]*Citizenship\s+✓[\s\S]*U\.S\. citizens and permanent residents[\s\S]*Minimum GPA\s+Not listed/);
  assert.match(text, /Requirements[\s\S]*Helpful to have[\s\S]*Deadline\s+Wednesday, February 3, 2027 at noon Eastern\s+Intent to apply due on campus: 40 days left\.\s+This is an early step[\s\S]*How to apply\s+Meet with Melissa Welshans\.[\s\S]*Book a meeting with Melissa Welshans[\s\S]*Send your intent to apply by Wednesday, February 3, 2027 at noon Eastern\.[\s\S]*full campus application by Wednesday, February 17, 2027[\s\S]*Links/);
  assert.match(await page.locator('#page .button').getAttribute('href'), /starfish/); assert.equal(await page.locator('#page').getByRole('link', { name: /Hamilton students who have won/ }).getAttribute('href'), 'https://www.hamilton.edu/academics/centers/fellowships/recipients/home');
  const [d] = await Promise.all([page.waitForEvent('download'), tap(page, 'Add to calendar')]); assert.match(fs.readFileSync(await d.path(), 'utf8'), /DTSTART:20270203T170000Z/); await page.goBack();
  await page.fill('#ask', ''); const bad = []; for (let i = 0; i < 78; i++) { await page.locator('.row .open').nth(i).evaluate(e => e.click()); const t = await page.locator('#page').innerText(); if (!/About[\s\S]*Who can apply[\s\S]*Deadline[\s\S]*How to apply[\s\S]*Links/.test(t) || /undefined|null|\[object/.test(t) || !/^https?:/.test(await page.locator('#page .button').getAttribute('href'))) bad.push(i); await page.goBack(); await page.waitForSelector('#app:not([hidden])'); }
  assert.deepEqual(bad, [], 'every award page is complete'); assert.deepEqual(page.problems, []);
});

test('the purpose filter uses the same words as the awards', async () => {
  const page = await open(); assert.deepEqual(await page.locator('#goal option').allInnerTexts(), ['- Any -', ...Object.values(TAG_LABEL)]);
  for (const [tag, name] of Object.entries(TAG_LABEL)) { await page.selectOption('#goal', tag); const rows = await page.locator('.row .cell:nth-child(3)').allTextContents(); assert.ok(rows.length && rows.every(t => t.includes(name)), name); }
  assert.deepEqual(page.problems, []);
});

test('the menu on an award page jumps to each part and marks it, with no Save or back button in the way', async () => {
  const page = await open({ viewport: { width: 390, height: 800 }, reducedMotion: 'reduce' }); await openAward(page, 'udall'); assert.equal(await page.locator('#page .save, #page .back').count(), 0);
  for (const name of ['Links', 'How to apply', 'Deadline', 'Who can apply', 'About']) {
    await page.locator('.jump').getByRole('link', { name, exact: true }).click(); assert.equal(await page.locator('.jump [aria-current]').innerText(), name); assert.equal(await page.evaluate(() => document.activeElement.querySelector('h2').textContent), name); assert.ok(await page.locator('#page h2', { hasText: name }).evaluate(e => { const y = e.getBoundingClientRect().top; return y >= document.querySelector('.jump').getBoundingClientRect().bottom && y < innerHeight; }), `${name} is in view`);
  }
  await page.mouse.wheel(0, 1e5); await page.waitForFunction(() => document.querySelector('.jump [aria-current]').textContent === 'Links'); assert.equal(new URL(page.url()).hash, ''); await page.goBack(); await page.waitForSelector('#app:not([hidden])'); assert.deepEqual(page.problems, []);
});

test('a date from an official site is never credited to Hamilton', async () => {
  const page = await open(); assert.match(await row(page, 'Davis-Putter').innerText(), /From the official site: April 1 each year/); assert.match(await openAward(page, 'mandela'), /Deadline[\s\S]*from the award's own site, checked January 1, 2027/); assert.deepEqual(page.problems, []);
});

test('a broken link leads to a person, and what comes after winning is not a requirement to apply', async () => {
  const page = await open(), text = await openAward(page, 'microsoft');
  assert.match(text, /How to apply\s+We don't have a working link[\s\S]*Ask Melissa Welshans where to apply[\s\S]*If you win\s+This comes after you're chosen\. You don't need it to apply\.\s+Complete a paid summer internship/); assert.doesNotMatch(text, /\bRequirements\b/); assert.match(await page.locator('#page .button').getAttribute('href'), /starfish/); await page.goBack();
  assert.match(await openAward(page, 'gates cambridge'), /Requirements[\s\S]*Gain admission to Cambridge/); assert.match(await page.locator('#page .button').innerText(), /official site/); assert.deepEqual(page.problems, []);
});

test('the saved page shows the same cards as the list, and can be printed or downloaded', async () => {
  const page = await open({ acceptDownloads: true }, aiBase); assert.match(await page.locator('#account').innerText(), /^Guest/);
  await page.selectOption('#year', 'sophomore'); await pick(page, 'cit:other');
  for (const [q, name] of [['(ISRF)', 'International Summer Research Fellowship (ISRF)'], ['beinecke', 'Beinecke Memorial Scholarship'], ['udall', 'Udall Scholarship']]) await save(page, q, name);
  const inList = await row(page, 'Udall').innerText(); await openSaved(page); assert.equal(await page.locator('#page .row').count(), 3); assert.equal(await page.locator('#page .row', { hasText: 'Udall' }).innerText(), inList, 'the card is a copy');
  const get = async name => { const [d] = await Promise.all([page.waitForEvent('download'), page.locator('#page').getByRole('button', { name }).click()]); return fs.readFileSync(await d.path(), 'utf8'); };
  const text = await get(/text/); assert.match(text, /No nomination needed\r\n   Preliminary form due on campus: Wednesday, February 10, 2027 at noon Eastern\r\n   Full campus application: Monday, February 22, 2027 at noon Eastern/);
  assert.match(text, /Nomination required\r\n   Intent to apply due on campus: Wednesday, February 17, 2027/); assert.doesNotMatch(text, /Citizenship: citizen of another/); assert.match(await get(/calendar/), /DTSTART:20270203T170000Z/);
  await tap(page, 'Save Udall Scholarship'); assert.equal(await page.locator('#page .row').count(), 2); assert.ok(await page.evaluate(() => document.activeElement !== document.body), 'focus is not lost');
  await page.emulateMedia({ media: 'print' }); assert.equal(await page.locator('#app').isVisible(), false); assert.equal(await page.locator('#page .row').first().isVisible(), true); assert.equal(await page.locator('#page .verdict:visible').count(), 0, 'nothing based on citizenship or GPA is printed'); assert.deepEqual(page.problems, []);
});

test('saving shows a short message that it is only in this browser', async () => {
  const page = await open(); await row(page, 'Udall').locator('.save').click(); assert.match(await page.locator('#toast').innerText(), /Saved in this browser only\. To save it to your account, you must log in\. Login isn't available yet/); await page.waitForFunction(() => !document.querySelector('#toast').textContent, null, { timeout: 9000 });
  await row(page, 'Udall').locator('.save').click(); assert.match(await page.locator('#toast').innerText(), /removed/); assert.equal(await savedCount(page), 0); await openSaved(page); assert.match(await page.locator('#page').innerText(), /Nothing saved yet/); assert.deepEqual(page.problems, []);
});

test('saved awards are still there after leaving, show in other tabs, and can be cleared', async () => {
  const page = await open(), count = savedCount, again = async () => { const p = await page.context().newPage(); p.setDefaultTimeout(5000); await p.clock.setFixedTime(new Date('2026-12-25T17:00:00Z')); await p.goto(base); await p.waitForSelector('.row'); return p; };
  await row(page, 'Udall').locator('.save').click(); const other = await again(); assert.equal(await count(other), 1); assert.equal(await row(other, 'Udall').locator('.save').getAttribute('aria-pressed'), 'true');
  await row(other, 'Beinecke').locator('.save').click(); await page.waitForFunction(() => document.querySelectorAll('.save[aria-pressed=true]').length === 2); await other.close(); await page.reload(); await page.waitForSelector('.row'); assert.equal(await count(page), 2);
  await openSaved(page); page.once('dialog', d => d.dismiss()); await tap(page, 'Clear saved awards'); assert.equal(await page.locator('#page .row').count(), 2); page.once('dialog', d => d.accept()); await tap(page, 'Clear saved awards'); assert.match(await page.locator('#page').innerText(), /Nothing saved yet/);
  assert.equal(await page.evaluate(() => localStorage.length), 0); await page.reload(); await page.waitForSelector('#page:not([hidden])'); assert.match(await page.locator('#page').innerText(), /Nothing saved yet/, 'its address opens it directly'); assert.deepEqual(page.problems, []);
});

test('unreadable or blocked storage never breaks the page', async () => {
  const page = await open(); for (const bad of ['{', '5', 'null', '["gone",7,"udall"]']) { await page.evaluate(v => localStorage.setItem('saved-awards', v), bad); await page.reload(); await page.waitForSelector('.row'); assert.equal(await savedCount(page), bad.includes('udall') ? 1 : 0); }
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } })); await page.reload(); await page.waitForSelector('.row'); await row(page, 'Udall').locator('.save').click(); assert.equal(await savedCount(page), 1); assert.match(await page.locator('#toast').innerText(), /gone when you close/); assert.deepEqual(page.problems, []);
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
    const page = await open({ viewport }, aiBase);
    const check = async where => {
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      assert.deepEqual(violations.map(v => `${where}: ${v.id} ${v.nodes[0].html.slice(0, 150)}`), []);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${where} scrolls sideways`);
    };
    await check('start'); await page.fill('#ask', 'fulbright'); await check('suggestions'); await page.keyboard.press('Enter'); await check('name matches'); await page.selectOption('#year', 'junior'); await pick(page, 'cit:us'); await check('filtered'); await page.fill('#ask', ''); await page.locator('.past-list summary').click(); await check('past deadlines');
    await openAward(page, 'udall'); await page.evaluate(() => document.querySelectorAll('#page details').forEach(d => { d.open = true; })); await check('award'); await page.goBack(); await save(page, 'Udall', 'Udall Scholarship');
    await page.waitForTimeout(250); await openSaved(page); await check('saved awards');
    for (const name of ['Terms', 'Privacy']) { await page.locator('footer').getByRole('link', { name }).click(); await page.waitForFunction(n => document.querySelector('#page-title').textContent === n, name); await check(name); }
  });
