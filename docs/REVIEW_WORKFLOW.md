# Desktop review workflow

A scripted desktop comparison used the same three BibTeX entries and the same local index records in both arms. One original year was wrong. The unassisted arm inspected each record, edited the original bibliography and saved it. The BibWarden arm pasted the same bibliography, ran the audit, approved the identified year and downloaded the result. Both outputs were compared byte for byte against the same corrected file.

| Scripted route | Correct findings | Correct edits | Unintended edits | Entries retained | Actions | Elapsed |
|---|---:|---:|---:|---:|---:|---:|
| Unassisted | 1 | 1 | 0 | 3 | 6 | 713 ms |
| BibWarden | 1 | 1 | 0 | 3 | 5 | 132 ms |

An action is one paste, record opening, edit, approval, menu click or save. These times describe one automated run on local fixtures, with no external network or reading and reasoning delays.

```console
cd app
npx tsx scripts/review-task-e2e.ts ../.runs/review-workspace-shots
```

## ResNet manuscript with 50 references

The scripted desktop pilot used the original ResNet arXiv PDF. BibWarden parsed the PDF, replayed previously recorded index responses, and presented its review queue. The unassisted script inspected all 50 corresponding records and edited the same pre-review bibliography. Both scripts were given the expected correction at reference 50 and checked every exported field. Four distinct lookups had no recorded response. The unassisted arm was given the reference list and candidate records, so its time excludes extracting the bibliography and finding the publications. [Original manuscript](https://arxiv.org/abs/1512.03385)

| Scripted route | Records inspected | Correct edits | Unintended edits | Entries retained | Actions | Elapsed |
|---|---:|---:|---:|---:|---:|---:|
| Unassisted | 50 | 1 | 0 | 50 | 52 | 1,331 ms |
| BibWarden | 2 flagged | 1 | 0 | 50 | 8 | 1,701 ms |

Reference 50 has an extra word in the title, confirmed against the publication. Reference 48 is a false alarm for this task. The 2010 conference article exists, and the software authors explicitly prescribe the 2008 citation that the manuscript uses. Both exports preserve 2008. The assisted path includes 1,514 ms to parse and audit the PDF. The unassisted script edited and saved the BibTeX in a browser text editor. Timing measures one scripted replay while the claim benchmark was running on the same host. [Zeiler and Fergus publication](https://doi.org/10.1007/978-3-319-10590-1_53), [VLFeat recommended citation](https://www.vlfeat.org/)

```console
cd app
npx tsx scripts/review-pdf-pilot.ts ../data/pdfs/resnet_1512.03385.pdf ../data/cache/http.json ../.runs/resnet-review.json
```
