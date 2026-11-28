<div align="center">

<img src="apps/web/public/gradtools-favicon.png" alt="GradTools logo" width="88" height="88">

# GradTools

**SGPA, CGPA, attendance and timetable for VTU 2022-scheme students, worked out from the regulation and shown with the clause behind every figure.**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

</div>

GradTools keeps a student's results, attendance and class timetable on their own device and computes every academic figure with a rules engine built from VTU's published regulations. It runs in the browser and as an Android app, works without an account, and offers optional sync for students who want it.

> GradTools is an independent student project. It is not affiliated with, endorsed by, or operated by Visvesvaraya Technological University (VTU). For official results, regulations and circulars, use VTU's own website.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/media/screenshots/dashboard-desktop-dark.webp">
  <img src="docs/media/screenshots/dashboard-desktop.webp" alt="GradTools dashboard: cumulative CGPA 8.40, percentage 84.0% labelled CGPA × 10 (22OB 6.7), 73 credits earned, no backlogs, attendance 85.8%, an SGPA progression chart and a grade distribution">
</picture>

<sub>The dashboard for an invented demo student. Every screenshot and recording in this README comes from the running app with synthetic data; see [docs/media](docs/media/README.md).</sub>

## What it does

| Area                     | What GradTools does                                                                                                                                                              |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Results**              | Enter a semester by hand or import a result sheet (PDF, photo, DOCX, XLSX). Each course shows internal, external and total marks, credits, grade and result.                     |
| **SGPA, CGPA and class** | Credit-weighted exactly as the 2022 regulation defines them. Percentage is `CGPA × 10` (22OB 6.7), and each figure can show its formula and clause.                              |
| **Attendance**           | Mark today's classes from the timetable, with undo. Every course is checked against the 85% rule (22OB 3.7), with condonation shown as discretionary and the DX floor below 75%. |
| **Timetable**            | Week and day views of the class schedule, imported from a document or entered by hand.                                                                                           |
| **Degree progress**      | Semester-by-semester progression, credits earned, standing and backlogs.                                                                                                         |
| **Document import**      | Result cards, timetables, exam schedules and calendars are read on the device and saved only after the student confirms what was understood.                                     |
| **Account (optional)**   | Sign in to sync across devices, export server-held data or delete the account. Everything else works signed out.                                                                 |

## See it in action

### Importing a result card

The student picks a document, GradTools reads it on the device, shows every course it understood with credits from the bundled catalogue, and saves the semester only after confirmation.

<img src="docs/media/demos/result-import.gif" alt="Opening Add document, selecting a result card, reviewing eight extracted courses with marks, credits and grades, and confirming to save semester 4" width="100%">

### Following a figure back to its rule

From the results list to one semester's courses, then to SGPA & CGPA, where the formula and its regulation clause are one hover away.

<img src="docs/media/demos/academic-performance.gif" alt="Opening Results, then semester 4's course table, then SGPA and CGPA, hovering the formula tooltip that cites clause 22OB 6.6, and opening the calculator's How it works panel showing CGPA × 10 (22OB 6.7)" width="100%">

### More recordings

- [Marking attendance](docs/media/demos/attendance-management.gif): marking a class as attended moves Theory of Computation from 78.6% to 79.1%, and Undo restores it.
- [Moving around the timetable](docs/media/demos/timetable-navigation.gif): week view, day view, another day, and back to the week.

All recordings use the same invented demo student ([details](docs/media/README.md)).

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/media/screenshots/results.webp" alt="Results overview: CGPA 8.40, 73 credits, 29 of 29 courses passed and four completed semesters with their SGPA"><br><sub><b>Results</b>: every semester in one record</sub></td>
    <td width="50%"><img src="docs/media/screenshots/result-details.webp" alt="Semester 4 detail: SGPA 8.58, 19 credits, grade points 163 and a course table with internal, external and total marks"><br><sub><b>Result details</b>: one semester, course by course</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/screenshots/academics.webp" alt="SGPA and CGPA page: cumulative CGPA 8.40, credit-weighted, with a CGPA progression chart and SGPA history"><br><sub><b>SGPA & CGPA</b>: credit-weighted, with the formula one click away</sub></td>
    <td><img src="docs/media/screenshots/attendance.webp" alt="Attendance page: the 85% rule from 22OB 3.7, two courses below 85%, overall attendance 85.8% and today's classes with Attended, Missed and Cancelled controls"><br><sub><b>Attendance</b>: the 85% rule, course by course</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/screenshots/timetable.webp" alt="Weekly timetable for a CSBS semester 5 student, Monday to Saturday, with course names, codes, times and rooms"><br><sub><b>Timetable</b>: the week at a glance</sub></td>
    <td><img src="docs/media/screenshots/backlogs.webp" alt="My Degree: semester progression S1 to S8, semester history with highest and lowest SGPA, and a clear academic record with no backlogs"><br><sub><b>Degree progress</b>: progression, history and backlogs</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/screenshots/dashboard-mobile.webp" alt="Dashboard on a phone: greeting, CGPA 8.40, percentage 84.0% with its clause and the bottom navigation bar" width="49%"> <img src="docs/media/screenshots/attendance-mobile.webp" alt="Attendance on a phone: the 85% rule, courses below 85% and today's classes" width="49%"><br><sub><b>On a phone</b>: dashboard and attendance</sub></td>
    <td><img src="docs/media/screenshots/academics-dark.webp" alt="SGPA and CGPA page in the dark theme"><br><sub><b>Dark theme</b></sub></td>
  </tr>
