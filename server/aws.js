// Everything that talks to AWS: the model, the retention check and the spending limit.
import { createHash, createHmac } from 'node:crypto';
import { SignatureV4 } from '@smithy/signature-v4';
import { defaultProvider } from '@aws-sdk/credential-provider-node';
import { BedrockClient, GetModelInvocationLoggingConfigurationCommand } from '@aws-sdk/client-bedrock';
import { CloudWatchClient, GetMetricDataCommand } from '@aws-sdk/client-cloudwatch';
import { REGION, MAX_OUTPUT_TOKENS, cost } from './config.js';

// Bedrock's newer endpoint, "bedrock-mantle". It has its own projects and settings, separate from the older
// "bedrock-runtime" one. The address names one Region, so requests are not passed to others.
const HOST = `bedrock-mantle.${REGION}.api.aws`;
class Sha256 { constructor(key) { this.hash = key ? createHmac('sha256', key) : createHash('sha256'); } update(data) { this.hash.update(data); } async digest() { return new Uint8Array(this.hash.digest()); } }
export function mantle({ credentials = defaultProvider(), send = fetch } = {}) {
  const signer = new SignatureV4({ service: 'bedrock-mantle', region: REGION, credentials, sha256: Sha256 });
  return async (method, path, { projectId, body } = {}) => {
    // A search can take two requests, and the function has 20 seconds for both.
    const signed = await signer.sign({ method, protocol: 'https:', hostname: HOST, path, headers: { host: HOST, 'content-type': 'application/json', ...(projectId ? { 'openai-project': projectId } : {}) }, body: body && JSON.stringify(body) });
    const r = await send(`https://${HOST}${path}`, { method, headers: signed.headers, body: signed.body, redirect: 'error', signal: AbortSignal.timeout(9000) });
    // The reply's own error text could repeat what was typed, so only the status is kept.
    if (!r.ok) throw Object.assign(new Error('Bedrock refused the request'), { name: `Http${r.status}` });
    return r.json();
  };
}
const needProject = id => { if (!/^proj_[A-Za-z0-9]+$/.test(id || '')) throw new Error('A Bedrock project is required'); };

// The model interface: ({ system, user, tool }) -> { form, inputTokens, outputTokens }. Any other model can replace this.
export function bedrockModel({ modelId, projectId, call = mantle() }) {
  needProject(projectId); // without one, AWS would use the account's default project, which may keep data
  return async ({ system, user, tool }) => {
    const r = await call('POST', '/v1/chat/completions', { projectId, body: {
      model: modelId, store: false, temperature: 0, reasoning_effort: 'low', max_completion_tokens: MAX_OUTPUT_TOKENS,
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      tools: [{ type: 'function', function: { name: tool.name, description: tool.description, parameters: tool.schema } }], tool_choice: { type: 'function', function: { name: tool.name } },
    } });
    // The model sometimes writes the filled-in form as its message instead of using the tool. Either way, handler.js checks every value.
    const message = r.choices?.[0]?.message, use = message?.tool_calls?.find(c => c.function?.name === tool.name);
    let form = null; try { form = JSON.parse(use ? use.function.arguments : message.content); } catch { /* no usable form */ }
    return { form, inputTokens: r.usage?.prompt_tokens, outputTokens: r.usage?.completion_tokens };
  };
}

// Reads the live settings. "inherit" is not "none", so it fails.
export async function readSettings({ projectId, call = mantle(), client = new BedrockClient({ region: REGION }) }) {
  needProject(projectId);
  const [project, logging] = await Promise.all([call('GET', `/v1/organization/projects/${projectId}`), client.send(new GetModelInvocationLoggingConfigurationCommand({}))]);
  return { status: project.status, retention: project.data_retention?.mode, loggingOff: !logging.loggingConfig };
}
export const settingsAreSafe = s => s.status === 'active' && s.retention === 'none' && s.loggingOff === true;

// True only if retention is "none" and invocation logging is off. Rechecked every minute. Any error counts as unsafe.
export function createGate(read, { ttl = 60_000, now = Date.now } = {}) {
  let until = 0, safe = false;
  return async () => {
    if (now() >= until) { try { safe = settingsAreSafe(await read()); } catch { safe = false; } until = now() + ttl; }
    return safe;
  };
}

// Spending and request limits, with nothing stored by us. Amazon already counts requests and tokens per model;
// those counts hold no text and nothing about visitors. They cover every use of this model in the account and Region,
// so other projects using it can only make the AI stop sooner. Days and months are UTC, like AWS billing.
const dayStart = d => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
const monthStart = d => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
export async function readUsage({ model, now = new Date(), client = new CloudWatchClient({ region: REGION }) }) {
  const names = { input: 'TotalInputTokens', output: 'TotalOutputTokens', requests: 'Inferences' }, total = { input: 0, output: 0, requests: 0 };
  let NextToken;
  do {
    const r = await client.send(new GetMetricDataCommand({
      StartTime: monthStart(now), EndTime: new Date(+now + 300_000), NextToken,
      MetricDataQueries: Object.entries(names).map(([Id, MetricName]) => ({ Id, MetricStat: { Metric: { Namespace: 'AWS/BedrockMantle', MetricName, Dimensions: [{ Name: 'Model', Value: model.id }] }, Period: 3600, Stat: 'Sum' } })),
    }));
    for (const m of r.MetricDataResults) m.Values.forEach((v, i) => { if (m.Id !== 'requests' || m.Timestamps[i] >= dayStart(now)) total[m.Id] += v; });
    NextToken = r.NextToken;
  } while (NextToken);
  return { micros: cost(model, total.input, total.output), requestsToday: total.requests };
}
// Amazon's counts lag a little, so this also remembers its own last 15 minutes, in memory only. Counting some requests
// twice is fine: it errs toward stopping early. If the counts cannot be read, the AI stays off.
export function usageLimits({ read, monthlyMicros, dailyRequests, ttl = 60_000, now = () => new Date() }) {
  const KEEP = 15 * 60_000;
  let counted = null, readAt = 0, recent = [];
  const used = async () => {
    const t = now();
    if (!counted || t - readAt >= ttl || monthStart(t) > readAt || dayStart(t) > readAt) { counted = null; counted = await read(t); readAt = +t; }
    recent = recent.filter(r => t - r.at < KEEP);
    const since = start => recent.filter(r => r.at >= +start);
    return { micros: counted.micros + since(monthStart(t)).reduce((n, r) => n + r.micros, 0), requests: counted.requestsToday + since(dayStart(t)).reduce((n, r) => n + r.requests, 0) };
  };
  return {
    open: async () => { try { const u = await used(); return u.micros < monthlyMicros && u.requests < dailyRequests; } catch { return false; } },
    reserve: async micros => {
      try { const u = await used(); if (u.requests >= dailyRequests || u.micros + micros > monthlyMicros) return false; } catch { return false; }
      recent.push({ at: +now(), micros, requests: 1 }); return true;
    },
    settle: async micros => { recent.push({ at: +now(), micros, requests: 0 }); },
  };
}
