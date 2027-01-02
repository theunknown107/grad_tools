# Python or TypeScript for reading result documents

Measured 2026-12-24 on one Windows laptop, CPU only. Decision:
[DOCUMENT_PROCESSING_ENGINE_DECISION.md](../architecture/DOCUMENT_PROCESSING_ENGINE_DECISION.md).
Corpus and scoring rules: [DOCUMENT_PROCESSING_GROUND_TRUTH.md](DOCUMENT_PROCESSING_GROUND_TRUTH.md).

**The scores below are on synthetic documents.** The only real documents available are the
owner's four result PDFs and one timetable, reported separately at the end.

## Short answer

The old browser reader (Tesseract) lost clearly to Python. Python's two advantages were its
PaddleOCR networks and a table reader that uses the printed headings, and neither needs
Python: the same networks run in a browser. With both, the browser reader did better than
the Python one on this corpus, keeps documents on the device and costs nothing to host. It
replaced Tesseract.

| Both sets, 64 results             | Tesseract in the browser (before) | Python candidate | PaddleOCR in the browser (now) |
| --------------------------------- | --------------------------------- | ---------------- | ------------------------------ |
| Exact row match, dev / held out   | 54.9% / 55.9%                     | 93.5% / 80.2%    | **97.1% / 96.8%**              |
| Exact document match              | 25.0% / 10.7%                     | 50.0% / 32.1%    | **88.9% / 57.1%**              |
| Unflagged critical errors         | 28 / 1                            | 0 / 0            | 0 / 0                          |
| False acceptance                  | 7.4% / 5.9%                       | 0% / 0%          | 0% / 0%                        |
| Needs review or refused           | 72.2% / 57.1%                     | 27.8% / 39.3%    | 33.3% / 25.0%                  |
| Refused outright                  | 25.0% / 39.3%                     | 5.6% / 14.3%     | 0% / 0%                        |
| Non-results taken for a result    | 0 of 4                            | 0 of 4           | 0 of 4                         |

## The candidates

| Stage               | TypeScript, before                       | TypeScript, now                                             | Python                                            |
| ------------------- | ---------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------- |
| PDF text            | pdf.js                                   | pdf.js                                                      | PyMuPDF 2.3                                       |
| PDF page to picture | pdf.js canvas                            | pdf.js canvas                                               | PyMuPDF, 200 dpi                                  |
| Recognition         | tesseract.js 7, English model            | PP-OCRv4 detection and recognition, onnxruntime-web 1.31.1  | PP-OCRv4 through rapidocr-onnxruntime 1.4.4       |
| Upright and level   | Border-line heuristics, several passes   | Angles of the detected lines                                | Angles of the detected lines                      |
| Table rows          | Codes anchor rows, headings name columns | The same, plus missed cells read again on their own         | The same method, written separately               |
| Checks              | internal + external = total              | The same, plus SGPA recomputed from credits and grades      | The same as the browser now                       |

**Two things changed at once in the browser: the recogniser and the table reader.** Text
PDFs use no recogniser, so their gain (59.5% to 97.5% of rows, 14 silent errors to 0) is all
table reader. For pictures the split was not measured on results. Timetable photos do
separate them, because the timetable reader did not change: on a made-up timetable the new
recogniser read 34 of 34 classes from a small picture against 20, and 24 of 28 from a photo
with wrapped cells against 4.

Python dependencies are pinned in
[`requirements.txt`](../../tests/document-corpus/python/requirements.txt), with install steps.

Considered and not run: `pdfplumber` (installed; it adds nothing where PyMuPDF already
returns every word with its box), Python Tesseract (the same engine the browser had just
lost with), full PaddlePaddle (the same networks as RapidOCR with a much larger runtime),
and vision-language models (too large for CPU-only use at this budget).

## Field by field

Correct values out of values printed; wrong values with no warning in brackets.

### Dev, 36 documents

