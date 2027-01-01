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
  await page.goto(base); await page.waitForSelector('form'); return page;
}
async function answer(page) {
  await page.selectOption('#grad', '2028'); await page.selectOption('#conc1', 'Biology');
  await page.getByLabel('Research').check(); await page.getByLabel('U.S. permanent resident').check(); await page.getByLabel('Below 3.3').check();
  await page.getByRole('button', { name: 'Show my matches' }).click(); await page.waitForSelector('#g-fit');
}
const nav = (page, name) => page.getByRole('navigation').getByRole('link', { name }).click();

test('answers never leave the page or get saved', async () => {
  const page = await open(); await answer(page);
  await page.locator('.save:visible').first().click(); await nav(page, 'Shortlist'); await page.waitForSelector('.picks'); await nav(page, 'Browse'); await page.fill('#q', 'peace');
  await page.waitForTimeout(300);
  const seen = page.requests.filter(r => !r.url().startsWith('blob:'));
  assert.ok(seen.every(r => r.url().startsWith(base) && r.method() === 'GET' && !r.postData()), 'only our own files');
  assert.deepEqual([...new Set(seen.map(r => new URL(r.url()).pathname + new URL(r.url()).search))].sort().filter(p => p !== '/icon.svg'), ['/', '/ai.js', '/app.js', '/config.js', '/data.json', '/format.js', '/match.js', '/redact.js', '/style.css']);
  assert.deepEqual(await page.evaluate(async () => [document.cookie, localStorage.length, sessionStorage.length, (await indexedDB.databases()).length, location.search, location.hash]), ['', 0, 0, 0, '', '#browse']);
  assert.equal(await page.evaluate(() => JSON.stringify(history.state)), 'null');
  await page.goto(base); await page.reload(); await page.waitForSelector('form');
  assert.equal(await page.inputValue('#grad'), ''); assert.equal(await page.locator('#match input:checked').count(), 0); assert.equal(await page.locator('#count').isVisible(), false);
  assert.deepEqual(page.problems, []);
});

test('clear button, results and shortlist work', async () => {
  const page = await open({ acceptDownloads: true }); await answer(page);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'results-title');
  assert.match(await page.locator('#results').innerText(), /Likely not a match \(\d+\)/);
  assert.match(await page.locator('#results').innerText(), /Confirm details with the official site or the fellowships office/);
  await nav(page, 'Browse'); await page.locator('#browse').getByRole('button', { name: 'Add to shortlist Udall Scholarship' }).click(); await nav(page, 'Shortlist');
  const text = await page.locator('#shortlist').innerText();
  assert.match(text, /Intent to apply due on campus: Wednesday, February 3, 2027 at noon Eastern/); assert.doesNotMatch(text, /Your range|Citizenship: U\.S\. perm/);
  const get = async name => { const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).click()]); return fs.readFileSync(await d.path(), 'utf8'); };
  assert.match(await get(/calendar/), /DTSTART:20270203T170000Z/); assert.match(await get(/text/), /1\. Udall Scholarship/);
  await nav(page, 'Find'); await page.getByRole('button', { name: 'Clear my answers' }).click();
  assert.equal(await page.inputValue('#grad'), ''); assert.equal(await page.locator('#results').innerText(), '');
  assert.deepEqual(page.problems, []);
});

test('filters and search', async () => {
  const page = await open(); await nav(page, 'Browse');
  const total = async want => { await page.waitForFunction(w => document.querySelector('.total')?.textContent === w, `Showing ${want} of 78 awards.`); };
  await total(78); await page.selectOption('#f-when', 'upcoming'); await total(4); await page.selectOption('#f-when', 'passed'); await total(12);
  assert.match(await page.locator('#list').innerText(), /Passed for this cycle: plan for next year/);
  await page.getByRole('button', { name: 'Clear filters' }).click(); await page.fill('#q', 'udall'); await total(1);
  assert.deepEqual(page.problems, []);
});

test('everything is on one page, the menu jumps to each part, and save buttons stay in step', async () => {
  const page = await open(); await answer(page);
  for (const id of ['match', 'browse', 'shortlist', 'privacy']) assert.ok(await page.locator(`#${id}`).isVisible(), id);
  for (const [name, id] of [['Browse', 'browse'], ['Shortlist', 'shortlist'], ['Find', 'match']]) { await nav(page, name); await page.waitForFunction(i => { const y = document.getElementById(i).getBoundingClientRect().top; return y > -5 && y < innerHeight * .9; }, id); }
  assert.equal(await page.inputValue('#grad'), '2028'); assert.match(await page.locator('#results').innerText(), /Your results/);
  await page.locator('#q').fill('International Summer'); const save = s => page.locator(`${s} .save[data-award=isrf]`);
  await save('#browse').click(); assert.match(await save('#results').first().textContent(), /^Remove from shortlist/); assert.equal(await page.locator('#count').textContent(), '1 saved'); assert.match(await page.locator('#shortlist').innerText(), /International Summer/);
  await page.emulateMedia({ media: 'print' }); assert.equal(await page.locator('#browse').isVisible(), false); assert.equal(await page.locator('.picks').isVisible(), true);
  assert.equal(await page.locator('#nav-ask').isVisible(), false); assert.deepEqual(page.problems, []); // no chat link while the site has no AI
});

