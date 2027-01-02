// Finds awards by name, in the browser, with no AI.
const clean = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’.]/g, '');
const words = s => clean(s).match(/[a-z0-9]+/g) || [], one = w => w.length > 3 ? w.replace(/s$/, '') : w;
const set = s => new Set(words(s).map(one));
const TYPES = set('a an the of for and in to at fellowship scholarship award grant program prize scholar fellow');
// Words found in names that are also topics or places. "Peace" or "Japan" alone is something to look for, not a name.
const TOPICS = set('abroad academic academy advanced america american annual artist asian assistantship association austria bank bridging canada cambridge citizen club college competition computational corps council critical cultural defense development dissertation education educational engineering engineer english environmental ethics eurasian exchange exploration explorer field foundation fund german global globalink government graduate green humane innovation institute international internship ireland japan joint junior king korea language magazine memorial national new non overseas pacific peace ph d policy press project public regular research s scandinavian scheme science service social society south st state student study summer swiss teach teaching technology ten thailand top trust u uk undergraduate united us women world york');
const inName = a => words(`${a.name} ${a.id}`);
const noTypes = list => { const rest = list.filter(w => !TYPES.has(one(w))); return rest.length ? rest : list; };

// Names that fit what has been typed so far, for the list under the search box.
export function suggest(awards, typed) {
  const all = words(typed); if (all.join('').length < 2) return [];
  const fits = list => awards.filter(a => { const has = inName(a); return list.every(w => has.some(x => x.startsWith(w))); });
  const found = fits(all), start = all.join(' '), first = a => words(a.name).join(' ').replace(/^the /, '').startsWith(start) ? 0 : 1;
  return (found.length ? found : fits(noTypes(all))).sort((a, b) => first(a) - first(b) || a.name.localeCompare(b.name));
}
// The awards meant when the whole text is a name: the full name, the first three words of one, or a word only names use, such as "Udall".
// Anything else gives an empty list, so it goes to the AI.
export function named(awards, typed) {
  const all = words(typed), text = all.join(' '); if (!all.length) return [];
  const short = a => words(a.name.replace(/\(.*?\)/g, '')).join(' '), bare = s => s.replace(/^the /, '');
  const exact = awards.filter(a => [words(a.name).join(' '), short(a)].some(n => bare(n) === bare(text))); if (exact.length) return exact;
  const start = all.length > 2 ? awards.filter(a => `${bare(words(a.name).join(' '))} `.startsWith(`${bare(text)} `)) : []; if (start.length) return start;
  const rest = noTypes(all).map(one); if (!rest.some(w => w.length > 2 && !TYPES.has(w) && !TOPICS.has(w))) return [];
  return awards.filter(a => { const has = new Set(inName(a).map(one)); return rest.every(w => has.has(w)); });
}
