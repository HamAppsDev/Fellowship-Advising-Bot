// A stand-in for the real AI, for local previews and tests. It matches keywords and costs nothing.
import { createHandler } from './handler.js';
import { MODELS } from './config.js';
const TAG_WORDS = { 'graduate-study': /grad(uate)? school|master|ph\.?d|doctora/i, research: /research|lab\b|fieldwork/i, 'public-service': /service|policy|peace|community|nonprofit|climate/i, 'language-study': /language|arabic|chinese|japanese|korean|russian/i, 'study-abroad': /study abroad|semester abroad|overseas/i, 'teaching-abroad': /teach/i, 'independent-project': /my own project|independent|design/i, 'work-experience': /intern|job|work experience/i, 'undergraduate-support': /tuition|pay for college|college costs/i, 'arts-and-writing': /\bart|music|film|writ(e|ing)|journalis/i };
const TOPIC_WORDS = { deadline: /when|deadline|due|date/i, nomination: /nominat/i, class_year: /year|senior|junior|sophomore|graduat/i, citizenship: /citizen|international|visa|resident/i, gpa: /gpa|grades/i, field: /major|concentrat|field|subject/i, requirements: /require|need|must/i, description: /what is|how much|pay|money|cover|long/i };
const GENERIC = new Set(['the', 'of', 'for', 'and', 'in', 'u.s.', 'award', 'awards', 'scholarship', 'scholarships', 'fellowship', 'fellowships', 'program', 'student', 'international', 'foundation', 'fund', 'graduate', 'research', 'national', 'american', 'summer', 'undergraduate', 'society', 'peace', 'public', 'service', 'study', 'science', 'education', 'prize', 'about']);
export const demoModel = awards => async ({ user, tool }) => {
  const text = user.replace(/<\/?student_text>/g, ''), hits = o => Object.keys(o).filter(k => o[k].test(text)), usage = { inputTokens: 100, outputTokens: 20 };
  if (tool.name === 'choose_tags') return { form: { tags: hits(TAG_WORDS).slice(0, 4) }, ...usage };
  const tags = hits(TAG_WORDS); if (/^i('m| am| want|'d)/i.test(text.trim()) && tags.length) return { form: { kind: 'goal', award_ids: awards.filter(a => tags.every(t => a.purpose_tags.includes(t))).map(a => a.id), topics: [] }, ...usage };
  const words = new Set(text.toLowerCase().match(/[a-z.]+/g)), award_ids = awards.filter(a => a.name.toLowerCase().split(/[^a-z.]+/).some(w => w.length > 2 && !GENERIC.has(w) && words.has(w))).map(a => a.id).slice(0, 3), topics = hits(TOPIC_WORDS);
  const year = ['sophomore', 'junior', 'senior'].find(y => text.toLowerCase().includes(y)); if (year && /what|which|list/i.test(text) && !award_ids.length) return { form: { kind: 'browse', award_ids: awards.filter(a => [].concat(a.class_years.value).some(v => v === year || v === 'any')).map(a => a.id), topics: [] }, ...usage };
  const kind = /essay|statement|write my/i.test(text) ? 'essay' : /chance|odds|likely to win|easiest/i.test(text) ? 'chances' : /can i apply|am i eligible|do i qualify/i.test(text) ? 'eligibility' : award_ids.length ? (topics.length ? 'answer' : 'not_in_data') : topics.includes('nomination') ? 'answer' : /which|list|all/i.test(text) ? 'browse' : 'no_such_award';
  return { form: { kind, award_ids, topics }, ...usage };
};
export function memoryLimits(max = 1e6, daily = 500) {
  let micros = 0, requests = 0;
  return { open: async () => micros < max && requests < daily, reserve: async m => { if (requests >= daily || micros + m > max) return false; requests++; micros += m; return true; }, settle: async m => { micros += m; }, spent: () => micros };
}
export const demoHandler = awards => createHandler({ enabled: true, demo: true, model: demoModel(awards), prices: MODELS['gpt-oss-120b'], gate: async () => true, limits: memoryLimits(), awards });
