// One place to change the model, its price and the limits.
// Prices: AWS price list for us-east-2, published 2026-12-23, in millionths of a dollar per 1,000 tokens.
export const REGION = 'us-east-2'; // one Region only: no cross-Region routing
export const MODELS = {
  'nova-lite': { id: 'amazon.nova-lite-v1:0', input: 60, output: 240 },
  // Not usable in us-east-2: AWS only offers it there through cross-Region routing.
  'nova-micro': { id: 'amazon.nova-micro-v1:0', input: 35, output: 140 },
};
export const DEFAULT_MODEL = 'nova-lite';
export const MAX_OUTPUT_TOKENS = 300;
export const MAX_BODY = 4000;

export function chooseModel(name = DEFAULT_MODEL) {
  const m = MODELS[name];
  if (!m) throw new Error('Unknown model name');
  // IDs that start with "us." and similar are routed between Regions, which the retention setting here would not cover.
  if (!m.id.startsWith('amazon.')) throw new Error('Cross-Region model IDs are not allowed');
  return m;
}
export const cost = (m, inputTokens, outputTokens) => Math.ceil((inputTokens * m.input + outputTokens * m.output) / 1000);
