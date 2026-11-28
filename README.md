# GradTools

GradTools is a local-first academic companion for students under VTU's 2022
scheme (22OB). It shows how each SGPA, CGPA, attendance or eligibility figure
was worked out and which regulation clause it comes from.

> GradTools is an independent student project. It is not affiliated with,
> endorsed by, or operated by Visvesvaraya Technological University (VTU). For
> official results, regulations and circulars, use VTU's own website.

[![verify](https://github.com/theunknown107/grad_tools/actions/workflows/verify.yml/badge.svg)](https://github.com/theunknown107/grad_tools/actions/workflows/verify.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

<p>
  <img src="docs/media/screenshots/dashboard-desktop.webp" alt="GradTools dashboard showing CGPA, percentage with its 22OB 6.7 formula, attendance and an SGPA chart, for an invented demo student" width="640">
  <img src="docs/media/screenshots/attendance-phone.webp" alt="GradTools attendance page on a phone, explaining the 85% rule and showing courses below the DX floor, for an invented demo student" width="180">
</p>

<sub>Screenshots use invented data ([details](docs/media/README.md)).</sub>

## What it does

| Area               | What a student gets                                                                                                                           |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Results            | Enter results by hand, or import a result sheet (PDF, photo, DOCX, XLSX). SGPA, CGPA, percentage and class are computed with the clause cited |
| Attendance         | Mark classes from the timetable, with undo. Checks against the 85% rule, shows that condonation is discretionary, and plans classes to attend |
| Timetable          | Import a class timetable from a PDF, photo or Word file, then review it before saving. Day and week views, with one-off overrides             |
| Backlogs           | Attempts, re-exams and supplementary results per course                                                                                       |
| Exams and calendar | Import an exam timetable or academic calendar the student already has                                                                         |
| Notices            | A notice feed filtered by scheme, branch and semester. A notice whose audience can't be determined is listed but never pushed                 |
| Account (optional) | Sign in to sync across devices, export server-held data, or delete the account. The app works fully without signing in                        |
| Android            | A Capacitor build of the same app                                                                                                             |

**Not done yet, or deliberately limited:**

- 2022-scheme screens only. A 2025 rule set exists and is clause-checked, but the attendance, calculator and dashboard screens still compute only for 2022.
- Non-autonomous colleges only. The bundled course catalogue covers CSBS and the first-year CSE and Civil streams. Other branches enter their own subjects.
- No live data from VTU. GradTools never fetches VTU's sites at runtime; result pages are linked, not scraped. See [the architecture notes](docs/architecture/README.md#3-vtu-notice-monitoring-and-notifications).
- Timetable recognition has been measured on a small set of real documents from one college. Always review an import before saving it.
- No background push notifications on Android yet. Notices arrive only while the app is open.

## How a student's data is handled

Everything is stored on the device (IndexedDB) by default. Documents are read
on the device with pdf.js, tesseract.js and officeparser. Nothing leaves the
device except requests for public reference data. Signing in (Clerk) only adds
sync, to a Postgres database where row-level security limits every row to its
owner. "Read with AI" is a separate, optional button for signed-in students.
The server only routes it to free-tier, zero-data-retention providers, and the
student reviews the result before anything is saved.

Diagrams: [docs/architecture](docs/architecture/README.md).

## Quick start

Requirements: Node.js 22+, pnpm 10 (`corepack enable` picks up the pinned version).

```sh
pnpm install --frozen-lockfile
pnpm --filter @gradtools/web dev   # http://localhost:5173
```

The web app runs without any environment variables, in local-only mode. To run
the API or sign-in locally, copy `.env.example` to `.env` and fill in the values
it lists.

```sh
pnpm verify          # format check, lint, typecheck, build, tests (what CI runs)
pnpm test            # tests only
pnpm test:coverage   # coverage; academic-rules must stay at 100%
```

## Repository layout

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

## The academic rules engine

`packages/academic-rules` holds every academic calculation. No screen or other
module defines its own.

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

Its invariants are enforced by lint and by `test/purity.test.ts`:

1. **Zero dependencies, zero I/O.** No clock, no randomness, no browser or Node globals. It gives the same answer in the browser and on the server.
2. **Every calculation takes an explicit rule set,** so no number is computed without saying which scheme's rules apply.
3. **Rules are data.** Thresholds, bands and formulas live on the rule set. A new scheme is a new rule set, not a new code branch.
4. **No silent failures.** An impossible input returns an explained failure, never `NaN`, `Infinity` or a clamped value.
5. **Every result carries its derivation:** formula, inputs, steps and regulation clause.
6. **No AI in calculations.** Arithmetic only. See [docs/19](docs/19_RECOMMENDATION_AND_AI_POLICY.md).

### One rule worth knowing

The 2022 regulation states **Percentage = CGPA × 10** (22OB 6.7, with the worked
example CGPA 8.20 → 82.0%). Many third-party calculators use
`(CGPA − 0.75) × 10` instead, which gives 74.5% for the same CGPA. That formula
does not appear in the regulation, and GradTools does not use it.

### Where the regulation is silent

If a rule isn't stated in the source regulation, the engine refuses to compute
and returns `unverified_rule` rather than guessing. Today that covers the grade
points for `AB` (absent), `IC` and `W` (see `docs/32`, OQ-018). Filling these in
needs an authoritative clause or a real grade card, not another calculator.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). A change to an academic rule must cite
the VTU regulation clause it implements. To report a rule that looks wrong, use
the "Academic rule correction" issue template. For security problems, see
[SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE). Bundled fonts, icons and the OCR engine are npm dependencies
under their own licences.
