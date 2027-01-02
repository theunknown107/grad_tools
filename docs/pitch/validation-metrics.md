# Validation metrics

> Describes the release-candidate line at `148046d`, not `master`. See
> [which code this describes](README.md#which-code-this-describes).

What GradTools measures to show it works, what has been measured so far, and
what has not. A figure appears here only if it was measured. Planned
measurements say so.

## Correctness of academic figures

| Metric | How it is measured | Current state |
| --- | --- | --- |
| Rules-engine coverage | `pnpm test:coverage`, enforced at 100% for `packages/academic-rules` | Enforced by the coverage threshold; not part of the CI `verify` job |
| Agreement with the regulation's worked examples | Each worked example in a regulation is a test (for example 22OB 6.7: CGPA 8.20 → 82.0%) | 2022 examples tested. 2025 final (D13) example not yet added; see the [mapping](rule-to-implementation-mapping.md) |
| Property tests | fast-check properties over grades and GPA (`properties.test.ts`) | In the suite |
| Refusal where the rule is unknown | Tests assert `unverified_rule` for AB, IC, W (and NS for 2025) | In the suite |

## Document recognition

| Metric | How it is measured | Current state |
| --- | --- | --- |
| Timetable cells read correctly | Cells matched against hand-checked ground truth, per document | 3 real documents from one college (see `docs/specs/52_TIMETABLE_EXTRACTION.md`); ground truth partly unverified. **No general accuracy claim is made** |
| Result-sheet rows read correctly | Rows matched against the printed sheet | Golden tests on synthetic and fixture cards; no measured rate on a held-out set |
| Exam timetable parsing | As above | Built from one real document |
| Planned | A held-out set from several colleges, ground truth checked by a second person, reported per document type and per input kind (text PDF, scan, photo, Office) | Not started |

## Reliability and privacy

| Metric | How it is measured | Current state |
| --- | --- | --- |
| Automated tests | `pnpm verify` in CI on every pull request | See the latest CI run on the default branch |
| Row-level security | API tests against a real PostgreSQL with separate roles | In CI |
| No secrets or real records in the repository | CI secret patterns, `fixture-privacy.test.ts`, `tests/private-record-scan.mjs` | In CI (patterns) and by hand (scan) |
| Accessibility | axe checks in the browser harnesses | Manual, partly stale; no third-party audit |

## Product use (not yet measured)

GradTools has no analytics. If usage is ever measured, it should be opt-in and
limited to counts that answer a specific question (for example, how many
imports a student corrects before saving). None is collected today.
