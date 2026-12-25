// Entry point for AWS Lambda behind a function URL. The event contains the visitor's IP address:
// only the method and body are read from it, and nothing is logged.
import { createHandler } from './handler.js';
import { bedrockModel, readSettings, createGate, readUsage, usageLimits } from './aws.js';
import { chooseModel } from './config.js';
import site from '../build/server-data.json' with { type: 'json' };

export function start(env, make = { bedrockModel, readSettings, createGate, readUsage, usageLimits }) {
  const off = createHandler({ enabled: false, awards: site.awards });
  try {
    const dollars = Number(env.MONTHLY_LIMIT_USD), daily = Number(env.DAILY_REQUEST_LIMIT);
    // Off unless it is switched on AND has a project, a spending limit and a request limit.
    if (env.AI_ENABLED !== 'true' || !env.BEDROCK_PROJECT_ID || !(dollars > 0) || !(daily > 0)) return off;
    const m = chooseModel(env.MODEL || undefined), projectId = env.BEDROCK_PROJECT_ID;
    return createHandler({
      enabled: true, prices: m, awards: site.awards, model: make.bedrockModel({ modelId: m.id, projectId }),
      gate: make.createGate(() => make.readSettings({ projectId })), limits: make.usageLimits({ read: now => make.readUsage({ model: m, now }), monthlyMicros: Math.floor(dollars * 1e6), dailyRequests: daily }),
    });
  } catch { return off; }
}
const handle = start(process.env);
export async function handler(event) {
  const body = event.isBase64Encoded && event.body ? Buffer.from(event.body, 'base64').toString('utf8') : event.body;
  const r = await handle({ method: event.requestContext?.http?.method, body });
  return { statusCode: r.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(r.body) };
}
