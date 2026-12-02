# Desktop review workflow

A scripted desktop comparison used the same three BibTeX entries and the same local index records in both arms. One original year was wrong. The unassisted arm inspected each record, edited the original bibliography and saved it. The Veracite arm pasted the same bibliography, ran the audit, approved the identified year and downloaded the result. Both outputs were compared byte for byte against the same corrected file.

| Scripted route | Correct findings | Correct edits | Unintended edits | Entries retained | Actions | Elapsed |
|---|---:|---:|---:|---:|---:|---:|
| Unassisted | 1 | 1 | 0 | 3 | 6 | 713 ms |
| Veracite | 1 | 1 | 0 | 3 | 5 | 132 ms |

An action is one paste, record opening, edit, approval, menu click or save. These times describe one automated run on local fixtures, with no external network or reading and reasoning delays.

```console
cd app
npx tsx scripts/review-task-e2e.ts ../.runs/review-workspace-shots
```
