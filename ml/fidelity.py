"""Semantic fidelity of claim decompositions (data/claim_v2/DECOMPOSITION_V2_PROTOCOL.md).

Word overlap alone accepts "X does not reduce mortality" -> "X reduces mortality". Three checks go further:
  markers   per category (negation, modality, number, population, time, causality, direction/comparison, condition):
            the parts covering a gold assertion must carry exactly its markers, none dropped and none added
  nli       bidirectional entailment between each gold assertion and the parts covering it
            (DeBERTa-v3-large trained on MNLI, FEVER, ANLI, LingNLI and WANLI)
  grounded  every produced part is entailed by the original sentence (no part says more, or other, than the sentence)
"""
import re
from collections import Counter

import torch

NLI_MODEL = "MoritzLaurer/DeBERTa-v3-large-mnli-fever-anli-ling-wanli"

MARKERS = {
    "negation": r"\b(?:not|no|never|none|neither|nor|without|cannot|fail(?:s|ed)? to|lack(?:s|ed|ing)?|absence|absent|unable)\b|n't\b",
    "modality": r"\b(?:may|might|could|can|would|should|must|possibl[ey]|potential(?:ly)?|likely|unlikely|probabl[ey]|appears?|appeared|seems?|seemed|suggests?|suggested|postulated|proposed|hypothesi[sz]ed|putative)\b",
    "number": r"(?<![\w.])\d+(?:[.,]\d+)?(?:\s*%)?",
    "population": r"\b(?:mice|mouse|murine|rats?|humans?|human|patients?|women|men|children|child|adults?|infants?|elderly|older|younger|cells?|in vitro|in vivo|animals?|participants?|individuals?|people|subjects?|primates?|macaques?|hamsters?|rodents?|volunteers?)\b",
    "time": r"\b(?:(?:19|20)\d\d|days?|weeks?|months?|years?|hours?|before|after|during|since|until|earlier|later|prior|follow-up|long-term|short-term|chronic|acute)\b",
    "causality": r"\b(?:caus\w*|lead(?:s|ing)? to|led to|result(?:s|ed|ing)? in|due to|because|induc\w*|trigger\w*|associat\w*|correlat\w*|link(?:s|ed)?|predict\w*|contribut\w*|responsible|mediat\w*|depend\w*|determin\w*)\b",
    "direction": r"\b(?:more|less|fewer|higher|lower|greater|smaller|larger|than|compared|versus|vs|rather|increas\w*|decreas\w*|reduc\w*|elevat\w*|improv\w*|wors\w*|enhanc\w*|inhibit\w*|suppress\w*|promot\w*|prevent\w*|protect\w*|block\w*|attenuat\w*|rais\w*|rise|rises|rose|risen|declin\w*|loss|gain\w*|up-?regulat\w*|down-?regulat\w*)\b",
    "condition": r"\b(?:if|when|unless|only|whether|under|upon|where|depending|in the (?:presence|absence) of|in response to|in case of|in patients with)\b",
}
_RX = {k: re.compile(v, re.I) for k, v in MARKERS.items()}


STEMMED = {"direction", "causality", "modality"}


def _norm(kind, token):
    t = token.lower().replace(" ", "")
    if kind in STEMMED:
        t = re.sub(r"^(?:lead(?:s|ing)?|led)to$", "leadto", t)
        return t[:5]  # inflection is not a change of meaning: reduce / reduces / reduced
    return t


def markers(text):
    t = text.replace("–", "-")
    return {k: Counter(_norm(k, m.group(0)) for m in rx.finditer(t)) for k, rx in _RX.items()}


def marker_issues(gold, parts):
    """categories in which the parts (together) drop or add markers of the gold assertion"""
    g = markers(gold)
    covered = {k: Counter() for k in MARKERS}
    for p in parts:
        for k, c in markers(p).items():
            covered[k] |= c  # a marker repeated across parts (a shared frame) counts once
    issues = {}
    for k in MARKERS:
        dropped, added = g[k] - covered[k], covered[k] - g[k]
        if dropped or added:
            issues[k] = {"dropped": sorted(dropped.elements()), "added": sorted(added.elements())}
    return issues


