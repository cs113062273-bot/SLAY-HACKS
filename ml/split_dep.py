"""Dependency-parse claim splitter, arms of data/claim_v2/DECOMPOSITION_PROTOCOL.md and DECOMPOSITION_V2_PROTOCOL.md.
The parser is spaCy en_core_web_sm by default; use("en_core_sci_md") switches to scispaCy's biomedical parser (GENIA,
UD-style trees where a copular clause is headed by its predicate, "X is effective": head "effective" with "is" as cop).

A sentence is split where the parser finds coordinated or contrasted clauses that each have a finite verb:
  - a verb conjoined to the main verb, or joined by a semicolon (parataxis), or an adverbial clause opened by
    "while"/"whereas"; it keeps its own subject, or takes the main verb's subject when it has none
    ("X reduces A and increases B" -> "X reduces A." + "X increases B.")
  - the same inside a that-clause, which keeps its reporting frame ("Smith showed that ...").
Each part must have a subject and at least three words, or the sentence stays whole (as in claimParts).
Developed on SciFact train claims only.
"""
import spacy

_nlp = None
_model = "en_core_web_sm"
SUBJ = {"nsubj", "nsubjpass", "nsubj:pass", "expl", "csubj"}
CONTRAST = {"while", "whereas"}


def use(model):
    global _nlp, _model
    _model, _nlp = model, None


def nlp():
    global _nlp
    if _nlp is None:
        if _model.startswith("en_core_sci"):
            # scispaCy 0.5.4 configs store booleans as strings, which spaCy 3.8 rejects; NER is not needed
            _nlp = spacy.load(_model, exclude=["ner"], config={"components.tok2vec.model.embed.include_static_vectors": _model.endswith(("md", "lg"))})
        else:
            _nlp = spacy.load(_model)
    return _nlp


def is_clause_verb(t):
    if any(c.dep_ == "cop" for c in t.children):
        return True
    return t.pos_ in {"VERB", "AUX"} and (t.tag_ not in {"VBG", "TO"} or any(c.dep_ == "aux" for c in t.children))


def subject(t):
    return next((c for c in t.children if c.dep_ in SUBJ), None)


def heads(verb):
    """the clauses coordinated with verb: (head, own subject or None)"""
    out = []
    for c in verb.children:
        if c.dep_ in {"conj", "parataxis"} and is_clause_verb(c):
            out.append(c)
            out += heads(c)
        elif c.dep_ == "advcl" and is_clause_verb(c) and any(m.dep_ == "mark" and m.lower_ in CONTRAST for m in c.children):
            out.append(c)
    return out


def span_text(tokens):
    toks = sorted(tokens, key=lambda t: t.i)
    # trim connectives and punctuation at the edges
    while toks and (toks[0].dep_ in {"cc", "punct", "mark"} and toks[0].lower_ in {"and", "but", "while", "whereas", ",", ";", "so"}):
        toks = toks[1:]
    while toks and (toks[-1].dep_ == "cc" or toks[-1].is_punct and toks[-1].text not in ")]"):
        toks = toks[:-1]
    return "".join(t.text_with_ws for t in toks).strip()


def split_at(verb, frame=""):
    hs = heads(verb)
    if not hs:
        return None
    clause_heads = [verb] + hs
    main_subj = subject(verb)
    parts = []
    for h in clause_heads:
        excluded = set()
        for o in clause_heads:
            if o is h:
                continue
            # a clause's own span excludes every other coordinated clause, including those attached below it
            if o in h.subtree or h is verb:
                excluded |= {x.i for x in o.subtree}
        toks = [t for t in h.subtree if t.i not in excluded]
        text = span_text(toks)
        if h is not verb and subject(h) is None:
            # a shared subject only when the verb follows its connective directly ("… and increases B"); words in
            # between that the parser hung elsewhere ("… and siRNA knockdown of A20 slows …") mean a misparse
            before = [t for t in h.doc[: h.i] if t.dep_ in {"cc", "punct", "mark"} and t.i < h.i]
            gap = h.doc[before[-1].i + 1: h.i] if before else h.doc[h.i: h.i]
            if any(t.dep_ not in {"aux", "auxpass", "advmod", "neg"} for t in gap):
                return None
            if main_subj is None or any(c.dep_ in {"aux", "auxpass"} for c in verb.children) and h.tag_ in {"VBN"}:
                return None
            text = span_text(list(main_subj.subtree)) + " " + text
        elif h is not verb and subject(h) is not None and subject(h).lower_ in {"it", "they", "this", "these", "that", "which"}:
            return None
        parts.append(frame + text)
    return parts


def has_clause(text):
    d = nlp()(text)
    return any(is_clause_verb(t) and subject(t) is not None for t in d)


def split(claim):
    text = claim.strip().rstrip(".")
    # the small parser rarely treats a semicolon as a clause boundary: segment there first (outside brackets)
    pieces, depth, start = [], 0, 0
    for i, ch in enumerate(text):
        depth += ch in "([" and 1 or ch in ")]" and -1 or 0
        if ch == ";" and depth == 0:
            pieces.append(text[start:i].strip())
            start = i + 1
    pieces.append(text[start:].strip())
    if len(pieces) > 1:
        if not all(has_clause(p) for p in pieces):
            return []
        out = []
        for p in pieces:
            out += split_one(p) or [p[0].upper() + p[1:] + "."]
        return out if 2 <= len(out) <= 4 else []
    return split_one(text)


def split_one(text):
    doc = nlp()(text)
    if len(list(doc.sents)) != 1:
        return []
    root = next(t for t in doc if t.dep_ == "ROOT")
    parts = split_at(root)
    if parts is None:
        # "Smith showed that X ... and Y ...": split inside the complement clause and keep the frame
        comp = next((c for c in root.children if c.dep_ == "ccomp" and is_clause_verb(c)), None)
        if comp is None or comp.i < root.i:
            return []
        start = min(t.i for t in comp.subtree)
        frame = doc[: start].text + " "
        if not any(t.lower_ == "that" for t in doc[root.i: start]):
            return []
        parts = split_at(comp, frame)
        if parts is None:
            return []
        # whatever follows the complement clause applies to every part only if nothing does
        if max(t.i for t in comp.subtree) < len(doc) - 1 and not doc[-1].is_punct:
            return []
    words = lambda s: sum(any(ch.isalpha() for ch in w) for w in s.split())
    if not 2 <= len(parts) <= 4 or any(words(p) < 3 for p in parts):
        return []
    for p in parts:
        d = nlp()(p)
        r = next(t for t in d if t.dep_ == "ROOT")
        if subject(r) is None and not any(subject(t) for t in d):
            return []
    return [p[0].upper() + p[1:] + ("" if p.endswith(".") else ".") for p in parts]
