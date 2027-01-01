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
  await page.goto(base); await page.waitForSelector('.card'); return page;
}
const tap = (page, name) => page.getByRole('button', { name, exact: true }).click(), title = page => page.locator('#results-title').innerText();
const answer = async (page, ...names) => { for (const n of names) await tap(page, n); };
const openAward = async (page, name) => { await page.fill('#q', name); await page.locator('.card .open').first().click(); await page.waitForSelector('#panel[open]'); return page.locator('#panel').innerText(); };

test('choices never leave the page or get saved', async () => {
  const page = await open(); await answer(page, 'Sophomore', 'Permanent resident'); await page.selectOption('#gpa', 'low'); await page.selectOption('#conc', 'Biology'); await page.selectOption('#interest', 'research');
  await page.locator('.save').first().click(); await page.locator('#open-shortlist').click(); await page.waitForSelector('.picks'); await tap(page, 'Close'); await page.fill('#q', 'peace'); await page.waitForTimeout(200);
  const seen = page.requests.filter(r => !r.url().startsWith('blob:'));
  assert.ok(seen.every(r => r.url().startsWith(base) && r.method() === 'GET' && !r.postData()), 'only our own files');
  assert.deepEqual([...new Set(seen.map(r => new URL(r.url()).pathname + new URL(r.url()).search))].sort().filter(p => p !== '/icon.svg'), ['/', '/ai.js', '/app.js', '/config.js', '/data.json', '/format.js', '/match.js', '/redact.js', '/style.css']);
  assert.deepEqual(await page.evaluate(async () => [document.cookie, localStorage.length, sessionStorage.length, (await indexedDB.databases()).length, location.search, location.hash, JSON.stringify(history.state)]), ['', 0, 0, 0, '', '', 'null']);
  await page.reload(); await page.waitForSelector('.card');
  assert.equal(await page.locator('.chip[aria-pressed=true]').count(), 0); assert.equal(await page.locator('#count').innerText(), '0'); assert.match(await title(page), /^All 78 awards/);
  assert.deepEqual(page.problems, []);
});

