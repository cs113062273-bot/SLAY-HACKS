/**
 * Evidence-grounded claim repair, deterministic half.
 *
 * 1. `alignClaim` reads a citing claim against the cited work along the dimensions a reviewer checks (direction,
 *    certainty, population, outcome, effect size, significance, scope) and says where they agree or depart.
 * 2. `repairEdits` proposes minimal span edits that would bring the claim in line with the source. An edit may only
 *    delete words, copy words verbatim from a source passage, or use a small fixed vocabulary for negation and
 *    association ("did not", "was associated with lower"). Nothing else can enter the sentence.
 *
 * The engine (engine/repair.ts) then re-verifies candidate sentences with the same retrieval and verifier as the
 * original check and keeps the smallest edit set that is scored Supported and leaves no conflict here.
 */

export type Dimension = 'Direction' | 'Certainty' | 'Population' | 'Outcome' | 'Effect size' | 'Significance' | 'Scope';
export type FacetStatus = 'match' | 'conflict' | 'overstated' | 'unsupported';

export interface SourceSentence {
  text: string;
  page?: number;
}

export interface Facet {
  dimension: Dimension;
  status: FacetStatus;
  /** what the claim says on this dimension */
  claim: string;
  /** what the source says, in its own words where possible */
  source: string;
  /** index of the source sentence quoted, and the quoted span in it */
  at?: number;
  quote?: string;
  /** the quoted source sentence itself */
  evidence?: SourceSentence;
}

export interface Edit {
  dimension: Dimension;
  start: number;
  end: number;
  text: string;
  /** source sentence the inserted words come from (absent for deletions and fixed-vocabulary edits) */
  at?: number;
  quote?: string;
  evidence?: SourceSentence;
  /** preference among alternatives for the same dimension (0 = first choice) */
  rank?: number;
}

/* ------------------------------ lexicon ------------------------------ */

const STOP = new Set('the a an of in on for to and or with without by from at as is are was were be been that this these those than its their his her our we they it which who whom whose not no did does do had has have can may might could would should will also more less most into over under between among after before during per vs versus'.split(' '));
const stem = (w: string) => w.toLowerCase().replace(/(?:ations?|ing|ed|es|s)$/, '');
const words = (s: string) => (s.match(/[\p{L}\d][\p{L}\d-]*/gu) ?? []).filter((w) => w.length > 2 && !STOP.has(w.toLowerCase())).map(stem);

/** content-word overlap of a sentence with the claim */
function overlap(claimWords: Set<string>, text: string) {
  let n = 0;
  for (const w of new Set(words(text))) if (claimWords.has(w)) n++;
  return n;
}

const VERBS: Record<string, { base: string; dir: 'down' | 'up' | 'better' | 'none' }> = {
  reduce: { base: 'reduce', dir: 'down' }, lower: { base: 'lower', dir: 'down' }, decrease: { base: 'decrease', dir: 'down' },
  prevent: { base: 'prevent', dir: 'down' }, cut: { base: 'cut', dir: 'down' }, eliminate: { base: 'eliminate', dir: 'down' },
  halve: { base: 'halve', dir: 'down' }, increase: { base: 'increase', dir: 'up' }, raise: { base: 'raise', dir: 'up' },
  boost: { base: 'boost', dir: 'up' }, double: { base: 'double', dir: 'up' }, improve: { base: 'improve', dir: 'better' },
  cause: { base: 'cause', dir: 'none' }, 'lead to': { base: 'lead to', dir: 'none' }, 'protect against': { base: 'protect against', dir: 'down' },
  // the verbs of laboratory and molecular findings
  inhibit: { base: 'inhibit', dir: 'down' }, suppress: { base: 'suppress', dir: 'down' }, attenuate: { base: 'attenuate', dir: 'down' },
  diminish: { base: 'diminish', dir: 'down' }, downregulate: { base: 'downregulate', dir: 'down' }, impair: { base: 'impair', dir: 'down' },
  promote: { base: 'promote', dir: 'up' }, enhance: { base: 'enhance', dir: 'up' }, upregulate: { base: 'upregulate', dir: 'up' },
  elevate: { base: 'elevate', dir: 'up' }, stimulate: { base: 'stimulate', dir: 'up' },
};
const VERB = /\b(?:(significantly|statistically significantly|substantially|markedly|dramatically|greatly|strongly|consistently|effectively)\s+)?(reduc(?:es|ed|e)|lower(?:s|ed)?|decreas(?:es|ed|e)|increas(?:es|ed|e)|rais(?:es|ed|e)|improv(?:es|ed|e)|prevent(?:s|ed)?|caus(?:es|ed|e)|cuts?|boost(?:s|ed)?|protect(?:s|ed)? against|leads? to|led to|eliminat(?:es|ed|e)|halv(?:es|ed|e)|doubl(?:es|ed|e)|inhibit(?:s|ed)?|suppress(?:es|ed)?|attenuat(?:es|ed|e)|diminish(?:es|ed)?|(?:down|up)-?regulat(?:es|ed|e)|impair(?:s|ed)?|promot(?:es|ed|e)|enhanc(?:es|ed|e)|elevat(?:es|ed|e)|stimulat(?:es|ed|e))\b/gi;
/** A copular comparative: "X was higher in Y", "levels are significantly lower", "expression is elevated". */
const COMPARATIVE = /\b(is|are|was|were)\s+(?:(significantly|statistically significantly|substantially|markedly|consistently)\s+)?(higher|lower|greater|smaller|elevated|reduced|increased|decreased|upregulated|downregulated)\b/gi;
const COMPARATIVE_DIR: Record<string, 'up' | 'down'> = { higher: 'up', greater: 'up', elevated: 'up', increased: 'up', upregulated: 'up', lower: 'down', smaller: 'down', reduced: 'down', decreased: 'down', downregulated: 'down' };
const OPPOSITE_ADJ: Record<string, string> = { higher: 'lower', lower: 'higher', greater: 'smaller', smaller: 'greater', elevated: 'reduced', reduced: 'elevated', increased: 'decreased', decreased: 'increased', upregulated: 'downregulated', downregulated: 'upregulated' };

