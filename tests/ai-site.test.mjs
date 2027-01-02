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
  await page.clock.setFixedTime(new Date('2026-12-25T17:00:00Z')); await page.goto(base); await page.waitForSelector('#demo:not([hidden])'); await page.waitForSelector('.tile'); return page;
}
const NOTICE = 'This text is sent to an AI service. Please leave out your name, GPA and other personal details.';
const tap = (page, name) => page.getByRole('button', { name, exact: true }).click();
const settled = async page => { await page.waitForFunction(() => { const t = document.querySelector('#answer-body').textContent; return t && !/Looking that up/.test(t); }); return page.locator('#answer-body').innerText(); };
const askQ = async (page, q) => { await page.fill('#ask', q); await page.keyboard.press('Enter'); await page.waitForFunction(() => document.querySelector('#answer-body').textContent); return settled(page); };

test('the choices a student makes are never in an AI request', async () => {
  const page = await open(); for (const n of ['Do research', 'Sophomore', 'No, I have a green card']) await tap(page, n); await page.locator('.extra summary').click(); await page.selectOption('#conc', 'Biology'); await page.selectOption('#gpa', 'low');
  assert.match(await askQ(page, 'When is Udall due? My GPA is 3.1, write to jo@hamilton.edu'), /we removed what looked like: (email and GPA|GPA and email)/);
  assert.deepEqual(page.posts.map(r => r.postDataJSON()), [{ task: 'ask', text: 'When is Udall due? My [GPA removed], write to [email removed]' }]);
  for (const r of page.posts) { const h = await r.allHeaders(); assert.equal(h.cookie, undefined); assert.equal(h.referer, undefined); assert.equal(new URL(r.url()).search, ''); }
  assert.deepEqual(page.problems, []);
});

test('the ask bar is ready on arrival, typed text can be read, and answers come from the award data', async () => {
  const page = await open(), box = await page.locator('#ask').boundingBox(); assert.ok(box.y < 650, 'on the first screen'); assert.equal(await page.locator('#ask-note').innerText(), NOTICE);
  const [ink, paper] = await page.locator('#ask').evaluate(e => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor]); assert.notEqual(ink, paper);
  const a = await askQ(page, 'When is Udall due?'); assert.match(a, /Wednesday, February 3, 2027 at noon Eastern/); assert.match(a, /not the final application deadline/); assert.match(a, /Source: “2\/3\/27 at noon”/);
  await page.locator('#answer .save').click(); assert.equal(await page.locator('#count').innerText(), '1'); await page.locator('#answer .unfold > summary').click(); assert.match(await page.locator('#answer .unfold').innerText(), /How to apply[\s\S]*Book a meeting/); assert.equal(await page.locator('#panel').isVisible(), false);
  assert.match(await askQ(page, 'What GPA does Schwarzman need?'), /Hamilton's page doesn't say/); assert.match(await askQ(page, 'What are my chances of winning Truman?'), /can't predict/); assert.match(await askQ(page, 'Write my essay for Truman'), /doesn't write or edit/);
  assert.match(await askQ(page, 'Am I eligible for Udall as a junior?'), /can't confirm that you're eligible/); assert.match(await askQ(page, 'Tell me about the Zanzibar Prize'), /couldn't match/);
  await tap(page, 'Close answer'); assert.equal(await page.locator('#answer').isVisible(), false); assert.deepEqual(page.problems, []);
});

test('a question about a class year shows the complete list for that year', async () => {
  const page = await open(); assert.match(await askQ(page, 'List the awards for sophomores'), /now shows awards that might fit sophomores/);
  assert.equal(await page.locator('#year').inputValue(), 'sophomore'); assert.match(await page.locator('#results-title').innerText(), /might fit you/);
  assert.match(await askQ(page, 'List all the awards'), /The list is below/); assert.deepEqual(page.problems, []);
});

