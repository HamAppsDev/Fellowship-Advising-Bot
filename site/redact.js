// Removes obvious personal details from typed text. Runs in the browser before sending and again on the server.
// A backstop only: it cannot catch names or everything else a person might type.
const RULES = [
  ['email', /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/gi],
  ['ID number', /\b\d{3}-\d{2}-\d{4}\b/g],
  ['phone number', /(?<![\d$,.])(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)\s?|\d{3}[\s.-])\d{3}[\s.-]?\d{4}(?!\d)/g],
  ['phone number', /\b(?:x|ext\.?|extension)\s?\d{3,5}\b/gi],
  ['GPA', /(?<!\d)[0-4](?:\.\d{1,3})?\s*(?:\/|out of)\s*4(?:\.0{1,2})?(?!\d)(?:\s*(?:cumulative |overall |major )?g\.?p\.?a\b\.?)?/gi],
  ['GPA', /\bg\.?p\.?a\b\.?(?:\s+(?:is|was|of|at|about|around|just|only|currently|a|an|above|below|over|under|near|average))*\s*[:=~-]?\s*[0-4]\.\d{1,3}\b/gi],
  ['GPA', /(?<![\d$.])[0-4]\.\d{1,3}\s*(?:cumulative |overall |major |unweighted )?g\.?p\.?a\b\.?/gi],
  ['ID number', /(?<![\d$,.])[a-z]{0,2}\d{6,}(?![\d,])/gi],
];
export function redact(text) {
  const removed = new Set();
  let out = String(text);
  for (const [label, re] of RULES) out = out.replace(re, () => { removed.add(label); return `[${label} removed]`; });
  return { text: out, removed: [...removed] };
}
