"""Small-model claim splitter: the Dense X Retrieval propositionizer (Flan-T5-large, 780M parameters), one arm of
data/claim_v2/DECOMPOSITION_PROTOCOL.md. Prompt and decoding as on its model card; an output that is not a JSON list
of at least two strings counts as no split, as does more than four parts (claimParts' limit).
"""
import json

import torch

NAME = "chentong00/propositionizer-wiki-flan-t5-large"
_model = None


def load():
    global _model
    if _model is None:
        from transformers import AutoModelForSeq2SeqLM, AutoTokenizer
        device = "cuda" if torch.cuda.is_available() else "cpu"
        tok = AutoTokenizer.from_pretrained(NAME)
        model = AutoModelForSeq2SeqLM.from_pretrained(NAME, dtype=torch.bfloat16 if device == "cuda" else torch.float32).to(device).eval()
        _model = (tok, model, device)
    return _model


def raw(claims, batch=16):
    tok, model, device = load()
    out = []
    for i in range(0, len(claims), batch):
        texts = [f"Title: . Section: . Content: {c.strip()}" for c in claims[i: i + batch]]
        enc = tok(texts, return_tensors="pt", padding=True).to(device)
        with torch.no_grad():
            gen = model.generate(**enc, max_new_tokens=256, do_sample=False, num_beams=1)
        out += tok.batch_decode(gen, skip_special_tokens=True)
    return out


def parse(text):
    try:
        parts = json.loads(text)
    except ValueError:
        return []
    if not isinstance(parts, list) or not all(isinstance(p, str) and p.strip() for p in parts):
        return []
    parts = [p.strip() for p in parts]
    return parts if 2 <= len(parts) <= 4 else []


def split_many(claims):
    return [parse(t) for t in raw(claims)]
