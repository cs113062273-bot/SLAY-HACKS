# BibWarden

**Does the source say that?** BibWarden checks a manuscript's references and claims against the papers it cites, and suggests the smallest fix the source supports.

**[Open the app](https://cs113062273-bot.github.io/SLAY-HACKS/)** · desktop Chrome, no account, install or API key

![Home page: a sample sentence with the word "reduces" circled and the note "Cause or correlation?"](docs/images/home.png)

## Try it in 60 seconds

1. Click **Open the sample manuscript**.
2. Select the coffee claim. Lines tie each questioned phrase to the passage that answers it.
3. Open **Trace a citation** to follow a finding from a review to the study it credits.
4. Open **Review edits** and approve the changes you want.

| Check a claim | Trace a citation |
|---|---|
| ![A claim linked to its source passages, with a suggested correction](docs/images/claim.png) | ![A finding followed from the manuscript through a review to the original study](docs/images/trail.png) |

## What it does

- **Verifies every reference** field by field in Crossref, OpenAlex, Semantic Scholar, DataCite, Europe PMC and INSPIRE-HEP. It catches fabricated works, swapped authors, wrong DOIs and retracted papers.
- **Checks every claim against its source** and names what differs: direction, certainty, population, scope, outcome or effect size.
- **Suggests a fix** built from the source's own words and a few fixed wording rules, then checks the new sentence again. No text generator is involved.
- **Follows the citation back** to the original study when the cited paper only repeats its result.
- **Returns your own Word file** with each approved edit as a tracked change.

It reads PDF, Word, BibTeX, text and arXiv IDs.

## Results

| Test | BibWarden | Comparison |
|---|---|---|
| 104 hand-verified references (Badalova & Mayr 2026) | **F1 .971** | best of five published checkers: .644 |
| 825 held-out citations (HALLMARK v1.2) | **F1 .959**, no LLM | Claude Sonnet 4.6 .916, Claude Opus 4.7 .895, GPT-5.4 .815; a paid agent pipeline .986 |
| 831 held-out citations (HALLMARK v1.2.3) | F1 .937, no LLM | paper-preflight .949 |
| 14 unseen PDFs, chosen by a fixed rule | 772 of 778 references read, **93% verified**, 4.5% false alarms | paper-preflight: 58–65% verified |

Methods, all eight unseen-paper rounds and known limits: **[docs/EVALUATION.md](docs/EVALUATION.md)**

## How it works

1. **Parse** the document in the browser and link each citation to its reference.
2. **Match** title, authors, year, venue and identifier to a single published record.
3. **Retrieve** the relevant passages with BM25 and e5-small-v2 embeddings.
4. **Verify** the claim with a DeBERTa-v3 model we fine-tuned and compressed to 102 MB, so it runs in the tab without a GPU.
5. **Compare** claim and source on six dimensions. This step can overrule the model.

There is no server. The manuscript text stays on your device; only reference details go to the public indexes.

## Run locally

```bash
cd app
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in app/dist
```

| Folder | Contents |
|---|---|
| `app/src` | parser, index adapters, verification, claim checks, interface |
| `app/scripts` | benchmarks and browser tests |
| `ml` | verifier training, evaluation and ONNX export |
| `data` | benchmark inputs and judged results |

## License

© 2026, all rights reserved. You may read, build and run the project to evaluate it ([LICENSE](LICENSE)). Third-party models, fonts and libraries keep their own licenses ([notices](app/public/THIRD-PARTY-NOTICES.txt)).

Built for SLAY HACKS 2026.
