// The ask bar in a real browser, using the demo stand-in.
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
  await page.clock.setFixedTime(new Date('2026-12-25T17:00:00Z')); await page.goto(base); await page.waitForSelector('#ask-area.ai'); await page.waitForSelector('.row'); return page;
}
const tap = (page, name) => page.getByRole('button', { name, exact: true }).click();
const names = page => page.locator('.row .open').allInnerTexts(), count = page => page.locator('#count-line').innerText(), noted = page => page.locator('#search-note').innerText();
const askQ = async (page, q) => { const n = page.posts.length; await page.fill('#ask', q); await page.keyboard.press('Enter'); await page.waitForFunction(() => !document.body.classList.contains('busy') && !/Press Enter/.test(document.querySelector('#search-note').textContent)); assert.equal(page.posts.length > n, true, 'asked the AI'); return await page.locator('#search-note').isVisible() ? noted(page) : ''; };

test('the choices a student makes are never in an AI request', async () => {
  const page = await open(); await page.selectOption('#year', 'sophomore'); await page.selectOption('#goal', 'research'); for (const v of ['cit:pr', 'gpa:low']) await page.selectOption('#elig', v);
  assert.match(await askQ(page, 'When is Udall due? My GPA is 3.1, write to jo@hamilton.edu'), /we removed what looked like: (email and GPA|GPA and email)/);
  assert.deepEqual(page.posts.map(r => r.postDataJSON()), [{ task: 'ask', text: 'When is Udall due? My [GPA removed], write to [email removed]' }]);
  for (const r of page.posts) { const h = await r.allHeaders(); assert.equal(h.cookie, undefined); assert.equal(h.referer, undefined); assert.equal(new URL(r.url()).search, ''); }
  assert.deepEqual(page.problems, []);
});

test('the search box is ready on arrival, and a question narrows the list to the awards it is about', async () => {
  const page = await open(), box = await page.locator('#ask').boundingBox(); assert.ok(box.y < 650, 'on the first screen'); assert.equal(await page.locator('#ask').getAttribute('placeholder'), 'Ask AI'); assert.equal(await page.locator('.ask-row .spark').isVisible(), true);
  const [ink, paper] = await page.locator('#ask').evaluate(e => [getComputedStyle(e).color, getComputedStyle(e.parentElement).backgroundColor]); assert.notEqual(ink, paper);
  assert.equal(await askQ(page, 'When is Udall due?'), ''); assert.deepEqual(await names(page), ['Udall Scholarship']); assert.match(await page.locator('.row').innerText(), /Deadline: February 3, 2027 at noon Eastern/);
  await page.locator('.row .open').click(); await page.goBack(); assert.deepEqual(await names(page), ['Udall Scholarship'], 'the search is still there');
  await askQ(page, 'When is the Goldwater due?'); assert.equal(await page.locator('.row').isVisible(), true, 'a closed award is not hidden');
  assert.match(await askQ(page, 'What are my chances of winning Truman?'), /can't predict/); assert.match(await askQ(page, 'Write my essay for Truman'), /doesn't write or edit/); assert.match(await askQ(page, 'Am I eligible for Udall?'), /can't confirm that you're eligible/); assert.deepEqual(await names(page), ['Udall Scholarship']);
  assert.match(await askQ(page, 'Tell me about the Zanzibar Prize'), /found no match/); assert.equal((await names(page)).length, 78); assert.deepEqual(page.problems, []);
});

test('a search leaves the filters alone, and a class year in it still narrows the list', async () => {
  const page = await open(), year = () => page.locator('#year').inputValue(); await askQ(page, 'What is there for sophomores?'); assert.equal(await year(), ''); assert.match(await count(page), /^\d\d matching fellowships/); assert.ok(!(await names(page)).includes('Beinecke Memorial Scholarship'));
  assert.match(await askQ(page, 'List all the awards'), /Every award is listed/); assert.equal((await names(page)).length, 78); assert.match(await askQ(page, 'What does campus nomination mean?'), /Hamilton has to put you forward/);
  await page.selectOption('#year', 'senior'); assert.equal(await page.locator('#ask-area .chip').count(), 0); assert.equal(await page.locator('#examples').isVisible(), true); await askQ(page, 'When is Udall due?'); assert.equal(await year(), 'senior', "the student's own choice stays"); assert.deepEqual(page.problems, []);
});

