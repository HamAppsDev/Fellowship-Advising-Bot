// One place to change the model, its price and the limits.
// Prices: AWS price list for us-east-2, read 2026-12-31, in millionths of a dollar per 1,000 tokens.
export const REGION = 'us-east-2'; // one Region only: no cross-Region routing
export const MODELS = {
  'gpt-oss-120b': { id: 'openai.gpt-oss-120b', input: 150, output: 600 },
};
export const DEFAULT_MODEL = 'gpt-oss-120b';
export const MAX_AWARDS = 30; // the most awards one search can return
export const MAX_OUTPUT_TOKENS = 1200; // room for that many ids, plus the model's short private reasoning, which also counts
export const MAX_BODY = 4000;

export function chooseModel(name = DEFAULT_MODEL) {
  if (!Object.hasOwn(MODELS, name)) throw new Error('Unknown model name');
  return MODELS[name];
}
export const cost = (m, inputTokens, outputTokens) => Math.ceil((inputTokens * m.input + outputTokens * m.output) / 1000);