const SCIENCE = { status: 200, body: { kind: 'goal', award_ids: ['goldwater', 'isrf', 'nsf-grfp'], topics: [] } };
const noAxe = async page => { const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa', 'best-practice']).analyze(); assert.deepEqual(violations.map(v => `${v.id} ${v.nodes[0].html.slice(0, 140)}`), []); };
test('a goal gets a recommendation: the best match and why, what to do later, and what is out of reach and why', async () => {
  const page = await open({ width: 390, height: 800 }); assert.equal(await page.locator('#ask-title').innerText(), 'Or ask AI'); assert.equal(await page.locator('#ask-label .spark').isVisible(), true);
  broken = SCIENCE; await tap(page, 'I want to do black hole research'); assert.match(await settled(page), /3 awards could suit that/); await noAxe(page);
  await tap(page, 'See which ones I can get'); assert.match(await page.locator('#stage').innerText(), /best match for “I want to do black hole research”/); await tap(page, 'Junior'); await tap(page, 'Yes');
  const text = await page.locator('#answer-body').innerText();
  assert.match(text, /Start here\s+Best match for you\s+International Summer Research[\s\S]*Open to sophomores and juniors\. You'll be a junior[\s\S]*Good for later\s+NSF Graduate[\s\S]*Closed for this cycle[\s\S]*next year, you'd be a senior then[\s\S]*Strong match, but you can't apply\s+Goldwater[\s\S]*you'd be a senior then/);
  await noAxe(page); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.selectOption('#citizen', 'other'); assert.match((await page.locator('#answer-body').innerText()).split("can't apply")[1], /NSF Graduate[\s\S]*Not open to/); // the recommendation follows the sentence
  broken = null; assert.deepEqual(page.posts.map(r => r.postDataJSON()), [{ task: 'ask', text: 'I want to do black hole research' }], 'one question, with no year or citizenship in it'); assert.deepEqual(page.problems, []);
  await tap(page, 'Start over'); assert.equal(await page.locator('#answer').isVisible(), false);
});

test('typing only an award name never uses the AI', async () => {
  const page = await open(); await page.fill('#ask', 'udall'); await page.keyboard.press('Enter'); await page.waitForSelector('#answer .card'); assert.equal(page.posts.length, 0); assert.deepEqual(page.problems, []);
});

test('the privacy panel explains the AI when it is on', async () => {
  const page = await open(); await page.locator('#open-privacy').click(); const text = await page.locator('#panel').innerText(); assert.match(text, /AI help is on/); assert.match(text, /never sent/); assert.doesNotMatch(text, /AI help is off/);
});

test('if the AI fails, says off, or returns junk, the rest of the site still works', async () => {
  const page = await open();
  for (const [status, body, want] of [[502, { error: 'failed' }, /didn't answer/], [503, { error: 'limit' }, /reached its limit/], [503, { error: 'off' }, /switched off/], [200, { kind: '<b>hi</b>', award_ids: ['made-up'], topics: ['odds'] }, /doesn't cover that/]]) { broken = { status, body }; assert.match(await askQ(page, 'When is Udall due?'), want); }
  broken = null; for (const n of ['Do research', 'Junior', 'Yes']) await tap(page, n); assert.match(await page.locator('#results-title').innerText(), /might fit you/); assert.deepEqual(page.problems, []);
});

test('a busy reply from Amazon is tried again instead of shown as an error', async () => {
  const page = await open(); broken = { status: 429, body: {} }; setTimeout(() => { broken = null; }, 1200);
  await page.clock.resume(); assert.match(await askQ(page, 'When is Udall due?'), /February 3, 2027/); assert.ok(page.posts.length >= 2);
});

for (const viewport of [{ width: 1200, height: 900 }, { width: 320, height: 640 }]) test(`no accessibility problems found in the ask bar at ${viewport.width}px`, async () => {
  const page = await open(viewport); await askQ(page, 'When is Udall due and what are the requirements?');
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze(); assert.deepEqual(violations.map(v => `${v.id} ${v.nodes[0].html.slice(0, 140)}`), []); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
