# HALLMARK evaluation

- **tool:** paper-preflight 1.0.0
- **entries scored:** 831
- **complete:** False

## Summary (main types; stress types reported separately)

| Mode | Precision | Recall | F1 | False-positive rate | Coverage |
|---|---|---|---|---|---|
| fabrication | 99.1% | 51.9% | 68.1% | 0.6% | 97.1% |
| any_issue | 98.4% | 91.1% | 94.6% | 1.9% | 97.1% |

## fabrication: outcomes by hallucination type

For VALID entries a flag is a false positive; for the others, clean is a miss.

| Type | Tier | n | Flagged | Clean | Abstained |
|---|---|---|---|---|---|
| VALID | – | 312 | 0.6% | 99.0% | 0.3% |
| fabricated_doi | 1 | 29 | 100.0% | 0.0% | 0.0% |
| future_date | 1 | 29 | 0.0% | 100.0% | 0.0% |
| nonexistent_venue | 1 | 37 | 0.0% | 100.0% | 0.0% |
| placeholder_authors | 1 | 33 | 87.9% | 6.1% | 6.1% |
| chimeric_title | 2 | 23 | 52.2% | 21.7% | 26.1% |
| hybrid_fabrication | 2 | 29 | 96.6% | 0.0% | 3.4% |
| merged_citation (stress) | 2 | 29 | 62.1% | 27.6% | 10.3% |
| partial_author_list (stress) | 2 | 31 | 3.2% | 96.8% | 0.0% |
| preprint_as_published | 2 | 29 | 0.0% | 100.0% | 0.0% |
| swapped_authors | 2 | 63 | 68.3% | 25.4% | 6.3% |
| wrong_venue | 2 | 34 | 0.0% | 100.0% | 0.0% |
| arxiv_version_mismatch (stress) | 3 | 45 | 4.4% | 95.6% | 0.0% |
| near_miss_title | 3 | 40 | 32.5% | 67.5% | 0.0% |
| plausible_fabrication | 3 | 68 | 89.7% | 0.0% | 10.3% |

## any_issue: outcomes by hallucination type

For VALID entries a flag is a false positive; for the others, clean is a miss.

| Type | Tier | n | Flagged | Clean | Abstained |
|---|---|---|---|---|---|
| VALID | – | 312 | 1.9% | 97.8% | 0.3% |
| fabricated_doi | 1 | 29 | 100.0% | 0.0% | 0.0% |
| future_date | 1 | 29 | 100.0% | 0.0% | 0.0% |
| nonexistent_venue | 1 | 37 | 97.3% | 2.7% | 0.0% |
| placeholder_authors | 1 | 33 | 93.9% | 0.0% | 6.1% |
| chimeric_title | 2 | 23 | 73.9% | 0.0% | 26.1% |
| hybrid_fabrication | 2 | 29 | 96.6% | 0.0% | 3.4% |
| merged_citation (stress) | 2 | 29 | 89.7% | 0.0% | 10.3% |
| partial_author_list (stress) | 2 | 31 | 93.5% | 6.5% | 0.0% |
| preprint_as_published | 2 | 29 | 100.0% | 0.0% | 0.0% |
| swapped_authors | 2 | 63 | 88.9% | 4.8% | 6.3% |
| wrong_venue | 2 | 34 | 88.2% | 11.8% | 0.0% |
| arxiv_version_mismatch (stress) | 3 | 45 | 93.3% | 6.7% | 0.0% |
| near_miss_title | 3 | 40 | 77.5% | 22.5% | 0.0% |
| plausible_fabrication | 3 | 68 | 89.7% | 0.0% | 10.3% |

# HALLMARK evaluation

- **tool:** BibWarden 6b9e7b2 (flag = flagged verdict, abstain = unchecked)
- **entries scored:** 831

## Summary (main types; stress types reported separately)

| Mode | Precision | Recall | F1 | False-positive rate | Coverage |
|---|---|---|---|---|---|
| any_issue | 96.6% | 88.9% | 92.6% | 4.2% | 95.9% |

## any_issue: outcomes by hallucination type

For VALID entries a flag is a false positive; for the others, clean is a miss.

| Type | Tier | n | Flagged | Clean | Abstained |
|---|---|---|---|---|---|
| VALID | – | 312 | 4.2% | 95.8% | 0.0% |
| fabricated_doi | 1 | 29 | 100.0% | 0.0% | 0.0% |
| future_date | 1 | 29 | 100.0% | 0.0% | 0.0% |
| nonexistent_venue | 1 | 37 | 78.4% | 21.6% | 0.0% |
| placeholder_authors | 1 | 33 | 100.0% | 0.0% | 0.0% |
| chimeric_title | 2 | 23 | 78.3% | 0.0% | 21.7% |
| hybrid_fabrication | 2 | 29 | 93.1% | 0.0% | 6.9% |
| merged_citation (stress) | 2 | 29 | 100.0% | 0.0% | 0.0% |
| partial_author_list (stress) | 2 | 31 | 100.0% | 0.0% | 0.0% |
| preprint_as_published | 2 | 29 | 100.0% | 0.0% | 0.0% |
| swapped_authors | 2 | 63 | 98.4% | 1.6% | 0.0% |
| wrong_venue | 2 | 34 | 97.1% | 2.9% | 0.0% |
| arxiv_version_mismatch (stress) | 3 | 45 | 91.1% | 8.9% | 0.0% |
| near_miss_title | 3 | 40 | 82.5% | 15.0% | 2.5% |
| plausible_fabrication | 3 | 68 | 67.6% | 0.0% | 32.4% |
