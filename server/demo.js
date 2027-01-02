// A stand-in for the real AI, for local previews and tests. It matches keywords and costs nothing.
import { createHandler } from './handler.js';
import { MODELS } from './config.js';
const TAG_WORDS = { 'graduate-study': /grad(uate)? school|master|ph\.?d|doctora/i, research: /research|lab\b|fieldwork/i, 'public-service': /service|policy|peace|community|nonprofit|climate/i, 'language-study': /language|arabic|chinese|japanese|korean|russian/i, 'study-abroad': /study abroad|semester abroad|overseas/i, 'teaching-abroad': /teach/i, 'independent-project': /my own project|independent|design/i, 'work-experience': /intern|job|work experience/i, 'undergraduate-support': /tuition|pay for college|college costs/i, 'arts-and-writing': /\bart|music|film|writ(e|ing)|journalis/i };
const FIELD_WORDS = { 'natural-sciences': /black ?hole|physics|biolog|chemis|whale/i, arts: /\bart|music|film/i, journalism: /journalis/i };
const YEAR_WORDS = { 'first-year': /first[- ]year|freshm/i, sophomore: /sophomore/i, junior: /\bjuniors?\b/i, senior: /\bseniors?\b/i };
const GENERIC = new Set(['the', 'of', 'for', 'and', 'in', 'u.s.', 'award', 'awards', 'scholarship', 'scholarships', 'fellowship', 'fellowships', 'program', 'student', 'international', 'foundation', 'fund', 'graduate', 'research', 'national', 'american', 'summer', 'undergraduate', 'society', 'peace', 'public', 'service', 'study', 'science', 'education', 'prize', 'about', 'teaching', 'english', 'junior', 'art', 'arts']);
export const demoModel = awards => async ({ system, user, tool }) => {
  const text = user.replace(/<\/?student_text>/g, ''), hits = o => Object.keys(o).filter(k => o[k].test(text)), usage = { inputTokens: 100, outputTokens: 20 };
  // The second step keeps every award it is shown.
  if (tool.name === 'pick_awards') return { form: { award_ids: awards.filter(a => system.includes(`\n${a.id} | `)).map(a => a.id) }, ...usage };
  const typed = text.toLowerCase().match(/[a-z.]+/g) || [], names = new Set(awards.flatMap(a => a.name.toLowerCase().split(/[^a-z.]+/)).filter(w => w.length > 2 && !GENERIC.has(w)));
  const award_names = [...typed.filter(w => names.has(w)), ...(/zanzibar/i.test(text) ? ['Zanzibar Prize'] : [])], purposes = hits(TAG_WORDS), fields = hits(FIELD_WORDS);
  const kind = /essay|statement|write my/i.test(text) ? 'essay' : /chance|odds|likely to win|easiest/i.test(text) ? 'chances' : /can i apply|am i eligible|do i qualify/i.test(text) ? 'eligibility' : /what.*nomination mean/i.test(text) ? 'nomination' : 'search';
  return { form: { kind, award_names, purposes, fields, class_years: hits(YEAR_WORDS), citizenship: /international students?/i.test(text) ? ['other'] : [], months: [], nomination: [], more: fields.length > 0 }, ...usage };
};
export function memoryLimits(max = 1e6, daily = 500) {
  let micros = 0, requests = 0;
  return { open: async () => micros < max && requests < daily, reserve: async m => { if (requests >= daily || micros + m > max) return false; requests++; micros += m; return true; }, settle: async m => { micros += m; }, spent: () => micros };
}
export const demoHandler = awards => createHandler({ enabled: true, demo: true, model: demoModel(awards), prices: MODELS['gpt-oss-120b'], gate: async () => true, limits: memoryLimits(), awards });
