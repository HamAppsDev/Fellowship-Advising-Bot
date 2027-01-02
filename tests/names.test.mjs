import test from 'node:test';
import assert from 'node:assert/strict';
import { siteData } from '../scripts/site-data.mjs';
import { suggest, named } from '../site/names.js';
const { awards } = siteData(), ids = list => list.map(a => a.id);

test('every full name finds exactly that award, and is suggested', () => {
  for (const a of awards) for (const t of [a.name, a.name.toLowerCase(), a.name.replace(/[’']/g, '')]) { assert.deepEqual(ids(named(awards, t)), [a.id], t); assert.ok(ids(suggest(awards, t)).includes(a.id), t); }
});
test('the short forms students use are names too', () => {
  for (const [t, id] of [['udall', 'udall'], ['Goldwater fellowship', 'goldwater'], ['the watson', 'watson'], ['CLS', 'critical-language-scholarship'], ['isrf', 'isrf'], ['NSF', 'nsf-grfp'], ['gates cambridge', 'gates-cambridge'], ['English Program in Korea', 'epik'], ['rotary peace', 'rotary-peace'], ['boren award', 'boren']]) assert.deepEqual(ids(named(awards, t)), [id], t);
  assert.equal(named(awards, 'fulbright').length, 3); assert.equal(named(awards, 'rhodes').length, 3);
});
test('topics, sentences and other words go to the AI', () => {
  for (const t of ['peace', 'japan', 'research', 'environmental research', 'study abroad', 'teaching english', 'women', 'science', 'human', 'neutrino physics', 'scholarship', 'summer research', 'tell me something similar to goldwater', 'When is the Truman due?', 'write my essay for truman', 'churchill scholarship', '', '?']) assert.deepEqual(ids(named(awards, t)), [], t);
});
test('suggestions start with the first letters of any word, best match first', () => {
  assert.equal(suggest(awards, 'g').length, 0); assert.equal(suggest(awards, 'gold')[0].id, 'goldwater'); assert.equal(suggest(awards, 'mars')[0].id, 'marshall'); assert.equal(suggest(awards, 'fulbright uk')[0].id, 'fulbright-uk-summer'); assert.deepEqual(suggest(awards, 'I want to do black hole research'), []);
});