// What the fellowships office asked for: a few questions, a shorter list, deadlines, nomination, then what to do next.
test('a student goes from a few answers to a shortlist with deadlines and next steps', async () => {
  const page = await open({ acceptDownloads: true });
  await page.selectOption('#grad', '2029'); await page.selectOption('#conc1', 'Biology'); await page.getByLabel('Research').check(); await page.getByLabel('Citizen of another country').check();
  await page.getByRole('button', { name: 'Show my matches' }).click(); await page.waitForSelector('#g-fit');
  assert.match(await page.locator('.group.fit').innerText(), /International Summer Research Fellowship/);
  const now = await page.locator('.now').innerText(); assert.match(now, /Book a meeting with Melissa Welshans/); assert.match(now, /campus nomination/);
  assert.equal(await page.locator('.now').getByRole('link', { name: /Hamilton students have won/ }).getAttribute('href'), 'https://www.hamilton.edu/academics/centers/fellowships/recipients/home');
  await page.locator('#results').getByRole('button', { name: 'Add to shortlist International Summer Research Fellowship' }).click(); await nav(page, 'Browse'); await page.locator('#browse').getByRole('button', { name: 'Add to shortlist Beinecke' }).click(); await nav(page, 'Shortlist');
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download as text' }).click()]), text = fs.readFileSync(await d.path(), 'utf8');
  assert.match(text, /No campus nomination\r\n   Preliminary form due on campus: Wednesday, February 10, 2027 at noon Eastern\r\n   Full campus application: Monday, February 22, 2027 at noon Eastern/);
  assert.match(text, /Campus nomination required\r\n   Intent to apply due on campus: Wednesday, February 17, 2027/);
  assert.deepEqual(page.problems, []);
});

test('the privacy section opens from the form and the footer, and keeps the answers', async () => {
  const page = await open(); await page.selectOption('#grad', '2028');
  await page.getByRole('link', { name: 'Where your answers go', exact: true }).click(); await page.getByRole('heading', { level: 2, name: 'Where your answers go' }).waitFor();
  const text = await page.locator('#privacy').innerText(); assert.match(text, /None of it is sent anywhere/); assert.match(text, /AI help is off/); assert.match(text, /privacy contact has not been named/);
  await nav(page, 'Find'); assert.equal(await page.inputValue('#grad'), '2028');
  await page.locator('footer').getByRole('link', { name: /Privacy/ }).click(); await page.getByRole('heading', { level: 2, name: 'Where your answers go' }).waitFor();
  assert.deepEqual(page.problems, []);
});

test('the questionnaire works with only a keyboard', async () => {
  const page = await open(), k = page.keyboard;
  await k.press('Tab'); assert.equal(await page.evaluate(() => document.activeElement.className), 'skip'); await k.press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'main');
  for (let i = 0; i < 60 && !(await page.evaluate(() => document.activeElement.type === 'submit')); i++) { if (await page.evaluate(() => document.activeElement.value === 'us')) await k.press('Space'); await k.press('Tab'); }
  await k.press('Enter'); await page.waitForSelector('#g-fit');
  assert.equal(await page.locator('#match [value=us]').isChecked(), true);
});

for (const [name, viewport] of [['desktop', { width: 1200, height: 900 }], ['small phone', { width: 320, height: 640 }]])
  test(`no WCAG 2.2 AA problems found by axe, and no sideways scrolling: ${name}`, async () => {
    const page = await open({ viewport });
    const check = async where => {
      await page.evaluate(() => [...document.querySelectorAll('details')].slice(0, 8).forEach(d => { d.open = true; }));
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze();
      assert.deepEqual(violations.map(v => `${where}: ${v.id} ${v.nodes[0].html.slice(0, 150)}`), []);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${where} scrolls sideways`);
    };
    await check('form'); await answer(page); await check('results');
    await page.locator('.save:visible').first().click(); await nav(page, 'Shortlist'); await page.waitForSelector('.picks'); await check('shortlist');
    await nav(page, 'Browse'); await page.waitForSelector('.total'); await check('browse');
    await page.locator('footer').getByRole('link', { name: /Privacy/ }).click(); await page.getByRole('heading', { level: 2, name: 'Where your answers go' }).waitFor(); await check('privacy');
  });
