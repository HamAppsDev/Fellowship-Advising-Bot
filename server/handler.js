// Decides what happens to each request. Has no AWS code, so all of it can be tested.
// Nothing here logs. Errors sent back are fixed words and never include what was typed.
import { MAX_TEXT, KINDS, knownOnly } from '../site/ai.js';
import { redact } from '../site/redact.js';
import { filterPrompt, pickPrompt } from './prompts.js';
import { readPicks, anyPicked, narrow, named } from './narrow.js';
import { MAX_AWARDS, MAX_BODY, MAX_OUTPUT_TOKENS, cost } from './config.js';

const reply = (status, body) => ({ status, body });
const stop = (status, error) => Object.assign(new Error(error), { reply: reply(status, { error }) });

export function createHandler({ enabled, demo = false, model, prices, gate, limits, awards }) {
  const ready = async () => enabled === true && await gate() === true;
  // One request to the model. Each one is checked against the spending limit first.
  async function run(prompt) {
    // Set aside more than the call can cost (about two characters per token), then correct it afterwards.
    const reserved = cost(prices, Math.ceil((prompt.system.length + prompt.user.length + JSON.stringify(prompt.tool).length) / 2), MAX_OUTPUT_TOKENS);
    if (!await limits.reserve(reserved)) throw stop(503, 'limit');
    const out = await model(prompt);
    if (Number.isFinite(out.inputTokens) && Number.isFinite(out.outputTokens)) await limits.settle(cost(prices, out.inputTokens, out.outputTokens) - reserved);
    if (!out.form || typeof out.form !== 'object') throw stop(502, 'failed');
    return out.form;
  }
  async function search(text) {
    const form = await run(filterPrompt(text)), found = (kind, list) => ({ kind, award_ids: list.map(a => a.id) });
    if (!KINDS.includes(form.kind)) throw stop(502, 'failed');
    if (!['search', 'eligibility'].includes(form.kind)) return found(form.kind, []);
    // A named award needs no second step. A name we don't have finds nothing, rather than something similar.
    if (Array.isArray(form.award_names) && form.award_names.some(n => typeof n === 'string' && n.trim())) return found(form.kind, named(awards, form.award_names));
    const picks = readPicks(form), left = narrow(awards, picks);
    // If the filters say it all, as in "awards for sophomores", every award they leave is shown.
    if (form.more === false) return anyPicked(picks) ? found(form.kind, left) : found(form.kind === 'search' ? 'all' : form.kind, []);
    if (!left.length) return found(form.kind, []);
    const ids = knownOnly((await run(pickPrompt(text, left))).award_ids, left.map(a => a.id)).slice(0, MAX_AWARDS);
    return { kind: form.kind, award_ids: ids };
  }
  return async function handle({ method, body }) {
    try {
      if (method === 'GET') return reply(200, { on: await ready() && await limits.open(), ...(demo ? { demo: true } : {}) });
      if (method !== 'POST') return reply(405, { error: 'method' });
      if (typeof body !== 'string' || body.length > MAX_BODY) return reply(400, { error: 'request' });
      let input; try { input = JSON.parse(body); } catch { return reply(400, { error: 'request' }); }
      // Only these two fields are accepted, so the filters a student picks cannot be passed along by mistake.
      if (!input || Array.isArray(input) || Object.keys(input).sort().join() !== 'task,text' || input.task !== 'ask' || typeof input.text !== 'string') return reply(400, { error: 'request' });
      const typed = input.text.trim();
      if (typed.length < 3 || typed.length > MAX_TEXT + 200) return reply(400, { error: 'length' }); // removal notes can lengthen the text a little
      if (!await ready()) return reply(503, { error: 'off' });
      return reply(200, await search(redact(typed).text));
    } catch (e) { return e?.reply || reply(502, { error: 'failed' }); }
  };
}
