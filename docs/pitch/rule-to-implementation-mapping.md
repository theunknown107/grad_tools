# Academic rule to implementation mapping

> Describes the release-candidate line at `148046d`, not `master`. See
> [which code this describes](README.md#which-code-this-describes).

Each row links a VTU regulation clause to the code that implements it. Clause
texts and document IDs (D2, D3, D12, D13 …) are from the
[VTU document register](vtu-document-register.md). The register's documents
were accessed on 2026-11-28; the code is as of commit `148046d`.

Status: **Match** = the code agrees with the notified text. **Open** = a
difference found during this review that has not been fixed. **Gap** = the
regulation text needed was not located.

## 2022 scheme (22OB): rule set `vtu-2022`

Source used by the code: the notified 2022 regulations (D2), as amended by the
Nov 2023 notification (D3).

| Rule | Clause | Code | Status |
| --- | --- | --- | --- |
| Attendance minimum 85%, up to 10% condonable by the VC | 22OB 3.7(1) | `rulesets/vtu-2022.ts` `attendanceRequiredPct: 85`, `attendanceCondonablePct` 10; `attendance.ts` | Match |
| Short of attendance: not permitted to take the SEE, graded DX | 22OB 3.7(5), 6.2(1) | `attendanceDxFloorPct: 75`; DX meaning "Attendance below 75%" | Match |
| Grade letters and points, O (10) to F (0) | 22OB 6.2 | `gradeBands` | Match |
| SGPA = Σ(Ci × Gi) / ΣCi | 22OB 6.6(2a) | `gpa.ts` `calculateSGPA` | Match |
| CGPA = Σ(Ci × Si) / ΣCi over semesters | 22OB 6.6(2b) | `gpa.ts` `calculateCGPA`, `cgpaFormulaId: 'credit_weighted_sgpa'` | Match |
| Percentage = CGPA × 10 | 22OB 6.7 | `percentage.ts`, `percentageFormulaId: 'cgpa_x_10'` | Match |
| Class: FCD ≥ 70, FC ≥ 60, SC ≥ 50, Pass 40 ≤ M ≤ 50 | 22OB 6.8 | `classBands` | Match (the 2022 text's Pass band includes 50) |
| CIE minimum 40% (20/50), SEE minimum 35%, overall minimum 40 | 22OB 6.3(1)–(3) | `cieMinPct`, `seeMinPct`, `overallMinPct` | Match |
| AB, IC, W grade points | 22OB 6.2(3) | engine returns `unverified_rule` | Gap: not stated in the regulation (OQ-018) |
| Semester-1 attendance or CIE shortage re-registered in semester 2 | D3: new 3.7(6), 4.2(11) | Not modelled | Open: informational only today |
| Course load 16–28 credits | D8 (Nov 2024), 22OB 3.4(2) | Not modelled | Not a calculation GradTools makes |

## 2025 scheme (25OB): rule set `vtu-2025`

The rule set is clause-checked, but against the **May 2026 draft** (D12,
`2026/05/B.E.B.Tech2025.pdf`, `verifiedAt 2026-10-02`). VTU notified the final
regulations on 6 Jul 2026 (D13, ref. VTU/BGM/Regulations 2025(UG)/1005/2026-27/1575).
D13 is a scanned document and was only partly read. The app does not yet
compute attendance, calculator or dashboard figures for 2025 students (those
screens are gated to 2022), so none of the open items below reaches a 2025
student's attendance verdict today. Saved 2025 results are graded under this
rule set.

| Rule | Clause | Code | Status |
| --- | --- | --- | --- |
| Attendance minimum 85%; condonation up to 10% | 25OB 10(4), 10(5) | `attendanceRequiredPct: 85`, `attendanceCondonablePct: 10` | Match (draft and final) |
| Still below 85% after condonation counts as a shortage | 25OB 10(6), final only | Not cited | Open: new clause in D13 |
| DX grade meaning | 25OB 23.0 | DX meaning "Attendance below 75% …"; `attendanceDxFloorPct: 75` derived as 85 − 10 | **Open.** The final DX entry says "shortage of attendance" with no 75% figure; the draft had 75%. The derived floor may still follow from 10(4)–(5), but the cited wording does not match D13 |
| CIE minimum 40% | 25OB 11.1 | `cieMinPct: 40` | Match |
| SEE minimum 35%, total 40/100 | 25OB 12 | `overallMinPct: 40` | Open: verified only in the draft; the final page was not read |
| SGPA | 25OB 25 | `calculateSGPA` | Match |
| CGPA | 25OB 25 | `cgpaFormulaId: 'credit_weighted_sgpa'` | **Open.** D13 defines CGPA as course-weighted over completed courses, starting at semester 4 for lateral entry. That equals SGPA-weighting only when every semester's courses are all completed. The final's worked example gives 8.76 (draft: 8.79) and should be added as a test |
| Percentage = CGPA × 10 | 25OB 26 | `cgpa_x_10` | Match |
| Pass class band | 25OB 27 | Pass `minPct 40, maxPct 50` | **Open (boundary).** D13 says 40 ≤ M < 50. At exactly 50 the code relies on Second Class being checked first |
| NS, AB, W grade points | 25OB 23.0 | `unverified_rule` | Gap |
| Summer semester (14-credit cap) to clear DX | 25OB, final | Not modelled | Not a calculation GradTools makes today |

### What to do about the open items

1. Re-verify `vtu-2025.ts` against D13 page by page, change `sourceUrl` to the
   notified document and update `verifiedAt`.
2. Reword the 2025 DX meaning to the D13 text and cite 25OB 10(6) for the
   post-condonation shortage.
3. Add D13's worked CGPA example (8.76) as a test. If it fails under
   `credit_weighted_sgpa`, add a course-weighted formula id rather than changing
   the 2022 one.
4. Make the Pass band's upper bound exclusive for 2025 and add a test at exactly
   50.
5. Only then lift the 2022-only gate on the attendance, calculator and dashboard
   screens.

These are rules-engine changes. Each needs its own reviewed pull request with
the clause cited (see [CONTRIBUTING.md](../../.github/CONTRIBUTING.md)).

## Rules that apply to older schemes only

VTU's "CGPA Standard Formula" page (D17) gives Percentage = (CGPA − 0.75) × 10
for the 2015, 2017 and 2018 schemes only. GradTools does not compute those
schemes, and the formula must not be applied to 2021 or later.
