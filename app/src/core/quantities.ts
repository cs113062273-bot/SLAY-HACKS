type Quantity = { key: string; label: string; value: number; display: string; direction?: 'up' | 'down' };

const words = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const number = /\b\d+(?:\.\d+)?\b|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve/;
const scope = new RegExp(
  '\\b(?:across|over|on|in|among)\\s+(' + number.source + ')\\s+(datasets?|cohorts?|trials?|sites?|participants?|patients?)\\b',
  'gi',
);
const relativeChange = /\b(increas(?:e|ed|es)|decreas(?:e|ed|es)|reduc(?:e|ed|es)|improv(?:e|ed|es))\s+([a-z][-a-z ]{1,42}?)\s+by\s+(\d+(?:\.\d+)?)\s*(percentage points?\b|percent\b|%)/gi;

function extract(text: string): Quantity[] {
  const rows: Quantity[] = [];
  for (const match of text.matchAll(relativeChange)) {
    const [, verb, phrase, amount, unit] = match;
    if (/\b(?:not|never)\s+$/i.test(text.slice(Math.max(0, match.index - 10), match.index))) continue;
    const metric = phrase.trim().toLowerCase().replace(/^the\s+/, '').replace(/\s+/g, ' ');
    if (/\b(?:but|and|or|with|from|between|in|while)\b/.test(metric)) continue;
    const direction = verb.toLowerCase().startsWith('increas') ? 'up' : /^(?:reduc|decreas)/i.test(verb) ? 'down' : undefined;
    const scale = /^percentage points?$/i.test(unit) ? ' percentage points' : '%';
    rows.push({ key: metric + scale, label: metric, value: Number(amount), display: amount + scale + (direction ? ' ' + direction : ''), direction });
  }
  for (const [, amount, classOf] of text.matchAll(scope)) {
    const label = classOf.toLowerCase().replace(/s$/, '');
    const value = /^\d/.test(amount) ? Number(amount) : words.indexOf(amount.toLowerCase());
    rows.push({ key: 'scope:' + label, label: label + ' count', value, display: amount + ' ' + classOf });
  }
  return rows;
}

/** Compare quantities tied to the same named metric and scale in the claim and the displayed evidence. */
export function compareQuantities(claim: string, passages: { text: string; page?: number }[]) {
  const claimed = extract(claim);
  if (!claimed.length) return [];
  const observed = passages.flatMap((p, i) => extract(p.text).map((q) => ({ q, passage: i + 1, page: p.page })));
  return claimed.map((c) => ({
    label: c.label,
    claimValue: c.display,
    observations: observed.filter(({ q }) => q.key === c.key).map(({ q, passage, page }) => ({
      value: q.display,
      differs: c.value !== q.value || (!!c.direction && !!q.direction && c.direction !== q.direction),
      passage,
      page,
    })),
  }));
}
