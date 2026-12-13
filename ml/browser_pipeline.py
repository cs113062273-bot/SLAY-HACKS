"""The browser's claim pipeline in Python, step for step (app/src/core/bm25.ts, app/src/engine/rank.ts, ml.worker.ts),
with the same model files the site serves (app/public/models): BM25 as in bm25.ts (Lucene idf, query terms counted
once), stable ordering, the q8 e5-small-v2 ONNX embedder, reciprocal rank fusion, the longest ranked prefix that fits
512 tokens without truncation, and the q4 verifier.

Parity with the real TypeScript code is checked by scripts/parity-node.ts:
  python browser_pipeline.py parity --split dev --out ../.runs/parity/python.json   (writes ../.runs/parity/input.json)
  cd ../app && npx tsx scripts/parity-node.ts ../.runs/parity/input.json ../.runs/parity/node.json
  python browser_pipeline.py compare ../.runs/parity/python.json ../.runs/parity/node.json
"""
import argparse
import json
import math
import re
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / "app" / "public" / "models"
STOP = set("a an the of for and in on to with by from at via as is are was were be been this that these those it its into or than".split())
PREFILTER, TOPK, MAXLEN = 40, 5, 512


def bm_tokens(s):
    return [t for t in re.findall(r"[a-z0-9]+", s.lower()) if t not in STOP]


def bm25(query, docs, k1=1.5, b=0.75):
    D = [bm_tokens(d) for d in docs]
    N = len(D)
    avg = sum(len(d) for d in D) / max(1, N)
    df = {}
    for d in D:
        for t in dict.fromkeys(d):
            df[t] = df.get(t, 0) + 1
    q = list(dict.fromkeys(bm_tokens(query)))
    out = []
    for d in D:
        tf = {}
        for t in d:
            tf[t] = tf.get(t, 0) + 1
        s = 0.0
        for t in q:
            f = tf.get(t)
            if not f:
                continue
            n = df.get(t, 0)
            idf = math.log(1 + (N - n + 0.5) / (n + 0.5))
            s += (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * len(d)) / avg))
        out.append(s)
    return out


def desc(scores):
    """indices by descending score, ties in original order (JavaScript's stable sort)"""
    return sorted(range(len(scores)), key=lambda i: -scores[i])


def rrf(lists, k=60):
    out = [0.0] * len(lists[0])
    for s in lists:
        for r, i in enumerate(desc(s)):
            out[i] += 1 / (k + r + 1)
    return out


def _session(path):
    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    options.log_severity_level = 3
    session = ort.InferenceSession(str(path), options, providers=["CPUExecutionProvider"])
    return session, {t.name for t in session.get_inputs()}


class Pipeline:
    def __init__(self):
        self.etok = Tokenizer.from_file(str(MODELS / "e5-small-v2" / "tokenizer.json"))
        self.etok.enable_truncation(512)
        self.esess, self.enames = _session(MODELS / "e5-small-v2" / "onnx" / "model_quantized.onnx")
        self.vtok = Tokenizer.from_file(str(MODELS / "veracite-verifier" / "tokenizer.json"))
        self.vtok.no_truncation()
        self.vtok.no_padding()
        self.vsess, self.vnames = _session(MODELS / "veracite-verifier" / "onnx" / "model_q4.onnx")

    def embed(self, texts, query):
        prefix = "query: " if query else "passage: "
        enc = self.etok.encode_batch([prefix + t for t in texts])
        n = max(len(e.ids) for e in enc)
        pad = lambda rows: np.asarray([r + [0] * (n - len(r)) for r in rows], dtype=np.int64)
        feed = {"input_ids": pad([e.ids for e in enc]), "attention_mask": pad([e.attention_mask for e in enc]), "token_type_ids": pad([e.type_ids for e in enc])}
        h = self.esess.run(None, {k: v for k, v in feed.items() if k in self.enames})[0]
        m = feed["attention_mask"][..., None].astype(np.float32)
        v = (h * m).sum(1) / m.sum(1)
        return v / np.linalg.norm(v, axis=1, keepdims=True)

    def rank(self, claim, sents, prefilter=PREFILTER, topk=TOPK):
        """[(fused score, sentence index)] for the top `topk`, and the BM25 candidates"""
        bm_all = bm25(claim, sents)
        cand = desc(bm_all)[:prefilter]
        vecs = self.embed([sents[j] for j in cand], False)
        q = self.embed([claim], True)[0]
        fused = rrf([[bm_all[j] for j in cand], [float(np.dot(vecs[k], q)) for k in range(len(cand))]])
        order = desc(fused)
        return [(fused[k], cand[k]) for k in order][:topk], cand

    def length(self, claim, evidence):
        return len(self.vtok.encode(claim, evidence).ids)

    def choose(self, claim, sents, positions):
        """the longest prefix of the ranking that fits, read in source order: (evidence text, count)"""
        for count in range(len(positions), 0, -1):
            evidence = " ".join(sents[j] for j in sorted(positions[:count]))
            if self.length(claim, evidence) <= MAXLEN:
                return evidence, count
        return None, 0

    def verify(self, claim, evidence):
        e = self.vtok.encode(claim, evidence)
        feed = {"input_ids": [e.ids], "attention_mask": [e.attention_mask], "token_type_ids": [e.type_ids]}
        logits = self.vsess.run(None, {k: np.asarray(v, dtype=np.int64) for k, v in feed.items() if k in self.vnames})[0][0]
        ex = np.exp(logits - logits.max())
        return (ex / ex.sum()).tolist(), e.ids

    def check(self, claim, sents):
        order, cand = self.rank(claim, sents)
        top = [j for _, j in order]
        evidence, count = self.choose(claim, sents, top)
        probs, ids = self.verify(claim, evidence) if evidence is not None else (None, [])
        return {"cand": cand, "top": top, "count": count, "ids": ids, "probs": probs}


