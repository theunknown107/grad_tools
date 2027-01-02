# Decision: the document-reading engine

**Status:** adopted 2026-12-24 in the web app, not yet released.
**Evidence:** [benchmark](../research/PYTHON_VS_TYPESCRIPT_DOCUMENT_BENCHMARK.md) and
[corpus](../research/DOCUMENT_PROCESSING_GROUND_TRUTH.md).

## Problem

A student imports a result as a PDF, a scan, a screenshot or a photo. GradTools has to
turn it into rows the student can check and save. The old picture reader, Tesseract in the
browser, read 55% of rows correctly on our 64 synthetic results and got 29 values wrong
without saying so, 28 of them swapped internal and external marks. A wrong mark with no
warning is the worst outcome, because it changes a student's CGPA and nobody notices.

## Constraints

- No spending. No new paid service, API or server.
- Results are read on the student's device by default, and documents are not uploaded. The
  one exception already existed and is unchanged: a signed-in student can switch on "Read
  with AI", which says that it sends the file to a server and a third-party AI service.
- The Android app must import without a connection.
- The same code runs in the web app and in the Android app's WebView.

## Decision

Use PaddleOCR's PP-OCRv4 networks in the browser through `onnxruntime-web`, and remove
Tesseract. Do not add a Python service.

## Why

A row is right when every value on it except the title is exactly what was printed. The
readers were developed on 36 of the documents (dev); the other 28 were held out.

| Option                                  | Rows right, dev / held out | Silent wrong values | Fits the constraints                                                                      |
| --------------------------------------- | -------------------------- | ------------------- | ----------------------------------------------------------------------------------------- |
| Tesseract in the browser (before)       | 54.9% / 55.9%              | 29                  | Yes                                                                                       |
| Python: PyMuPDF and PP-OCRv4            | 93.5% / 80.2%              | 0                   | **No.** Needs a server with about 900 MB of memory; the free Render plan has 512 MB. Documents would leave the device and offline import would end |
| PP-OCRv4 in the browser (chosen)        | 97.1% / 96.8%              | 0                   | Yes                                                                                       |

"Silent" means wrong with no warning, and leaves out course titles. The chosen reader
still got 12 of 497 titles wrong without a warning; a title does not affect a mark or an
average. On pictures of four real results it did worse than on synthetic ones: 103 of 136
rows right (76%), with a warning on every row that was read wrong.

Python beat the reader GradTools was using, so staying on Tesseract was not acceptable. It
was better for two reasons: its networks, and a table reader that goes by the printed
headings. The networks are plain ONNX files that also run in WebAssembly, and the table
reader was rewritten in TypeScript. The browser version is at least as accurate on the
held-out documents. Python is still about twice as fast. This is not a claim that
TypeScript is the better language for the job: equal work would raise the Python score too.

The lasting reasons against a server are privacy and offline import. Its memory could
perhaps be tuned down; the other two could not.

Rejected: Pyodide in the browser (a Python runtime on top of the same networks, for no
gain), Python inside the Android app (tens of MB per processor type, and no help on the
web), Android's own ML Kit reader (no help on the web, so two engines to keep), and a hosted
OCR service (cost, and it would send marks to a third party).

## How it works

```
file ─► lib/result-file.ts      what kind of file is it? size and page limits
         ├─ text PDF ─► lib/pdf-text.ts   words with positions, no OCR
         └─ picture, scanned page
              ─► lib/ocr.ts          draws the page, starts one worker, sets deadlines
              ─► lib/ocr-worker.ts   loads the two networks
              ─► lib/ocr-engine.ts   finds lines, turns the page upright, reads each line
      ─► domain/ocr-layout.ts, result-table.ts     words into rows and columns
      ─► domain/result-import.ts, grade-card-import.ts   checks and warnings
      ─► features/import/ResultReview.tsx, GradeCardReview.tsx   the student decides
```

Reading stops at the review screen. SGPA and CGPA are calculated later by
`packages/academic-rules`, from saved values and that scheme's own rules.

### Rules the reader keeps

- **Nothing is invented.** A mark, credit or grade that was not printed or could not be read
  is left empty and the row says so. Credits for a marks card come from the course
  catalogue and are labelled that way.
- **Checks add warnings; they never change a value.** Internal + external must equal the
  total. On a grade card, SGPA recomputed from credits and grades must equal the printed one.
- **One import is one semester.** On a marks card, rows from a second semester are listed
  separately and are not saved with the first. A grade card with two semesters cannot be
  saved.
- **Columns come from the printed headings,** so external-before-internal is read correctly.
- **The student can compare.** The document opens next to the table, and each row on a marks
  card says which page it came from.
- **A row with a doubt** (a missing value, a total that does not add up, a code or result
  letter that was hard to read) **starts open** and stays marked until the student edits or
  confirms it. A grade card saves only its SGPA and credits; if anything on it is in doubt,
  saving waits until the student says they compared it.

### Limits

| Limit                       | Value                                                                  |
| --------------------------- | ---------------------------------------------------------------------- |
| Networks and engine         | 30 MB on disk; on the web, 17 to 18 MB fetched on the first picture    |
| Browser                     | WebAssembly SIMD and module workers (Chrome or Android WebView 91+)    |
| Time                        | 8 to 11 s for a typical synthetic picture on a shared laptop, 10 to 20 s for a real result, 35 to 47 s for a dense timetable. Not timed on a phone  |
| Memory                      | About 300 MB above the page for one result                                             |

A browser that cannot start the engine gets a message and can still import a text PDF or
type the result in.

## Consequences

- The first picture import costs about three times the data it used to (6.7 MB before). A
  student who only imports text PDFs downloads none of it.
- The Android package contains the networks, so picture import there works offline from the
  start, and the package grows. By how much is not measured yet.
- Reading a picture takes about twice as long as before. The page shows a line count while
  it works, and it can be cancelled.
- `tesseract.js` and its language model are gone. The old cached model is deleted from the
  student's device the next time a picture is read.
- The Python reader stays in `tests/document-corpus/python/` for comparison only. Nothing in
  the app or its build uses it.
- `services/parser-python` is a separate, older timetable tool and is unchanged.

## Supply chain

| Package                    | Version | Licence                                         | How it is served                                  |
| -------------------------- | ------- | ----------------------------------------------- | ------------------------------------------------- |
| `onnxruntime-web`          | 1.31.1  | MIT                                             | Bundled; the WebAssembly file is on our own origin |
| `@gutenye/ocr-models`      | 1.4.2   | MIT package around PaddleOCR's Apache-2.0 models | Copied to `/ocr/` at build time                   |

Both versions are pinned by the lockfile. The page makes no request to another origin
while reading, and `tests/ocr-qa.mjs` fails if it does.

## Before release

Item 1 should block a release to phones. Item 2 should block any claim about accuracy.

1. Time a photo import on a low-end Android phone, and measure the package size.
2. Collect consented real documents from several colleges. Accuracy so far is synthetic
   plus pictures of four PDFs from one person.
3. Do not present pictures of timetables as working: 3 or 4 of 31 classes on the one real
   timetable, clean or photographed. Scanned timetable PDFs are pictures too. Text PDFs and
   Word files are not affected.

## When to look at this again

- If the reader is too slow or runs out of memory on ordinary phones: try the smaller
  detector input first, then a smaller recogniser.
- If a student reports a silent wrong mark: stop offering picture import until it is fixed.
  GradTools collects no import data, so a report is the only way to find out, and there is
  no remote off switch: the web app needs a deploy, the Android app an update.
- If a free server with at least 1 GB of memory and a privacy review both exist: a Python
  service could be measured again, as an option the student chooses.
