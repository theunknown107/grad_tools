# Result import: document formats and measured accuracy

Measured 2026-12-24 with `tests/result-corpus-qa.mjs`.

**These are synthetic results.** Every document was drawn by Chromium. They show which
layouts and which kinds of damage break the reader. They do not say how often it is
right on students' own documents, and no such figure exists yet.

## Document formats

| Document            | What it prints                                                                                                                                 | Source                                                                                                                                                   |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Grade card (2022)   | Course code, title, credits, letter grade, credits earned; total credits earned, SGPA, and CGPA from the second semester. No marks.            | Official: [VTU B.E./B.Tech Regulations 2022](https://vtu.ac.in/wp-content/uploads/2023/05/Regulations-Clr-BE-BTECH-2022-611-02052023.pdf), 22OB 6.6, 6.9 |
| Provisional result  | Seat number, name, semester; subject code, subject name, internal, external, total, result, announced/updated date; a legend of result letters | Observed on copies shared publicly by students. Only the column layout was noted; no copy was saved. Not confirmed by an official VTU document           |
| Other marks layouts | Third-party pages describe extra credit, grade and SGPA columns, and disagree with each other about the result codes                           | [vtu-result.in](https://www.vtu-result.in/articles/reading-vtu-marksheet), unofficial. Not used for fixtures                                             |

Letter grades in the 2022 regulations: O 10 (90–100), A+ 9 (80–89), A 8 (70–79),
B+ 7 (60–69), B 6 (55–59), C 5 (50–54), P 4 (40–49), F 0. Others: DX, AU, AB, PP, NP, IC, W.
SGPA and CGPA are rounded to two decimals.

The regulations list what a grade card contains but print no specimen, so the
arrangement of the synthetic one is ours. No restricted portal was opened.

## Results

Correct values out of values printed. "Silent" is a wrong value with no warning beside it.

| Field           | Text PDF before | Text PDF now | Picture before | Picture now | Silent now |
| --------------- | --------------- | ------------ | -------------- | ----------- | ---------- |
| Seat number     | 8/8             | 8/8          | 1/8 \*         | 6/8         | 0          |
| Semester        | 51/57           | 51/57        | 11/64          | 41/64       | 0          |
| Subject code    | 55/57           | 51/57        | 3/64           | 46/64       | 0          |
| Title           | 7/57            | 50/57        | 1/64           | 42/64       | 3          |
| Internal marks  | 55/57           | 51/57        | 3/64           | 45/64       | 0          |
| External marks  | 55/57           | 51/57        | 3/64           | 45/64       | 0          |
| Total           | 55/57           | 51/57        | 3/64           | 45/64       | 0          |
| Result letter   | 55/57           | 51/57        | 2/64           | 41/64       | 0          |
| Usable for SGPA | 55/57           | 51/57        | 2/64           | 40/64       | 0          |

\* The first run used a seat number full of Zs, which is harder to read than a real one.

Text PDFs lost four rows on purpose. A page printing semesters 4 and 2 used to file all
of its rows under semester 4, without a warning. The second semester's rows are now
listed apart for the student to add by hand. The other two missing rows print `AB` or
`-` instead of a mark; they are listed as unreadable.

By picture:

| Picture                          | Correct values |
| -------------------------------- | -------------- |
| Clean image PDF                  | 64/65          |
| Screenshot cropped to the table  | 64/65          |
| Desktop screenshot               | 57/65          |
| Phone screenshot                 | 57/65          |
| Scan, turned 1.5° with noise     | 54/65          |
| Low-resolution screenshot        | 28/65          |
| Grey paper, faint print          | 27/65          |
| Soft photo, turned 2° with noise | 0/65, refused  |

**Credits, grades, SGPA and CGPA are not read from any document: 0 of 28 values on two
grade cards.** Credits for a marks card come from the course catalogue. A grade card is now
recognised by name, and the student is sent to the form that takes its SGPA.

Four real text PDFs held privately on the owner's machine gave the same reading before
and after these changes: 34 rows, all adding up. That is a regression check, not an
accuracy figure, because there are no expected values to score them against.

## What was wrong

1. Table borders made the recogniser read clean rows as noise. Borders are now painted out
   for a second reading, which is kept only if more rows add up.
2. A title centred against its row was split between two courses.
3. A second semester's rows were filed under the first.
4. A screenshot cropped to the table was refused although every row had been read.

## Known limits

- A two-line title centred against one line of marks can still be garbled in a picture.
- Soft photos and low-resolution screenshots mostly fail. They are refused or flagged.
- Real accuracy needs consented documents from several colleges, with values checked by hand.

## Running it

```bash
node tests/result-corpus-qa.mjs                 # everything, about three minutes
ONLY=scan PORT=4331 node tests/result-corpus-qa.mjs   # one group; use a port each to run several
CHANNEL=chrome ...                              # use installed Chrome
REAL=path/to/truth.json ...                     # your own documents, counts only
```

It exits 1 while any silent error remains, so today's three titles make it fail.