const EFFECT_WORD = /\b(?:reduc|lower|decreas|increas|higher|improv|prevent|benefit|superior)\w*/i;
// "promoter" and "enhancer" are genomic elements, not changes
const DOWN_WORD = /\b(?:reduc|lower|decreas|declin|attenuat|diminish|inhibit|suppress|down-?regulat)\w*|\b(?:fell|dropped|smaller)\b/i;
const UP_WORD = /\b(?:increas|higher|elevat|rais|up-?regulat)\w*|\b(?:promot(?:e|es|ed|ing)|enhanc(?:e|es|ed|ing|ement)|rose|doubled|greater)\b/i;

/**
 * The source's word for the opposite change, when it sits within a few words of the claim's outcome ("reduced the
 * incidence of cancer" against "increases cancer incidence") and no same-direction word does. A change word elsewhere
 * in a long sentence belongs to another clause and says nothing about this outcome.
 */
function oppositeNear(sentence: string, object: string, same: RegExp, other: RegExp, before = false): string | undefined {
  const w = words(object);
  const target = new Set(before ? w.slice(-3) : w.slice(0, 3));
  if (!target.size) return undefined;
  const toks = sentence.split(/\s+/);
  const near = (k: number) => toks.slice(Math.max(0, k - 5), k + 6).some((t) => words(t).some((w) => target.has(w)));
  let found: string | undefined;
  for (let k = 0; k < toks.length; k++) {
    if (!near(k)) continue;
    if (same.test(toks[k])) return undefined;
    if (!found && other.test(toks[k])) found = toks[k].match(other)![0];
  }
  return found;
}

export interface Predicate {
  start: number;
  end: number;
  /** start of the main verb (after any adverb) */
  verbStart: number;
  adverb?: string;
  verb: string;
  base: string;
  dir: 'down' | 'up' | 'better' | 'none';
  tense: 'past' | 'singular' | 'plural';
  /** "was" in "was higher": a copular comparative, negated and reversed on the adjective */
  copula?: string;
}

/** The claim's main effect predicate ("significantly reduces"), skipping adjectives ("a reduced ejection fraction") and negated verbs. */
export function mainPredicate(claim: string): Predicate | undefined {
  const verb = verbPredicate(claim);
  const cmp = comparativePredicate(claim);
  return cmp && (!verb || cmp.start < verb.start) ? cmp : verb;
}

function comparativePredicate(claim: string): Predicate | undefined {
  for (const m of claim.matchAll(COMPARATIVE)) {
    // "which was higher" and "that were lower" describe something else; a negated copula is already a null claim
    if (/\b(?:who|which|that|not)\s*$/i.test(claim.slice(Math.max(0, m.index! - 12), m.index!))) continue;
    const copula = m[1].toLowerCase();
    const adj = m[3].toLowerCase();
    const adjStart = m.index! + m[0].length - m[3].length;
    return {
      start: m.index!, end: m.index! + m[0].length, verbStart: adjStart, adverb: m[2]?.toLowerCase(), verb: adj, base: adj,
      dir: COMPARATIVE_DIR[adj], tense: copula === 'was' || copula === 'were' ? 'past' : copula === 'is' ? 'singular' : 'plural', copula,
    };
  }
  return undefined;
}

