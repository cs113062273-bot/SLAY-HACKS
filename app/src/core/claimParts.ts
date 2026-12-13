/**
 * Split a compound citing sentence into the separate assertions it makes, so that each can be checked on its own.
 * Conservative by design: a wrong split invents a claim the author never made, so every part must be a clause of
 * its own (a subject followed by a finite verb), or the sentence stays whole.
 *  1. clause boundaries: "…; …", "…, while/whereas/but …", "… and it/they/the …"
 *  2. shared-subject coordination with a known finding verb: "X reduces A and increases B" → "X reduces A." +
 *     "X increases B." (only verbs from a fixed list, so "X reduces headaches and seizures" stays whole)
 *  3. a part that opens with a pronoun ("it", "they") or with its verb ("…, but has affected …") takes the subject
 *     of the first part, when that subject is a plain noun phrase in front of its verb.
 */
const BOUNDARY = /;\s+|,\s+(?:while|whereas|but)\s+|,?\s+(?:and|but)\s+(?=(?:it|they|this|these|that|those|we|he|she|its|their|such|the|a|an)\s)/gi;

// verbs that state a finding; a listed form after "and" starts a new predicate
const STEMS = 'reduc|increas|decreas|improv|inhibit|induc|promot|caus|enhanc|suppress|activat|impair|predict|regulat|prevent|protect|lower|rais|elevat|attenuat|alleviat|exacerbat|worsen|block|stimulat|mediat|modulat|affect|alter|restor|accelerat|delay|limit|requir|trigger|correlat|associat|contribut|result|produc|outperform|exceed|achiev|demonstrat|reveal|indicat|suggest|confirm|repress|upregulat|downregulat|target|enabl|facilitat|abolish|abrogat|diminish|eliminat|boost|stabiliz|destabiliz|disrupt|deplet|exhibit|display|generat|yield|provid|captur|detect|estimat|observ|describ|propos|introduc|develop|outlin|infect|depend|document|report|mitigat|expand|occur|remain|appear|emerg|decline|rise|fall|vari|differ|persist|control';
const S_FORM = new RegExp(String.raw`^(?:(?:${STEMS})e?s|(?:identif|amplif|vari|appli)ies|shows|finds|leads|binds|rises|falls)$`, 'i');
const ED_FORM = new RegExp(String.raw`^(?:(?:${STEMS})e?d|(?:identif|amplif|vari|appli)ied|showed|shown|found|led|bound|rose|fell)$`, 'i');
const BASE = new RegExp(String.raw`^(?:(?:${STEMS})e?|show|find|lead|bind|identify|amplify|vary|apply|rise|fall)$`, 'i');
const AUX = /^(?:is|are|was|were|has|have|had|can|could|may|might|will|would|should|must|does|do|did)$/i;
const DET = /^(?:the|a|an|of|in|on|to|for|with|by|and|or|its|their|this|these|that|those|such|no|any|from|at|as|against|into|onto|upon|about|between|through|via|toward|towards|than|within|without)$/i;
// what may follow a past form used as a verb (as opposed to an adjective: "the lower associated costs")
const AFTER_ED = /^(?:that|to|by|with|in|on|from|for|as|at|the|a|an|its|their|this|these|no|significantly|significant|higher|lower|more|less|both|only|up|down|over|under)$/i;

const bare = (w = '') => w.replace(/[^\p{L}]/gu, '');
const isPredVerb = (w?: string) => S_FORM.test(bare(w)) || ED_FORM.test(bare(w));

