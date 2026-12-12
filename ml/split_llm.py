"""Local LLM claim splitter (teacher arm of data/claim_v2/DECOMPOSITION_V2_PROTOCOL.md).

Qwen3-4B-Instruct-2507, 4-bit NF4 on the GPU, greedy decoding. The prompt states the annotation guideline of
data/claim_v2/natural-compounds/README.md and gives worked examples written for this prompt (none taken from any
evaluation set). The model answers with a JSON list of assertions, or [] for a single assertion.
`guarded`: a split is kept only if the original sentence entails every part (fidelity.NLI); otherwise no split.
"""
import json
import re

import torch

NAME = "Qwen/Qwen3-4B-Instruct-2507"

GUIDE = """You split a sentence from a scientific paper into the independent factual assertions it makes, so that each can be checked against a cited source on its own.

Rules:
- Split only independent assertions: coordinated or contrasted clauses ("A; B", "A, while B", "A, and B"), and coordinated predicates that share a subject ("X reduces A and increases B").
- Do NOT split a list inside one predicate ("X is associated with A, B and C", "X influences not only A but also B"), verbs that share one object ("traps and transports bacteria"), relative clauses or participial phrases.
- Every part must carry everything in the sentence that governs it: negation, hedges and modal verbs (may, could, suggests), numbers, the population or model (mice, patients), time, conditions, and reporting frames ("Two studies show that ...").
- Resolve pronouns and ellipsis from the sentence. Copy the sentence's own words; do not add facts, do not generalise, do not drop qualifiers.
- A clause that only points to context and asserts nothing checkable on its own ("this was also supported", "is no different") is not a part.
- If the sentence makes one assertion, answer [].

Answer with a JSON list of strings and nothing else."""

EXAMPLES = [
    ("Statin therapy lowered LDL cholesterol in older adults; however, it did not reduce cardiovascular events.",
     ["Statin therapy lowered LDL cholesterol in older adults.", "Statin therapy did not reduce cardiovascular events in older adults."]),
    ("Knockdown of GENE1 may impair migration of breast cancer cells and increases their sensitivity to cisplatin by about 40%.",
     ["Knockdown of GENE1 may impair migration of breast cancer cells.", "Knockdown of GENE1 increases the sensitivity of breast cancer cells to cisplatin by about 40%."]),
    ("Chronic sleep loss is associated with obesity, hypertension and type 2 diabetes in adolescents.", []),
    ("Two cohort studies reported that coffee intake was linked to lower liver enzyme levels, whereas tea intake showed no association.",
     ["Two cohort studies reported that coffee intake was linked to lower liver enzyme levels.", "Two cohort studies reported that tea intake showed no association with liver enzyme levels."]),
    ("The protein, which is expressed mainly in neurons, binds RNA through its zinc-finger domain.", []),
    ("In 2019, malaria caused 409,000 deaths, and most of these deaths occurred in children under five.",
     ["In 2019, malaria caused 409,000 deaths.", "In 2019, most malaria deaths occurred in children under five."]),
]

_model = None


def load():
    global _model
    if _model is None:
        from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig
        tok = AutoTokenizer.from_pretrained(NAME)
        tok.padding_side = "left"
        q = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_compute_dtype=torch.bfloat16)
        model = AutoModelForCausalLM.from_pretrained(NAME, quantization_config=q, device_map="cuda:0").eval()
        _model = (tok, model)
    return _model


def messages(sentence):
    m = [{"role": "system", "content": GUIDE}]
    for s, parts in EXAMPLES:
        m += [{"role": "user", "content": s}, {"role": "assistant", "content": json.dumps(parts, ensure_ascii=False)}]
    return m + [{"role": "user", "content": sentence.strip()}]


def raw(sentences, batch=8):
    tok, model = load()
    out = []
    for i in range(0, len(sentences), batch):
        prompts = [tok.apply_chat_template(messages(s), tokenize=False, add_generation_prompt=True) for s in sentences[i: i + batch]]
        enc = tok(prompts, return_tensors="pt", padding=True).to(model.device)
        with torch.no_grad():
            gen = model.generate(**enc, max_new_tokens=400, do_sample=False, pad_token_id=tok.pad_token_id or tok.eos_token_id)
        out += tok.batch_decode(gen[:, enc["input_ids"].shape[1]:], skip_special_tokens=True)
    return out


def parse(text):
    m = re.search(r"\[.*\]", text, re.S)
    if not m:
        return []
    try:
        parts = json.loads(m.group(0))
    except ValueError:
        return []
    if not isinstance(parts, list) or not all(isinstance(p, str) and p.strip() for p in parts):
        return []
    parts = [p.strip() for p in parts]
    return parts if 2 <= len(parts) <= 4 else []


def split_many(sentences):
    return [parse(t) for t in raw(sentences)]


def guard(sentences, splits, nli, threshold=0.5):
    """keep a split only when the sentence entails every part"""
    pairs = [(s, p) for s, ps in zip(sentences, splits) for p in ps]
    ent = iter(nli.entail(pairs))
    out = []
    for ps in splits:
        scores = [next(ent) for _ in ps]  # consume every score, even after a failing one
        out.append(ps if all(v >= threshold for v in scores) else [])
    return out
