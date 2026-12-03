type Relation = 'increase' | 'decrease' | 'improvement' | 'association' | 'causal';
type Significance = 'significant' | 'not significant';
type Measurement = {
  value: number;
  unit: string;
  interval?: { confidence: number; low: number; high: number };
};
type Conditions = { population?: string; count?: number; time?: string; comparator?: string; setting?: string };

export interface ClaimFrame {
  subject: string;
  metric: string;
  relation: Relation;
  negated: boolean;
  measure?: Measurement;
  significance?: Significance;
  conditions: Conditions;
}

export interface BoundObservation {
  passage: number;
  page?: number;
  frame: ClaimFrame;
  differences: string[];
  status: 'aligned' | 'conflict' | 'related';
}

export interface AlignmentRow {
  claim: ClaimFrame;
  observations: BoundObservation[];
}

const cardinal: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const scale = /^(?:([0-9]+(?:\.[0-9]+)?)\s*(percentage points?\b|percent\b|%)|([0-9]+(?:\.[0-9]+)?)\/([0-9]+(?:\.[0-9]+)?))(?!\d)/i;
const ratio = /^\s*\(?(HR|OR|RR|hazard ratio|odds ratio|relative risk|risk ratio)\b\s*(?:=|:|of\b)?\s*(\d+(?:\.\d+)?)/i;
const ratioUnits: Record<string, string> = { hr: 'HR', 'hazard ratio': 'HR', or: 'OR', 'odds ratio': 'OR', rr: 'RR', 'risk ratio': 'RR', 'relative risk': 'RR' };
const confidenceInterval = /\b(\d+(?:\.\d+)?)\s*%\s*(?:CI|confidence interval)\b\s*[:=]?\s*[([]?\s*(\d+(?:\.\d+)?)\s*(?:to|[-–—,])\s*(\d+(?:\.\d+)?)/i;
const endOfMetric = /\s+(?=(?:by|from|to)\s+\d|\(?(?:HR|OR|RR|hazard ratio|odds ratio|relative risk|risk ratio)\s*(?:[:=]|of\b)?\s*\d|(?:in|among|across|over|on)\s+(?:\d|one\b|two\b|three\b|four\b|five\b|six\b|seven\b|eight\b|nine\b|ten\b|(?:healthy|hospitalized|adult|pediatric)\b)|\d|compared (?:with|to)\b|versus\b|(?:at|after|during)\s+(?:\d|baseline\b|follow-up\b)|under\b|with p\s*[<=>])/i;

function normalize(value: string): string {
  return value.normalize('NFKC').toLowerCase().replace(/^(?:the|a|an)\s+/, '')
    .replace(/[‐‑–—]/g, '-').replace(/[\s.,;:]+$/g, '').replace(/\s+/g, ' ').trim();
}

function measurement(value: string): Measurement | undefined {
  const m = value.trim().match(scale);
  if (!m) return undefined;
  if (m[1]) return { value: Number(m[1]), unit: /^percentage point/i.test(m[2]) ? 'percentage points' : '%' };
  if (Number(m[4]) === 0) return undefined;
  return { value: 100 * Number(m[3]) / Number(m[4]), unit: '%' };
}

function statisticalEstimate(text: string): Measurement | undefined {
  const estimate = text.match(ratio);
  if (!estimate) return undefined;
  const [, unit, value] = estimate;
  const bounds = text.match(confidenceInterval);
  const interval = bounds && { confidence: Number(bounds[1]), low: Number(bounds[2]), high: Number(bounds[3]) };
  return {
    value: Number(value), unit: ratioUnits[unit.toLowerCase()],
    interval: interval && interval.low <= interval.high ? interval : undefined,
  };
}

function conditions(text: string): Conditions {
  const population = text.match(/\b(?:in|on|among|across)\s+(?:([0-9,]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+)?((?:(?:adult|older|young|male|female|pediatric|hospitalized|healthy)\s+)*(?:patients?|participants?|datasets?|cohorts?|trials?|mice|rats|adults?)(?:\s+with\s+[^,.;]{2,64}?)?)(?=$|[.,;]|\s+(?:at|after|versus|compared|during|under|in)\b)/i);
  const comparator = text.match(/\b(?:compared (?:with|to)|vs\.?|versus|relative to)\s+([^,.;]{2,64}?)(?=$|[.,;]|\s+(?:in|among|across|at|after|during|under)\b)/i)?.[1];
  const time = text.match(/\b(?:at|after|during|over)\s+(\d+(?:\.\d+)?\s+(?:hours?|days?|weeks?|months?|years?)|baseline|follow-up)\b/i)?.[1];
  const setting = text.match(/\bunder\s+([^,.;]{2,64}?)(?=$|[.,;]|\s+(?:in|among|across|at|after|during)\b)/i)?.[1];
  return {
    population: population && normalize(population[2]) || undefined,
    count: population?.[1] ? cardinal[population[1].toLowerCase()] ?? Number(population[1].replace(/,/g, '')) : undefined,
    comparator: comparator ? normalize(comparator) : undefined,
    time: time ? normalize(time) : undefined,
    setting: setting ? normalize(setting) : undefined,
  };
}

/** Bind a textual effect to its actor and endpoint within one clause. */
export function bindClaimEffects(text: string): ClaimFrame[] {
  const frames: ClaimFrame[] = [];
  for (const clause of text.split(/;(?!\s*(?:\d{2}%\s*)?CI\b)\s*|[\r\n]+|(?<=[.!?])\s+/i)) {
    const m = clause.trim().match(/^(.{2,75}?)\s+(?:(did not|does not|never)\s+)?(?:(significantly|statistically significantly)\s+)?(increas(?:e|ed|es)|decreas(?:e|ed|es)|reduc(?:e|ed|es)|improv(?:e|ed|es)|caus(?:e|ed|es)|(?:was |were |is |are )?associated with|correlated with)\s+(.+)$/i);
    if (!m) continue;
    const [, actor, negation, significant, predicate, tail] = m;
    if (/\b(?:if|may|might|could|possibly|unlikely|suggests?|reported|showed|found|observed|that)\b/i.test(actor)) continue;
    const subject = normalize(actor);
    const split = tail.split(endOfMetric, 2);
    const rawMetric = split[0]?.split(/[,.;]/, 1)[0] ?? '';
    const metric = normalize(rawMetric);
    if (!metric || metric.length > 72 || /\b(?:and|or|but|whether)\b/.test(metric)) continue;
    const rest = tail.slice(rawMetric.length);
    const amount = rest.match(/^\s+by\s+(.+)$/i)?.[1] ?? '';
    const verb = normalize(predicate);
    const relation = /associat|correlat/.test(verb) ? 'association' : /^caus/.test(verb) ? 'causal' : /^improv/.test(verb) ? 'improvement' : /^increas/.test(verb) ? 'increase' : 'decrease';
    frames.push({
      subject, metric, relation, negated: !!negation && !significant,
      measure: measurement(amount) ?? statisticalEstimate(rest),
      significance: significant ? negation ? 'not significant' : 'significant' : undefined,
      conditions: conditions(rest),
    });
  }
  return frames;
}

const different = (a: string | number | undefined, b: string | number | undefined) => a !== undefined && b !== undefined && a !== b;
const sameMeasure = (a?: Measurement, b?: Measurement) => a?.unit === b?.unit && a?.value === b?.value;

/** Score what these passages establish. Endpoint changes and unconfirmed conditions require review. */
export function compareClaimEffects(claim: string, passages: { text: string; page?: number }[]): AlignmentRow[] {
  const frames = bindClaimEffects(claim);
  if (!frames.length) return [];
  const evidence = passages.flatMap(({ text, page }, i) => bindClaimEffects(text).map((frame) => ({ frame, page, passage: i + 1 })));
  return frames.map((c) => ({
    claim: c,
    observations: evidence.flatMap(({ frame: e, page, passage }): BoundObservation[] => {
      if (e.subject !== c.subject) {
        if (e.metric !== c.metric || !c.measure || !sameMeasure(c.measure, e.measure)) return [];
        return [{ passage, page, frame: e, status: 'related', differences: ['Different subject'] }];
      }
      if (e.metric !== c.metric) {
        if (!c.measure || !sameMeasure(c.measure, e.measure)) return [];
        return [{ passage, page, frame: e, status: 'related', differences: ['Different endpoint'] }];
      }
      const relax: string[] = [];
      const conflicts: string[] = [];
      for (const [field, label] of [['comparator', 'Comparator'], ['population', 'Population'], ['time', 'Time point'], ['count', 'Sample size'], ['setting', 'Condition']] as const) {
        const x = c.conditions[field];
        const y = e.conditions[field];
        if (different(x, y)) relax.push(label + ' differs');
        else if (x !== undefined && y === undefined) relax.push(label + ' unspecified in passage');
        else if (y !== undefined && x === undefined && field !== 'count') relax.push(label + ' specified only in passage');
      }
      if (c.relation !== 'association' && e.relation === 'association') relax.push('Association only');
      else if (c.relation === 'increase' && e.relation === 'decrease' || c.relation === 'decrease' && e.relation === 'increase') conflicts.push('Opposite direction');
      else if (c.relation !== e.relation) relax.push('Different relation');
      if (c.measure && e.measure) {
        if (c.measure.unit !== e.measure.unit) relax.push('Different scale');
        else if (Math.abs(c.measure.value - e.measure.value) > 1e-7) conflicts.push('Different value');
        else if (c.measure.interval) {
          const [a, b] = [c.measure.interval, e.measure.interval];
          if (!b) relax.push('Confidence interval unspecified in passage');
          else if (a.confidence !== b.confidence || a.low !== b.low || a.high !== b.high) relax.push('Different confidence interval');
        }
      } else if (c.measure) relax.push('Value unspecified in passage');
      if (c.negated !== e.negated) {
        if (sameMeasure(c.measure, e.measure) && c.relation === e.relation) conflicts.push('Negation differs');
        else relax.push('Negation differs');
      }
      if (different(c.significance, e.significance)) conflicts.push('Significance differs');
      else if (c.significance && !e.significance) relax.push('Significance unspecified in passage');
      const status = relax.length ? 'related' : conflicts.length ? 'conflict' : 'aligned';
      return [{ passage, page, frame: e, status, differences: [...relax, ...conflicts] }];
    }),
  }));
}

/** Flag a direct, internally consistent discrepancy. Related evidence is still shown for human review. */
export function hasBoundConflict(rows: AlignmentRow[]): boolean {
  return rows.some(({ observations }) => observations.some((e) => e.status === 'conflict') && !observations.some((e) => e.status === 'aligned'));
}

export function boundReview(rows: AlignmentRow[]): 'review' | 'unclear' | undefined {
  if (hasBoundConflict(rows)) return 'review';
  if (rows.some(({ observations }) => observations.length > 0 && observations.every((e) => e.status === 'related'))) return 'unclear';
}