/** is toks[i] a finite verb with something in front of it that can be its subject? */
function finiteAt(toks: string[], i: number): boolean {
  if (i < 1) return false;
  const w = bare(toks[i]);
  const prev = bare(toks[i - 1]);
  if (!prev || DET.test(prev) || /[,;:]$/.test(toks[i - 1])) return false;
  // a verb right after a connective has no subject of its own ("… but did not show", "Nevertheless contributed")
  if (/^(?:but|and|or|yet|nor|nevertheless|nonetheless)$/i.test(prev)) return false;
  if (i === 1 && /^(?:then|however|still|also|thus|hence|therefore)$/i.test(prev)) return false;
  if (AUX.test(w) || S_FORM.test(w)) return true;
  if (ED_FORM.test(w)) {
    if (i === toks.length - 1) return false;
    if (AFTER_ED.test(bare(toks[i + 1]))) return true;
    // an adjectival participle follows a determiner or a modifier ("the lower associated costs", "a widely used test")
    let k = i - 1;
    while (k > 0 && /ly$/i.test(bare(toks[k]))) k--;
    return !DET.test(bare(toks[k])) && !/^(?:lower|higher|greater|smaller|larger|overall|total|mean|more|less|most|least|other|several|many|newly|well|ill|so)$/i.test(bare(toks[k])) && !/(?:er|est)$/i.test(bare(toks[k]));
  }
  // a plural subject takes the base form: "Transformers outperform …", "the remaining 65% show …"
  return BASE.test(w) && /(?:s|%)$/i.test(toks[i - 1]) && bare(toks[i + 1]).toLowerCase() !== 'of';
}
const verbIndex = (toks: string[]) => toks.findIndex((_, i) => finiteAt(toks, i));
// words that open a subordinate or relative clause: a verb after one of them is not the part's main verb
const SUBORD = /^(?:which|that|who|whom|whose|where|when|while|whereas|although|because|since|if|unless|until|whether)$/i;
/** the part's main verb: the first finite verb, with a plain subject (no comma, no relative clause) in front of it */
function mainVerb(toks: string[]): number {
  const v = verbIndex(toks);
  if (v < 1 || v > 12) return -1;
  return toks.slice(0, v).some((t) => SUBORD.test(bare(t)) || /[,;:]$/.test(t)) ? -1 : v;
}
const opensWithVerb = (toks: string[]) => AUX.test(bare(toks[0])) || isPredVerb(toks[0]) || (toks.length > 1 && /^(?:also|then|further|only)$/i.test(bare(toks[0])) && (AUX.test(bare(toks[1])) || isPredVerb(toks[1])));

/** "Aspirin therapy reduces …" → "Aspirin therapy": the words in front of the first finite verb, if a plain noun phrase */
function subjectOf(clause: string): string | undefined {
  const toks = clause.split(/\s+/);
  const v = verbIndex(toks);
  if (v < 1 || v > 8) return undefined;
  const subj = toks.slice(0, v).join(' ');
  // a subordinate opening ("Although X …"), a reporting frame or a pronoun is not a reusable subject
  if (/[,;:()[\]<>]/.test(subj) || toks.slice(0, v).some((t) => SUBORD.test(bare(t))) || /^(?:although|while|whereas|because|since|if|when|that|in|on|at|for|after|before|during|by|with|unlike|as|it|they|this|these|we|he|she|there|here|our|one|some|several|many|previous|prior|recent)$/i.test(bare(toks[0]))) return undefined;
  return subj;
}

/** split "S V1 O1 and V2 O2" at the coordinated predicate; undefined when the clause is not of that form */
function splitPredicates(clause: string): string[] | undefined {
  const toks = clause.split(/\s+/);
  // "Smith showed that X skews A and results in B": the coordinated verbs belong to X, inside the that-clause
  const t = toks.findIndex((w, i) => i > 0 && /^that$/i.test(w) && finiteAt(toks, i - 1));
  const frame = t > 0 ? toks.slice(0, t + 1).join(' ') + ' ' : '';
  const inner = t > 0 ? toks.slice(t + 1).join(' ') : clause;
  const subj = subjectOf(inner.replace(/^(?:\p{Lu})/u, (c) => c));
  if (!subj) return undefined;
  const n = (frame ? t + 1 : 0) + subj.split(/\s+/).length;
  const plural = BASE.test(bare(toks[n])) && !isPredVerb(toks[n]);
  // a passive or auxiliary predicate ("is promoted and stabilized by") would lose its auxiliary in the second part
  const auxiliary = AUX.test(bare(toks[n]));
  for (let i = n + 2; i < toks.length - 2; i++) {
    // verbs coordinated inside a relative or subordinate clause ("…, which mediates A and promotes B") are not the subject's
    if (SUBORD.test(bare(toks[i])) || /^as$/i.test(bare(toks[i]))) return undefined;
    if (!/^and$/i.test(toks[i]) || DET.test(bare(toks[i - 1]))) continue;
    const next = bare(toks[i + 1]);
    if (!(plural ? BASE.test(next) && !isPredVerb(next) : S_FORM.test(next) || (!auxiliary && ED_FORM.test(next) && AFTER_ED.test(bare(toks[i + 2]))))) continue;
    return [toks.slice(0, i).join(' ').replace(/,$/, ''), `${frame}${subj} ${toks.slice(i + 1).join(' ')}`];
  }
  return undefined;
}

