// The AI boxes in a real browser, using the demo stand-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import AxeBuilder from '@axe-core/playwright';
import { serve } from '../scripts/serve.mjs';
import { siteData } from '../scripts/site-data.mjs';
import { demoHandler } from '../server/demo.js';

const demo = demoHandler(siteData().awards); let broken = null;
const server = await serve(0, { ai: r => broken && r.method === 'POST' ? broken : demo(r) }), base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({ channel: 'msedge' }).catch(() => chromium.launch({ channel: 'chrome' }));
test.after(async () => { await browser.close(); server.close(); });
async function open(viewport = { width: 1200, height: 900 }) {
  const page = await (await browser.newContext({ viewport })).newPage(); page.setDefaultTimeout(5000); page.posts = []; page.problems = [];
  page.on('request', r => r.method() === 'POST' && page.posts.push(r)); page.on('pageerror', e => page.problems.push(e.message));
  await page.clock.setFixedTime(new Date('2026-12-25T17:00:00Z')); await page.goto(base); await page.waitForSelector('#goals'); return page;
}
const NOTICE = 'This text is sent to an AI service. Please leave out your name, GPA and other personal details.';
const askQ = async (page, q) => { const n = await page.locator('.reply').count(); await page.fill('#ask', q); await page.keyboard.press('Enter'); await page.waitForFunction(n => { const r = document.querySelectorAll('.reply'); return r.length > n && !/Looking that up/.test(r[n].textContent); }, n); return page.locator('.reply').nth(n).innerText(); };

test('questionnaire answers are never in an AI request, even when all are filled in', async () => {
  const page = await open();
  await page.selectOption('#grad', '2028'); await page.selectOption('#conc1', 'Biology'); await page.selectOption('#conc2', 'Music'); await page.getByLabel('U.S. permanent resident').check(); await page.getByLabel('Below 3.3').check(); await page.getByLabel('Language study').check();
  await page.getByRole('button', { name: 'Show my matches' }).click(); await page.locator('.save:visible').first().click();
  await page.fill('#goals', 'I want to do peace work and teach. My GPA is 3.1, write to jo@hamilton.edu'); await page.getByRole('button', { name: 'Suggest interests' }).click(); await page.waitForSelector('.ai-out h3');
  assert.match(await page.locator('.ai-out').innerText(), /we removed what looked like: (email and GPA|GPA and email)/);
  await askQ(page, 'When is Udall due?');
  assert.deepEqual(page.posts.map(r => r.postDataJSON()), [{ task: 'goals', text: 'I want to do peace work and teach. My [GPA removed], write to [email removed]' }, { task: 'ask', text: 'When is Udall due?' }]);
  for (const r of page.posts) { const h = await r.allHeaders(); assert.equal(h.cookie, undefined); assert.equal(h.referer, undefined); assert.equal(new URL(r.url()).search, ''); }
  assert.deepEqual(page.problems, []);
});

test('suggested interests change nothing until the student adds them', async () => {
  const page = await open(), checked = () => page.locator('[name=interest]:checked').evaluateAll(x => x.map(i => i.value));
  assert.ok((await page.locator('#goals-note').innerText()).startsWith(NOTICE));
  await page.fill('#goals', 'peace work and teaching'); await page.getByRole('button', { name: 'Suggest interests' }).click(); await page.waitForSelector('[name=suggested]');
  assert.deepEqual(await checked(), []); await page.locator('[name=suggested][value=teaching-abroad]').uncheck(); await page.getByRole('button', { name: 'Add to my interests' }).click();
  assert.deepEqual(await checked(), ['public-service']);
  await page.getByRole('button', { name: 'Clear my answers' }).click(); assert.equal(await page.inputValue('#goals'), ''); assert.deepEqual(await checked(), []);
});

