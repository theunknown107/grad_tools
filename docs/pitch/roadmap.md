# Roadmap

> Describes the release-candidate line at `148046d`, not `master`. See
> [which code this describes](README.md#which-code-this-describes).

Ordered by what blocks real students first. Each item names the evidence that
would show it is done. No dates: this is a student-run project, and dates would
be guesses.

## 1. Before a wider release

| Item | Why | Done when |
| --- | --- | --- |
| Legal review of the terms; a privacy policy | The terms text is marked "not legal advice" and has a drafting date; no privacy policy exists | Reviewed terms and a published privacy policy, both linked from the app |
| Production sign-in configuration | Preview sign-in is still being verified | A full sign-in, sync, export and delete run on the production URL |
| Re-verify the 2025 rule set against the notified regulations | It was checked against the May 2026 draft ([mapping](rule-to-implementation-mapping.md)) | All open 2025 rows marked Match, with D13's worked example as a test |
| Run the browser QA harnesses in CI | The Playwright and axe checks are manual and partly stale | A CI job that runs them on every pull request |

## 2. Reach more students

| Item | Why | Done when |
| --- | --- | --- |
| 2025-scheme screens | 2025 students currently see "not calculated" | Attendance, calculators and dashboard compute for 2025 |
| More branches in the catalogue | Course data covers CSBS and first-year CSE/Civil only | Each added programme passes `vtu:validate` with sources recorded |
| Recognition measured on more documents | Timetable figures rest on 3 documents from one college | Accuracy reported per document type, on a held-out set from several colleges, with ground truth checked by a second person |
| Background notifications on Android | Notices only arrive while the app is open | A notice reaches a closed app, with the student's consent |

## 3. Depends on decisions outside the code

| Item | Blocked on |
| --- | --- |
| Automatic VTU notice monitoring | A recorded review of VTU's terms of use. Until then the fetch gate stays closed by design |
| Autonomous colleges | Each college's own regulations, sourced and verified |
| Institutional pilot | A partner college, consent process and data agreement (see `docs/specs/29_INSTITUTIONAL_PILOT_PLAN.md`) |

## Not planned

- Predicting grades or advising students to skip classes. The bunk planner stays
  arithmetic.
- Fetching or scraping VTU's results portal.
- Paid AI providers, or any AI involvement in computing an academic figure.
