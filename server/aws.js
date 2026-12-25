// Everything that talks to AWS: the model, the retention check and the spending limit.
import { BedrockClient, GetProjectCommand, GetModelInvocationLoggingConfigurationCommand } from '@aws-sdk/client-bedrock';
import { BedrockRuntimeClient, ConverseCommand } from '@aws-sdk/client-bedrock-runtime';
import { CloudWatchClient, GetMetricDataCommand } from '@aws-sdk/client-cloudwatch';
import { REGION, MAX_OUTPUT_TOKENS, cost } from './config.js';

// The model interface: ({ system, user, tool }) -> { form, inputTokens, outputTokens }. Any other model can replace this.
export function bedrockModel({ modelId, projectId, client = new BedrockRuntimeClient({ region: REGION, maxAttempts: 1 }) }) {
  if (!/^proj_[A-Za-z0-9]+$/.test(projectId || '')) throw new Error('A Bedrock project is required');
  return async ({ system, user, tool }) => {
    const r = await client.send(new ConverseCommand({
      modelId,
      projectIdentifier: projectId, // must be here: this API ignores a project sent as a header and would use the account's default
      system: [{ text: system }], messages: [{ role: 'user', content: [{ text: user }] }],
      inferenceConfig: { maxTokens: MAX_OUTPUT_TOKENS, temperature: 0 },
      toolConfig: { tools: [{ toolSpec: { name: tool.name, description: tool.description, inputSchema: { json: tool.schema } } }], toolChoice: { tool: { name: tool.name } } },
    }), { abortSignal: AbortSignal.timeout(15000) });
    const use = (r.output?.message?.content || []).find(c => c.toolUse?.name === tool.name);
    return { form: use?.toolUse.input ?? null, inputTokens: r.usage?.inputTokens, outputTokens: r.usage?.outputTokens };
  };
}

// Reads the live settings. "inherit" is not "none", so it fails.
export async function readSettings({ projectId, client = new BedrockClient({ region: REGION }) }) {
  const [project, logging] = await Promise.all([client.send(new GetProjectCommand({ projectIdentifier: projectId })), client.send(new GetModelInvocationLoggingConfigurationCommand({}))]);
  return { status: project.status, retention: project.dataRetention?.mode, loggingOff: !logging.loggingConfig };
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
  const names = { input: 'InputTokenCount', output: 'OutputTokenCount', requests: 'Invocations' }, total = { input: 0, output: 0, requests: 0 };
  let NextToken;
  do {
    const r = await client.send(new GetMetricDataCommand({
      StartTime: monthStart(now), EndTime: new Date(+now + 300_000), NextToken,
      MetricDataQueries: Object.entries(names).map(([Id, MetricName]) => ({ Id, MetricStat: { Metric: { Namespace: 'AWS/Bedrock', MetricName, Dimensions: [{ Name: 'ModelId', Value: model.id }] }, Period: 3600, Stat: 'Sum' } })),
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