function verbPredicate(claim: string): Predicate | undefined {
  for (const m of claim.matchAll(VERB)) {
    const before = claim.slice(Math.max(0, m.index! - 24), m.index!);
    if (/\b(?:a|an|the|of|with|and|in|to|by|for|than|not|no|never|n't|did|does|do|may|might|could|can|would|will|should|to)\s*$/i.test(before)) continue;
    if (/\b(?:who|which|that)\s*$/i.test(before)) continue;
    // a change noun, not the predicate: "a significant increase", "a 47% increase", "significant increases in distress"
    const form = m[2].toLowerCase();
    if (!/(?:ed|s)$/.test(form) && /\b(?:a|an)\s+(?:[\p{L}\d%.,–-]+\s+){1,2}$/iu.test(before)) continue;
    if (/\d\s*(?:%|percent|-fold)\s+$/i.test(before)) continue; // "48% increase among", "a 30% reduced risk"
    if (!/ed$/.test(form) && /^\s+(?:in|of)\b(?!\s+(?:vitro|vivo|situ)\b)/i.test(claim.slice(m.index! + m[0].length))
      && /\b(?:\p{L}+(?:ant|ent|al|ic|ive|ous)|large|small|marked|modest|further|greater|overall|sharp|slight|rapid|steady|similar|such|no|any|many|several|few|these|those|their|its|\d+(?:\.\d+)?%?)\s+$/iu.test(before)) continue;
    const verb = form;
    const key = verb.replace(/^(led|leads?) to$/, 'lead to').replace(/^protect(?:s|ed)? against$/, 'protect against')
      .replace(/(?:es|ed|s)$/, '').replace(/^reduc$/, 'reduce').replace(/^decreas$/, 'decrease').replace(/^increas$/, 'increase')
      .replace(/^rais$/, 'raise').replace(/^improv$/, 'improve').replace(/^caus$/, 'cause').replace(/^eliminat$/, 'eliminate')
      .replace(/^halv$/, 'halve').replace(/^doubl$/, 'double').replace(/^cuts$/, 'cut').replace(/-/g, '');
    const v = VERBS[key] ?? VERBS[key + 'e'];
    if (!v) continue;
    const tense = /ed\b|^led to$|^cut$/.test(verb) ? 'past' : /^[\w-]+(?<!s)s\b|sses\b|shes\b/.test(verb) ? 'singular' : 'plural';
    return { start: m.index!, end: m.index! + m[0].length, verbStart: m.index! + m[0].length - m[2].length, adverb: m[1]?.toLowerCase(), verb, base: v.base, dir: v.dir, tense };
  }
  return undefined;
}

const DESIGN_RCT = /\b(?:randomi[sz]ed|randomly assigned|placebo-controlled|double-blind)\b/i;
const DESIGN_OBS = /\b(?:prospective (?:cohort )?stud(?:y|ies)|cohort stud(?:y|ies)|observational|case-control|cross-sectional|retrospective(?:ly)?|population-based (?:cohort|study)|we examined the association)\b/i;
const ASSOC = /\b(?:(?:inversely |positively |significantly |not )?associated with|association (?:between|of)|(?:inverse|positive) association|correlated with|correlation between)\b/i;
const ASSOC_RESULT = /\b(?:(?:inversely|positively|significantly|independently) associated with|(?:significant )?(?:inverse|positive) association)\b/i;
const RCT_METHOD = /\b(?:randomly assigned|underwent randomization|were randomi[sz]ed|randomi[sz]ed,? (?:double-blind|placebo-controlled|controlled)|placebo-controlled trial)\b/i;
const CAUSAL_CAVEAT = /\b(?:causal|causation|cannot be determined|cannot establish|cannot infer)\b/i;
const NULL_RESULT = /\b(?:(?:did|does|do) not (?:result in|significantly|reduce|lower|decrease|increase|improve|prevent|affect|change|differ|alter|show)|(?:was|were) not (?:significantly |statistically significantly )?(?:associated|different|reduced|lower|improved|superior)|failed to (?:reduce|improve|show|lower|prevent)|no (?:significant |statistically significant )?(?:difference|effect|reduction|benefit|association|improvement|change)|non-?significant(?:ly)?)\b/i;
const SIGNIF = /\b(?:significant(?:ly)?|P\s*[<=]\s*0?\.0\d|P\s*<\s*0?\.001)\b/i;

const HEAD = '(?:patients|participants|adults|people|persons|individuals|men|women|children|adolescents|infants|subjects|volunteers|mice|rats|users|students|workers|smokers|veterans|residents|survivors)';
const MOD = '(?:(?!(?:in|among|for|of|with|the|a|an|and|or|to|who|this|that|these|those|study|trial|involving|all)\\b)[\\p{L}0-9-]+\\s+)';
const POP = new RegExp(`\\b(in|among|for)\\s+((?:all\\s+)?(?:[0-9][0-9,.]*\\s+)?${MOD}{0,3}?${HEAD}\\b(?:\\s+(?:with|without|who (?:were|are|had|have)|aged|older than|younger than|at (?:high|increased|low|elevated) [\\p{L} -]{0,30}?risk)\\b[^,.;:()]*)?)`, 'giu');
const AGE = /\b(?:aged\s+(\d{2})\s*(?:to|-|–)\s*(\d{2})(?:\s+years)?|(\d{2})\s+to\s+(\d{2})\s+years of age|(\d{2})\s+years of age or older|aged\s+(\d{2})\s+years or older)\b/i;
const QUANT = /(?:\s+by\s+(?:about\s+|approximately\s+|nearly\s+|almost\s+|over\s+|more than\s+)?|\b(?:a|an)\s+)?(\d+(?:\.\d+)?)\s*(%|percent\b|-fold\b|\s+fold\b)/gi;
const CHANGE_NOUN = '(?:reduction|decrease|increase|rise|drop|decline|improvement|lower|higher|fewer|more|greater)\\b';
/** "by 30%", or an article before the number and a change word after it ("a 30% reduction"). The article test alone would
 * read "Child–Pugh A 19%", a class and a rate, as an amount of change. */
const amountOfChange = (claim: string, m: RegExpMatchArray) => /^\s+by\b/i.test(m[0])
  || (/^(?:a|an)\s/i.test(m[0]) && new RegExp(`^\\s*(?:relative\\s+|absolute\\s+)?${CHANGE_NOUN}`, 'i').test(claim.slice(m.index! + m[0].length)));
export const RATIO = /\(?\b(hazard ratio|odds ratio|relative risk|risk ratio|HR|OR|RR)\b[,:=\s]+(\d+\.\d+)(?:[;,]\s*95%\s*(?:CI|confidence interval)(?:\s*\[CI\])?[,:\s]*\d+\.\d+\s*(?:to|-|–)\s*\d+\.\d+)?\)?/i;
const ENDPOINTS = ['mortality', 'death', 'survival', 'hospitalization', 'hospitalisation', 'readmission', 'recurrence', 'relapse', 'remission', 'incidence', 'progression'];

/** Trim a source population phrase to what a claim can carry: no counts, no trailing clauses. */
function trimPopulation(p: string) {
  return p.replace(/^all\s+/i, '').replace(/^[0-9][0-9,.]*\s+/, '')
    .replace(/\s+(?:to receive|in the|in a|at |during |who were assigned|were |and an? ejection fraction of).*$/i, '')
    .replace(/\s+/g, ' ').trim();
}

function populations(text: string) {
  return [...text.matchAll(POP)].map((m) => ({ start: m.index! + m[0].length - m[2].length, end: m.index! + m[0].length, text: m[2], prep: m[1] }));
}

function age(text: string) {
  const m = text.match(AGE);
  if (!m) return undefined;
  if (m[1] || m[3]) return { phrase: `aged ${m[1] ?? m[3]} to ${m[2] ?? m[4]} years`, quote: m[0] };
  return { phrase: `aged ${m[5] ?? m[6]} years or older`, quote: m[0] };
}

const sharesHead = (a: string, b: string) => {
  const head = words(b).filter((w) => w.length > 4).pop();
  return !!head && words(a).includes(head) && /\b(?:without|no|absence|free)\b/i.test(a) === /\b(?:without|no|absence|free)\b/i.test(b);
};

const qualifierConflict = (claimPop: string, src: string) => {
  // only what the claim asserts with "with", not a "without" it states itself
  const q = claimPop.match(/\bwith\s+(.+?)(?:,?\s+(?:but\s+)?without\b.*)?$/i)?.[1];
  if (!q) return undefined;
  for (const w of words(q).filter((w) => w.length > 4 && !['type', 'stage', 'grade', 'class'].includes(w)).reverse()) {
    const m = src.match(new RegExp(`(?<!presence or )\\b(?:without|no history of|absence of|free of)\\s+(?:[\\p{L}0-9-]+\\s+){0,3}?${w}\\w*`, 'iu'));
    if (m) return m[0];
  }
  return undefined;
};

/* ------------------------------ alignment ------------------------------ */

/** A departure that makes the claim say something the source does not: shared by claim repair and the citation trail. */
export const isBlocking = (f: Facet) => f.status === 'conflict' || f.status === 'overstated' || (f.status === 'unsupported' && f.dimension === 'Effect size');

export interface Alignment {
  facets: Facet[];
  design?: 'randomized trial' | 'observational study';
  predicate?: Predicate;
}

/**
 * `passages` are the source sentences the verifier read for this claim; `context` is every source sentence (design and
 * population are usually stated in the methods, not in the result sentence).
 */
export function alignClaim(claim: string, passages: SourceSentence[], context: SourceSentence[] = passages): Alignment {
  const facets: Facet[] = [];
  const cw = new Set(words(claim));
  const all = context.length ? context : passages;
  const best = (pred: (s: string) => boolean, pool = all) => {
    let bi = -1;
    let bs = -1;
    pool.forEach((s, i) => {
      if (!pred(s.text)) return;
      const o = overlap(cw, s.text);
      if (o > bs) [bi, bs] = [i, o];
    });
    return bi < 0 ? undefined : { i: all.findIndex((x) => x.text === pool[bi].text), s: pool[bi], o: bs };
  };
  const predicate = mainPredicate(claim);
  const design = all.some((s) => DESIGN_RCT.test(s.text)) ? 'randomized trial' as const : all.some((s) => DESIGN_OBS.test(s.text)) ? 'observational study' as const : undefined;

  // Direction: a positive effect claimed where the closest result sentence reports none.
  if (predicate) {
    const nul = best((t) => NULL_RESULT.test(t), passages.length ? passages : all);
    const said = claim.slice(predicate.start, predicate.end);
    if (nul && nul.o >= 2) {
      facets.push({ dimension: 'Direction', status: 'conflict', claim: said, source: /signific/i.test(nul.s.text) ? 'No significant effect' : 'No effect', at: nul.i, quote: nul.s.text.match(NULL_RESULT)![0] });
    } else {
      const fx = best((t) => EFFECT_WORD.test(t) || DOWN_WORD.test(t) || UP_WORD.test(t), passages.length ? passages : all);
      // the closest result sentence reports only the opposite change ("increased" claimed, "decreased" reported)
      const [same, other] = predicate.dir === 'down' ? [DOWN_WORD, UP_WORD] : predicate.dir === 'up' ? [UP_WORD, DOWN_WORD] : [undefined, undefined];
      // the outcome follows an active verb ("reduces mortality") and precedes a comparative ("mortality was lower")
      const outcome = predicate.copula ? claim.slice(0, predicate.start) : claim.slice(predicate.end);
      const opposite = fx && fx.o >= 2 && same ? oppositeNear(fx.s.text, outcome, same, other!, !!predicate.copula) : undefined;
      if (opposite) facets.push({ dimension: 'Direction', status: 'conflict', claim: said, source: 'Opposite effect', at: fx!.i, quote: opposite });
      else if (fx && fx.o >= 2) facets.push({ dimension: 'Direction', status: 'match', claim: said, source: nul ? 'Effect reported' : (fx.s.text.match(EFFECT_WORD) ?? fx.s.text.match(DOWN_WORD) ?? fx.s.text.match(UP_WORD))![0], at: fx.i });
    }
    // Certainty: a causal verb for an observational finding.
    if (design === 'observational study') {
      // the finding stated as an association ("inversely associated with") quotes better than "we examined the association of"
      const a = best((t) => ASSOC_RESULT.test(t)) ?? best((t) => ASSOC.test(t) || CAUSAL_CAVEAT.test(t));
      facets.push({ dimension: 'Certainty', status: 'overstated', claim: `${claim.slice(predicate.verbStart, predicate.end)} (causal)`, source: 'Association (observational study)', at: a?.i, quote: a ? (a.s.text.match(ASSOC_RESULT) ?? a.s.text.match(ASSOC) ?? a.s.text.match(CAUSAL_CAVEAT))![0] : undefined });
    } else if (design === 'randomized trial') {
      const r = best((t) => RCT_METHOD.test(t)) ?? best((t) => DESIGN_RCT.test(t));
      facets.push({ dimension: 'Certainty', status: 'match', claim: `${claim.slice(predicate.verbStart, predicate.end)} (causal)`, source: 'Randomized trial', at: r?.i, quote: r ? (r.s.text.match(RCT_METHOD) ?? r.s.text.match(DESIGN_RCT))![0] : undefined });
    }
    // Significance claimed where the result is not significant.
    if (predicate.adverb?.includes('significantly')) {
      const nul = facets.find((f) => f.dimension === 'Direction' && f.status === 'conflict');
      const sig = best((t) => SIGNIF.test(t));
      if (nul) { /* the direction facet already says the effect was not significant */ }
      else if (!sig) facets.push({ dimension: 'Significance', status: 'unsupported', claim: 'Significant', source: 'Not stated' });
      else facets.push({ dimension: 'Significance', status: 'match', claim: 'Significant', source: 'Significant', at: sig.i, quote: sig.s.text.match(SIGNIF)![0] });
    }
  }

  // Population and scope.
  const cp = populations(claim)[0];
  const srcPops = all.flatMap((s, i) => populations(s.text).map((p) => ({ ...p, i, o: overlap(cw, s.text) })));
  const ages = all.map((s, i) => ({ a: age(s.text), i })).filter((x) => x.a);
  if (cp) {
    const conflict = all.map((s, i) => ({ q: qualifierConflict(cp.text, s.text), i })).find((x) => x.q);
    const sp = srcPops.filter((p) => trimPopulation(p.text).length > 3).sort((a, b) => b.o - a.o)[0];
    if (conflict) facets.push({ dimension: 'Population', status: 'conflict', claim: cp.text, source: conflict.q!, at: conflict.i, quote: conflict.q });
    else if (/^all\s/i.test(cp.text) && (sp || ages.length)) {
      const bare = cp.text.replace(/^all\s+/i, '');
      if (ages.length) facets.push({ dimension: 'Scope', status: 'overstated', claim: cp.text, source: `${bare.match(new RegExp(`^.*?${HEAD}`, 'i'))?.[0] ?? bare} ${ages[0].a!.phrase}`, at: ages[0].i, quote: ages[0].a!.quote });
      else facets.push({ dimension: 'Scope', status: 'overstated', claim: cp.text, source: trimPopulation(sp!.text), at: sp!.i, quote: sp!.text });
    } else if (sp && words(trimPopulation(sp.text)).every((w) => words(cp.text).includes(w))) {
      facets.push({ dimension: 'Population', status: 'match', claim: cp.text, source: trimPopulation(sp.text), at: sp.i, quote: sp.text });
    } else if (best((t) => words(cp.text).every((w) => words(t).includes(w)))) {
      const at = best((t) => words(cp.text).every((w) => words(t).includes(w)))!;
      facets.push({ dimension: 'Population', status: 'match', claim: cp.text, source: cp.text, at: at.i });
    } else if (sp) {
      facets.push({ dimension: 'Population', status: 'unsupported', claim: cp.text, source: trimPopulation(sp.text), at: sp.i, quote: sp.text });
    }
  }

  // Outcome: an endpoint the cited work never mentions.
  // (only the endpoint of an effect claim: the object of its main predicate)
  const lower = predicate ? claim.slice(predicate.end).toLowerCase() : '';
  const end = ENDPOINTS.find((e) => new RegExp(`\\b${e}`, 'i').test(lower));
  if (end) {
    const syn = end === 'mortality' || end === 'death' ? /\b(?:mortality|death|died|deaths)\b/i : new RegExp(`\\b${end.slice(0, 7)}\\w*`, 'i');
    const where = best((t) => syn.test(t));
    if (where) facets.push({ dimension: 'Outcome', status: 'match', claim: end, source: where.s.text.match(syn)![0], at: where.i });
    else {
      const other = best((t) => ENDPOINTS.some((e) => new RegExp(`\\b${e}`, 'i').test(t)), passages.length ? passages : all);
      const found = other && ENDPOINTS.find((e) => new RegExp(`\\b${e}`, 'i').test(other.s.text));
      facets.push({ dimension: 'Outcome', status: 'conflict', claim: end, source: found ? other!.s.text.match(new RegExp(`\\b${found}\\w*`, 'i'))![0] : 'Not reported', at: other?.i });
    }
  }

  // Effect size: every number the claim states must be printed in the source.
  for (const m of claim.matchAll(QUANT)) {
    const value = m[1];
    const unit = /fold/i.test(m[2]) ? '-fold' : '%';
    const num = `(?<![\\d.])${value.replace('.', '\\.')}\\s*(?:%|percent|-fold|\\s+fold)`;
    // an amount of change ("by 30%", "a 30% reduction") must be printed as an amount of change, not as a threshold or a rate;
    // a share ("34% of new infections") must not be matched by an amount of change ("a 34% increase"); a bracketed
    // interval may sit between the number and the change word ("a 34% (95% CI: 8.4%–60.4%) increase")
    const re = amountOfChange(claim, m)
      ? new RegExp(`\\bby\\s+(?:about\\s+|approximately\\s+|nearly\\s+)?${num}|${num}(?:\\s*\\([^()]*\\))?\\s+(?:relative\\s+|absolute\\s+)?${CHANGE_NOUN}`, 'i')
      : unit === '%' && /^\s+of\b/i.test(claim.slice(m.index! + m[0].length))
        ? new RegExp(`(?<!\\bby\\s+(?:about\\s+|approximately\\s+|nearly\\s+)?)(?<!\\ban?\\s+)${num}(?!(?:\\s*\\([^()]*\\))?\\s+(?:relative\\s+|absolute\\s+)?${CHANGE_NOUN})`, 'i')
        : new RegExp(num, 'i');
    const hit = best((t) => re.test(t));
    if (hit) facets.push({ dimension: 'Effect size', status: 'match', claim: value + unit, source: hit.s.text.match(re)![0], at: hit.i });
    else facets.push({ dimension: 'Effect size', status: 'unsupported', claim: value + unit, source: 'Not printed in the cited text' });
  }

  for (const f of facets) if (f.at !== undefined) f.evidence = all[f.at];
  return { facets, design, predicate };
}

/** A claim needs repair when the source contradicts or narrows it on some dimension. */
export const departs = (a: Alignment) => a.facets.some((f) => f.status !== 'match');
export const conflicts = (a: Alignment) => a.facets.filter((f) => f.status === 'conflict' || f.status === 'overstated');

/* ------------------------------ edits ------------------------------ */

function conjugate(p: Predicate, negate: boolean, assocDir?: string) {
  if (assocDir !== undefined) {
    const be = p.tense === 'past' ? 'was' : p.tense === 'singular' ? 'is' : 'are';
    return `${be} associated with${assocDir ? ' ' + assocDir : ''}`;
  }
  if (p.copula) return `${p.copula} not${negate && p.adverb?.includes('significantly') ? ' significantly' : ''} ${p.base}`;
  const aux = p.tense === 'past' ? 'did not' : p.tense === 'singular' ? 'does not' : 'do not';
  return `${aux}${negate && p.adverb?.includes('significantly') ? ' significantly' : ''} ${p.base}`;
}

/**
 * Candidate edits for a claim, each addressing one departure found by `alignClaim`. Spans never overlap within one
 * dimension's alternatives; the engine combines at most a few non-overlapping edits.
 */
export function repairEdits(claim: string, a: Alignment, context: SourceSentence[]): Edit[] {
  const edits: Edit[] = [];
  const p = a.predicate;
  const f = (d: Dimension) => a.facets.find((x) => x.dimension === d && x.status !== 'match');

  // Direction: the source's verb for an opposite effect ("increased" → "decreased"); otherwise negate the main
  // predicate ("significantly reduces" → "did not significantly reduce").
  const dir = f('Direction');
  if (p && dir && dir.source === 'Opposite effect') {
    const q = dir.quote!.toLowerCase();
    const base = /^increas/.test(q) ? 'increase' : /^rais/.test(q) ? 'raise' : /^reduc/.test(q) ? 'reduce' : /^lower/.test(q) ? 'lower'
      : /^inhibit/.test(q) ? 'inhibit' : /^suppress/.test(q) ? 'suppress' : /^promot/.test(q) ? 'promote' : /^enhanc/.test(q) ? 'enhance'
      : p.dir === 'down' ? 'increase' : 'decrease';
    const text = p.copula ? OPPOSITE_ADJ[p.base] ?? p.base
      : p.tense === 'past' ? base.replace(/e?$/, 'ed') : p.tense === 'singular' ? base.replace(/(s|sh)?$/, (x) => (x ? `${x}es` : 's')) : base;
    edits.push({ dimension: 'Direction', start: p.verbStart, end: p.end, text, at: dir.at, quote: dir.quote });
  } else if (p && dir) edits.push({ dimension: 'Direction', start: p.start, end: p.end, text: conjugate(p, true), at: dir.at, quote: dir.quote });

  // Certainty: causal verb → association, keeping the direction ("reduces mortality" → "was associated with lower mortality").
  const cert = f('Certainty');
  if (p && cert) {
    const word = p.dir === 'down' ? 'lower' : p.dir === 'up' ? 'higher' : p.dir === 'better' ? 'better' : '';
    let end = p.end;
    let text = conjugate(p, false, word);
    const obj = claim.slice(end).match(/^\s+the\s+(?=(?:risk|incidence|rate|odds|likelihood|number)\b)/i);
    if (obj && word) {
      end += obj[0].length;
      text += ' ';
      text = text.replace(/with (\w+) $/, 'with a $1 ');
    }
    edits.push({ dimension: 'Certainty', start: p.start, end, text: text.trimEnd() + (obj && word ? ' ' : ''), at: cert.at, quote: cert.quote });
  }

  // Significance: drop an unsupported "significantly" (only when the direction edit does not already rewrite it).
  const sig = f('Significance');
  if (p?.adverb && sig && !dir) edits.push({ dimension: 'Significance', start: p.start, end: p.verbStart, text: '' });

  // Population and scope: replace the claim's population with the source's, or qualify it with the source's age range.
  const cp = populations(claim)[0];
  const pop = f('Population') ?? f('Scope');
  if (cp && pop) {
    const cw = new Set(words(claim));
    const seen = new Set<string>();
    const srcPops = context.flatMap((s, i) => populations(s.text).map((x) => ({ text: trimPopulation(x.text), i, o: overlap(cw, s.text) })))
      .filter((x) => x.text.split(' ').length >= 2 && x.text.split(' ').length <= 16 && !/^\d/.test(x.text) && x.text.toLowerCase() !== cp.text.toLowerCase())
      // a population that restates the disputed qualifier ("without diabetes") answers the conflict directly
      .sort((x, y) => Number(!!pop.quote && sharesHead(y.text, pop.quote)) - Number(!!pop.quote && sharesHead(x.text, pop.quote)) || y.o - x.o || x.text.length - y.text.length);
    for (const s of srcPops) {
      if (seen.has(s.text.toLowerCase()) || seen.size >= 3) continue;
      seen.add(s.text.toLowerCase());
      edits.push({ dimension: pop.dimension, start: cp.start, end: cp.end, text: s.text, at: s.i, quote: s.text, rank: seen.size - 1 });
    }
    const head = cp.text.match(new RegExp(HEAD, 'i'))?.[0];
    const ag = context.map((s, i) => ({ a: age(s.text), i })).find((x) => x.a);
    if (head && ag) {
      const qualifier = cp.text.replace(/^all\s+/i, '').match(new RegExp(`^.*?${HEAD}`, 'i'))![0];
      edits.push({ dimension: pop.dimension, start: cp.start, end: cp.end, text: `${qualifier} ${ag.a!.phrase}`, at: ag.i, quote: ag.a!.quote, rank: pop.status === 'conflict' ? 3 : 0 });
    }
    if (/^all\s/i.test(cp.text)) edits.push({ dimension: 'Scope', start: cp.start, end: cp.start + 4, text: '', rank: 2 });
  }

  // Outcome: put the endpoint the source reports in place of one it never mentions.
  const out = f('Outcome');
  if (out && out.source !== 'Not reported') {
    const m = p && claim.slice(p.end).match(new RegExp(`\\b${out.claim}\\w*`, 'i'));
    if (m) m.index! += p!.end;
    if (m) edits.push({ dimension: 'Outcome', start: m.index!, end: m.index! + m[0].length, text: out.source.toLowerCase(), at: out.at, quote: out.source });
  }

  // Effect size: drop a number the source never prints, or put the source's own estimate in its place.
  for (const fx of a.facets.filter((x) => x.dimension === 'Effect size' && x.status === 'unsupported')) {
    const value = fx.claim.replace(/%|-fold$/, '');
    for (const m of claim.matchAll(QUANT)) {
      if (m[1] !== value) continue;
      // only an amount of change can go without breaking the sentence ("by 30%", "a 30% reduction")
      if (!amountOfChange(claim, m)) continue;
      const lead = m[0].match(/^\s+by\b/i);
      const article = m[0].match(/^(a|an)\s+/i);
      // "by 30%" goes entirely; "a 30% reduction" keeps its article; a bare "30%" goes with its trailing space
      const start = article ? m.index! + article[0].length : m.index!;
      let end = m.index! + m[0].length;
      if (!lead && claim[end] === ' ') end++;
      edits.push({ dimension: 'Effect size', start, end, text: '' });
    }
  }
  for (const e of edits) if (e.at !== undefined) e.evidence = context[e.at];
  return edits.filter((e) => e.end > e.start || e.text);
}

/**
 * Carry edits made on the normalized claim back to the manuscript sentence (citation markers intact): each edited span
 * is found in the sentence, in order. Returns undefined when a span cannot be located.
 */
export function applyToSentence(sentence: string, claim: string, edits: Edit[]): string | undefined {
  let out = '';
  let at = 0;
  for (const e of [...edits].sort((x, y) => x.start - y.start)) {
    const span = claim.slice(e.start, e.end);
    let k: number;
    if (span) {
      k = sentence.indexOf(span, at);
      if (k < 0) return undefined;
    } else {
      // pure insertion: anchor on the preceding words of the claim
      const anchor = claim.slice(Math.max(0, e.start - 24), e.start);
      const j = sentence.indexOf(anchor, at);
      if (j < 0) return undefined;
      k = j + anchor.length;
    }
    out += sentence.slice(at, k) + e.text;
    at = k + span.length;
  }
  out += sentence.slice(at);
  return out.replace(/ {2,}/g, ' ').replace(/ +([.,;)])/g, '$1');
}

/** Apply non-overlapping edits; returns undefined when they overlap. */
export function applyEdits(claim: string, edits: Edit[]): string | undefined {
  const sorted = [...edits].sort((x, y) => x.start - y.start);
  for (let k = 1; k < sorted.length; k++) if (sorted[k].start < sorted[k - 1].end) return undefined;
  let out = '';
  let at = 0;
  // only lowercase a/an before a letter: "Child–Pugh A" and "a 34%" are left alone
  const join = (head: string, next: string) => {
    const m = head.match(/\b(an?)\s+$/);
    const w = next.trimStart();
    if (!m || !/^\p{L}/u.test(w)) return head + next;
    const want = /^[aeiou]/i.test(w) && !/^(?:uni|use|usu|eu|one\b)/i.test(w) ? 'an' : 'a';
    return head.slice(0, m.index) + want + head.slice(m.index! + m[1].length) + next;
  };
  for (const e of sorted) {
    out = join(out + claim.slice(at, e.start), e.text);
    at = e.end;
  }
  out = join(out, claim.slice(at));
  return out.replace(/\s{2,}/g, ' ').replace(/\s+([.,;)])/g, '$1').replace(/^\s+/, '');
}