| Field          | Tesseract    | Python       | Browser now  |
| -------------- | ------------ | ------------ | ------------ |
| Seat number    | 25/35        | 33/35        | 35/35        |
| Semester       | 158/261      | 245/261      | 253/261      |
| Subject code   | 179/277      | 261/277      | 269/277      |
| Title          | 167/275 (6)  | 205/275 (41) | 265/275 (2)  |
| Internal marks | 164/229 (14) | 213/229      | 221/229      |
| External marks | 160/227 (14) | 211/227      | 219/227      |
| Total          | 177/228      | 212/228      | 220/228      |
| Result letter  | 172/227      | 211/227      | 219/227      |
| Credits        | 0/48         | 48/48        | 48/48        |
| Letter grade   | 0/48         | 46/48        | 48/48        |
| SGPA           | 0/6          | 6/6          | 6/6          |
| CGPA           | 0/5          | 5/5          | 5/5          |

The eight rows the browser "misses" are the second semester on two two-semester documents.
They are set aside and shown to the student on purpose.

### Held out, 28 documents

| Field          | Tesseract   | Python       | Browser now  | Browser precision / recall / F1 |
| -------------- | ----------- | ------------ | ------------ | ------------------------------- |
| Seat number    | 16/28       | 22/28        | 24/28        | 100 / 85.7 / 92.3               |
| Semester       | 128/222     | 183/222      | 221/222      | 100 / 99.5 / 99.8               |
| Subject code   | 128/222     | 191/222      | 221/222      | 100 / 99.5 / 99.8               |
| Title          | 95/222 (31) | 155/222 (34) | 205/222 (10) | 92.8 / 92.3 / 92.6              |
| Internal marks | 128/135     | 111/135      | 135/135      | 100 / 100 / 100                 |
| External marks | 128/135     | 111/135      | 135/135      | 100 / 100 / 100                 |
| Total          | 128/135     | 111/135      | 135/135      | 100 / 100 / 100                 |
| Result letter  | 124/135     | 111/135      | 135/135      | 100 / 100 / 100                 |
| Credits        | 0/87        | 80/87        | 82/87        | 100 / 94.3 / 97.0               |
| Letter grade   | 0/87        | 75/87        | 84/87        | 100 / 96.6 / 98.2               |
| SGPA           | 0/11        | 10/11        | 11/11        | 100 / 100 / 100                 |
| CGPA           | 0/10        | 9/10         | 10/10        | 100 / 100 / 100                 |

`score.mjs` prints precision, recall and F1 for every field, reader, set and document kind.

## By kind of document

Exact rows, exact documents, and median time per document, both sets together.

| Kind (documents) | Tesseract             | Python                | Browser now            |
| ---------------- | --------------------- | --------------------- | ---------------------- |
| Text PDF (21)    | 59.5%, 52.4%, 0.7 s   | 94.9%, 85.7%, <0.1 s  | 97.5%, 95.2%, 0.4 s    |
| Image PDF (9)    | 76.0%, 0%, 4.1 s      | 89.3%, 0%, 5.1 s      | 94.7%, 66.7%, 11.0 s   |
| Scan (11)        | 53.3%, 0%, 7.3 s      | 85.6%, 0%, 9.9 s      | 96.7%, 81.8%, 10.7 s   |
| Screenshot (16)  | 50.0%, 6.3%, 5.6 s    | 79.8%, 50.0%, 4.5 s   | 98.4%, 56.3%, 8.7 s    |
| Photo (7)        | 28.8%, 0%, 12.6 s     | 84.6%, 14.3%, 9.0 s   | 96.2%, 57.1%, 10.3 s   |

## Is the difference real?

Both readers saw the same files, so they were compared document by document.

| Set      | Exact only in the browser | Exact only in Python | Sign test | Row-match lead, 95% interval |
| -------- | ------------------------- | -------------------- | --------- | ---------------------------- |
| Held out | 10                        | 3                    | p = 0.09  | +4 to +32 points             |
| Dev      | 15                        | 1                    | (see below) | −4 to +14 points           |

Only the held-out set is a test, because both readers were developed on dev. There the row
match is better and the exact-document count is suggestive, not conclusive. The set is not
perfectly blind either: its totals were seen once before the last changes to the browser
reader. The safe reading is that the browser reader is **at least as accurate** as the
Python candidate here.

"0 silent errors" is not "never". With none in 64 documents, the true rate could still be
about 5% of documents, and 11% judged on the held-out set alone.