</table>

More in the [media gallery](docs/media/README.md), including the academic profile.

## How it works

**Local-first.** Records live in the browser's IndexedDB, scoped per account. Without signing in, nothing about the student leaves the device; the app only fetches public reference data.

**A separate rules engine.** `packages/academic-rules` holds every academic calculation. It has no dependencies and no I/O, takes an explicit rule set for every call, returns the formula, inputs and regulation clause with each result, and refuses to compute where the regulation is silent (the grade points for `AB`, `IC` and `W`) rather than guess. A 100% coverage threshold is enforced on it.

**Document import on the device.** pdf.js, tesseract.js and officeparser read the file in the browser; deterministic parsers turn it into rows; the student reviews and confirms before anything is saved. An optional "Read with AI" path exists for signed-in students, routed only to free, zero-data-retention providers and checked by the same rules.

**Optional sync.** Signing in (Clerk) adds sync through the API to a Postgres database where row-level security limits every row to its owner. Export and account deletion are built in.

Diagrams and detail: [architecture](docs/architecture/README.md).

## Technology

| Layer             | Used                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------ |
| Web app           | React 19, Vite 7, TypeScript, Tailwind CSS 4, Radix UI, Recharts                           |
| Android           | Capacitor 8 (the same web app)                                                             |
| On-device reading | pdf.js, tesseract.js, officeparser                                                         |
| Storage           | IndexedDB (idb-keyval) on the device; PostgreSQL with row-level security for optional sync |
| API               | Express 5, Zod, helmet; Clerk for sign-in                                                  |
| Testing           | Vitest, fast-check, Testing Library; Playwright and axe for browser QA                     |

## Getting started

Requirements: Node.js 22+ and pnpm 10 (`corepack enable` picks up the pinned version).

```sh
pnpm install --frozen-lockfile
pnpm --filter @gradtools/web dev   # http://localhost:5173
```

The web app runs without environment variables, in local-only mode. To run the API or sign-in locally, copy `.env.example` to `.env` and fill in the values it lists.

```sh
pnpm verify          # format check, lint, typecheck, build and tests (what CI runs)
pnpm test            # tests only
pnpm test:coverage   # coverage; academic-rules must stay at 100%
```

<details>
<summary>Repository layout</summary>

```
apps/web/                 React + Vite web app, and the Capacitor Android project
services/api/             Express API, student sync, notice monitor worker
packages/academic-rules/  grades, SGPA/CGPA, attendance: pure, zero-dependency
packages/vtu-catalogue/   bundled schemes, courses, colleges, result sessions
packages/shared-types/    types and route constants shared by web and API
rust/timetable-rs/        paused experiment, not used by any build
docs/                     product, architecture, rules and operations documents
tests/                    browser QA harnesses (run by hand, not in CI)
```

</details>

## Using the rules engine

```ts
import { calculateSGPA, vtu2022RuleSet } from '@gradtools/academic-rules';

const sgpa = calculateSGPA(
  [
    { subjectCode: 'BCS301', credits: 4, gradeLetter: 'A' },
    { subjectCode: 'BCS302', credits: 4, gradeLetter: 'A+' },
  ],
  vtu2022RuleSet,
);

if (sgpa.ok) {
  console.log(sgpa.value); // 8.5
  console.log(sgpa.explanation.formula); // "SGPA = Sum(Ci x Gi) / Sum(Ci)"
  console.log(sgpa.explanation.clause); // "22OB 6.6(2a)"
}
```

One rule worth knowing: the 2022 regulation states **Percentage = CGPA × 10** (22OB 6.7, with the worked example CGPA 8.20 → 82.0%). Many third-party calculators use `(CGPA − 0.75) × 10`, which VTU publishes for its 2015–2018 schemes only. GradTools does not use it for the 2022 scheme.

## Current limits

- The screens compute for the 2022 scheme. A 2025 rule set exists but is being re-verified against the notified regulations before those screens are enabled ([details](docs/pitch/rule-to-implementation-mapping.md)).
- Non-autonomous colleges only. The bundled catalogue covers CSBS and the first-year CSE and Civil streams; other branches enter their own subjects.
- GradTools never fetches VTU's sites at runtime. Result pages are linked, not scraped.
- Document recognition has been measured on a small set of real documents, so every import is reviewed before saving.
- On Android, notices arrive only while the app is open.

## Documentation

| Document                                                                       | Covers                                                            |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| [Architecture](docs/architecture/README.md)                                    | System context, data flow, notice monitoring and document reading |
| [Academic rules engine](docs/16_ACADEMIC_RULES_ENGINE.md)                      | The canonical specification for every calculation                 |
| [Rule to implementation mapping](docs/pitch/rule-to-implementation-mapping.md) | Each rule, its clause and the code that implements it             |
| [VTU document register](docs/pitch/vtu-document-register.md)                   | The official regulations and notifications the rules come from    |
| [Product and research dossier](docs/pitch/README.md)                           | Feature baseline, literature review, validation metrics           |
| [Roadmap](docs/pitch/roadmap.md)                                               | What comes next and what "done" means for each item               |
| [Security policy](SECURITY.md)                                                 | How to report a vulnerability                                     |
| [Contributing](CONTRIBUTING.md)                                                | Setup, checks and the rules for changing academic logic           |

## Licence

[MIT](LICENSE). Bundled fonts, icons and the OCR engine are npm dependencies under their own licences.

GradTools is independent and is not affiliated with or endorsed by Visvesvaraya Technological University.
