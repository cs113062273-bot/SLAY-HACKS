/**
 * Split a compound citing sentence into the separate assertions it makes, so that each can be scored on the
 * same passages. Conservative: only clause boundaries with their own subject are split ("…; …",
 * "…, while/whereas/but …", "… and it/they/the …"). Shared-subject coordination ("X improves A and reduces B")
 * stays whole, because splitting it would need the subject repeated.
 */
const BOUNDARY = /;\s+|,\s+(?:while|whereas|but)\s+|,?\s+(?:and|but)\s+(?=(?:it|they|this|these|that|those|we|he|she|its|their|such|the|a|an)\s)/gi;

export function claimParts(claim: string): string[] {
  const text = claim.replace(/\s+/g, ' ').trim();
  const pieces = text.split(BOUNDARY).map((p) => p.trim().replace(/^[,;:\s]+|[,;:\s]+$/g, '')).filter(Boolean);
  const words = (s: string) => s.split(/\s+/).filter((w) => /\p{L}{2,}/u.test(w)).length;
  // every part must still be a statement: five or more words, and the split must leave at least two of them
  // (and a verb form: "the effect of X and the effect of Y" is one noun phrase, not two assertions)
  const verb = new RegExp(String.raw`\b(?:is|are|was|were|be|been|has|have|had|can|could|may|might|will|would|should|does|do|did)\b|\b\p{L}{3,}(?:ed|es|s)\b`, 'iu');
  if (pieces.length < 2 || pieces.length > 4 || pieces.some((p) => words(p) < 5 || !(verb.test(p) || /^(?:it|they|we|he|she|this|these|those) /i.test(p)))) return [];
  return pieces.map((p) => {
    const s = p.charAt(0).toUpperCase() + p.slice(1);
    return /[.!?]$/.test(s) ? s : `${s}.`;
  });
}