**This is not evidence that TypeScript reads better than Python.** The networks are the
same. More work went into the browser reader's handling of missed cells and lost spaces,
and the same work would raise the Python score. Python is still about twice as fast (4 s
against 8 s) and read more credits on scans (16 of 16 against 13). The result says that it
has no accuracy advantage left that would pay for a server and for uploading documents.

## Cost of running each

|                          | Browser now                                                                   | Python                                                      |
| ------------------------ | ----------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Where it runs            | The student's device                                                          | A server; it cannot run in the web app or the Android app   |
| Works offline            | Android: yes, the networks are in the app. Web: the page itself needs a connection | No                                                     |
| Leaves the device        | Nothing                                                                       | The whole document                                          |
| First download           | 15.6 MB of networks and a 14.8 MB engine: about 17 to 18 MB compressed. Text PDFs download none of it | None for the student                |
| Previous first download  | About 6.7 MB (Tesseract)                                                      |                                                             |
| Memory                   | About 300 MB above the page for one result; allow up to 1 GB for a whole browser                                     | 895 MB peak                                                 |
| Install size             | npm packages; 64 MB build including source maps                               | 397 MB environment                                          |
| Cold start               | Loaded on first use                                                           | 2.0 to 4.5 s                                                |
| Processor                | One thread                                                                    | Four threads                                                |
| Hosting cost             | ₹0                                                                            | The free 512 MB Render plan is too small for its peak memory |
| Licences                 | MIT, Apache-2.0                                                               | PyMuPDF is AGPL-3.0, a problem for a closed service         |
| Browsers                 | WebAssembly SIMD and module workers: Chrome 91, Safari 16.4, Firefox 114 or later | Any                                                     |

Browser times were taken with two browsers sharing the laptop. A low-end phone will be
slower; **no phone was timed.**

The corpus was run again on 2026-12-24 on the final code, after the review fixes. Every accuracy
figure was the same. That run shared the processor with other work, and a document took a median
of 17.6 s (development) and 28.0 s (held-out), 106 s at worst. One page is stopped after 180 s,
so a slow phone is the first thing to test before release.

## Real documents

Counts only. The files stay on the owner's machine.

- **Four result PDFs with text:** 8, 8, 9 and 9 rows read, with the right semesters. No
  request left the page's origin.
- **The same four redrawn as clean, blurred and tilted, small and sideways pictures (16
  runs):** 103 of 136 rows exactly right (76%), from 4 of 8 to 9 of 9 a picture. Every row
  that was read wrong carried a warning. A row not read at all cannot carry one; the review
  lists lines it could not read, but that was not counted here. They took 10 to 20 seconds
  each. This is well below the synthetic score, and it is the better guide to what a
  student will see. Python and Tesseract were not run on these pictures.
- **One real timetable as a picture, clean or photographed:** 3 or 4 of 31 classes. Pictures
  of timetables, including scanned PDFs, are not usable yet. Text PDFs and Word files do
  not go through this path.

- **Twelve synthetic pictures and scans imported together:** the tab peaked at 572 MB and
  returned to 143 MB when the reader closed.

## What the benchmark missed

It scored results and grade cards only. The import workflow check then found that a scanned
academic calendar was recognised but no date was read from it: the networks drop spaces between
letters and digits ("03Dec 2027"), and the date patterns needed them. The patterns no longer do,
and the calendar, exam and document-type readers were fixed together. One synthetic scanned
calendar now reads fully. No real calendar scan and
no exam timetable picture has been tested.

## What was wrong before

- Cards printing external marks before internal were read with the two swapped and no
  warning. This caused all 28 silent errors on the dev set.
- Credits, grades, SGPA and CGPA were not read at all.
- More than half of the photos (57%) and about a quarter of the scans were refused.

## Run it again

```bash
pnpm --filter @gradtools/web build
CHANNEL=chrome node tests/document-corpus/generate.mjs
CHANNEL=chrome node tests/document-corpus/run-app.mjs              # the app itself
python tests/document-corpus/python/reader.py .qa/document-corpus .qa/document-corpus/python.json
node tests/document-corpus/score.mjs .qa/document-corpus/python.json .qa/document-corpus/app.json
SHOW=1 node tests/document-corpus/score.mjs ...                    # list every miss
```
