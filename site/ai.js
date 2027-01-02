// The only code that talks to the AI function. It can send two things: which box was used, and the typed text.
// It has no access to the questionnaire answers.
import { AI_ENDPOINT } from './config.js';
import { redact } from './redact.js';
export const HAS_AI = Boolean(AI_ENDPOINT);
export const MAX_TEXT = 500;
export const TOPICS = ['description', 'deadline', 'nomination', 'class_year', 'citizenship', 'gpa', 'field', 'requirements'];
export const KINDS = ['answer', 'not_in_data', 'no_such_award', 'eligibility', 'chances', 'essay', 'browse', 'goal', 'off_topic'];

const options = { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' };
export async function aiStatus() {
  if (!AI_ENDPOINT) return { on: false };
  try {
    const r = await fetch(AI_ENDPOINT, { ...options, signal: AbortSignal.timeout(6000) });
    if (r.status === 429) return { on: true }; // busy, not off
    const s = r.ok ? await r.json() : {};
    return { on: s.on === true, demo: s.demo === true };
  } catch { return { on: false }; }
}
// Only a few requests run at once. When it is busy, or still waking up, AWS answers 429 straight away, so wait and try again.
async function post(body) {
  for (const wait of [700, 1500, 2500, 4000, 0]) {
    const r = await fetch(AI_ENDPOINT, { ...options, method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(20000) });
    if (r.status !== 429 || !wait) return r;
    await new Promise(done => setTimeout(done, wait + Math.random() * 500));
  }
}
export async function askAi(task, typed) {
  const { text, removed } = redact(String(typed).trim().slice(0, MAX_TEXT));
  try {
    const r = await post(JSON.stringify({ task, text }));
    const reply = await r.json();
    return r.ok ? { ...reply, removed } : { error: reply.error === 'limit' || reply.error === 'off' ? reply.error : 'failed', removed };
  } catch { return { error: 'failed', removed }; }
}
// Checked here as well as on the server: anything we don't recognize is dropped.
export const knownOnly = (list, allowed) => [...new Set(Array.isArray(list) ? list : [])].filter(x => allowed.includes(x));
