# Document benchmark: corpus and ground truth

The documents, expected values and scoring rules behind
[the engine benchmark](PYTHON_VS_TYPESCRIPT_DOCUMENT_BENCHMARK.md).

**Every document is synthetic.** No VTU region is numbered 9 and no VTU scheme issues a
`BQ` or `QS` code, so nothing here can match a real student or course. Scores on this
corpus show which layouts and which damage break a reader. They do not say how often it
is right on students' own documents.

## One source

[`tests/document-corpus/corpus.mjs`](../../tests/document-corpus/corpus.mjs) holds the
values. The pages are drawn from it and `ground-truth.json` is written from it, so a
picture and its expected values cannot disagree. The older 18-document set kept them
separately and scored some rows against the wrong value.

```bash
CHANNEL=chrome node tests/document-corpus/generate.mjs      # writes .qa/document-corpus
```

Images are byte-identical between runs on one machine and browser. PDFs differ only in
their dates.

## What a document can print

| Document             | Fields                                                                                                                              | Source                                                                                                                                                         |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Provisional result   | Seat number, semester; code, title, internal, external, total, result letter, date                                                  | Column layout seen on copies students have shared publicly. No copy was saved. No official VTU document confirms it                                            |
| Grade card, 2022     | Code, title, credits, letter grade, credits earned; total credits earned, SGPA, and CGPA from the second semester. **No marks**     | [VTU B.E./B.Tech Regulations 2022](https://vtu.ac.in/wp-content/uploads/2023/05/Regulations-Clr-BE-BTECH-2022-611-02052023.pdf), 22OB 6.x                      |
| Not a result         | Fee receipt, scheme of teaching, attendance report                                                                                  | Invented                                                                                                                                                       |

The regulations list a grade card's contents but show no specimen, so its arrangement here
is ours. Letter grades: O 10, A+ 9, A 8, B+ 7, B 6, C 5, P 4, F 0. SGPA is Σ(credits ×
points) / Σ credits, to two decimals. These are the 2022 rules; the corpus does not claim
them for other schemes.

## The two sets

| Set      | Documents | Purpose                                                                                                                                      |
| -------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| dev      | 40        | 36 results and grade cards, 4 other documents. Readers were developed against these                                                           |
| held out | 28        | Subjects, marks, typefaces, column widths and damage drawn at random from a fixed seed (20261224). No held-out document was used for tuning  |

One disclosure: the held-out **totals** were seen once, before the last changes to the
browser reader. Those changes were made on dev documents and one hand-drawn card. No
individual held-out document was opened to make them, but the set is not perfectly blind.

By kind, both sets together: 21 text PDFs, 9 image PDFs, 11 scans, 16 screenshots, 7 photos.

Dev covers the 2018, 2021, 2022 and 2025 code shapes, wrapped titles, tables without rules,
a serial-number column, external marks printed before internal, two pages, two semesters, no
semester, absent/withheld/not-eligible rows, marks printed as `AB` or `-`, a missing title
and total, skew, noise, faint print, grey paper, a sideways scan, phone and dark
screenshots, a cropped screenshot and low resolution.

## Scoring rules

[`score.mjs`](../../tests/document-corpus/score.mjs) scores every reader the same way.

| Term                          | Meaning                                                                                                        |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Correct                       | The exact printed value. Titles ignore case and repeated spaces                                                |
| Missing                       | Printed, but not read. Lowers recall                                                                           |
| Wrong                         | Read, but not what was printed. Lowers precision                                                               |
| **Silent** (unflagged)        | Wrong, on a row or field that carries no warning                                                               |
| Critical                      | Any field except the title                                                                                     |
| Unflagged critical error rate | Silent critical errors out of all critical values read                                                         |
| False acceptance              | A result accepted with at least one silent critical error, or a non-result taken for a result                  |
| Exact row match               | Every critical field on the row is right                                                                       |
| Exact document match          | Every row and every page-level field is right and nothing was invented                                         |
| Needs review or refused       | At least one warning, or no reading at all                                                                     |

A silent wrong mark, code or result letter is never counted as a success. A flagged one is
still counted as wrong; the flag only keeps it out of the silent column.

## Real documents

Four real result PDFs, their photographed versions and one timetable are kept on the
owner's machine. They are never committed or uploaded, and only counts are reported.
[`photos.mjs`](../../tests/document-corpus/photos.mjs) redraws a private PDF as a photo and
compares it with the PDF's own text layer:

```bash
CHANNEL=chrome REAL='a.pdf;b.pdf' node tests/document-corpus/photos.mjs
```
