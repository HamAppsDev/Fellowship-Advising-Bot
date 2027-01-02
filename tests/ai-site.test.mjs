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

test('the AI search filter is always there, keeps the last prompt, and overlaps with the others', async () => {
  const page = await open(), ai = page.locator('#ai-filter'), toggle = page.getByRole('switch', { name: 'AI Search' }), text = () => page.locator('#ai-text').innerText(), on = () => toggle.getAttribute('aria-checked'), all = async () => (await names(page)).sort(), Q = 'What is there for sophomores?';
  assert.equal(await ai.isVisible(), true); assert.equal(await toggle.isDisabled(), true); await page.selectOption('#goal', 'public-service'); const filtered = await all();
  await askQ(page, Q); const both = await all(); assert.equal(await on(), 'true'); assert.equal(await text(), Q); assert.equal(await page.locator('#ask').inputValue(), Q); assert.equal(await page.locator('#goal').inputValue(), 'public-service'); assert.deepEqual(page.posts.map(r => r.postDataJSON()), [{ task: 'ask', text: Q }]);
  await page.selectOption('#goal', ''); const searched = await all(); assert.deepEqual(both, filtered.filter(n => searched.includes(n)), 'only awards that pass both'); assert.ok(both.length > 0 && both.length < filtered.length);
  for (let i = 0; i < 2; i++) { await toggle.click(); assert.equal(await on(), 'false'); assert.equal(await text(), Q, 'the prompt stays'); assert.equal((await all()).length, 78); await toggle.click(); assert.equal(await on(), 'true'); assert.deepEqual(await all(), searched); }
  await page.fill('#ask', ''); assert.deepEqual(await all(), searched, 'emptying the box changes nothing'); await page.fill('#ask', 'udall'); await page.keyboard.press('Enter'); assert.deepEqual(await all(), ['Udall Scholarship']); assert.equal(await on(), 'false'); assert.equal(await text(), Q, 'a name search keeps the prompt');
  await toggle.click(); assert.deepEqual(await all(), searched); assert.equal(await page.locator('#ask').inputValue(), Q); assert.equal(await page.locator('#named .chip').count(), 0); await tap(page, 'Clear filters'); assert.equal((await all()).length, 78); assert.equal(await text(), Q); await toggle.click(); assert.deepEqual(await all(), searched);
  assert.match(await askQ(page, 'List all the awards'), /covers every award/); assert.equal(await text(), Q); assert.equal(await on(), 'false'); assert.equal(page.posts.length, 2, 'the switch never asks the AI again');
  await askQ(page, 'I want to do research'); assert.equal(await text(), 'I want to do research', 'a new AI search replaces it'); await noAxe(page); await toggle.click(); await noAxe(page); await page.reload(); await page.waitForSelector('.row'); assert.equal(await toggle.isDisabled(), true); assert.deepEqual(page.problems, []);
});

const SCIENCE = { status: 200, body: { kind: 'goal', award_ids: ['goldwater', 'isrf', 'nsf-grfp'], topics: [] } };
const noAxe = async page => { const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa', 'best-practice']).analyze(); assert.deepEqual(violations.map(v => `${v.id} ${v.nodes[0].html.slice(0, 140)}`), []); };
test('a goal brings its results into view on a phone, and no filter is ever sent', async () => {
  const page = await open({ width: 390, height: 800 }); broken = SCIENCE; await page.selectOption('#year', 'junior'); await page.selectOption('#goal', 'undergraduate-support'); await tap(page, 'I want to do black hole research'); await page.waitForSelector('#ai-filter.on'); assert.ok((await page.locator('#ai-filter').boundingBox()).y < 200); assert.match(await page.locator('.nofit').innerText(), /Goldwater/); await noAxe(page);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await tap(page, 'Clear filters'); assert.equal((await names(page)).length, 78);
  broken = null; assert.deepEqual(page.posts.map(r => r.postDataJSON()), [{ task: 'ask', text: 'I want to do black hole research' }]); assert.deepEqual(page.problems, []);
});

test('names are suggested while typing, and a name never uses the AI', async () => {
  const page = await open(), box = page.locator('#ask'), options = page.locator('#names li'); await box.pressSequentially('rho'); assert.deepEqual(await options.allInnerTexts(), ['Rhodes Scholarship', 'Rhodes Scholarships for Non-U.S. Citizens', 'Mandela Rhodes Scholarships']); assert.equal((await names(page)).length, 78, 'the list waits'); await noAxe(page);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); assert.equal(await box.getAttribute('aria-activedescendant'), 'name-1'); await page.keyboard.press('Enter'); assert.deepEqual(await names(page), ['Rhodes Scholarships for Non-U.S. Citizens']); assert.equal(await box.inputValue(), 'Rhodes Scholarships for Non-U.S. Citizens'); assert.equal(await options.count(), 0);
  await box.fill('gold'); await options.first().click(); assert.deepEqual(await names(page), ['Goldwater Scholarship']); assert.equal(await page.locator('#named .chip').innerText().then(t => /^Goldwater Scholarship/.test(t)), true);
  await box.fill('truman scholarship'); await page.keyboard.press('Enter'); assert.deepEqual(await names(page), ['Truman Scholarship']); await box.fill('wat'); await page.keyboard.press('Escape'); assert.equal(await options.count(), 0); await box.fill('wat'); await page.locator('#year').focus(); assert.equal(await options.count(), 0);
  assert.equal(page.posts.length, 0); await askQ(page, 'something similar to goldwater'); assert.equal(page.posts.length, 1); assert.deepEqual(page.problems, []);
});

test('the Privacy page explains the AI when it is on', async () => {
  const page = await open(); await page.locator('footer').getByRole('link', { name: 'Privacy' }).click(); await page.waitForSelector('#page:not([hidden])'); const text = await page.locator('#page').innerText(); assert.match(text, /AI help is on/); assert.match(text, /never sent/); assert.doesNotMatch(text, /AI help is off/);
});

test('if the AI fails, says off, or returns junk, the rest of the site still works', async () => {
  const page = await open();
  for (const [status, body, want] of [[502, { error: 'failed' }, /didn't answer/], [503, { error: 'limit' }, /reached its limit/], [503, { error: 'off' }, /switched off/], [200, { kind: '<b>hi</b>', award_ids: ['made-up'], topics: ['odds'] }, /found no match/]]) { broken = { status, body }; assert.match(await askQ(page, 'When is Udall due?'), want); }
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
