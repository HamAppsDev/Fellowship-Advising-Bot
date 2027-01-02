// Run by the AWS account owner before switching the AI on: node scripts/ai-preflight.mjs <project-id>
// Reads settings and sends one harmless test question. It never changes a setting.
// About 10 minutes later, run it with --usage to confirm Amazon counted the question. The spending limit relies on that.
import { chooseModel, REGION, cost } from '../server/config.js';
import { bedrockModel, readSettings, readUsage } from '../server/aws.js';
import { filterPrompt } from '../server/prompts.js';
import { named } from '../server/narrow.js';
import { siteData } from './site-data.mjs';

export async function preflight({ read, model, awards, log = console.log }) {
  let ok = true;
  const check = (pass, text, fix) => { log(`${pass ? 'PASS' : 'FAIL'}  ${text}${pass ? '' : `\n      ${fix}`}`); ok &&= pass; };
  let s;
  try { s = await read(); } catch (e) { check(false, `Read the Bedrock settings (${e.name})`, 'Check your AWS sign-in, the project ID and the Region.'); return false; }
  check(s.status === 'active', `Project is active (it is "${s.status}")`, 'Use an active project.');
  check(s.retention === 'none', `Project data retention is "none" (it is "${s.retention}")`, 'See docs/ai-setup.md, step 2. "inherit" is not enough.');
  check(s.loggingOff, 'Model invocation logging is off in this Region', 'Logging would save student text. Do not switch the AI on. Ask who set this up before changing it.');
  if (!ok) { log('Stopped before contacting the model.'); return false; }
  try {
    const r = await model(filterPrompt('What is the Watson Fellowship?'));
    check(true, 'The model accepted a request under "none"'); check(named(awards, r.form?.award_names).some(a => a.id === 'watson'), 'The reply has the expected form and award', 'The model works, but its reply was wrong. Do not launch before the accuracy check.');
  } catch (e) { check(false, `The model accepted a request under "none" (${e.name})`, ['Http400', 'Http401', 'Http403'].includes(e.name) ? 'AWS refused it. The model may not work under "none", or may not be open to this account. Stop, and do not loosen the setting.' : 'Wait a minute and try again. If it keeps failing, check model access and permissions.'); }
  return ok;
}
export async function usageCheck({ read, log = console.log }) {
  let u; try { u = await read(); } catch (e) { log(`FAIL  Read Amazon's usage counts (${e.name})`); return false; }
  const ok = u.requestsToday > 0 && u.micros > 0;
  log(ok ? `PASS  Amazon counted ${u.requestsToday} request(s) today, about $${(u.micros / 1e6).toFixed(4)} this month` : 'FAIL  Amazon shows no usage yet. Wait and try again. Do not switch the AI on until this passes: the spending limit depends on it.');
  return ok;
}
if (process.argv[1].endsWith('ai-preflight.mjs')) {
  const usage = process.argv.includes('--usage'), [projectId, name] = process.argv.slice(2).filter(x => x !== '--usage');
  if (!projectId) { console.log('Usage: node scripts/ai-preflight.mjs <project-id> [--usage]'); process.exit(1); }
  const m = chooseModel(name);
  if (usage) process.exit(await usageCheck({ read: () => readUsage({ model: m }) }) ? 0 : 1);
  console.log(`Checking ${m.id} in ${REGION}. The test question costs less than $${(cost(m, 20000, 600) / 1e6).toFixed(4)}.\n`);
  const ok = await preflight({ read: () => readSettings({ projectId }), model: bedrockModel({ modelId: m.id, projectId }), awards: siteData().awards });
  console.log(ok ? '\nPassed. In about 10 minutes, run this again with --usage. The AI is still off.' : '\nNot ready. Keep the AI off.');
  process.exit(ok ? 0 : 1);
}