const SCIENCE = { status: 200, body: { kind: 'search', award_ids: ['goldwater', 'isrf', 'nsf-grfp'] } };
const noAxe = async page => { const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa', 'best-practice']).analyze(); assert.deepEqual(violations.map(v => `${v.id} ${v.nodes[0].html.slice(0, 140)}`), []); };
test('a goal and the filters work together, in either order, and the results come into view on a phone', async () => {
  const page = await open({ width: 390, height: 800 }); broken = SCIENCE; await tap(page, 'I want to do black hole research'); await page.waitForFunction(() => /^3 matching/.test(document.querySelector('#count-line').textContent)); assert.ok((await page.locator('.row').first().boundingBox()).y < 400); await noAxe(page);
  await page.selectOption('#year', 'junior'); await page.selectOption('#elig', 'cit:us'); assert.match(await page.locator('.nofit').innerText(), /Goldwater/); await page.selectOption('#goal', 'undergraduate-support'); assert.deepEqual(await names(page), ['Goldwater Scholarship']); assert.match(await count(page), /No matching fellowships might fit you\. See the ones below/); await noAxe(page);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await tap(page, 'Clear filters'); assert.equal((await names(page)).length, 78);
  await page.selectOption('#goal', 'undergraduate-support'); await askQ(page, 'I want to do black hole research'); assert.deepEqual(await names(page), ['Goldwater Scholarship']);
  broken = null; assert.deepEqual(page.posts.map(r => r.postDataJSON()), Array(2).fill({ task: 'ask', text: 'I want to do black hole research' }), 'no filter is ever sent'); assert.deepEqual(page.problems, []);
});

test('typing only an award name never uses the AI', async () => {
  const page = await open(); await page.fill('#ask', 'udall'); await page.keyboard.press('Enter'); assert.deepEqual(await names(page), ['Udall Scholarship']); assert.equal(page.posts.length, 0); assert.deepEqual(page.problems, []);
});

test('the Privacy page explains the AI when it is on', async () => {
  const page = await open(); await page.locator('footer').getByRole('link', { name: 'Privacy' }).click(); await page.waitForSelector('#page:not([hidden])'); const text = await page.locator('#page').innerText(); assert.match(text, /AI help is on/); assert.match(text, /never sent/); assert.doesNotMatch(text, /AI help is off/);
});

test('if the AI fails, says off, or returns junk, the rest of the site still works', async () => {
  const page = await open();
  for (const [status, body, want] of [[502, { error: 'failed' }, /didn't answer/], [503, { error: 'limit' }, /reached its limit/], [503, { error: 'off' }, /switched off/], [200, { kind: '<b>hi</b>', award_ids: ['made-up'] }, /found no match/]]) { broken = { status, body }; assert.match(await askQ(page, 'When is Udall due?'), want); }
  broken = null; await page.selectOption('#year', 'junior'); assert.match(await page.locator('#count-line').innerText(), /might fit you/); assert.deepEqual(page.problems, []);
});

test('a busy reply from Amazon is tried again instead of shown as an error', async () => {
  const page = await open(); broken = { status: 429, body: {} }; setTimeout(() => { broken = null; }, 1200);
  await page.clock.resume(); assert.equal(await askQ(page, 'When is Udall due?'), ''); assert.deepEqual(await names(page), ['Udall Scholarship']); assert.ok(page.posts.length >= 2);
});

for (const viewport of [{ width: 1200, height: 900 }, { width: 320, height: 640 }]) test(`no accessibility problems found in the ask bar at ${viewport.width}px`, async () => {
  const page = await open(viewport); await askQ(page, 'When is Udall due and what are the requirements?');
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze(); assert.deepEqual(violations.map(v => `${v.id} ${v.nodes[0].html.slice(0, 140)}`), []); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
