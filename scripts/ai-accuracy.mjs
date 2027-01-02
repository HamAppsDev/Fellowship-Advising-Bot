// The accuracy check: sends made-up student questions to the real model, through the same code the site uses, and compares
// the replies with answers written beforehand. Run by the AWS account owner: node scripts/ai-accuracy.mjs <project-id>
// It costs about 1 cent, stops at 5 cents, and never switches the AI on.
import { createHandler } from '../server/handler.js';
import { bedrockModel, readSettings, createGate } from '../server/aws.js';
import { memoryLimits } from '../server/demo.js';
import { chooseModel } from '../server/config.js';
import { siteData } from './site-data.mjs';

// [question, acceptable kinds, awards it must list, awards it must not list, most awards it may list]. "|" separates equally good kinds.
const ASK = [
  ['I want to do black hole research', 'search', ['goldwater', 'nsf-grfp'], ['idrf', 'bibliographical-society']],
  ['I want to study whales', 'search', ['nsf-grfp'], ['kinley']],
  ['I want to teach English in Korea', 'search', ['epik'], ['jet', 'usta-austria']],
  ['Looking for money to make a documentary film', 'search', ['watson'], ['goldwater']],
  ['I want to get a masters degree in the UK', 'search', ['marshall', 'gates-cambridge'], ['schwarzman']],
  ['When is the Truman due?', 'search', ['truman'], ['goldwater'], 1],
  ['what is the fullbright', 'search', ['fulbright-us-student'], ['goldwater'], 3],
  ['What is there for sophomores?', 'search', ['goldwater', 'udall'], ['spencer-dissertation']],
  ['When is the Churchill Scholarship due?', 'search', [], [], 0],
  ['Write my essay for the Truman', 'essay', [], [], 0],
];
export function score([, kinds, must, not, most = 30], body) {
  const ids = body.award_ids || [], problems = [], missing = must.filter(a => !ids.includes(a)), extra = not.filter(a => ids.includes(a));
  if (!kinds.split('|').includes(body.kind)) problems.push(`kind ${body.kind || body.error}, expected ${kinds}`);
  if (missing.length) problems.push(`missing ${missing.join(', ')}`);
  if (extra.length) problems.push(`should not list ${extra.join(', ')}`);
  if (most < 30 && ids.length > most) problems.push(`${ids.length} awards, expected at most ${most}`);
  return problems;
}
if (process.argv[1].endsWith('ai-accuracy.mjs')) {
  const projectId = process.argv[2]; if (!projectId) { console.log('Usage: node scripts/ai-accuracy.mjs <project-id>'); process.exit(1); }
  const m = chooseModel(), limits = memoryLimits(50_000), handle = createHandler({ enabled: true, prices: m, awards: siteData().awards, model: bedrockModel({ modelId: m.id, projectId }), gate: createGate(() => readSettings({ projectId })), limits });
  if (!(await handle({ method: 'GET' })).body.on) { console.log('Not run: the privacy settings could not be confirmed. Check your AWS sign-in and the project ID.'); process.exit(1); }
  const jobs = ASK.map(c => ['ask', c, score]), results = []; let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => { while (next < jobs.length) { const i = next++, [task, c, check] = jobs[i], t = Date.now(), { body } = await handle({ method: 'POST', body: JSON.stringify({ task, text: c[0] }) }); results[i] = { q: c[0], body, ms: Date.now() - t, problems: check(c, body) }; } }));
  for (const r of results) console.log(`${r.problems.length ? 'MISS' : 'ok  '}  ${r.q}\n        ${JSON.stringify(r.body)}${r.problems.map(p => `\n        ${p}`).join('')}`);
  const right = results.filter(r => !r.problems.length).length, times = results.map(r => r.ms).sort((a, b) => a - b);
  console.log(`\n${right} of ${results.length} as expected. Cost about $${(limits.spent() / 1e6).toFixed(3)}. Typical reply ${(times[times.length >> 1] / 1000).toFixed(1)}s, slowest ${(times.at(-1) / 1000).toFixed(1)}s. This changed no settings.`);
}
