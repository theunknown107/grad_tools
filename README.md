# GradTools

A student-facing academic utility layer that brings routine academic workflows and information into one place.

Built for students following the **VTU 2022 scheme (22OB)**.

> GradTools is an independent student project. It is not affiliated with, endorsed by, or connected to Visvesvaraya Technological University.

## GradTools in Action

These screenshots and recordings show what GradTools looks like in use: a student's results, SGPA and CGPA, attendance and timetable in one place, with academic figures that show the regulation clause they come from.

> **Source revision.** The media below was captured from the GradTools application at revision [`148046d`](https://github.com/theunknown107/grad_tools/commit/148046d) (27 November 2026), which is not yet merged into `master`. The screens look different on `master`, and some features they show, such as Office-file import and the appearance settings, are not part of the code on this branch; the [Status](#status) section below describes what this branch contains.
>
> **Synthetic data.** Every screen shows an invented "Demo Student". All grades, marks, attendance figures and timetable entries are made up, and no real student information appears.

<p>
  <a href="docs/media/screenshots/dashboard-desktop.webp"><img src="docs/media/screenshots/dashboard-desktop.webp" alt="GradTools dashboard for an invented demo student: CGPA 8.40, percentage 84.0% labelled CGPA × 10 (22OB 6.7), credits, backlogs, attendance and an SGPA progression chart"></a>
</p>

<table>
  <tr>
    <td width="50%"><a href="docs/media/screenshots/attendance.webp"><img src="docs/media/screenshots/attendance.webp" alt="Attendance page: the 85% rule from 22OB 3.7, overall attendance and today's classes"></a><br><sub>Attendance against the 85% rule</sub></td>
    <td width="50%"><a href="docs/media/screenshots/result-details.webp"><img src="docs/media/screenshots/result-details.webp" alt="Semester 4 result: SGPA, credits, grade points and the course table"></a><br><sub>One semester's results, course by course</sub></td>
  </tr>
</table>

Workflow recordings (GIF, about 11–12 seconds each):

- [Importing a result card](docs/media/demos/result-import.gif): the document is read on the device, reviewed course by course and saved only after confirmation.
- [Marking attendance](docs/media/demos/attendance-management.gif): marking a class updates the course from 78.6% to 79.1%, and Undo restores it.
- [Following a figure back to its rule](docs/media/demos/academic-performance.gif): from a semester's results to SGPA and CGPA, the formula tooltip citing 22OB 6.6, and the percentage rule 22OB 6.7.
- [Moving around the timetable](docs/media/demos/timetable-navigation.gif): week view, day view and back.

The [complete media gallery](docs/media/README.md) has all twelve screenshots, including mobile and dark-theme views, and describes how each was captured.

## Status

The rules engine, the web app, the API and an optional student cloud are built. The screenshots above come from a later release-candidate line; see the note at the top of [GradTools in Action](#gradtools-in-action).

| Component                 | State                                                                                                                                    |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/academic-rules` | Implemented for the 2022 scheme, 100% coverage enforced                                                                                  |
| `apps/web`                | Dashboard, SGPA/CGPA, attendance, bunk planner, results, exams, timetable, image and PDF import, VTU notices, profile                     |
| `services/api`            | Express API: reference data, VTU notice monitor, and signed-in sync, export and account deletion                                         |
| Sign-in                   | Optional (Supabase Auth). Signed out, the app is local-only                                                                              |
| Testing                   | Unit, component and PostgreSQL-backed database tests, plus a real-browser visual and accessibility harness                               |

Local-first: without signing in, everything a student enters stays in their browser, and the app makes no network call for student data.

```bash
pnpm install
pnpm --filter @gradtools/web dev     # http://localhost:5173
```

## Documentation

`docs/` holds the numbered project documents that are the source of truth for this project. Code implements them; it does not diverge from them silently.

Start with [`docs/01_PRODUCT_VISION.md`](docs/01_PRODUCT_VISION.md), then [`docs/07_SYSTEM_ARCHITECTURE.md`](docs/07_SYSTEM_ARCHITECTURE.md).

**[`docs/16_ACADEMIC_RULES_ENGINE.md`](docs/16_ACADEMIC_RULES_ENGINE.md) is the canonical source for every academic calculation.** No other document, module or screen may define these rules.

## Requirements

- Node 22+
- pnpm 10+

## Getting started

```bash
pnpm install
pnpm verify     # format check, lint, typecheck, tests, build
```

Individual steps:

```bash
pnpm test           # run the suite
pnpm test:watch     # watch mode
pnpm test:coverage   # coverage (academic-rules must stay at 100%)
pnpm lint
pnpm typecheck
pnpm build
```

## Repository layout

```
apps/web/                web app (React, Vite)
services/api/            API and VTU notice monitor (Express, PostgreSQL)
packages/
  academic-rules/        pure, zero-dependency academic calculations
  shared-types/          contracts shared by the web app and the API
  vtu-catalogue/         bundled VTU scheme and course data
docs/                    numbered project documents, architecture, dossier, media
tests/                   cross-cutting suites (visual and accessibility)
```

## The academic rules engine

`packages/academic-rules` is the project's most important architectural boundary.

```ts
import { calculateSGPA, calculatePercentage, vtu2022RuleSet } from '@gradtools/academic-rules';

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

Its invariants, enforced by lint **and** by `test/purity.test.ts`:

1. **Zero dependencies, zero I/O.** No Node built-ins, no browser globals, no clock, no randomness. It runs identically in a browser and on a server.
2. **Every calculation takes an explicit `RuleSet`.** There is no overload that omits it, so nothing can compute an academic number without stating which scheme's rules apply.
3. **Rules are data, not code.** Every threshold, band and formula lives on the rule set. Supporting another scheme is a new rule set, never a new branch.
4. **Every result is discriminated.** `NaN`, `Infinity` and silent clamping never reach a caller; an impossible input returns an explicit, explained failure.
5. **Every result carries its derivation.** A caller structurally cannot display a number without also having its formula, inputs, steps and regulation clause.
6. **No AI, ever.** Deterministic arithmetic only — see [`docs/19_RECOMMENDATION_AND_AI_POLICY.md`](docs/19_RECOMMENDATION_AND_AI_POLICY.md).

### One rule worth knowing

The VTU 2022 regulation states **`Percentage = CGPA × 10`** (clause 22OB 6.7, with a worked example of CGPA 8.20 → 82.0%).

Essentially every third-party VTU calculator publishes `(CGPA − 0.75) × 10`, which would give 74.5% for that same example — a 7.5 point difference, enough to change a class classification. That formula does not appear in the 2022 regulation, is not implemented here, and eight regression tests exist to keep it that way.

## Unresolved rules

Some behaviour is genuinely not stated in the source regulation. Where that is true, the engine **refuses to compute** rather than guessing, returning `unverified_rule`:

| Grade         | Status                                                              |
| ------------- | ------------------------------------------------------------------- |
| `AB` (Absent) | Grade-point behaviour not stated in 22OB 6.2 — see `docs/32` OQ-018 |
| `IC`, `W`     | Placeholders with no grade point of their own                       |

Filling these in requires verification against a real grade card or an authoritative clause, not an assumption.

## More documentation

| Document                                                                       | Covers                                                                     |
| ------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| [Architecture](docs/architecture/README.md)                                    | System context, data flow, notice monitoring and document reading          |
| [Rule to implementation mapping](docs/pitch/rule-to-implementation-mapping.md) | Each rule, its clause and the code that implements it                      |
| [VTU document register](docs/pitch/vtu-document-register.md)                   | The official regulations and notifications the rules come from             |
| [Product and research dossier](docs/pitch/README.md)                           | Feature baseline, literature review, validation metrics (revision `148046d`) |
| [Roadmap](docs/pitch/roadmap.md)                                               | What comes next and what "done" means for each item                        |
| [Media gallery](docs/media/README.md)                                          | All screenshots and recordings                                             |
| [Changelog](CHANGELOG.md)                                                      | Notable changes                                                            |
| [Security policy](SECURITY.md)                                                 | How to report a vulnerability                                              |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [`docs/26_GIT_AND_DEVELOPMENT_WORKFLOW.md`](docs/26_GIT_AND_DEVELOPMENT_WORKFLOW.md). For help, see [SUPPORT.md](SUPPORT.md).

Every change touching an academic rule must cite its regulation clause, and is verified against the source document rather than against another calculator.

## Licence

[MIT](LICENSE). Dependencies, including fonts, icons and the OCR engine, keep their own licences.

GradTools is independent and is not affiliated with or endorsed by Visvesvaraya Technological University.