class NLI:
    def __init__(self, device=None):
        from transformers import AutoModelForSequenceClassification, AutoTokenizer
        self.device = device or ("cuda" if torch.cuda.is_available() else "cpu")
        self.tok = AutoTokenizer.from_pretrained(NLI_MODEL)
        self.model = AutoModelForSequenceClassification.from_pretrained(NLI_MODEL, dtype=torch.float16 if self.device == "cuda" else torch.float32).to(self.device).eval()
        self.ent = {v.lower(): k for k, v in self.model.config.id2label.items()}["entailment"]
        self.cache = {}

    @torch.no_grad()
    def entail(self, pairs, batch=16):
        """P(entailment) for (premise, hypothesis) pairs"""
        todo = [p for p in dict.fromkeys(pairs) if p not in self.cache]
        for i in range(0, len(todo), batch):
            chunk = todo[i: i + batch]
            enc = self.tok([a for a, _ in chunk], [b for _, b in chunk], truncation=True, max_length=512, padding=True, return_tensors="pt").to(self.device)
            probs = torch.softmax(self.model(**enc).logits.float(), -1)[:, self.ent].tolist()
            self.cache.update(zip(chunk, probs))
        return [self.cache[p] for p in pairs]


def words(text):
    return [w for w in re.findall(r"[a-z0-9]+", text.lower()) if len(w) >= 3]


def align(parts, gold):
    """assign each produced part to the gold assertion sharing the largest share of its words (None if it shares none)"""
    gsets = [set(words(g)) for g in gold]
    out = []
    for p in parts:
        w = words(p)
        share = [sum(x in g for x in w) / max(1, len(w)) for g in gsets]
        k = max(range(len(gold)), key=lambda i: share[i]) if gold else None
        out.append(k if k is not None and share[k] > 0 else None)
    return out


def assess(sentence, parts, gold, nli, threshold=0.5):
    """Judge one splitter output against the gold decomposition.

    gold == []  : one assertion; correct only if the splitter returns no parts.
    gold != []  : correct ("faithful") only if every part aligns to a gold assertion, every gold assertion is covered,
                  the covering parts carry exactly its markers, and they and the assertion entail each other.
    grounded    : share of produced parts entailed by the original sentence (reported for every output).
    """
    res = {"split": bool(parts), "n_parts": len(parts)}
    if parts:
        ent = nli.entail([(sentence, p) for p in parts])
        res["ungrounded"] = [p for p, e in zip(parts, ent) if e < threshold]
    else:
        res["ungrounded"] = []
    if not gold:
        res["correct"] = not parts
        return res
    if not parts:
        res.update(correct=False, recovered=False, reason="not split")
        return res
    where = align(parts, gold)
    groups = {k: [p for p, w in zip(parts, where) if w == k] for k in range(len(gold))}
    res["recovered"] = None not in where and all(groups.values())
    issues = {}
    nli_ok = True
    if res["recovered"]:
        for k, g in enumerate(gold):
            mi = marker_issues(g, groups[k])
            if mi:
                issues[k] = mi
            joined = " ".join(groups[k])
            fwd = nli.entail([(g, p) for p in groups[k]])
            back = nli.entail([(joined, g)])[0]
            if min(fwd) < threshold or back < threshold:
                nli_ok = False
    res["marker_issues"] = issues
    res["nli_equivalent"] = bool(res["recovered"]) and nli_ok
    res["correct"] = bool(res["recovered"]) and not issues and nli_ok
    if not res["correct"]:
        res["reason"] = "misaligned" if not res["recovered"] else ("markers" if issues else "nli")
    return res