test('two taps give a short list that says who can apply, and the page stays short', async () => {
  const page = await open(); await answer(page, 'Sophomore', 'U.S. citizen');
  assert.match(await title(page), /^\d+ awards might fit you$/);
  const box = await page.locator('.card').first().boundingBox(); assert.ok(box.y < 800, 'results start on the first screen');
  assert.ok(await page.locator('.card:visible').count() <= 12); assert.ok(await page.evaluate(() => document.documentElement.scrollHeight) < 1500, 'page height');
  const heads = await page.locator('.part h3').allInnerTexts(); assert.match(heads[0], /^Deadline coming up/); assert.match(heads.at(-1), /^Closed for this cycle/);
  const cards = await page.locator('.card').allInnerTexts(); assert.match(cards[0], /Projects for Peace/, 'the nearest deadline is first'); assert.ok(cards.some(c => /Looks like you can apply/.test(c)));
  assert.equal(await page.locator('.card .open', { hasText: 'Critical Language Scholarship' }).isVisible(), false); await page.locator('details.part summary').first().click(); assert.match(await page.locator('details.part .card').first().innerText(), /Looks like you can apply/);
  assert.ok((await page.locator('details.part').last().locator('.card').allTextContents()).every(c => !/Looks like you can apply/.test(c)), 'closed rounds never say that');
  const n = k => page.locator(`#tab-${k}`).innerText().then(t => Number(t.match(/\d+/)[0])); assert.equal(await n('fit') + await n('no'), 78); assert.equal(await n('all'), 78);
  await page.locator('#tab-no').click(); assert.match(await title(page), /probably don't fit/); assert.match(await page.locator('.card').first().innerText(), /Not yet: for/);
  await page.locator('#tab-all').click(); await page.evaluate(() => document.querySelectorAll('details.part').forEach(d => { d.open = true; })); while (await page.locator('.more').count()) await page.locator('.more').first().click(); assert.equal(await page.locator('.card').count(), 78);
  await tap(page, 'Start over'); assert.equal(await page.locator('.chip[aria-pressed=true]').count(), 0); assert.match(await title(page), /^All 78 awards/);
  assert.doesNotMatch(await page.locator('body').innerText(), /you are eligible|you're eligible/i); assert.deepEqual(page.problems, []);
});

test('choices change the results, and search finds an award', async () => {
  const page = await open(); await tap(page, 'International'); await page.locator('#tab-no').click(); await page.fill('#q', 'udall'); assert.match(await page.locator('.card').innerText(), /Not open to your citizenship/);
  await page.fill('#q', ''); await page.selectOption('#interest', 'teaching-abroad'); await page.locator('#tab-all').click(); const few = Number((await title(page)).match(/\d+/)[0]); assert.ok(few > 0 && few < 20, String(few));
  await page.fill('#q', 'zzzz'); assert.ok(await page.locator('#none').isVisible()); assert.deepEqual(page.problems, []);
});

test('an award opens with: can I apply, when is it due, what do I do', async () => {
  const page = await open(); await answer(page, 'Sophomore', 'U.S. citizen'); const text = await openAward(page, 'udall');
  assert.match(text, /Can I apply\?[\s\S]*Open to sophomores and juniors\. You'll be a sophomore at the deadline[\s\S]*Open to U\.S\. citizens/); assert.match(text, /When is it due\?\s+Intent to apply due on campus: Wednesday, February 3, 2027 at noon Eastern/);
  assert.match(text, /What do I do\?[\s\S]*Meet with the Director of Student Fellowships[\s\S]*Book a meeting with Melissa Welshans/); assert.match(text, /Campus nomination required/);
  assert.equal(await page.locator('#panel').getByRole('link', { name: /Hamilton students have won/ }).getAttribute('href'), 'https://www.hamilton.edu/academics/centers/fellowships/recipients/home');
  await page.keyboard.press('Escape'); assert.equal(await page.locator('#panel').isVisible(), false); assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Udall Scholarship');
  await tap(page, 'Start over'); assert.match(await openAward(page, 'udall'), /Pick your year and citizenship/); assert.deepEqual(page.problems, []);
});

test('the shortlist has deadlines and next steps, and can be printed or downloaded', async () => {
  const page = await open({ acceptDownloads: true }); await page.locator('#open-shortlist').click(); assert.match(await page.locator('#panel').innerText(), /Nothing saved yet/); await tap(page, 'Close');
  await answer(page, 'Sophomore', 'International'); await page.selectOption('#conc', 'Biology');
  await page.locator('#tab-all').click(); for (const [q, name] of [['international summer', 'International Summer Research Fellowship (ISRF)'], ['beinecke', 'Beinecke Memorial Scholarship'], ['udall', 'Udall Scholarship']]) { await page.fill('#q', q); await tap(page, `Save ${name}`); }
  await page.locator('#open-shortlist').click(); assert.match(await page.locator('#count').innerText(), /3/);
  const get = async name => { const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).click()]); return fs.readFileSync(await d.path(), 'utf8'); };
  const text = await get(/text/); assert.match(text, /No campus nomination\r\n   Preliminary form due on campus: Wednesday, February 10, 2027 at noon Eastern\r\n   Full campus application: Monday, February 22, 2027 at noon Eastern/);
  assert.match(text, /Campus nomination required\r\n   Intent to apply due on campus: Wednesday, February 17, 2027/); assert.doesNotMatch(text, /Citizenship: citizen of another/); assert.match(await get(/calendar/), /DTSTART:20270203T170000Z/);
  assert.doesNotMatch(await page.locator('.who').innerText(), /Citizenship/); await page.getByLabel('Include my citizenship').check(); assert.match(await page.locator('.who').innerText(), /Citizenship/);
  await tap(page, 'Remove Udall Scholarship'); assert.equal(await page.locator('.picks > li').count(), 2); assert.equal(await page.locator('#count').textContent(), '2');
  await page.emulateMedia({ media: 'print' }); assert.equal(await page.locator('#app').isVisible(), false); assert.equal(await page.locator('.picks').isVisible(), true); assert.deepEqual(page.problems, []);
});