/** Word-level diff for display: kept words, and each change as one deleted run followed by one inserted run. */
export function wordDiff(before: string, after: string): { kind: 'same' | 'del' | 'ins'; text: string }[] {
  const a = before.split(/\s+/).filter(Boolean);
  const b = after.split(/\s+/).filter(Boolean);
  const n = a.length;
  const m = b.length;
  const L = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ops: { kind: 'same' | 'del' | 'ins'; w: string }[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { ops.push({ kind: 'same', w: a[i++] }); j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) ops.push({ kind: 'del', w: a[i++] });
    else ops.push({ kind: 'ins', w: b[j++] });
  }
  while (i < n) ops.push({ kind: 'del', w: a[i++] });
  while (j < m) ops.push({ kind: 'ins', w: b[j++] });
  // a change is the run between two kept words: its deletions, then its insertions
  const out: { kind: 'same' | 'del' | 'ins'; text: string }[] = [];
  let k = 0;
  while (k < ops.length) {
    if (ops[k].kind === 'same') {
      const words: string[] = [];
      while (k < ops.length && ops[k].kind === 'same') words.push(ops[k++].w);
      out.push({ kind: 'same', text: words.join(' ') });
      continue;
    }
    const del: string[] = [];
    const ins: string[] = [];
    while (k < ops.length && ops[k].kind !== 'same') (ops[k].kind === 'del' ? del : ins).push(ops[k++].w);
    if (del.length) out.push({ kind: 'del', text: del.join(' ') });
    if (ins.length) out.push({ kind: 'ins', text: ins.join(' ') });
  }
  return out;
}
