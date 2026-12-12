# Author-written compound claims (gold decompositions)

130 citing sentences from the **Citation-Integrity train split** (author-written, biomedical; no overlap with dev or test). The train split is used here only for its sentences: the claim-verification test sets stay untouched.

- `sample.json`: fixed-seed sample (seed 20261213) of single-sentence claims of 60–350 characters, citation leftovers removed. 90 match a compound cue (semicolon; ", while/whereas/but"; ", and" before a pronoun or determiner; "and" before a finding verb), 40 do not (natural single-assertion controls).
- `gold.json`: `parts_gold` lists the independent assertions; empty means one assertion (the sentence should not be split). 44 sentences are compounds (40 with a cue, 4 without).

A second, disjoint sample for confirmation (`sample-b.json`, `gold-b.json`, seed 20261214): 100 sentences (70 with a cue, 30 without), 33 compounds. It was annotated in the same session, also before any splitter ran on either set.

## Annotation guideline (written before annotating)

- Split only independent assertions: coordinated or contrasted clauses, and coordinated predicates that share a subject ("X reduces A and increases B").
- Do not split a list inside one predicate ("associated with A, B and C"; "influence not only A but also B"), verbs sharing one object ("traps and transports bacteria"), relative clauses or participial phrases.
- Each part carries everything that governs it in the sentence: negation, modality and hedges, numbers, population, time, conditions, the reporting frame ("Two studies show that…"). Pronouns and ellipsis are resolved minimally from the sentence.
- A clause that only points to context and asserts nothing checkable on its own ("Functional experiments also supported this finding", "is no different") is not a part.
- Truncated text is kept as printed.

## Provenance

Annotated by the development agent (Claude) on December 13, 2026 from the sentence text alone, before any splitter was run on these sentences. Not independent and not double-annotated: agreement with a second annotator is unknown.