export function claimParts(claim: string): string[] {
  let text = claim.replace(/\s+/g, ' ').trim().replace(/[.!?]+$/, '');
  // a short scene-setting opening ("In mice, …", "Under hypoxia, …") applies to every part
  const scene = text.match(/^((?:in|among|under|during|after|for|across|at|with|without|over)\s+[^,;]{2,50}),\s+(?=\S)/i);
  if (scene) text = text.slice(scene[0].length);
  // one sentence only: a passage of several sentences is not one citing claim
  if (/[.!?]\s+[\p{Lu}(\[]/u.test(text)) return [];
  let pieces = text.split(BOUNDARY).map((p) => p.trim().replace(/^[,;:\s]+|[,;:\s]+$/g, '').replace(/^(?:and|but)\s+/i, '')).filter(Boolean);
  // a split inside parentheses or brackets ("(known as X; Y)") is not a clause boundary
  const balanced = (p: string) => (p.match(/[([]/g)?.length ?? 0) === (p.match(/[)\]]/g)?.length ?? 0);
  if (!pieces.every(balanced)) return [];
  pieces = pieces.flatMap((p) => splitPredicates(p) ?? [p]);
  if (pieces.length < 2 || pieces.length > 4) return [];
  const subj = subjectOf(pieces[0]);
  // parts whose pronoun subject was replaced: a pronoun is always followed by its verb, listed or not
  const resolved = new Set<number>();
  pieces = pieces.map((p, k) => {
    if (k === 0) return p;
    const toks = p.split(/\s+/);
    // "they …" / "it …" (and "this/these" used as a pronoun, i.e. right before the verb) refer to the first subject
    // "they …" refers to the first subject; "it" only before a finding verb ("it increases …", not the expletive
    // "it is expected that" or the cleft "it is this response that"); "this"/"these" usually refer to the finding
    const afterIt = bare(toks.slice(1).find((w) => !/ly$/i.test(bare(w))));
    if (subj && (/^they$/i.test(toks[0]) || (/^it$/i.test(toks[0]) && (isPredVerb(afterIt) || (/^\p{Ll}{3,}s$/u.test(afterIt) && !AUX.test(afterIt)))))) {
      resolved.add(k);
      return `${subj} ${toks.slice(1).join(' ')}`;
    }
    // "…, and its activity is amplified" → "TRIM5's activity is amplified" (a short name only)
    if (/^its$/i.test(toks[0]) && subj && subj.split(/\s+/).length <= 3 && !/^(?:the|a|an)$/i.test(subj.split(/\s+/)[0])) return `${subj}'s ${toks.slice(1).join(' ')}`;
    // "…demonstrated that X, and that Y": the second part keeps the reporting frame
    if (/^that$/i.test(toks[0])) {
      const first = pieces[0].split(/\s+/);
      const t = first.findIndex((w, i) => i > 0 && /^that$/i.test(w) && finiteAt(first, i - 1));
      return t > 0 ? `${first.slice(0, t + 1).join(' ')} ${toks.slice(1).join(' ')}` : p;
    }
    return opensWithVerb(toks) && subj ? `${subj} ${p}` : p;
  });
  // every part must be a clause: a subject, then a finite verb; and at least three words
  const words = (s: string) => s.split(/\s+/).filter((w) => /\p{L}{2,}/u.test(w)).length;
  // a part that only points back ("…will do so", "…reach the opposing conclusion") says nothing on its own
  if (pieces.some((p) => /\b(?:do|does|did|done) so\b|\bthe (?:opposite|opposing|same|reverse|converse)\b(?! (?:of|in|for|to)\b)/i.test(p))) return [];
  if (pieces.some((p) => words(p) < 3 || (!resolved.has(pieces.indexOf(p)) && mainVerb(p.replace(/^(?:however|moreover|furthermore|also|thus|hence|therefore|notably|indeed),?\s+/i, '').split(/\s+/)) < 1) || /^(?:it|they|this|these|that|its|their)\s/i.test(p))) return [];
  return pieces.map((p) => {
    // ("In response to hypoxia, FUNDC1 …": an acronym keeps its capital)
    const lead = /^\p{Lu}\p{Ll}/u.test(p) ? p.charAt(0).toLowerCase() + p.slice(1) : p;
    // (a part that opens with its own connective, "However, …", does not take the scene)
    const whole = scene && !/^(?:however|moreover|furthermore|in contrast|conversely)\b/i.test(p) ? `${scene[1]}, ${lead}` : p;
    const s = whole.charAt(0).toUpperCase() + whole.slice(1);
    return /[.!?]$/.test(s) ? s : `${s}.`;
  });
}

const WORDS = /[a-z][a-z-]{3,}/g;
const wordSet = (s: string) => new Set(s.toLowerCase().match(WORDS) ?? []);

/** A citation marker's exact place in its sentence. */
export interface Mark { at: number; len: number }

/** The parts of a compound sentence that one citation covers, when the sentence carries other citations too
 * ("A does X [1], while B does Y [2]"). Each part goes to the marker whose stretch of the sentence shares most of its
 * words: the text before each marker, or after it for narrative citations ("Smith (2020) showed X"). `own` lists every
 * occurrence of the citation in the sentence, `others` the markers of other works, both at their exact offsets.
 * A part that belongs only to another marker is not checked against this citation's source; a part that ties between
 * markers is kept and marked `shared` (attribution uncertain or joint). */
export function partsForMarker(parts: string[], sentence: string, own: Mark[], others: Mark[]): { text: string; shared: boolean }[] {
  const all = parts.map((text) => ({ text, shared: false }));
  if (parts.length < 2 || !others.length || !own.length) return all;
  const marks = [...own.map((m) => ({ ...m, own: true })), ...others.map((m) => ({ ...m, own: false }))]
    .filter((m) => m.at >= 0 && m.at < sentence.length).sort((a, b) => a.at - b.at);
  if (!marks.some((m) => m.own) || marks.every((m) => m.own)) return all;
  const narrative = wordSet(sentence.slice(0, marks[0].at)).size < 2;
  const stretch = marks.map((x, k) => wordSet(narrative
    ? sentence.slice(x.at + x.len, k + 1 < marks.length ? marks[k + 1].at : undefined)
    : sentence.slice(k ? marks[k - 1].at + marks[k - 1].len : 0, x.at)));
  const sets = parts.map(wordSet);
  const common = sets.reduce((a, b) => new Set([...a].filter((t) => b.has(t))));
  const out: { text: string; shared: boolean }[] = [];
  parts.forEach((text, k) => {
    const words = [...sets[k]].filter((t) => !common.has(t));
    const score = stretch.map((st) => words.filter((t) => st.has(t)).length);
    const best = Math.max(...score);
    const mine = Math.max(...score.filter((_, j) => marks[j].own));
    const theirs = Math.max(...score.filter((_, j) => !marks[j].own));
    if (best === 0) out.push({ text, shared: true });
    else if (mine === best) out.push({ text, shared: theirs === best });
  });
  return out;
}
