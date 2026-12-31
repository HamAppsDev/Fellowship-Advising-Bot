// Decides what happens to each request. Has no AWS code, so all of it can be tested.
// Nothing here logs. Errors sent back are fixed words and never include what was typed.
import { TAG_LABEL } from '../site/match.js';
import { MAX_TEXT, TOPICS, KINDS, knownOnly } from '../site/ai.js';
import { redact } from '../site/redact.js';
import { goalsPrompt, askPrompt } from './prompts.js';
import { MAX_BODY, MAX_OUTPUT_TOKENS, cost } from './config.js';

const reply = (status, body) => ({ status, body });
const TAGS = Object.keys(TAG_LABEL);

export function createHandler({ enabled, demo = false, model, prices, gate, limits, awards }) {
  const ids = awards.map(a => a.id);
  const ready = async () => enabled === true && await gate() === true;
  return async function handle({ method, body }) {
    try {
      if (method === 'GET') return reply(200, { on: await ready() && await limits.open(), ...(demo ? { demo: true } : {}) });
      if (method !== 'POST') return reply(405, { error: 'method' });
      if (typeof body !== 'string' || body.length > MAX_BODY) return reply(400, { error: 'request' });
      let input; try { input = JSON.parse(body); } catch { return reply(400, { error: 'request' }); }
      // Only these two fields are accepted, so questionnaire answers cannot be passed along by mistake.
      if (!input || Array.isArray(input) || Object.keys(input).sort().join() !== 'task,text' || !['goals', 'ask'].includes(input.task) || typeof input.text !== 'string') return reply(400, { error: 'request' });
      const typed = input.text.trim();
      if (typed.length < 3 || typed.length > MAX_TEXT + 200) return reply(400, { error: 'length' }); // removal notes can lengthen the text a little
      if (!await ready()) return reply(503, { error: 'off' });

      const { text } = redact(typed), prompt = input.task === 'goals' ? goalsPrompt(text) : askPrompt(text, awards);
      // Set aside more than the call can cost (about two characters per token), then correct it afterwards.
      const reserved = cost(prices, Math.ceil((prompt.system.length + prompt.user.length + JSON.stringify(prompt.tool).length) / 2), MAX_OUTPUT_TOKENS);
      if (!await limits.reserve(reserved)) return reply(503, { error: 'limit' });
      const out = await model(prompt);
      if (Number.isFinite(out.inputTokens) && Number.isFinite(out.outputTokens)) await limits.settle(cost(prices, out.inputTokens, out.outputTokens) - reserved);

      const form = out.form && typeof out.form === 'object' ? out.form : null;
      if (!form) return reply(502, { error: 'failed' });
      if (input.task === 'goals') return reply(200, { tags: knownOnly(form.tags, TAGS).slice(0, 4) });
      // The model sometimes puts a topic, such as "deadline", where the kind goes. That means "answer with this topic".
      if (TOPICS.includes(form.kind)) { form.topics = [form.kind, ...(Array.isArray(form.topics) ? form.topics : [])]; form.kind = 'answer'; }
      if (!KINDS.includes(form.kind)) return reply(502, { error: 'failed' });
      const award_ids = knownOnly(form.award_ids, ids).slice(0, 5), topics = knownOnly(form.topics, TOPICS);
      let kind = form.kind;
      if (kind === 'answer' && !award_ids.length && !topics.includes('nomination')) kind = 'no_such_award';
      if (kind === 'answer' && !topics.length) kind = 'not_in_data';
      return reply(200, { kind, award_ids: ['answer', 'eligibility', 'not_in_data'].includes(kind) ? award_ids : [], topics: ['answer', 'eligibility'].includes(kind) ? topics : [] });
    } catch { return reply(502, { error: 'failed' }); }
  };
}