test('on a phone the awards are one tap away', async () => {
  const page = await open({ viewport: { width: 390, height: 800 } }), jump = page.locator('#jump'); assert.equal(await jump.isVisible(), false); assert.equal(await page.locator('#conc').isVisible(), false);
  await answer(page, 'Junior', 'U.S. citizen'); await page.evaluate(() => scrollTo(0, 0)); if (await jump.isVisible()) await jump.click();
  await page.waitForFunction(() => { const y = document.querySelector('#results-title').getBoundingClientRect().top; return y >= 0 && y < innerHeight; }); await page.waitForFunction(() => document.querySelector('#jump').hidden);
  await page.locator('.extra summary').click(); await page.selectOption('#conc', 'Biology'); assert.equal(await page.locator('#conc').isVisible(), true); assert.deepEqual(page.problems, []);
});

test('privacy and the draft warning are easy to find', async () => {
  const page = await open(); assert.match(await page.locator('header').innerText(), /Unofficial student project[\s\S]*not yet checked by the fellowships office/); assert.equal(await page.locator('#ask-area').isVisible(), false); // no ask bar while the site has no AI
  await page.locator('#open-privacy').click(); const text = await page.locator('#panel').innerText(); assert.match(text, /None of it is sent anywhere/); assert.match(text, /AI help is off/); assert.match(text, /privacy contact has not been named/); assert.deepEqual(page.problems, []);
});

test('it works with only a keyboard', async () => {
  const page = await open(), k = page.keyboard, focused = () => page.evaluate(() => document.activeElement.textContent.trim());
  await k.press('Tab'); assert.equal(await page.evaluate(() => document.activeElement.className), 'skip'); await k.press('Enter');
  assert.ok(await page.evaluate(() => document.activeElement.id === 'picker'));
  for (const want of ['Sophomore', 'U.S. citizen']) { for (let i = 0; i < 10 && await focused() !== want; i++) await k.press('Tab'); await k.press('Space'); }
  assert.match(await title(page), /might fit you/); for (let i = 0; i < 20 && !(await page.evaluate(() => document.activeElement.className === 'open')); i++) await k.press('Tab');
  await k.press('Enter'); await page.waitForSelector('#panel[open]'); assert.equal(await page.evaluate(() => document.activeElement.id), 'panel-title');
});

for (const [name, viewport] of [['desktop', { width: 1200, height: 900 }], ['small phone', { width: 320, height: 640 }]])
  test(`no WCAG 2.2 AA problems found by axe, and no sideways scrolling: ${name}`, async () => {
    const page = await open({ viewport });
    const check = async where => {
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      assert.deepEqual(violations.map(v => `${where}: ${v.id} ${v.nodes[0].html.slice(0, 150)}`), []);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${where} scrolls sideways`);
    };
    await check('start'); await answer(page, 'Junior', 'U.S. citizen'); await page.locator('.save').first().click(); await check('results'); await page.locator('#tab-no').click(); await check('not a fit'); await page.locator('#tab-all').click();
    await openAward(page, 'udall'); await page.evaluate(() => document.querySelectorAll('#panel details').forEach(d => { d.open = true; })); await page.waitForTimeout(250); await check('award'); await tap(page, 'Close');
    await page.locator('#open-shortlist').click(); await page.waitForTimeout(250); await check('shortlist'); await tap(page, 'Close'); await page.locator('#open-privacy').click(); await page.waitForTimeout(250); await check('privacy');
  });