def model_label(p):
    acc, nacc, nei = p
    if acc >= 0.5 and acc >= nacc and acc >= nei:
        return "supported"
    return "review" if nacc + nei >= 0.98 else "unclear"


def parity(split, out):
    from ci_data import load
    from eval_atomic import app
    data = [x for x in load(split) if x["sents"]]
    items = [{"id": str(x["id"]), "claim": x["claim"], "sents": x["sents"]} for x in data]
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    (Path(out).parent / "input.json").write_text(json.dumps(items), encoding="utf-8")
    pipe = Pipeline()
    rows = []
    for n, x in enumerate(items):
        r = pipe.check(x["claim"], x["sents"])
        r["id"] = x["id"]
        r["modelLabel"] = model_label(r["probs"]) if r["probs"] else "unclear"
        rows.append(r)
        if n % 50 == 0:
            print(n, flush=True)
    # the final label adds the effect alignment from the TypeScript code (claimConfig.assessClaim)
    todo = [(r, x) for r, x in zip(rows, items) if r["probs"]]
    assessed = app("assess", [{"claim": x["claim"], "passages": [x["sents"][j] for j in r["top"][: r["count"]]], "probs": r["probs"]} for r, x in todo])
    for (r, _), a in zip(todo, assessed):
        r["label"] = a["label"]
    for r in rows:
        r.setdefault("label", "unclear")
    Path(out).write_text(json.dumps(rows), encoding="utf-8")


def compare(py_path, node_path):
    py = {r["id"]: r for r in json.loads(Path(py_path).read_text(encoding="utf-8"))}
    nd = {r["id"]: r for r in json.loads(Path(node_path).read_text(encoding="utf-8"))}
    ids = [i for i in py if i in nd]
    same = lambda key: sum(py[i][key] == nd[i][key] for i in ids)
    diffs = [max(abs(a - b) for a, b in zip(py[i]["probs"], nd[i]["probs"])) for i in ids if py[i]["probs"] and nd[i]["probs"]]
    rep = {
        "claims": len(ids),
        "bm25_candidates_identical": same("cand"),
        "top5_identical": same("top"),
        "passages_read_identical": sum(py[i]["top"][: py[i]["count"]] == nd[i]["top"][: nd[i]["count"]] for i in ids),
        "token_ids_identical": same("ids"),
        "prob_max_abs_diff": max(diffs) if diffs else None,
        "prob_mean_abs_diff": float(np.mean(diffs)) if diffs else None,
        "model_label_identical": same("modelLabel"),
        "final_label_identical": same("label"),
        "mismatches": [{"id": i, "py": {k: py[i][k] for k in ["top", "count", "label"]}, "node": {k: nd[i][k] for k in ["top", "count", "label"]}}
                       for i in ids if py[i]["top"] != nd[i]["top"] or py[i]["label"] != nd[i]["label"]][:20],
    }
    print(json.dumps(rep, indent=1))
    return rep


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("parity")
    p.add_argument("--split", default="dev")
    p.add_argument("--out", required=True)
    c = sub.add_parser("compare")
    c.add_argument("py")
    c.add_argument("node")
    c.add_argument("--out")
    a = ap.parse_args()
    if a.cmd == "parity":
        parity(a.split, a.out)
    else:
        rep = compare(a.py, a.node)
        if a.out:
            Path(a.out).write_text(json.dumps(rep, indent=1), encoding="utf-8")