test('answers come from the award data, with sources', async () => {
  const page = await open(); await page.getByRole('navigation').getByRole('link', { name: 'Browse' }).click();
  assert.ok((await page.locator('#ask-note').innerText()).startsWith(NOTICE));
  const a = await askQ(page, 'When is Udall due?'); assert.match(a, /Wednesday, February 3, 2027 at noon Eastern/); assert.match(a, /not the final application deadline/); assert.match(a, /Source: “2\/3\/27 at noon”/);
  assert.match(await askQ(page, 'What GPA does Schwarzman need?'), /Hamilton's page doesn't say/);
  assert.match(await askQ(page, 'What are my chances of winning Truman?'), /can't predict/); assert.match(await askQ(page, 'Write my essay for Truman'), /doesn't write or edit/); assert.match(await askQ(page, 'Am I eligible for Udall as a junior?'), /can't confirm that you're eligible/);
  assert.match(await askQ(page, 'Tell me about the Zanzibar Prize'), /couldn't match/);
});

test('the privacy page explains the AI when it is on', async () => {
  const page = await open(); await page.locator('footer').getByRole('link', { name: /Privacy/ }).click(); await page.getByRole('heading', { level: 2, name: 'Where your answers go' }).waitFor();
  const text = await page.locator('#privacy').innerText(); assert.match(text, /AI help is on/); assert.match(text, /never sent/); assert.doesNotMatch(text, /AI help is off/);
});

test('if the AI fails, says off, or returns junk, the rest of the site still works', async () => {
  const page = await open();
  for (const [status, body, want] of [[502, { error: 'failed' }, /didn't answer/], [503, { error: 'limit' }, /reached its limit/], [503, { error: 'off' }, /switched off/], [200, { tags: ['<b>hi</b>', 'wealth'] }, /no clear match/]]) {
    broken = { status, body }; await page.fill('#goals', 'peace work'); await page.getByRole('button', { name: 'Suggest interests' }).click();
    await page.waitForFunction(w => new RegExp(w).test(document.querySelector('.ai-out').textContent), want.source);
  }
  broken = null; await page.selectOption('#grad', '2028'); await page.getByRole('button', { name: 'Show my matches' }).click(); await page.waitForSelector('#g-fit'); assert.deepEqual(page.problems, []);
});

for (const viewport of [{ width: 1200, height: 900 }, { width: 320, height: 640 }]) test(`no accessibility problems found in the AI boxes at ${viewport.width}px`, async () => {
  const page = await open(viewport), check = async () => { const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze(); assert.deepEqual(violations.map(v => `${v.id} ${v.nodes[0].html.slice(0, 140)}`), []); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); };
  await page.fill('#goals', 'peace work'); await page.getByRole('button', { name: 'Suggest interests' }).click(); await page.waitForSelector('[name=suggested]'); await check();
  await askQ(page, 'When is Udall due and what are the requirements?'); assert.equal(await page.evaluate(() => document.activeElement.id), 'ask'); await check();
});

test('the chat is ready on arrival, keeps the conversation, and sends each question alone', async () => {
  const page = await open(); const box = await page.locator('#ask').boundingBox(); assert.ok(box.y + box.height < 900, 'visible without scrolling');
  await page.getByRole('button', { name: 'When is the Truman due?' }).click(); await page.waitForFunction(() => /Truman Scholarship/.test(document.querySelector('.reply')?.textContent));
  assert.match(await askQ(page, 'What fellowships can sophomores list?'), /complete list|couldn't match|doesn't cover/); assert.equal(await page.locator('.you').count(), 2);
  assert.deepEqual(page.posts.map(r => r.postDataJSON()), [{ task: 'ask', text: 'When is the Truman due?' }, { task: 'ask', text: 'What fellowships can sophomores list?' }]);
  await page.locator('.reply').first().getByRole('button', { name: /Add to shortlist/ }).click(); assert.match(await page.locator('#shortlist').innerText(), /Truman/);
  broken = { status: 502, body: { error: 'failed' } }; await askQ(page, 'When is Udall due?'); assert.equal(await page.inputValue('#ask'), 'When is Udall due?'); broken = null;
  await page.getByRole('button', { name: 'Clear chat' }).click(); assert.equal(await page.locator('.you').count(), 0); assert.deepEqual(page.problems, []);
});

test('a busy reply from Amazon is tried again instead of shown as an error', async () => {
  const page = await open(); broken = { status: 429, body: {} }; setTimeout(() => { broken = null; }, 1200);
  await page.clock.resume(); assert.match(await askQ(page, 'When is Udall due?'), /February 3, 2027/); assert.ok(page.posts.length >= 2);
});
