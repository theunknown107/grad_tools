# 31 — Roadmap and Milestones

**Status:** Phase 1 draft
**Estimates:** part-time solo development with AI assistance. Every duration is a planning estimate, not a commitment.

---

## 31.1 Milestone overview

| # | Milestone | Effort | Gate |
|---|---|---|---|
| M0 | Discovery and tooling | 1–3 sessions | ✅ **Complete** |
| M1 | Documentation (these 32 files) | 1–2 sessions | ✅ **Complete — awaiting human approval** |
| M2 | Architecture approval and backlog | 1–3 sessions | Human approval + decisions resolved |
| M3 | Experimental foundation | 1–2 weeks | ✅ **Complete** — rules engine, vertical slice, site loads, navigation works |
| M4 | Core academic utilities | 1–2 weeks | 🟡 **Substantially delivered inside M3.** Two exit criteria outstanding, both blocked on external input (see §31.3) |
| M5a | Reference data foundation | 1–2 weeks | Express API + PostgreSQL serving verified reference data |
| M5 | Shared source + academic content foundation | 2–4 weeks | Source/rights layer, both tracks |
| M6 | **Student academic core** | 1–2 weeks | ✅ **Complete** — the eight-semester degree |
| M7 | **Announcements and notifications** | 1–3 weeks | ✅ **Complete** — framework delivered; VTU source still closed on `OQ-026` |
| M8 | **Question-paper library** | 1–2 weeks | ✅ **Complete** — the library works; `OQ-008` keeps it nearly empty of real papers |
| M9 | **Authentication and cloud** | 2–3 weeks | Optional sign-in; local-first still works |
| M10 | Academic intelligence | 1–2 weeks | No prediction claims; evidence shown |
| M11 | Admin and data quality | 1 week | Operator can diagnose any failure |
| M12 | Hardening | 1–2 weeks | Alpha readiness review passes |
| M13 | Pilot — experimental user test | 1–3 weeks | Evidence-based feature freeze |
| M14 | Alpha release | 1 week | Shareable Alpha |
| M15 | College demonstration prep | 1–2 weeks | Presentation-ready |

**Total: roughly 3–5 months part-time**, dominated by M7, whose duration depends on external factors outside the developer's control.

### Milestone reconciliation (recorded at the start of M5a)

Two inconsistencies had accumulated between this roadmap, the backlog in `33`, and what was actually built. Both are corrected here without renumbering anything, because milestone IDs are cited in commit messages and completion reports and renumbering would rewrite history.

**1. M3 absorbed most of M4.** M3 was defined as "experimental foundation" (the site loads, navigation works) and M4 as "core academic utilities" (the calculators). In practice the rules engine shipped *first*, in M3's opening increment, and the vertical slice then consumed the rest of M4's scope. M4's exit criteria are therefore mostly met already:

| M4 exit criterion | Status |
|---|---|
| 100% branch coverage on `academic-rules` | ✅ Met in M3 |
| Property-based tests pass | ✅ Met in M3 (15 properties) |
| Client and server agree | ✅ Trivially — one shared package, no duplicate implementation |
| The regulation's Annexure-I worked example passes | ❌ **Outstanding.** The Annexure has not been transcribed from the source PDF |
| Validated against real grade cards | ❌ **Outstanding.** Blocked on the human supplying anonymised grade cards |

M4 stays open at 🟡 rather than being marked complete, because those last two are the criteria that actually validate our reading of the regulation against VTU's practice. Closing M4 on the strength of the ones we could self-assess would be exactly the "verification theatre" this project exists to avoid.

**2. M5 bundled two unrelated bodies of work.** "Academic content" covered both the syllabus/reference-data model and the PDF/question pipeline. They share nothing but a chapter heading: the first needs a database and an API, the second needs document parsing and an unresolved licensing answer (`32/OQ-008`). They are now **M5a** (reference data foundation) and **M5b** (document pipeline), which also lets M5a proceed while M5b stays blocked.

### Milestone reconciliation (recorded after M6)

**3. M6 was assigned twice.** This roadmap listed *M6 — Result/notice ingestion*, and the milestone actually delivered as M6 was the **student academic core**. Both labels existed, which is one too many.

**M6 is the student academic core.** That is what was built, tested, documented and pushed under the name, and its commit and completion report both cite it. Renumbering it now would rewrite history in exactly the way this project has refused to do everywhere else.

Everything after it moves down, and two milestones that had no number are given one — the question-paper library (surfacing what M5A built to students) and authentication (which the local-first architecture has always anticipated but never scheduled).

| Was | Is now | Milestone |
|---|---|---|
| M6 | **M7** | Announcements and external-source ingestion |
| — | **M8** | Question-paper library |
| — | **M9** | Authentication and cloud |
| M7 | **M10** | Academic intelligence |
| M8 | **M11** | Admin and data quality |
| M9 | **M12** | Hardening |
| M10 | **M13** | Pilot — experimental user test |
| M11 | **M14** | Alpha release |
| M12 | **M15** | College demonstration prep |

**No commit message or completion report is edited.** A historical document citing "M7 intelligence" or "M9 hardening" meant what this table's left column says; the right column is where that work lives now. Cross-references in `29`, `30` and `33` have been updated to the new numbers.

**Naming note:** the authorization for this work called it "M4". It is recorded here as **M5a** because roadmap M4 already has a distinct, partly-open meaning. The two labels refer to the same work; M5a is the authoritative one.

## 31.2 Dependency graph

```
M0 ──► M1 ──► M2 ──┬──► M3 ──┬──► M4 ──────────────┬──► M9 ──► M10 ──► M11 ──► M12
                   │         │                     │
                   │         └──► M5a ─► M5b ─► M7 ─┤
                   │              ▲                │
                   └──► M6 ───────┘                │
                        (independent, can run      │
                         in parallel with M5)      │
                                                   │
   M8 ◄─── depends on M5 + M6 ─────────────────────┘
```

**Critical path:** M2 → M3 → M4 → M9 → M10 → M11 → M12. M4 is the highest-value work and should not be delayed by M5 or M6, which are riskier and less certain.

**Parallelism:** M5a (reference data), M5b (document pipeline) and M6 (ingestion) are independent of each other and of M4. If M6 stalls on an external blocker, M5a and M5b continue. M5b is itself blocked on `OQ-008` and `OQ-019`, which is the main reason it was split out of M5a.

## 31.3 Milestone detail

### M2 — Architecture approval *(gate: human)*
Resolve the open decisions in `32`; revise the documents accordingly; freeze the initial architecture; convert `02`'s requirements into an issue backlog; initialise the repository and CI skeleton.

**Exit:** human approval of the architecture and of the Alpha scope; every blocking decision in `32` answered.

### M3 — Experimental foundation
Monorepo, React SPA, Express API skeleton, Postgres with initial migrations, design-system tokens and the ~15 components from `05`, routing and the app shell, seeded demo data (labelled), test harness, deployment of the experimental environment.

**Exit:** the site loads under 2 s on 4G, navigation works, CI is green, demo data is unmistakably labelled.
**Explicitly out:** accounts, real data, ingestion.

**Status: complete.** Delivered in two increments:
- *Increment 1* — monorepo, strict TypeScript, lint, test harness, `@gradtools/academic-rules` at 100% coverage (337 tests).
- *Increment 2* — the experimental vertical slice: app shell, dashboard, SGPA/CGPA, attendance, bunk planner, manual results, timetable, profile. Design tokens, repository boundary, future identity boundary. 366 tests total, 0 axe violations, production build 92.9 kB gzipped.

**Not yet started:** the Express API and PostgreSQL. Stage 1 is genuinely local-first, so neither was needed for the slice, and both remain later milestones.

### M4 — Core academic utilities *(highest value)*
`packages/academic-rules` in full: grade mapping, SGPA, CGPA, percentage, class, marks-needed, target CGPA, attendance and bunk calculations. Result entry, backlog derivation, attendance UI, timetable. Local-first persistence.

> "Backlog derivation" is **superseded by `OQ-056`** (M6 two-source model; see `08` §8.13): recorded backlogs are student-maintained; results yield a separate failure figure.

**Exit:** 100% branch coverage; the regulation's Annexure-I example passes; property-based tests pass; **validated against real grade cards**; client and server agree.

**This milestone alone delivers a genuinely useful product.** If everything after it stalled, GradTools would still be worth using — which is the intended property.

**Status: 🟡 substantially delivered inside M3, two criteria outstanding.** See the reconciliation note in §31.1. The outstanding items are the Annexure-I transcription and real-grade-card validation, both of which need source material the project does not yet hold. They are tracked as `32/OQ-023` and `32/OQ-024`.

### M5a — Reference data foundation · ✅ **DELIVERED**
The first server-side system: Express API, PostgreSQL, migrations, deterministic seed, and the read-only reference API (universities, schemes, branches, subjects, syllabus modules, rule-set metadata). Frontend consumes reference data through an API-backed repository while student data stays local.

**Exit:** migrations apply from a clean database; only verified reference data is publishable; the frontend reads real reference data over HTTP; no student data reaches the server.
**Deliberately excluded:** authentication, student cloud persistence, admin UI, Redis, queues.

**Exit criteria met.** Migrations apply from a clean database and a second run
applies nothing; the seed is idempotent; publication and rule-set activation are
gated by database CHECK constraints; the frontend reads real reference data over
HTTP through `ReferenceRepository`; two tests assert student data never leaves the
browser; the integration suite asserts no student table exists. 527 tests pass,
76 of them against real PostgreSQL. Format, lint, typecheck and build are green;
browser QA reports 0 accessibility violations, 0 horizontal overflow and 0 console
errors.

**Carried forward, deliberately:** `syllabus_modules` and `colleges` ship with
**zero rows** because no verified source exists (`32/OQ-025`). The table, the
route and the frontend empty state are implemented and tested; only the content
is absent. This is the intended outcome, not an unfinished task — inventing
curriculum data would be worse than an honest gap.

**Also carried forward:** the M4 criteria `32/OQ-023` (Annexure-I transcription)
and `32/OQ-024` (validation against a real grade card) remain open. `OQ-024` is
the most valuable outstanding verification in the project.

### M5 — Shared source + academic content foundation · ✅ **DELIVERED**

**Roadmap change, recorded here (`DEC-021`).** M5b (documents) and M6 (external
sources) were previously sequential. They are now **two parallel tracks over one
shared layer**, because the thing they were queued behind is the same in both
cases: knowing where material came from and whether it may be shown.

```
                 ┌─────────────────────────────────────┐
                 │  Shared Source / Provenance /       │
                 │  Rights / Verification / Publication│
                 │  / Source Health                    │
                 └────────────┬────────────────────────┘
                              │
              ┌───────────────┴───────────────┐
              ▼                               ▼
   M5A Document / paper pipeline    M5B Permitted external sources
```

Splitting them the old way meant either building the source model twice or
blocking one track on the other. Sharing it means a document and an announcement
answer "where is this from" and "may we show it" the same way.

**Historical milestone numbers are unchanged.** M5a (reference data, delivered)
keeps its name and its commit references. This milestone is **M5**, and its two
tracks are **M5A** and **M5B** — capitalised to distinguish them from the earlier
lowercase M5a/M5b.

**M5A — Document / paper pipeline.** Quarantine-first lifecycle: validation
against hostile input, content-addressed storage behind an object-store
interface, `pdftotext` extraction in a limited child process, structural
sectioning. No question segmentation and no module mapping — those need the
extraction proven first.

**M5B — Permitted external sources.** Source registry with robots, terms, rights
and verification gates as database constraints; adapter contract with pure
`parse`/`normalize`/`validate` and a gated `fetch`; change detection that records
rather than delivers.

**Exit met:** shared registry and rights model exist and are constraint-enforced;
HOST/LINK/PRIVATE/BLOCKED behave and are tested; every source is disabled by
default and none can be enabled past the gates; document quarantine and
validation reject every hostile fixture; extraction reports `text_available`,
`ocr_required` or `extraction_failed` without ever silently OCR-ing; the VTU
adapter framework exists and its source stays disabled; no result scraping
exists.

**Deliberately excluded:** question segmentation, module mapping, OCR, AI,
notification delivery, admin dashboard, authentication, Supabase, student cloud
persistence.

**Hardened in M5.1.** Two gates were narrowed after review. `enabled` now
requires `access_method = 'http_fetch'`, so a manual-delivery source can never
become an automated one; and a document must be `validated` or `extracted`
before it can be `host` or `link`, so quarantine holds for publication as well
as for processing. Neither gap had ever been exercised. 702 tests pass, 238
against real PostgreSQL.

**Carried forward:** `OQ-008` (redistribution) keeps the public tier
unreachable; `OQ-006` (VTU terms) keeps the announcements source disabled;
`OQ-019` (do real papers carry a text layer) is unanswerable until real papers
arrive — the pipeline is proven on synthetic fixtures.

### M5A — Document / paper pipeline · ✅ **DELIVERED (private path)**
The safe document lifecycle: import, quarantine, validation against hostile
input, content-addressed object storage behind an interface, `pdftotext`
extraction in a child process, and structural section persistence. A private
documents UI. No OCR, no question segmentation, no AI, no public file serving.

**Exercised on real documents.** 65 supplied academic PDFs went through the
shipped path; 9 yielded usable text, 54 were scans, 2 were HTML masquerading as
PDFs and were rejected by the magic-byte check. The exercise found and fixed two
validator false positives that were rejecting 7 legitimate papers (docs/specs/17
§17.11a).

**Carried forward:** `OQ-019` is **PARTIALLY VERIFIED** — real papers are
confirmed to be a mixed corpus and scans dominated this sample, but one local
sample does not generalise and OCR quality is untouched (`OQ-019a`). `OQ-027`
(production object storage) and `OQ-028` (retention) remain open and are stated
in the UI rather than assumed.

### M5A.1 — OCR feasibility benchmark · ✅ **DELIVERED (evidence only)**
Two fully local OCR engines benchmarked over 10 scan-like documents. **No OCR
implemented.** Outcome: `OQ-019a` PARTIALLY VERIFIED, `DEC-021` recommends local
Tesseract when OCR is built, and `OQ-029` records that VTU uses more than one
question-paper format — found because a first rubric wrongly scored 4 correctly
read papers as POOR.

**Known before OCR can ship:** Kannada recovery is currently zero on both
engines, mathematics does not survive, and ~1.5–2 s/page does not fit the
synchronous path — OCR is the trigger for background processing that `ED-41`
anticipated.

### M5A.2 — OCR qualification · ✅ **DELIVERED (evidence only)**
20 scan-like documents through Tesseract at a corrected configuration. **No OCR
implemented.**

**Resolved:** Kannada works with `kan.traineddata` and `-l eng+kan` (3 922
codepoints, both scripts surviving, coherent question text) — M5A.1's "zero
recovery" was an artefact of having only `eng` installed. PSM 3 for descriptive
and PSM 6 for MCQ beat the single `--psm 6` preference. 150 DPI confirmed at
~1.07 s/page, 2.8× faster than 300 DPI.

**Segmentation is feasible for module, question number, marks and CO** — 15–20
complete rows per descriptive paper with all three attached. **Sub-question
letters are recovered only 3–4 times in 15–20 rows**, and mathematics does not
survive at all.

**`OQ-019a` stays PARTIALLY VERIFIED**, because two of the seven fields are not
dependable. `DEC-021` (local Tesseract) is confirmed and upgraded to **(B)
implement with a later quality loop**.

### M5A.3 — Production OCR pipeline · ✅ **DELIVERED**
Includes the long-running worker runtime (`pnpm --filter @gradtools/api worker`):
idle sleeping, startup and periodic stalled recovery, dependency check at boot,
anonymous worker ids, and drain-then-exit shutdown. Concurrency proven with two
real processes against one database.
OCR implemented: local Tesseract, 150 DPI, format-dependent PSM, `eng+kan` where
Kannada is detected, run as a background job on a PostgreSQL-backed queue with
`SKIP LOCKED`, retries with backoff, and stalled-job recovery.

Verified end to end on real scans: a poor-quality DBMS paper and a Kannada MCQ
paper both reached `ocr_extracted` (the latter correctly detected as
`mcq` / `eng+kan` / PSM 6), and a maths paper reached `ocr_needs_review` with
the caveat that formulas are not reconstructable.

**Deliberately still absent:** question segmentation, module mapping,
embeddings, prediction — sub-question identity is recovered only 3–4 times in
15–20 rows, so anything keyed on it would rest on the least reliable field
available (`OQ-019a`).

### M5A.4 — Positional extraction · ✅ **DELIVERED (prototype + evidence)**
A deterministic positional layer: one `PositionedToken` representation fed by
both `pdftotext -tsv` (native) and `tesseract tsv` (scans), line grouping by
vertical overlap, and a structural parser producing questions, sub-questions,
marks, Bloom's level and CO with bounding boxes and structural confidence
states. **No AI, no embeddings, no semantic classification.**

**The OQ-019a answer:** sub-question recovery goes from 3–4 of 15–20 rows on
flattened text to essentially complete on native PDFs and substantially improved
on scans. Marks/Bloom's/CO are recovered by column position rather than by regex.

**Two limits found and recorded:** positional extraction is a
descriptive-paper technique — MCQ gains little — and the worst scan yields
nothing rather than unreliable rows, by deliberate choice.

### M5A.5 — Structured question persistence + human review · ✅ **DELIVERED**
Parser output became durable academic data: `extracted_papers` →
`extracted_questions` → `extracted_sub_questions`, plus `extracted_mcq_items` as
a separate shape. Every record carries its document, page, bounding box, parser
version and extraction version.

**Machine values are immutable; human corrections live beside them**, so the
effective value is `reviewed ?? machine` and the original is never lost.
Reprocessing with a new parser version ADDS a version and leaves prior reviews
intact; re-running the same version does nothing at all.

**Three trust signals kept apart:** OCR confidence, structural confidence, human
review state. No numeric accuracy score anywhere.

Verified on seven real papers (native 20 Q / 47 sub reproduced exactly), 901
tests, and browser QA with 0 axe violations and 0 overflow at four viewports.

**Two real defects found by running it:** `pdftotext` ambiguity between Xpdf and
poppler silently disabled native positional extraction, and `-l eng+kan` without
the language pack degraded to English with no error at all.

**Kannada is NOT re-verified in this milestone** — the language pack is not
installed on the development machine.

### M5A.6 — Review workbench + corpus ground truth · ✅ **DELIVERED**
A review surface over extracted questions: accept, correct or reject each
question, sub-question and MCQ item, with the machine's original always visible
beside a correction. A queue orders what is left `review_required → low →
medium → high` — an ordering, never a score. Migration 0008 added the three
correctable fields the workbench needed (sub-question Bloom's and CO, MCQ
options) and the queue's priority function.

**14 real papers loaded, 71 records adjudicated across 4 of them.** Module 100%,
sub-question label 97%, MCQ item number 100%; question number 38% overall but
9/9 where the number sits on its cell's first row.

**Two parser defects measured, and deliberately NOT fixed here:** question text
is truncated at the marks column (0/12 native texts exact), and a vertically
centred question number is never recovered. Fixing the parser now would
invalidate the corpus built to evaluate parser changes.

**The confidence model was measured, not assumed:** `low`/`medium` are
dependable warnings; **`high` was accepted only 50% of the time**.

**The reviewer was an AI agent, not a human** — recorded as
`agent-adjudication`. Human ground truth remains outstanding.

### M5A.7 — Deterministic parser correction · ✅ **DELIVERED**
The three defects M5A.6 measured, fixed geometrically. No AI of any kind.

**A — text truncation.** v1's "right-hand 30%" boundary was measured 90–100pt
too far left on every paper in the corpus. v2 finds the marks column by looking
for what a column is: a narrow stack of short tokens repeated down the page. No
column found means no truncation, a flagged page, and nothing marked clear.

**B — centred question numbers.** The right-hand columns now anchor cells rather
than the parser working row by row, so a `Q.1` sitting beside part (b) owns the
whole run. `1BPHYS102` went from 15 numberless fragments to 5 correctly numbered
questions; numbered questions across the paper went 1 → 10.

**C — MCQ instructions.** Two structural cues must both agree — numbering
restarts at 1, and nothing before the restart has options. Reads no English, so
it works on a Kannada block. `BENGK106` 48 → 45 items, the three removed being
exactly the instructions adjudication identified.

**v1 is frozen, not replaced.** Re-extraction adds a version beside it and
inherits no review — verified on a real document.

**Higher is not better, and both directions are reported:** v2 gains 2 false
positives on `BCHEM102` that are the two sub-parts v1 dropped entirely, and
produces fewer records on `BENGK106` because it stopped inventing three.

25 regression tests pinning each defect from both sides; 963 tests total;
browser QA with 0 axe violations. **v2 output has not been adjudicated** — the
M5A.6 metrics describe v1.

### M6 — Student academic core · ✅ **DELIVERED**
The eight-semester degree became the product. A student can enter four years of
history, mark where they are, keep this semester's subjects, track backlogs, and
see CGPA, percentage, subject trends and degree progress — **without touching
the question-paper pipeline at all**.

**All eight semesters, always.** `planned` / `in_progress` / `completed`, with a
student who starts in their third year treated as the normal case. No status is
derived from a date.

**Every number comes from `@gradtools/academic-rules`.** A new pure module
organises results across semesters and computes nothing; `SemesterResult` now
pins its `ruleSetId` so a later regulation cannot re-grade a semester already
sat.

**Deterministic analytics, no AI.** Subject trend only where a subject was
re-sat; strong/weak measured against the student's own average with the rule
printed on screen; "not enough history yet" below five graded subjects; credits
remaining reported as unknown rather than invented.

**No server, no auth, no new table.** Three local repositories behind the
existing bundle. The public repository holds zero real academic records.

1018 tests; browser QA at four viewports with 0 axe violations and 0 overflow
after fixing two real defects it found.

**The paper-intelligence pipeline is parked**, not removed — it remains the
future differentiator (M6 §27).

### M5b — Document pipeline · superseded
Folded into **M5 / M5A** above. Retained as a heading so earlier references
resolve.

### M7 — Announcements and notifications · ✅ **DELIVERED, with the source still closed**
*Was M6 before the student academic core took that number; see the reconciliation note above.*

Announcement model with provenance and a verification gate, deduplication, operator entry behind the loopback boundary, deterministic client-side relevance, a notification model that lives on the device, and deterministic priority. See `07` §7.14, `08` §8.14–8.15, `09` §9.16, `10` §10.14, `12` §12.12, `13` §13.15, `14` §14.15, `20` §20.12.

**What was NOT delivered, and is not a gap to quietly close:** the VTU announcements adapter. `OQ-026` / `OQ-006` remain open, so the source stays `enabled = false`, `terms_status = 'unknown'`, `access_method = 'none'` — enforced by the source gate and asserted by a test that fails if anyone enables it. **No real VTU announcement has ever been ingested.** Everything M7 was verified against is an operator entry or a labelled demo fixture.

Change detection, health monitoring and scheduling were built as the framework describes but have never run against a live source, and this repository claims nothing about how they behave against one.

**Exit, as met:** publishing requires verification (a database CHECK, not application code); a content change withdraws verification; no notification is derived from unvalidated data; the feed endpoint receives no student context at all; 0 axe violations and 0 console errors across 320/390/768/1280.

### M8 — Question-paper library · ✅ **DELIVERED, with the shelves nearly empty**
*New number. The work M5A–M5A.7 built had never been surfaced to a student.*

Browse, search and filter past papers by subject, code, scheme, branch, semester, year and format; open a hosted paper in the browser's own viewer; follow a link-only paper to its source. A view over `documents`, not a second document model. See `07` §7.15, `08` §8.16, `09` §9.17, `10` §10.15, `12` §12.13, `13` §13.16, `17` §17.20, `18` §18.10.

**The scope was read narrowly on purpose.** M8 is a finding tool. `OQ-031` blocks presenting extraction as reliable, so the library shows structural counts with the caveat attached and never a reviewed-versus-unreviewed claim about individual questions — the browsing surface exists, the corpus assertions do not.

**What is NOT delivered, and is not a gap to quietly close:** papers. `OQ-008` is open, so no third party's paper may be promoted to `host`, and the only documents that legitimately reach that state are the ten synthetic ones GradTools wrote itself. The library works; it is nearly empty of real material, and that is the rights model behaving correctly rather than failing.

**Exit, as met:** rights and presentation gates hold and are enforced by the database, not by the router; `private` and `blocked` are 404 rather than 403; the file route accepts an opaque id and nothing else; no URL is fetched or proxied; no structural count is presented without saying it was not checked by a person; 0 axe violations and 0 app console errors across 320/390/768/1280.

### M9 — Authentication and cloud · ✅ **DELIVERED, providers not yet configured**
*New number. Anticipated by the repository boundary since M3.*

Optional sign-in through Supabase Auth, `auth_user_id` as the only identity key, a student cloud in Supabase Postgres with row-level security on every table, an account-scoped local store, and a sync layer that detects conflicts instead of resolving them silently. See `07` §7.16–7.17, `08` §8.17, `09` §9.18, `10` §10.16, `11` §11.13, `12` §12.14, `13` §13.17, `22` §22.17.

**`DEC-022` reverses `11` §11.2.** Google and Apple were rejected there on privacy grounds; M9 adopts them anyway with the cost recorded rather than argued away (`11` §11.13).

**LOCAL-FIRST STILL WORKS COMPLETELY.** No account, no network, no degradation — verified in a browser with the network cut.

**What is NOT delivered, and is not a gap to quietly close:** a single real sign-in. Google and Apple provider configuration (dashboard, Apple Developer key, redirect allowlist) is outstanding, so **no Google, Apple or email sign-in has ever been performed** and no claim that they work appears anywhere in this repository. The screens render, and Supabase Auth's recovery endpoint answered a real request. Everything past that is NOT VERIFIED (`25` §25.15).

**Verified in M9.2.** One real provider — email — was configured and exercised end to end: a real sign-in in Chromium, a real ES256 token, real JWKS verification, real `/me`, real sync of 29 records including 10 result subjects, real cross-user denial, a real conflict, a real deletion that cascaded to zero, and a real export. Google and Apple remain **NOT CONFIGURED and NOT VERIFIED**, and no claim that they work appears anywhere. See `11` §11.14, `22` §22.19, `23` §23.16, `25` §25.16.

**Corrected in M9.1.** Three defects found in review and fixed: `result_subjects` was in the schema but not in the sync, so a result could reach the cloud without the subjects it is made of; a record created and deleted before its first sync was being created by that sync; and one rejected record aborted the transaction, silently discarding every other record in the same push. See `08` §8.18, `09` §9.19, `10` §10.17, `13` §13.18, `22` §22.18.

**Re-scoped by the attendance ledger, and the scope is now written down.** M9 was built when attendance was two integers per subject, and its account carried them like any other record. With the per-class ledger those integers became a DERIVED CACHE, and a device on `schemaVersion >= 1` publishes no attendance row at all — because two devices each deriving their own figure from their own ledger and writing one shared row cannot settle. What an account syncs is therefore an allowlist, stated in `07` §7.16 and `11` §11.15 rather than left to be inferred: the academic record syncs; the per-class ledger, the date-specific timetable overrides and the observations made of a synced total are **device-local in this phase**. The product says so on Settings → Data & privacy and on the attendance Date view, and `apps/web/test/auth-boundaries.test.ts` asserts the allowlist as data so the boundary cannot drift quietly.

**Verified again after the attendance work.** The account lifecycle was re-proven against real row-level security on the same migration Supabase runs: one `auth_user_id` gets exactly one profile however often it signs in, the profile id is stable across sessions, an email change re-keys nothing, two accounts cannot see each other, deletion removes one account and leaves the other, and a deleted account that signs in again starts empty (`services/api/test/account-lifecycle.test.ts`). The browser build was scanned for credential shapes rather than names (`apps/web/test/bundle-secrets.test.ts`).

**Still NOT VERIFIED, and not claimable:** Google and Apple. Neither is configured on any project this repository can reach, and a checkout with no `.env` has no project at all — so no provider round trip was performed in that state, and none is reported as if it had been. What changed is only the honesty of the failure: a provider a project has not enabled now tells the student the method is unavailable rather than "something went wrong" (`11` §11.16).

**Exit, as met:** authorization is enforced by the database, not the application — proven against the live Supabase project and by 22 tests against the same policies locally; there is no route that takes a student identifier; the API refuses to boot on a connection that can bypass RLS; a conflicted sync updates nothing; two accounts on one browser cannot see each other's records; signing out deletes nothing; account deletion cascades; export is RLS-scoped; 0 axe violations and 0 console errors across 320/390/768/1280; no secret in the browser bundle.

### M10 — Academic intelligence
Local embeddings, similarity ladder, clustering, topic matching, frequency analysis, evidence-first presentation.

**Exit:** the evaluation in `18` §8 is run and its results recorded; no output below 4 papers; no prediction language anywhere; every score carries its evidence.

**Depends on M8**, not merely on M5A: intelligence over a corpus students cannot see would have nowhere to surface.

### M11 — Admin and data quality
Source health dashboard, job monitor, review queue, corrections with audit, data-quality checks, the one-click fixture capture.

**Exit:** an operator can determine why any piece of data failed, from the admin UI alone.

### M12 — Hardening
Security review, accessibility manual pass, performance tuning, E2E completion, dependency audit, upload security verification, rate limits, error handling, backup/restore rehearsal, observability and alerting.

**Exit:** the Alpha readiness checklist (`30` §8) passes in full.

Together with M11 this is the "admin / hardening" pair: M11 makes failure diagnosable, M12 makes the product safe to hand to strangers.

### M13 — Pilot — experimental user test
10–30 students for 1–3 weeks. Observe, survey, fix critical problems, decide the feature freeze from evidence.

**Exit:** feature freeze agreed, based on data rather than preference.

### M14 — Alpha release
Deploy, release notes, known limitations, supported scope, bug-report route, final validation.

**Exit:** a shareable Alpha meeting `30` §11.

### M15 — College demonstration prep
Demo script, evidence pack, privacy explanation, data-source explanation, limitations, pilot proposal.

**Exit:** presentation-ready per `29` §4.

## 31.4 Risk register

| ID | Risk | L | I | Score | Mitigation | Owner |
|---|---|---|---|---|---|---|
| R-01 | A wrong academic calculation reaches a student | M | **Critical** | **High** | Clause-cited rules, property tests, real-grade-card validation, Sev-1 process | Dev |
| R-02 | Question-paper licensing prohibits redistribution | M | High | **High** | Resolve `OQ-008` before M5 completes; the data model supports link-only and analysis-only fallbacks | Human |
| R-03 | Papers are scanned images, making OCR the main path | M | Med | Med | Validate early (`OQ-019`); OCR is already designed in; extraction failure still leaves the library usable | Dev |
| R-14 | M4's academic validation stays open indefinitely because grade cards never arrive | M | **High** | **High** | Tracked as `OQ-024`. The calculators are already property-tested and clause-cited; what is missing is confirmation against VTU's actual practice, which only real grade cards give | Human |
| R-04 | Terms review blocks the announcements source | L | Med | Med | Framework built and testable regardless; manual entry is the fallback | Human |
| R-05 | Syllabus data entry is larger than estimated | **H** | Med | **High** | Confirmed real in M5a: the schema and API exist, but the *content* needs a verified source per subject. Seed deliberately left partial rather than invented | Dev + Human |
| R-06 | Students will not enter attendance manually | M | High | **High** | Test in M10; if it fails, reprioritise toward results and papers | Evidence |
| R-07 | The embedding model exceeds the container budget | M | Med | Med | Measure in M2 (`06` §6.8); fall back to a sidecar or hosted, reopening `DEC-006` | Dev |
| R-08 | Solo operator burnout / time | **H** | High | **High** | Milestones are independently valuable; M4 alone ships a useful product; no milestone requires a sprint | Human |
| R-09 | USN storage objected to at pilot | L | Med | Low | Downgrade to salted hash pre-designed (`12` §4); DOB already removed (`DEC-008`) | Human |
| R-10 | A source changes structure repeatedly | M | Low | Low | Fixtures, health monitoring, publish blocking | Dev |
| R-11 | The college declines a pilot | M | Med | Med | The product remains useful direct-to-student (`01` §1.6) | — |
| R-12 | A managed free tier proves unsuitable (DB autosuspend) | M | Low | Low | Validate in M2 (`OQ-020`); budget allows a paid tier | Dev |
| R-13 | Scope creep from Stage 2 feature requests | **H** | Med | Med | Freeze criteria in `30` §3; P2 promotion requires evidence | Human |

**The two highest-attention risks are R-01 and R-08.** R-01 because it is the only failure the product cannot recover from; R-08 because it is the most likely reason a solo project stops.

## 31.5 Human decisions by milestone

| Milestone | Decisions required |
|---|---|
| M2 | Approve architecture and Alpha scope; resolve every blocking item in `32`; confirm hosting; confirm the college and branch |
| M5b | `OQ-008` licensing; supply the paper corpus |
| M6 | `OQ-006` terms review; approve enabling the source |
| M9 | Approve the security review outcome |
| M10 | Approve the feature freeze |
| M11 | Approve the Alpha release |
| M12 | Approve the college approach and the demonstration content |

**No milestone proceeds past its gate without the human decisions listed.** This is the mechanism that keeps the human-in-the-loop rule operative rather than aspirational.

## 31.6 Definition of done

Per feature: the eleven criteria in `22` §13.

Per milestone: every feature done; tests green; documentation updated; the exit criterion demonstrably met; **the human has approved the gate where one exists.**

Per stage: the exit signal in `01` §1.6 observed in reality, not asserted.

## 31.7 Post-Alpha directions (not committed)

| Direction | Depends on |
|---|---|
| Additional schemes (2021, 2025) | Verified rule sets per scheme |
| Additional colleges | Demand, plus per-college verification |
| Autonomous colleges | Access to their regulations |
| Timetable and reminders | Stage 2 evidence |
| Richer marks analytics | Result data volume |
| Model papers | Corpus |
| Telegram delivery | Demand |
| Institutional dashboards | A pilot, plus a fresh privacy decision |
| VTU conversation | Stage 4 success and an introduction |

**None of these is promised.** They are recorded so that the architecture's extension points are deliberate, and so that a request for one can be answered with "here is what it would depend on" rather than a guess.

## 31.8 M9.3 — frontend redesign · ✅ **DELIVERED**

The interface was functionally complete and read like an internal admin tool:
46 uses of one container primitive, every region the same weight, subject codes
without names, and a resource list occupying a phone's entire first screen.

Rebuilt around information hierarchy rather than containers. See `05` §5.14–5.15
for the design rules and the permanent anti-template constraints, `07` §7.18 for
the navigation and dashboard model, `22` §22.20 for the QA, and `23` §23.17 for
what it cost (nothing: no dependency added, CSS slightly smaller, page heights
down by a third to a half).

**Fixed a latent defect while there:** six stylesheets referenced CSS custom
properties that were never declared. Custom properties fail silently, so those
rules had been falling back since M8 with nothing to show for it.

**Theme customisation remains DEFERRED.** No picker, no accent selector, no
per-user colours. The token architecture is centralised and ready for a future
milestone to override values rather than rewrite components.

**Semester 5 pilot (7 September 2026):** the dashboard leads with the current
semester and its status, which makes "Semester 5 · In progress" the natural
reading of the screen. **The date is not in the code**, and no business logic
derives a semester from the calendar (`ED-71`).

## 31.9 M9.4 — reference-driven visual redesign · ✅ **DELIVERED**

M9.3 made the product structurally right and left it looking anonymous. M9.4
gives it a visual identity, derived from five supplied reference images rather
than from a house style.

Delivered: a revalued token system (violet-black dark default, lavender light
theme, two-violet accent split, ambience and glow as separate tokens), a
tightened type scale with light display weights, pill actions, mobile modules,
a bottom bar with an active pill, a circular top-bar action, and a next-class
accent on the dashboard's Today list.

See `05` §5.16-5.17 for the visual language and the explicit list of what was
*not* taken from the references, `07` §7.19 for the two component changes,
`22` §22.21 for QA in both themes, and `23` §23.18 for the cost (no dependency;
+0.7 kB gzipped CSS).

**Fixed while there:** `.primaryLink` on the account screen was white on
`--accent` at 2.72:1 — a WCAG AA failure on the control that starts sign-in.

**Theme customisation remains DEFERRED** (M9.4 §25). No picker, no accent
selector, no per-user themes. The system now carries two complete themes driven
by `prefers-color-scheme`, which is the architecture a future picker overrides
rather than replaces.

**Semester 5 pilot (7 September 2026):** the dashboard leads with the semester
and its status, now marked with the product's one accent chip. **The date is
still not in the code** and no business logic derives a semester from the
calendar (`ED-71`).

## 31.10 M9.5 — reference-driven layout redesign · ✅ **DELIVERED**

M9.4 revalued the tokens and left the structure alone, which produced the old
application in a new palette. M9.5 changes the structure.

**The sidebar is gone.** Navigation is a two-tier horizontal bar: the three
areas on top, the destinations inside the open area beneath. Both tiers scroll
sideways on a phone; the bottom bar keeps its five chosen destinations and now
also selects the area.

**The dashboard is two columns** — the student's own semester in the main
column, what-changed and where-else in a sticky rail. `Module` returns as a
primitive for content that sits *beside* a page rather than in it, with a stated
test for when to use one. Section headings are readable again at 16px solid
rather than 13px uppercase muted.

See `05` §5.18 for the design language, `07` §7.20 for the two component
changes, `22` §22.22 for QA across nine widths in both themes, and `23` §23.19
for the cost.

**Three defects fixed**, one of them predating the milestone: an unnamed brand
link below 480px, a clipped area tab at 390px, and subject codes breaking one
character per line in the timetable week grid between 900 and 1080px.

**Theme customisation remains DEFERRED.** **VTU polling remains DISABLED.**

## 31.11 M9.5.1 — visual fidelity pass · ✅ **DELIVERED**

M9.5 fixed the architecture; the surfaces were still wrong. A third reading of
the references — for micro-detail rather than structure — found that neither
ever puts content directly on the page ground, and that their controls and
navigation are markedly more generous than what had been shipped.

`Panel` draws a surface again and the surface-less `Section` is deleted, so
there is one container primitive rather than two. The bar is 64px with tabs
8px apart; buttons gained side padding; the panel radius, the border value and
the metric column cap were all measured off the references and corrected.
Question papers, Results and Attendance moved to *one bordered surface with
dense rows inside* — the reference's answer to density, and neither fifty cards
nor fifty floating rows. `--settings-max` stops pages of prose and switches
from spreading across a 1920px window.

Both bundles got **smaller**. See `05` §5.19, `22` §22.23, `23` §23.20.

**Theme customisation remains DEFERRED. VTU polling remains DISABLED.**

## 31.12 M9.5.2 — iconography · ✅ **DELIVERED**

A purpose-built GradTools icon set: **32 shapes**, one `viewBox`, one stroke weight,
five tokenised sizes, accessibility enforced in the component rather than at the call
sites. `lucide-react` removed — its 2px stroke read heavier than the type beside it,
and stroke weight is not something a library exposes per icon.

Every destination has its own glyph; Account and Profile no longer share one. Contextual
marks were added only where they earn their place — empty states, retry, sign out, back,
the search field, external links, status pills — and deliberately not on metric labels.

See `05` §5.20 for the set's rules and the two decisions inside it (the `gpa` optical-size
fix; pruning what nothing renders), `22` §22.24 for QA and the environment it exposed,
`23` §23.21 for the cost.

**`tests/README.md` now documents the QA environment** — the harness's origin, the API,
its CORS requirement, and the two silent failure modes that make a green sweep
meaningless.

**Theme customisation remains DEFERRED. VTU polling remains DISABLED.**

## 31.13 M10A — deterministic academic intelligence · ✅ **DELIVERED**

Most of M10A already existed. M6 built the eight-semester model, cumulative
standing, subject performance, the own-mean strength classification, backlogs
and graduation progress — and built them to the same rules M10 specifies
(own baseline, ±1 grade point, minimum five graded subjects, no percentile, no
fallback for an unavailable rule set). The honest finding at the start of this
milestone was that **the domain layer was largely done and the gaps were
narrow.**

Delivered: `semesterHistory` (§6, §7) and `dataCompleteness` (§19), surfaced on
"My degree" as a Semester history panel and a one-line basis statement.

| Decision | Outcome |
|---|---|
| Where it lives | **Extended "My degree"**, no new route — a separate Insights page would have duplicated ~70% of it (`07` §7.21) |
| Trend form | **Inline bars + signed deltas**, no chart library. `OQ-040` stays closed as deferred |
| Mean SGPA | **Refused.** CGPA is the authoritative aggregate (`16` §16.12) |

**M10B (question-paper intelligence) and M10C (AI) are NOT started**, per §55 and
§65. M10C remains explicitly out of scope: no model, no embedding, no hosted
inference, and no academic record leaving the device.

**Theme customisation remains DEFERRED. VTU polling remains DISABLED.**

## 31.14 M10B — question-paper intelligence · ✅ **DELIVERED (scoped by evidence)**

M10B began by measuring the corpus, and the measurement changed the milestone.

**Shipped:** versioned question normalisation (`question-normalization-v1`),
tested lexical similarity, a measurement harness, cross-paper question search
(API + UI), and confidence/provenance-aware presentation.

**Deliberately not shipped as student features:** repetition and similarity.
The nine current papers are nine different subjects from one sitting, so no
question in the corpus can repeat. "Found in 0 papers" would state something
about VTU that is a fact about our corpus.

**AI decision gate (§62): D — AI not yet justified.** Not because models are
poor, but because the corpus cannot pose the question. See `18` §18.y.

**M10C is NOT started.** No model, no embedding, no hosted inference.

## 31.15 M10B.1 — question search verification · ✅ **DELIVERED**

A verification pass, not a milestone. It closed M10B's stated gap — question
search had never been seen populated in a browser — and reconciled the corpus
counts that did not sum.

**Closed:** populated search verified in real Chromium at 390 and 1280 against
the real corpus, with filters, keyboard navigation, "Open the paper", security
probes and 0 axe / 0 overflow / 0 console errors.

**Reconciled:** 126 = 65 empty + 60 tokenisable + 1 non-empty-but-untokenisable.
The old figures used incompatible definitions; the definitions are now stated.

**Found:** `positional-v2` produces **no text at all** on native PDFs while its
superseded v1 did — the whole of the 42-question native set. `OQ-047`, not fixed
here.

**Fixed:** module rendered as a bare digit.

**OQ-045 stays open.** The corpus is still nine subjects in one sitting; nothing
about search working changes whether repetition can be evaluated.

## 31.16 M10B.2 — native question text · ✅ **DELIVERED (root cause was not the parser)**

M10B.2 was commissioned to fix a parser that loses native text. **The parser
does not lose native text.**

`positional-v2` treats "Q1" as a container and puts the prose on its parts,
which is how a VTU descriptive paper is actually built. All 107 native
sub-questions carry text. v1's apparently-healthy figures came from storing the
same sentence twice — once as a pseudo-question numbered `"?"` and once as a
sub-question.

The real defect was in **question search**, which indexed parent questions only.
It now unions sub-questions, naming each `1(a)` and taking module from the
parent. Searchable records went **47 → 188**; native questions went **0 → 107**.

See `17` §17.x for the investigation, `18` §18.aa for the fix and the
reconciliation, `22` §22.28 for tests and browser verification.

## 31.17 Academic reference integration · ✅ **DELIVERED (scoped)**

Five real academic artifacts were inspected: two revisions of a college
timetable, two VTU provisional results (Semesters 1 and 4) and a VTU draft
examination timetable. **None is committed** — they carry a real seat number,
name and staff contact numbers.

**Delivered:** `evaluateCourseResult` in the academic rules engine, which
answers "did this course pass, and is it a backlog?" from printed internal,
external and total marks against the three heads of 22OB 6.3. The product's
"backlog below 18" is that rule — 35% of the 50-mark printed SEE scale — and is
derived, never written down. A parameterised test covers 8- and 9-subject
semesters.

**The finding that shaped it:** a real Physical Education row carries an
internal above the ordinary CIE maximum, an external of 0, and a printed `P`.
A bare "external below 18" would call that a backlog. It is a CIE-only course
(22OB 6.1(3)), so the SEE head is `not_applicable`, not failed. The marks are
not reproduced; the shape is what matters.

**Deliberately not delivered:** the result model still cannot store internal,
external, total, status or announcement date, and still requires a grade letter
and credits that a provisional result does not print. Closing that needs a local
type change, a cloud `result_subjects` migration, sync changes and a results-UI
rebuild — a coherent milestone of its own rather than a tail added to this one
(`OQ-049`).

## 31.18 Public repository privacy cleanup · ✅ **CURRENT TREE CLEAN** · ⚠️ **HISTORY NOT PURGED**

The repository is public. M4 (`957a25b`) committed a fixture transcribing a real
VTU provisional result — the project owner's own semester-4 record, nine subject
rows plus the exam session and announcement date. It survived every milestone
since. The rule that replaced it is in docs/specs/12 §12.16.

**Current tree.** The fixture and its test are replaced by synthetic
equivalents, renamed `synthetic-grade-card.ts` / `synthetic-grade-card.test.ts`
so the distinction cannot be missed. `marks.test.ts` carried real rows too and
is sanitized identically. The findings the artifact produced are preserved as
historical statements; the marks are not. 1382 tests before and after, 100%
branch coverage retained, nothing deleted or weakened.

Scanned the whole tree, not just the diff: no USN-shaped token outside the
documented `1XX22CS001` placeholder, no phone numbers, no real email addresses
(all `example.test`), no secrets or credentials beyond `.env.example` files.
Subject codes such as `BCS403` in the paper library, seeds and UI tests are
published curriculum identifiers carrying no marks, and were deliberately left
alone.

**History — audited, NOT rewritten.**

| Question | Answer |
|---|---|
| Does public history still contain the real record? | **Yes** |
| Which commit introduced it? | `957a25b` |
| Reachable from `origin/master`? | **Yes** |
| Commits on `master` whose tree contains it | **45 of 58** |
| Tags or other branches carrying it | None — `master` only |
| Rewritten or force-pushed? | **No** |

**Deleting a file in a new commit does not remove it from earlier commits.**
The history rewrite that followed is recorded in §31.19.

## 31.19 Public Git history purge · ✅ **MASTER HISTORY CLEAN** · ⚠️ **OLD OBJECTS STILL SERVED BY GITHUB**

Performed 2026-08-31, with explicit approval. §31.18 cleaned the working tree;
this rewrote the history behind it.

### What was done

`git filter-repo` over all 59 commits of `master`, in a temporary clone rather
than the primary working copy:

- **Paths removed from every commit** — `test/fixtures/real-grade-card.ts` and
  `test/real-grade-card.test.ts`. Both existed only to hold or consume the real
  record.
- **Contents rewritten in place** — the real marks, the exam session and the
  announcement date were replaced with structural descriptions or synthetic
  equivalents inside `src/marks.ts`, `test/marks.test.ts`,
  `test/course-result.test.ts` and docs `16`, `22`, `31`, `32`. Those files are
  legitimate and were **not** deleted from history; only the real values in
  them were replaced.

| | Before | After |
|---|---|---|
| Commits on `master` | 59 | 59 |
| Commits whose tree held the record | 47 | **0** |
| First affected commit | `957a25b` | — |
| `master` HEAD | `0dab336` | `2d3609b` |
| Working-tree content at HEAD | — | **byte-identical** (same tree hash `2445e029`) |

The tree hash being unchanged is the proof that this altered history and
nothing else: not one byte of the delivered product differs. 1382 tests before
and after, `pnpm verify` green.

### Verified by content, not by filename

Every one of the **838 blobs** reachable in the rewritten repository was
decompressed and searched for the record's signatures — the nine row triples,
the totals array, the fixture label, the session and the announcement date.
**No category-A signature survives.** The single match is a deliberate guard
comment in `synthetic-grade-card.test.ts` naming the old label so that a
regression would be obvious.

### What this did NOT achieve — read this before assuming the data is gone

**Correction (2026-11-01):** this purge did not search commit messages, and a real
course row survived in one, then returned to test files. See `12` §12.16.

**GitHub still serves the pre-purge commits by direct SHA.** Verified from a
clean clone after the force-push: fetching `957a25b…` by its full hash
succeeds and returns the 137-line real fixture. The commits are unreachable
from `master`, so they no longer appear in the branch, its history or a normal
clone — but they are not deleted.

This is ordinary Git hosting behaviour: a force-push moves a ref, it does not
destroy objects. Removing them requires GitHub to garbage-collect the
unreachable objects, which is a request to **GitHub Support** — the process
GitHub documents for removing sensitive data. Until that is done and confirmed,
the accurate statement is the narrow one:

> The real academic record was removed from the reachable history of the
> canonical public `master` branch. Existing clones, forks, mirrors and
> unreachable cached objects may still contain it.

### Also permanent

Every SHA from `957a25b` onward changed. Old commit URLs in prior completion
reports no longer resolve from `master`. Any clone or fork taken before
2026-08-31 keeps the original history, and no rewrite can reach those.

A pre-purge backup exists **locally only** — a Git bundle outside the
repository. It contains the real record and must not be pushed, published or
copied into the working tree. No backup branch or tag was created on GitHub.

## 31.20 M9.6A — Theme system and design-token expansion · ✅ **DELIVERED**

The foundation stage of M9.6. Built before any of the eighteen component
references were touched, precisely so eighteen components could not develop
eighteen incompatible palettes.

**Delivered:** an accent layer in `tokens.css`, `lib/theme.ts` (device-scoped
persistence, corruption-tolerant), `useTheme`, `ThemeControl` in the shell
header, four new icons drawn into the internal set, and a pre-paint script that
removes the theme flash.

**Two axes, ten palettes, one extra block per accent.** Not one component
changed to gain themes — M9.4's token architecture paid for itself here.

**Contrast is computed from the shipped stylesheet**, not from a fixture:
`theme.test.ts` parses `tokens.css` and checks all five accents against four
grounds plus white-on-fill. Range 4.87:1 to 11.41:1, all clearing AA.

**Tests:** 1382 → **1412** (30 new, 2 new files). Nothing weakened.

**Reference 05 (theme-switch) is ADAPTED, not imported** — `next-themes` and
`lucide-react` are both refused (M9.5.2 removed the icon dependency
deliberately), and the reference's two-state model is replaced by three, because
light/dark alone cannot say "follow my device".

**Not yet done in this stage:** the remaining seventeen references, the public
homepage, and browser QA of the ten palettes. M9.6B onwards.

## 31.21 M9.6B — Frontend component implementation · ✅ **DELIVERED (with gaps stated)**

All 18 supplied 21st.dev references were opened and inspected. **None could be
directly imported**: 21st.dev renders component source behind client-side UI,
the `/code` route returns a shell, and `/api/prompts/...` 404s. What was
retrievable was the preview, the prop shape, the dependency list and — for most
— the licence. Every implementation is therefore **RECREATED**, and the source
files say so individually rather than claiming a provenance they do not have.

**Zero new runtime dependencies.** The references collectively wanted
`lucide-react`, `framer-motion`, `next-themes`, `@radix-ui/react-select`,
`class-variance-authority` and `dicons`. Each was assessed and refused: the
icon set is drawn in-house (M9.5.2), the springs are one bezier, the theme
store is 30 lines, and the listbox keyboard contract is short enough to read in
one sitting. Bundle after: **208.9 KB JS gzip, 17.2 KB CSS gzip.**

**Two corrections recorded rather than papered over.** Reference 18 was supplied
as the island-tabs reference and contains no tabs — it is a financial yield
card; what was taken is the *island material* it genuinely has, applied to the
segmented control the product needed. Reference 10 is a *marketing* dashboard
(team activity, avatars, a CTA banner), not an analytics one, so it informed
card composition and supplied nothing for the SGPA chart.

**The chart has no library.** Not primarily for bundle size: every general
chart library treats a gap as something to smooth over, and this chart's most
important property is that a semester with no result must BREAK the line.
Joining semester 3 to semester 6 would draw two SGPAs the student never earned.

**QA: 168 page checks, clean** — 14 routes × 6 widths × 2 themes, 0 axe
violations, 0 overflow, 0 frontend console errors. It caught a real crash on
`/results` and a real contrast failure on the mobile nav; both are fixed and
documented (docs/specs/22 §22.32).

**Tests: 1412 → 1429.** Three Papers tests were rewritten to drive the new
combobox rather than a native select; their assertions are unchanged.

**Not done in this stage:** DropdownMenu, IslandTabs and UploadModal are built,
tested and documented but are **not yet placed in a page** — only Select is
wired (the five Papers filters). The Results/Papers island tabs, row-action
menus and the document upload flow are the next stage. Reference 06 (dropdown
navigation) and Reference 13 (multi-step form) are not implemented at all.

## 31.22 M9.6D — Typography reset and shadcn integration · ✅ **DELIVERED (scoped)**

**The typography reset was the milestone's stated priority and is done.** The
scale came from M9.4's *marketing* reference images; GradTools is an academic
record. Body 16→14, page title 25→21, section 19→17, metadata 13→12, and the
metric figure given its own token at 26 so it grows while everything else
shrinks — hierarchy from contrast rather than from everything being large.

Controls were the other half: 44px is a **touch** requirement and it was being
applied to a mouse. `--control-height` is 34px on a fine pointer, 44px on a
coarse one, keyed on the pointer rather than the viewport. The mobile bottom
bar keeps 44px unconditionally.

**shadcn was inspected properly and integrated selectively** (docs/specs/05 §5.25).
The decisive finding: GradTools has no Tailwind, so adopting shadcn verbatim
means five dependencies and a second styling system — then restyling to
GradTools tokens anyway. `Skeleton` is a genuine source port; `Tooltip`
reproduces the API without the Base UI primitive and says so. Chart, Select,
Tabs, Dropdown, Command and Dialog were assessed and declined, each with a
reason.

**QA was run with the API up** — the previous milestone's mistake. 2008 papers
and live question search confirmed serving before sweeping; 168 checks clean
with **zero** API-unavailable messages.

**Not delivered, and named rather than implied:** the per-page structural
redesigns of Results, My Degree, Timetable, Announcements, Documents, Account
and Profile (M9.6D §11–§22). Those pages inherit the new type scale, controls,
materials and environment — every one is visibly more compact — but their
compositions were not rebuilt. `DropdownMenu`, `IslandTabs` and `UploadModal`
remain built and tested but unplaced. References 06 and 13 remain
unimplemented.

## 31.23 M9.6E — Page-level redesign · ⚠️ **PARTIALLY DELIVERED**

Three pages were genuinely rebuilt — composition, hierarchy and interaction
model, not styling — and the three unplaced components were placed.

**Results.** Was four identical bordered panels each with its own table and no
cumulative view, so "how am I doing overall" required scrolling four tables and
adding up. Now Overview (cumulative standing + a quiet per-semester ledger with
SGPA bars) and Semesters (the detail), split with IslandTabs. Delete moved into
a DropdownMenu. Below 640px each subject is a row that opens a bottom Sheet
rather than a sideways-scrolling table.

**My Degree.** Was eight equally-weighted stacked blocks. Now an interactive
spine: eight nodes carrying status and SGPA as a vertical fill, and picking one
selects the semester shown below. Choose-then-read rather than scroll-past-
seven.

**Documents.** The bare `<input type="file">` became UploadModal, which
validates the real File before anything is sent.

Both SGPA bars and the spine scale across the **passing range 4–10**, not 0–10:
below 4 a course is failed, so the bottom 40% of a 0–10 scale is a region no
real reading can occupy and every semester would look identically tall.

**NOT rebuilt, and named rather than implied.** Dashboard, SGPA/CGPA,
Attendance, Timetable, Announcements, Notifications, Papers, Questions,
Account, Profile, Sign-in, Public homepage and Footer keep their M9.6D
compositions. They inherit the type scale, controls, materials and environment
and are all browser-verified, but their compositions were not rebuilt, and by
this milestone's own definition (§1) that is not a redesign.

**Also not done:** Dropdown Navigation (Reference 06) and V-Form (Reference 13)
remain unimplemented.

## 31.24 M9.6F — Remaining page redesigns · ⚠️ **MOSTLY DELIVERED**

Continues M9.6E. Nine more pages rebuilt, both outstanding components built,
and populated QA finally covering announcements and notifications.

| Page | What changed |
|---|---|
| **Dashboard** | Five equal glass panels + a rail → **one brief** (context + metrics + trend) over quiet rows |
| **SGPA & CGPA** | Two blank calculators → **your figures first**, calculators one tab away |
| **Attendance** | Led with a form → leads with **overall standing**; entry is a disclosure |
| **Timetable** | Showed all five days → **Today first** with the next class marked; week is a tab |
| **Announcements** | "Filter" panel → **toolbar**; relevance as tabs with counts |
| **Notifications** | Control panel → **inbox toolbar** matching the header popover |
| **Papers** | Radiogroup in a panel → **IslandTabs leading the page** with live counts |
| **Account** | Five stacked panels → **SectionedForm**, Delete marked destructive in the rail |
| **Public homepage** | Six identical cards → a **product story** in three distinct compositions |

**Components completed:** Dropdown Navigation (Reference 06) on the public
header, and V-Form (Reference 13) as `SectionedForm`. Every one of the
eighteen references is now either implemented or explicitly accounted for.

**Two real defects found and fixed**, both invisible before this milestone:

1. `--text-subtle` measured **4.24:1** on the light ground at 12px — under AA.
   Only reachable once Announcements had real data at 320px.
2. **`/degree` and `/gpa` were dead links** in both the global search and the
   footer. Fixed, and pinned by `routes.test.ts` (docs/specs/22 §22.35).

**Tests 1437 → 1441.** Around twenty were **updated, never deleted**, to drive
the new compositions; every assertion is unchanged.

### NOT rebuilt, and named rather than implied

- **Sign-in** — and it **cannot be browser-verified here**: no auth provider is
  configured for the QA build, so the page correctly renders "Accounts are not
  available in this build" and the auth stage never mounts.
- **Profile** — the USN was de-emphasised and relabelled optional, which is a
  field-level change, not a composition rebuild.
- **Footer** — links corrected, but its composition is unchanged from M9.6B.
  Privacy/Terms/Contact were **not added**, because those routes do not exist
  and linking to them would produce the exact dead-link defect just fixed.
- **Questions** — shares the Papers page and inherited its rebuild; it was not
  separately composed.

## 31.25 M9.6G — Final frontend completion and interaction QA · ✅ **DELIVERED**

Closes the M9.6 track. The four compositions M9.6F left open are rebuilt, and
the verification gaps it named are closed.

| Page | What changed |
|---|---|
| **Profile** | One "Academic profile" panel → **four sections** (Academic, You, Appearance, Your data) on the same `SectionedForm` as Account |
| **Sign-in** | PageHeader over a generic Panel → **one auth card** on the lit stage, theme control beside the mark |
| **Footer** | Equal-weight columns → brand column **carrying the disclaimer at full size**, quiet bottom bar |
| **Questions** | Looked like Papers → **text-led rows** with a source-encoded rail, distinct from the code-led index |

Academic leads Profile deliberately: branch, scheme and semester drive every
computed figure, while name and USN are optional.

The sign-in **unavailable state** gets the same card as the form. A build with
no provider used to render a bare notice on a plain page, which looked like a
different product. The message is unchanged and still refuses to show a form
that cannot work.

### Verification gaps closed

- **Interaction QA** — 31 scripted interactions in a real browser (docs/specs/22
  §22.36), including reload-persistence for theme and notification read state.
- **All five accents** — 50 checks across ten palettes, populated (§22.37).
- **System appearance** — verified by flipping Chromium's colour-scheme
  emulation and reading the painted ground back, not by unit test.

### Defects found and fixed in this milestone

1. **Auth stage overflowed `<html>` by up to 155px** — its light layer extends
   20% either side by design and nothing clipped it. Invisible on the page
   because `body` already hides `overflow-x`.
2. **The sectioned-form rail overflowed at 390** — a grid item's default
   `min-width: auto` refuses to shrink below its content.

Both were mine, introduced in this milestone and caught by the sweep.

### NOT VERIFIED

- **The signed-in Account and the sign-in form itself.** No auth provider is
  configured for the QA build, so both render their unavailable/signed-out
  states. The signed-in compositions are covered by unit tests only.
- **No screen reader was driven.** ARIA roles and names are asserted by axe and
  by unit tests; no announcement was heard.
- **No human looked at the screens during the interaction run** — it is
  scripted browser interaction, not a manual pass.
- The full 6-width × 2-theme matrix was swept for **violet**; the other four
  accents were swept at 1280 on five pages.

## 31.26 M10A.1 — Subject identity and academic reference integrity · ✅ **DELIVERED**

**The problem.** The same subject code was named differently depending on which
screen you were on, and the timetable named it not at all — it stored a code and
rendered a bare `BMATS101` where every other screen showed words. Nothing was
duplicated in storage; the product simply had no way to say "these are the same
subject" (OQ-051).

**What shipped.** A read-time identity index, `domain/subjects.ts`, read through
one hook. Identity is the code — trimmed, inner whitespace removed, upper-cased,
and nothing else. Every wording ever seen is kept and attributed to its source;
none is corrected, and a canonical title is claimed only where a verified
catalogue row supplies one.

**No schema change, no migration, no new sync collection.** Every collection
already keyed on the code, so the question was a read-time one and is answered
at read time.

**Two UI changes, both earned:** the timetable now shows a name resolved from
the student's own records, keeping the code beneath it; and the result detail
sheet carries an "Also recorded as" line — only where wordings genuinely differ.

**Verification.** 1498 → 1520 tests. Five browser harnesses clean in both
themes, including a new sweep whose seeded student has one subject recorded four
times under four wordings and three spellings of the code.

**What it deliberately did not do:** compare titles anywhere, invent a canonical
name, seed the missing seven semesters of reference data, or close OQ-034.

**Opened:** OQ-052 — the reference schema cannot express "we have not checked"
for `has_see` or `credits`. Latent rather than live, because only verified rows
are published.

## 31.27 M10A.2 — Academic reference-data foundation · ✅ **DELIVERED**

**The problem.** The catalogue had two states where the world has three. A
reference row always asserted credits and SEE applicability whether or not
anyone had established them, so "we have not checked" was unsayable (OQ-052).

**What shipped.** Migration 0011 makes `credits` and `has_see` nullable and
drops the `has_see` default — the second half being the real fix, since an
omitted column would otherwise go on asserting `true`. The contract carries both
as nullable; the client was already three-valued from OQ-049.

**The headline number goes down, and that is the milestone working.** SEE
coverage moved from an apparent 10/10 to a measured **0/10**. Those rows
asserted `true` as a literal written once for the whole list rather than read
per course; the fact is probably in the source document, but it was never
extracted and nothing here records it. A wrongly asserted "has a SEE" reports a
backlog against a student who passed, so unknown is both the safe direction and
the true one.

**One dangerous line fixed that no compiler would have caught:** the catalogue
pick in result entry read `hasSee ? 'yes' : 'no'`, which answers "no" for null.
It is the shorter expression, it type-checks, and it is the exact collapse
`DEC-037` forbids.

**Deliberately not done:** L/T/P is not modelled — a real timetable prints hours
as taught *and* as per the scheme, and they differ, so it is two facts serving
zero features. Subject initials are not modelled — presentation-only, and
specific to one college's sheet. No semester was seeded from recall.

**Verification.** 1520 → 1527 tests. Five browser harnesses clean in both
themes. Coverage measured by a committed script, not estimated.

**OQ-034 stays open**, and the audit makes the reason sharper: no denominator
can be verified from 10 subjects in one semester of one branch.

## 31.28 M10A.3 — Verified academic reference ingestion · ✅ **DELIVERED as outcome B**

**The question.** Can verified academic reference material be brought into
GradTools in a trustworthy, repeatable way?

**The answer, from the material on this machine: no** — and the milestone spent
its effort establishing that rather than building a pipeline over data that
cannot support the facts it would write down.

**What the inventory found.** 65 local question papers: 9 have a text layer, 56
are image-only scans readable only through unreviewed OCR. Of the 9 readable,
**6 declare `1B…` codes — a later VTU scheme GradTools does not model** — and 8
are model papers rather than records of a sitting. Two filenames claim a code
their own page does not carry.

**The trap this makes explicit.** `1BMATC101` *contains* `BMATC101`. Both are
real VTU codes from different schemes, so a 2022 pattern run over a 2025
document matches the tail and produces a completely plausible misattribution.

**And it has already happened.** Three of nine documents in the local corpus are
recorded under 2022 codes at a June/July 2024 sitting, while the files their
titles name are `1B…` model papers, two of them dated 2025. `subject_id` is null
throughout and `original_filename` is empty: the code came from the filename,
with the leading digit stripped. Recorded as **OQ-053**; not fixed, because
M10B is frozen and the corpus is a local development database.

**What shipped.** `source-scan.ts` — pure, tested functions that read what a
page declares and refuse to resolve a filename-versus-page disagreement — and
`source:inventory`, which runs them over a directory and reports what each
document could and could not establish. It writes nothing and reaches no
network.

**What did NOT ship, deliberately:** no ingestion pipeline, no seeded semester,
no scheme invented for the `1B…` family, no fix to the corpus, and no change to
the three-state knowledge model — nothing found showed it insufficient.

**The structural limit worth remembering:** a question paper never carries
credits, L/T/P or scheme membership. Two of the four gaps M10A.2 left open
cannot be closed from question papers at all, whatever their quality. They need
the scheme of teaching document.

**Verification.** 1527 → 1543 tests. No UI changed, so no browser QA was due.
**OQ-034 stays open.**

## 31.29 M10A.4 — Official academic source acquisition · ✅ **DELIVERED as outcome A**

**The source was found, downloaded, hashed and read.** VTU's own
`csesch.pdf` — "Scheme of Teaching and Examinations – 2022", version line
`29052023/V10`, effective 2022-23, 12 pages, sha256 `0082c228…`. It is the
document the seed had cited by URL since M4 without anyone having read it.

**What it settled.** The table carries the columns the catalogue had been
missing all along: **L T P S | Duration | CIE Marks | SEE Marks | Total |
Credits**.

- **SEE applicability, for all 57 courses.** Every row of both semester tables
  prints SEE Marks 50, so `has_see` is now a reading rather than the assumption
  M10A.2 had to retract. The three-state model did not change — only the
  evidence did, which is what it was built to allow.
- **Semester II**, the gap M10A.3 identified as needing no new source.
- **The elective expansions on pages 3 and 6**, which turned out to matter
  most: they name the concrete courses behind the `BESCK104x` placeholders,
  including **BESCK104B** and **BETCK105I** — the two subjects on the supplied
  real result card that the catalogue had never held.
- **Scheme L/T/P**, stored under `scheme_*` names so a college's delivered
  hours — which a real timetable prints differently — cannot overwrite them.

**Catalogue: 10 subjects → 57.** Semesters I and II complete; III–VIII still
empty, because this document covers I and II and nothing else was invented.

**Provenance is now checkable, not merely cited.** Every row carries the
document's hash and the page it was read from. A URL names a location and
locations are re-used across revisions; the hash names the bytes.

**The extraction check that matters:** a student's path through each semester —
core plus one course from each OR-group — sums to 20, the total the document
itself prints. A misread credit anywhere breaks it.

**OQ-053 narrowed to a conclusion for readable documents:** `BESC104C` is
neither the later-scheme code its file declares nor the verified 2022 code
`BESCK104C`; it is the later code with its leading digit stripped. Still open,
because 56 of 65 papers are unreadable scans and the corpus is uncorrected.

**OQ-034 stays open**, now for a stated reason: the document prints per-semester
totals of 20 and no total for the degree.

**Verification.** 1543 → 1552 tests. Five browser harnesses clean in both themes
— run because the catalogue reaching the UI grew from 10 subjects to 29, even
though no UI code changed. No scraper, poller or scheduled fetch was built.

---

# Product scope reset — the core student experience

**Direction change, and it supersedes the milestone ordering above.**

GradTools is a **student academic dashboard**. The product is:

| Priority | Area |
|---|---|
| **P0** | Results · SGPA/CGPA · Analytics · Attendance · Timetable · Announcements · the 8-semester degree |
| P1 | Notifications · Account/Profile |
| **P2** | Question Papers · Documents |

### Question-paper intelligence is PARKED

M10B, M10B.1, M10B.2 and M10B.3 remain in the repository and keep working. The
library, question search, the document pipeline, the extraction architecture
and their visibility rules are **not** to be deleted, rewritten or broken.

They are simply **no longer extended**. No milestone is spent improving them —
no similarity, no embeddings, no prediction, no OCR work, no further paper
infrastructure — unless the scope is explicitly reopened.

**OQ-053** (question-paper scheme attribution) is parked with them. It is
repaired only if a change to shared reference data causes a real regression.

**Reference-data work is justified only where it serves the P0 areas** —
credits, SEE applicability, subject identity, semester membership. Not to make
the paper system better.

### The loop the product is judged on

```
open app        -> today's classes
attend a class  -> record it
check           -> how many can I still miss
result released -> add it
                -> SGPA updates
semester ends   -> CGPA updates
                -> analytics show the trend
```

## 31.30 Core product — the daily attendance loop · ✅ **DELIVERED**

**The gap, found by walking the loop rather than reading the roadmap.** All six
core pages existed and were substantial. What did not exist was the single most
frequent action in the product: **recording that a class happened.**

Attendance offered exactly two operations — add a subject with both totals typed
in, or delete it. A student who went to five lectures had to retype five subject
codes and ten numbers to record the day. The counts were storable and not
maintainable.

**What shipped.** Two buttons on each attendance row, and the same two on each
of today's timetable classes: **Attended** and **Missed**. Both raise the
classes-held count — attendance is a ratio, not a score, and counting a present
day as `attended` only, or an absent day as nothing, are the same mistake in
opposite directions.

- **Undo, one step**, as a strip rather than a toast. The buttons sit beside
  each other and get pressed while walking out of a lecture; a student will not
  beat a timer. Undo restores the *previous record*, not `count - 1`, because
  arithmetic undo happily reaches −1 when tapped twice.
- **From today's timetable**, a subject with no attendance record yet gets one —
  titled through the M10A.1 subject index rather than retyped. `BCS 501` on the
  timetable and `bcs501` in attendance are one subject, so no second record is
  created.
- **Only today's agenda offers it.** A button on next week's grid would invite
  recording Thursday's attendance on a Monday.

**Not built:** no per-class attendance events, no calendar, no history of
individual classes. Counts remain the storage model (docs/specs/08 §8.9); this
milestone gave them the operation they were missing, nothing more.

**Verification.** 1552 → 1570 tests, including a property check that no sequence
of marks can make attended exceed conducted. Six browser harnesses clean, with
the loop clicked in a real browser — mark, watch the percentage move, undo,
watch it return.

## 31.31 M10A.6A — PDF result import and review · ✅ **DELIVERED**

**The pipeline a student meets:** choose a result PDF → it is read on the device
→ the rows are shown beside the lines they came from → anything wrong is
corrected in place → *Confirm and save result* → SGPA, CGPA, backlogs, analytics,
dashboard and the degree timeline all follow from an ordinary result record.

**No second result model.** A confirmed import is an OQ-049 result and nothing
else, so every calculation, every rule-set pin and every sync path already
applies to it unchanged.

**Rows come from coordinates, not reading order.** A PDF has no rows, and a
table is frequently emitted column by column — joining text in reading order
produces something that parses to nothing.

**What it will not do:** repair a total, match a code by similarity,
reinterpret a later-scheme code, choose between two files that disagree, or
replace a semester that already has a result.

**Three defects found by actually running it**, none of which a unit test would
have caught:

- pdf.js v6's default build hangs forever on any browser older than Chrome 128
  or Safari 18.2. The legacy build now ships.
- The "not a result card" message was hidden exactly when it mattered — a
  non-result PDF has no semester, and the message was suppressed in that state.
- A page-level catalogue fetch 400'd on every Results visit when a profile's
  branch held a display name.

**Verification.** 1570 → 1637 tests, 24 of them reading real generated PDFs
through the real engine. Import QA clean in both themes at 4 widths, with the
whole pipeline driven in Chromium. Four existing harnesses still clean.

**OCR remains deferred**, and the reason is now evidential rather than
preferential: the portal's own *Save as PDF* produces a text-layer PDF, which
works. How often a real student instead has a photo is not yet measured, and a
scan is reported honestly rather than guessed at.

*Superseded by §31.32: OCR shipped in M10A.6B. The evidential point still
stands — a text-layer PDF is preferred wherever one exists, and recognition is
reached only when a document has no text at all.*

## 31.32 M10A.6B — Local OCR and image/scanned result import · ✅ **DELIVERED**

> **Superseded 2026-12-24.** The reader described here was Tesseract. It has been
> replaced: [`architecture/DOCUMENT_PROCESSING_ENGINE_DECISION.md`](../architecture/DOCUMENT_PROCESSING_ENGINE_DECISION.md).

**What a student can now do:** import a JPG, a PNG or a scanned PDF of a result
card, on their own device, and get the same review screen a text PDF gets.

**The goal was never "AI reads your marks."** It was a trustworthy, local,
reviewable import path: IMAGE → LOCAL OCR → ROW RECONSTRUCTION → VALIDATION →
REVIEW → CORRECTION → CONFIRM → SAVE. Every recognised figure goes through the
same review as a hand-typed one, and nothing is saved until a person presses
*Confirm and save result*.

**Nothing leaves the device.** Tesseract runs in a worker on the page, and every
asset it needs is served from our own origin — tesseract.js defaults all three
of its asset paths to jsDelivr, which would tell a third party when a student
reads their marks and would break the feature offline. Proved by a network log,
not by a configuration file: zero off-origin requests while importing a photo.

**One engine, terminated.** A worker per file would put several copies of a
3.9MB core and a 2.95MB model in memory on a phone. Recognition runs
sequentially through one worker, started by the first file that needs it and
torn down when the panel closes or the student cancels.

**Text is preferred over recognition, always.** A PDF with a text layer is
extracted, never rendered and recognised — that would swap certainty for a guess
with plausible-looking output.

**The preprocessing is a contrast stretch, deliberately not a threshold.**
Binarising a phone photo at one global cut point is what loses marks: uneven
lighting puts half the table on the wrong side, and those rows do not arrive
misread where a student would catch them — they do not arrive at all.

**The defect that cost a whole card**, found by running the real engine in a
real browser: rows were keyed on the bottom edge of a word's ink box. A PDF
positions text on a shared baseline; OCR reports ink, and `BQAS401`'s Q tail put
nine pixels between its bottom edge and that of `ALGORITHMS` on the same line.
The row split, the code was separated from its marks, and a card recognised
almost perfectly parsed as zero subjects. Rows are now keyed on the vertical
centre.

**What it will not do:** claim an accuracy percentage, read Kannada, correct a
mark, save without confirmation, or send anything to an external service.

**Verification.** 1280 web/API tests (34 new). OCR QA clean in both themes at 4
widths — 15 checks, 0 problems, 0 axe, 0 overflow, 0 console errors — with every
field of a synthetic card read correctly and a blurred card refused rather than
half-read. The M10A.6A text-PDF harness still clean in both themes.

**Cost.** +7.6kB raw (+2.8kB gzip) on first load; a 15.9kB lazy chunk and
~6.65MB of engine fetched only on first picture import, then browser-cached.

## 31.33 M10A.6C — Real result validation and import hardening · ✅ **DELIVERED**

**The question:** can a student safely import real-world result files, see what
GradTools read, correct it, confirm it, and trust the calculations that follow?

### What a real card did to a pipeline that passed every synthetic test

Run against two genuine VTU result cards, the pipeline read **one row of nine,
then none.** Everything below came from that.

**The contrast stretch was not a setting to choose in advance.** A dim phone
screenshot of a print preview went from 53 words raw to 187 stretched, and from
one readable row to seven — without the stretch it is unusable. A sharper
screenshot carrying the university's diagonal watermark went the *other* way:
raw, all nine rows with their marks; stretched, the marks gone from six, because
darkening the mid-tones brings the watermark up to compete with thin digits. No
statistic of the image separates them — the card that *needs* the stretch has
the wider dynamic range of the pair. A picture is now read both ways and the
reading yielding more importable rows wins. Confidence is deliberately not the
criterion: the stretched watermarked pass was the *more confident* one and its
digits had vanished.

**The table's own borders cost rows.** A ruled table read from a picture brings
its rules along as pipes, landing inside the row — `38 | 18 56 P` — and one
border character between two columns cost the whole row.

**Requiring the status letter threw away the marks.** Recognition dropped the
pass/fail letter on three rows of nine while reading all three marks perfectly.
The letter is now optional; punctuation is stripped, a letter is never corrected.

**A stray digit produced marks that were wrong rather than missing.**
`27 39 66 3` read from the right shifted every column. Where a row carries more
numbers than columns, the card's own arithmetic says which three *are* the
columns. That picks an alignment, never a value, and the row is flagged either
way.

**A row that could not be read is now counted and shown.** A nine-subject card
arriving as eight correct rows is the worst outcome available: the card does not
print how many subjects it has, so nothing told the student one was gone.

### Where the two real cards stand now

| | Rows read | Marks correct | Marks **wrong** | Told what was lost |
|---|---|---|---|---|
| Digital screenshot, watermarked | 8 of 9 | 8 of 8 | **0** | yes |
| Phone screenshot of a print preview | 4 of 8 | 4 of 4 | **0** | yes |

**Zero incorrect marks on either card.** Every mark is either right or visibly
absent, and both cards tell the student a row could not be read and that the
figures came from a picture. That is the safety property; the coverage is not
yet good enough to call the phone-screenshot case solved.

### The rest of the milestone

55 browser checks across both themes and four widths cover multi-select of four
formats in one action, partial failure, multi-page cards, duplicate and revision,
cancel safety, edit-after-import, the full calculation chain, security, and
retention read off the device. See §22.55 and §22.56.

**The announcements QA failure was not environment noise**, as the previous
report called it. The assertion looked for the word "synthetic" while the
product labels demo content "Demo data" — it could not have passed with a full
database either. The harness now supplies its own feed and needs no database.

### NOT VERIFIED

- **Camera photographs.** Both real documents are screenshots. Perspective,
  glare, shadow and skew are untested against a real phone camera.
- **Real devices.** No phone was used; all timings are desktop Chromium.
- **Kannada.** English model only; the Kannada header is read as noise.
- **Wrapped subject titles.** A title that wraps to a second line is read as its
  first line only. The mark columns are unaffected and the code — which is the
  subject's identity — is read correctly.

## 31.34 M10A.7 — Automatic academic calendar import · ✅ **DELIVERED**

**The change in kind:** GradTools stops asking a student which parser to use.
One upload surface, one extraction, then a classifier over the lines it produced
— because asking "is this a result or a calendar?" pushes onto a person a
question the document already answers.

### Wrong-file rejection is the feature, not the error path

A file that is not one of the three supported documents is refused *with its own
sentence*: an exam schedule is told it is an exam schedule, a class timetable is
told the parser does not exist yet, a question paper is told GradTools does not
read question papers, and anything else is offered manual entry. No parser
error, no stack trace, no schema name.

Classification is **deterministic and local** — signatures over extracted text,
no model, no network, no new dependency. A lone signal can never carry a
document, and two close readings are refused rather than guessed at.

### What the calendar parser refuses to do

**Most dates in an academic calendar are not events.** The notification number,
the circular reference, the signature block and the distribution list all carry
dates. A date is necessary and never sufficient: a row becomes an event only
when it also carries a description.

- A **range stays a range** — "05 Dec to 24 Dec" is one printed fact, not twenty.
- A **category is read, never assumed**; `OTHER_ACADEMIC` beats a false label.
- **Semester and academic year come from the document.** Where it does not print
  them the review asks, because a calendar dated by the month it was uploaded in
  would be a fact GradTools invented.
- The **countdown is computed, never stored** — "in 3 days" is true for one day.

### Duplicate, revision, conflict

The same document again is recognised by a **fingerprint of its text**, so a
renamed file is not a new calendar. A different document covering the same term
is a **revision**: both are kept and the dates that moved are named. Neither is
resolved silently — a reissued calendar and a wrong upload look identical from
inside the parser, and only the student knows which they meant.

### What a real document changed

Run against the five real documents on this machine, one message was wrong: a
university exam schedule scored higher on the generic class-timetable signals
than on its own, so the product called it a timetable. Both answers refuse it,
but the sentence was untrue. A more specific signature now settles it. **All
five now route correctly and none reaches the wrong parser.**

### Verification

1337 unit tests (39 new). 73 browser checks in both themes at four widths.
Result import, OCR, results, identity, interaction and visual harnesses all
re-run clean.

### NOT VERIFIED

- **REAL-DOCUMENT VERIFIED = NOT VERIFIED for calendar extraction.** No real
  academic calendar exists on this machine. The router is real-document
  verified; the parser is synthetic-document verified only, against fixtures
  shaped after the reference structure.
- **Photographed timetables.** One of the two real timetable photographs does
  not recognise well enough to be classified as a timetable, and is refused as
  unidentifiable. The parser does not exist yet regardless.
- **Calendars do not sync.** The sync collection list is an allowlist and this
  is not on it — the right default until there is a reason to move a student's
  term dates off their device. No migration was added.
- **No dedicated import entry point.** Calendar import is reached through the
  same panel as result import. A discoverable "add academic document" action
  belongs with the light-theme pass rather than bolted on before it.

## 31.35 M10A.8 — Automatic college timetable import · ✅ **DELIVERED**

**A timetable is a grid, and every other importer here reads lists.** `MAT` means
nothing until you know which column it is in, and the column is a time printed
once in a header far above it. Joining words into lines — which is what the
shared extraction does for results and calendars — discards exactly the
dimension this document needs.

The boxes were already being computed on the way to those lines, so they are
carried through the same pipeline rather than a second one built beside it. One
extraction, one classifier, three parsers.

### What the parser refuses to assume

- **The document defines its own vocabulary.** Initials resolve through the
  subject table on the same page and through nothing else. There is no global
  truth that `MAT` is any particular course.
- **A cell is not always one class.** `PHYE1/POPE2` is two classes for two
  halves of the group; a lab across columns is one class, not three sessions.
- **Breaks are not classes.** A stored break would reach attendance.
- **Two classes at one hour are reported, never resolved** — but two *batches*
  at one hour are the schedule working, not a clash.
- **Effective date decides which revision is active, never upload order.**

### No second timetable model

Batch is resolved once, during review, and what gets stored is the existing
`TimetableSlot`. The day view, the week view and attendance work unchanged and
know nothing about documents. Confirming **replaces** the stored week rather than
merging into it — a merged revision leaves a week that is partly last month's,
which is how a student turns up to a class that moved.

### What running it changed

Reading the times took two goes: copying a range's `pm` onto its start turns
`11:50-12.10pm` into ten to midnight. A printed range runs forwards, and that —
not the marker — is what settles an unmarked start.

The class name swallowed the revision label, because `CLASS: …` and `TIME-TABLE
(R2)` share a row on the real document. Two revisions of one class then looked
like two classes and the older one stopped being recognised as older.

### Verification

1367 unit tests (31 new). 83 browser checks in both themes at four widths.
Result, OCR, calendar, results, identity, interaction and visual harnesses all
re-run clean; no cross-routing between the three document types.

### NOT VERIFIED

- **Extraction from a photographed timetable.** The real photograph routes
  correctly and then produces **zero classes**: the time header reads, the small
  dense subject table at the foot does not, so the grid's initials have nothing
  to resolve against. Detection is real-document verified; extraction is not.
  This is the honest limit of the milestone and the obvious next thing to work
  on.
- **Real device.** No phone was used.
- **Faculty contact numbers are deliberately not stored**, though the real
  document prints them. The product has no use for them.
- **Timetables do not sync**, like calendars: the sync collection list is an
  allowlist and neither is on it.
- **Light theme** remains as recorded — the next dedicated frontend milestone,
  untouched here.

## 31.36 M10A.8.1 — Real-world timetable image extraction · ✅ **DELIVERED**

M10A.8 left one honest gap: a real photographed timetable was detected and then
produced **zero classes**. It now produces **twelve**, and says plainly that
twelve is not all of them.

### What was actually wrong

Three causes, each measured on the document (see §22.62): a header whose time
ranges wrap across printed lines, blank positioning runs that bridged every gap
between columns, and an engine reading a dense ruled table with the page
segmentation meant for prose — which returned the subject dictionary empty, so
every class was dropped for want of a code.

### Measured result on the real photograph

Dictionary **0 → 7 of 8**. Classes **0 → 12**. All six days. Revision, effective
date and room correct throughout. Time columns 2 → 3 of 8, which is the
remaining limit.

### What it cost on the way

Two regressions, both found only by re-running the real *result* cards:

- A **DPI hint** added to silence a console warning changed what the engine read
  and produced **one incorrect total**. Silencing a log must not alter a
  student's marks.
- **Restoring page segmentation to AUTO** was not Tesseract's real default of
  `SINGLE_BLOCK`, and also changed the reading.

Both cards are back to their exact baseline with **zero incorrect marks**.
Sparse mode stays off the result path entirely — on those cards it dropped a
nine-row card to four and produced an incorrect mark.

### A partial read is labelled as one

Twelve correct classes presented as "your week" is worse than an honest partial:
it looks complete, and a student would plan around the ones that are missing.
The parser reports coverage and the review says how much was read.

### NOT VERIFIED

- **A photographed timetable still cannot be imported as a complete week.**
  Three of eight time columns are recovered, so most cells have no column to
  belong to. Twelve classes of roughly twenty-eight is a partial import, and is
  presented as one. The remaining limit is OCR text recovery on a dense ruled
  header at 1536px, not the grid logic.
- **Upscaling does not help** — measured at 1.5× and 2×, both worse, consistent
  with the M10A.6B finding.
- **Real device**: not tested.
- **Light theme**: untouched, still the next dedicated frontend milestone.

## 31.37 M10A.9 — Document hub and light-theme reset · ✅ **DELIVERED**

Two problems that turned out to be the same one: the product's primary workflow
was hidden inside a page about marks, and the appearance it opens in did not
look like the same product as the dark one.

### The importer had nowhere to live

Result, calendar and timetable import all worked. The only way in was a button
on Results — so a student holding a semester calendar or a class timetable had
no reason to look there and no way to guess. There is now `/import`, the
dashboard's first quiet row points at it, and it holds a mobile navigation slot.

**That slot came from question papers**, which is not part of the product and
was occupying one of five mobile tabs — the most prominent placement the
application has. The route still exists; nothing points at it.

The panel is the same one Results renders, so the wiring exists once. Its copy
still said "Import a result" and asked for a result PDF, which on a page whose
point is automatic detection was the one thing still insisting on a single type.

### Three defects in the light interface

**The accent picker offered five identical circles.** Each swatch sets
`data-accent` on itself to paint its own hue — the CSS comment said so — but the
accent blocks were scoped to `:root`, so the attribute matched nothing on a
button. The tokens were right and the markup was right; the cascade between them
was not, which is exactly why no test saw it.

**The light ground was too close to white** for translucent white surfaces to
read against, so the interface had no visible hierarchy. The complaint about
opaque cards and flattened glass was a precise description of that. The ground
is deeper and cooler and the ambient carries more of the atmosphere dark already
had; the surfaces are unchanged and now have something to sit on.

**Light is the default** for a device with no stored preference. System stays
available and an explicit choice still wins.

### Verification

1370 unit tests. **305 theme checks** across six widths, five accents and both
appearances; **89 workflow checks** in both themes. Result, OCR, calendar,
timetable, results, identity, interaction and visual harnesses all re-run clean,
and the real result cards remain at baseline with zero incorrect marks.

### NOT VERIFIED

- **No human has looked at this on a real device.** Every browser claim is
  Playwright; screenshots were inspected by me, not by a person using the app.
- **Motion** was left as it was. The existing tokens already carry restrained
  transitions and `prefers-reduced-motion`; adding more without a person to
  judge it would be decoration.
- **Photographed-timetable extraction** is unchanged and still partial (§31.36).
- Question-paper code remains in the tree, unadvertised. Removing it is a
  separate cleanup.

## 31.38 M10A.10 — Semester automation and dead-feature cleanup · ✅ **DELIVERED**

Documents were being read correctly and then not being *used*. This milestone
closes that gap and removes a feature the product had already abandoned.

### The dashboard ignored which calendar was current

It read every saved calendar. Import a revised calendar and the old one did not
retire — it competed, and the next date shown was whichever the sort reached
first. A calendar is now in force per term (`semester|academicYear`, latest
import wins), and the dashboard resolves that once and passes the answer down.

Two things follow from having an answer. The day card now says
*"Ganesh Chaturthi — no classes today"* rather than printing a timetable for a
day the college is closed. And where two calendars **in force** disagree about
the same dated event, the disagreement is shown rather than silently resolved —
uncategorised events excluded, since two of those on one day prove nothing.

### Question papers are gone from the product

Not deprecated, not hidden — removed. The pages, routes, hooks, domain module,
search entry and the landing-page section selling a paper library the
application does not have. A landing page advertising a missing feature is the
worst copy there is: a promise nobody can keep. The section now describes
document import, which is what the last five milestones actually built and what
the page said nothing about.

**Deliberately left alone:** the API endpoints, the database schema and the
extraction pipeline behind them. Dropping tables needs a forward migration and
those modules touch shared ingestion code, so it is its own careful piece of
work. The `papers` icon stays — the import destination uses it.

### Verification

**1284 unit tests** (1378 minus the 94 that tested the removed feature; nothing
covering the active product was touched). **103 workflow checks**, including a
new end-to-end semester: four documents in one sitting, then assertions on
stored state — 2 results, 1 calendar, 25 classes, 1 import record, none having
overwritten another. **305 theme checks** clean. Main bundle 815 kB → 802 kB.

### NOT VERIFIED

- **No human has used this.** Every browser claim is Playwright.
- **Real device**: not tested.
- The semester scenario uses synthetic documents. Real-document verification is
  unchanged from §31.35–31.36 and remains partial for photographed timetables.
- The API-side question-paper code and schema are still in the tree.

## 31.39 M10A.11 — The daily loop, and the rest of the cleanup · ✅ **DELIVERED**

M10A.10 organised the semester. This is the morning after: the student opens
GradTools, sees today, and answers for it.

### A class could be recorded twice, and nothing looked wrong

Today's agenda already had Attended and Missed. What it had no memory of was
having been pressed. A second tap, a re-render, or a walk to the dashboard and
back counted the same lecture again — and attendance is a ratio, so the number
was simply untrue with nothing on screen to show it.

A mark is now stored per scheduled class per day, keyed `date:slotId` so a
repeated write replaces rather than appends. The button already pressed is a
no-op, `aria-pressed` says which one it is, and one step of undo reverses
exactly the arithmetic it applied.

**It is not a second attendance system.** The counts remain the only source of
every number; deleting every mark would change no figure the product shows.
Marks are pruned to a fortnight, so it cannot become the per-class history this
milestone explicitly did not want — and per-class history remains unavailable,
as intended.

**Nothing is automatic.** A timetable says a class was scheduled, not that it
happened. A class the student never touches produces no mark and moves no
count.

### Three things the loop needed to be true

**The calendar outranks the timetable on a day the college is shut.** The
timetable's Today now suppresses the classes *and* their actions on a printed
holiday, and says which document said so.

**"What day is it" was computed in UTC.** `toISOString().slice(0, 10)` is wrong
east of Greenwich for part of every day: at 00:30 in Belagavi it returns
yesterday. It was reading the holiday for the wrong date, and would have filed
today's marks under yesterday. `localDay()` replaced it at both callers.

**The revision and effective date had been read and stored since M10A.8 and
shown nowhere.** One muted line now answers "am I looking at R1 or R2", and a
stored revision with a later effective date is surfaced rather than settled
quietly.

### The rest of the question-paper cleanup

The command palette was still calling `/api/v1/questions/search` and sending
anyone who clicked a hit to `/papers` — a route M10A.10 had deleted. That went
first, along with the API's question-paper router, the intelligence modules
whose only importer was that router, the demo seed, two scripts and four test
files.

Six QA harnesses were still driving the removed pages — three interaction
scenarios timing out, five sweeps reporting a fall-through page as a clean
route. `UploadModal` went too: its only importer was its own test.

**The ingestion pipeline stays**, and that is a decision rather than an
oversight. `routes/documents.ts`, `documents/*` and `jobs/*` are
question-paper-only in practice, but removing them takes the jobs deployable
and the object store with them, and the tables need a forward migration with
foreign keys, RLS and triggers checked first. No migration is included: nothing
in this milestone can drop a table.

### Verification

**1271 unit tests.** **121 workflow checks** in both appearances, including the
daily loop driven with real clicks at four widths. **144 page checks** across
six widths and both themes, **305 theme checks**, and the interaction harness
back to a full pass. Axe caught one real defect — the new "Now" tag was 2.72:1,
white on a light violet at 11px — and it was fixed to the accent-on-accent-weak
pairing the next-class rail already uses.

### NOT VERIFIED

- **No human has used this.** Every browser claim is Playwright.
- **Real device**: not tested.
- **Real documents**: not re-tested this milestone; §31.35–31.36 stand.
- Attendance still has no per-class history, and the summary is still an
  aggregate. That is the documented limit of the count-based model.
- The API's document ingestion pipeline and every question-paper table remain
  in the tree.

## 31.40 M10A.12 — The real semester, and a decision about the backend · ✅ **DELIVERED**

No new features. The question this milestone answers is whether the product
works on documents a student actually holds.

### The pilot, on real documents

A real academic calendar and a real college timetable went through the shipped
import, and then the whole daily loop ran on what came out:

```
routed              calendar -> academic_calendar    timetable -> college_timetable
stored              1 calendar · 14 classes · 1 import record
dashboard           next academic date: yes    today: yes
today               teaching day, attendance offered
marked              1 mark, 1 attendance record    after undo: 0
storage             3 951 bytes of structured facts, no document bytes
network             0 requests off-origin, 0 console lines carrying identity
```

Nobody typed a class or a date. That is the product demonstration this
milestone existed to attempt, and it passes.

### The first attempt stored an empty week

The chain came back with the calendar saved and **no classes at all**. The cause
was the product being right: the real timetable splits cells between batches, it
refuses to guess which are yours, and Save stays disabled until somebody
answers. The harness had walked past the question. That is a QA defect, not a
product one, and the fix was to answer it the way a student does.

### The calendar's four dates were not a bug

Four events from a 2.3 MB three-page calendar looked like a parser losing a
table. Measured instead of assumed: the PDF has no text layer at all, OCR read
all three pages at 87.8% confidence and 152 lines, and pages 2–3 are **numbered
prose** — instructions and a distribution list. The document is a covering
circular, not a semester date table. The parser declining to make events out of
numbered paragraphs is the rule working.

**No code changed.** The remaining real-document gap is that a proper Semester 5
date table has not been supplied yet, and that is a document to obtain, not a
defect to fix.

### Result cards held their baseline

8 of 9 and 4 of 8 rows, **zero incorrect marks** on code, internal, external and
total — unchanged since M10A.6C. Subject titles remain the weak field, and
status is often unread. Both are visible in review before anything is saved.

### The question-paper backend: MUST REMAIN, and exactly why

Audited to the end. Nothing in the active product imports the ingestion
pipeline, and no active client calls any of its routes — the only live thread is
`http/app.ts` constructing an object store to hand the document router, which
would go with it.

It stays anyway, and the blocker is specific: **removing ~8 000 lines across the
router, the pipeline, the jobs deployable, `queries.ts` and `createApp`'s
signature can only be verified by the API, RLS, migration, extraction and job
suites — all 345 of which are skipped here for want of a database.** Docker's
daemon is down and the machine's PostgreSQL needs a password that belongs to its
owner. Deleting that much code, and dropping seven tables, while the tests that
would catch a mistake do not run, is precisely the blind drop §5 forbids.

The order it should be done in, once a database is reachable:

1. `TEST_DATABASE_URL` set, full suite green **before** touching anything.
2. Remove `routes/documents.ts` and its registration; drop the object store from
   `createApp`, updating `announcements.test.ts` which uses `MemoryObjectStore`.
3. Remove `documents/`, `jobs/`, and the 23 `extracted_*` functions in
   `queries.ts`; remove `documents`, `extraction`, `gates`, `jobs`, `workflow`
   and `geometry` tests.
4. Only then a forward migration dropping `documents`, `document_sections`,
   `extracted_papers`, `extracted_questions`, `extracted_sub_questions`,
   `extracted_mcq_items` and `jobs`, with 0010's columns and indexes. `sources`
   **stays** — announcements reference it.

### NOT VERIFIED

- **No human has used this**, and no real device has run it. Playwright only.
- **The API suite did not execute.** 345 tests skipped.
- The real calendar tested is a circular, not a semester date table.
- Photographed-timetable extraction is unchanged and still partial.

## 31.41 M10A.13 — The backend suite runs, and takes the pipeline with it · ✅ **DELIVERED**

No new feature. One gap closed, and a decision that had been waiting on it.

### 345 tests were never running here

Every API, RLS, migration, sync and job test was gated on a database this
machine never had. A throwaway PostgreSQL cluster — `initdb`, loopback, trust
auth, port 55432, scratch directory, discarded afterwards — needs no Docker and
no credential anyone owns.

```
before   1271 passed   345 skipped
after    1616 passed     0 skipped
```

**It found a real break within seconds.** A test asserting that
`GET /api/v1/question-papers` returns 200 — for a route deleted in M10A.11 —
had been green for two milestones because nothing executed it. M10A.12 declined
to remove more API code precisely because of that risk. The prediction was
correct, and this is its evidence.

The README was documenting one of the three database URLs the suite needs. With
only that one, 47 tests still skip: the student cloud is a separate database and
RLS is only tested honestly through a role that cannot bypass it.

### And so the pipeline could finally go

M10A.12 classified the question-paper ingestion pipeline as removable but
refused to touch it, because its safety net did not run. With the net up:

removed — `routes/documents.ts`, all of `documents/`, all of `jobs/`, seventeen
dead query functions with their schemas and SQL fragments, the object-store
parameter threaded through `createApp`, and `DOCUMENT_STORAGE_ROOT`, a path for
storing uploaded document bytes that nothing had written to since the router
went. **8 400 lines.**

Migration 0013 drops the six tables with no reader: four `extracted_*`,
`document_sections`, and the OCR `jobs` queue. Children first, in foreign-key
order, **without CASCADE** — a dependency that exists and is not listed should
raise rather than vanish quietly.

**`documents` and `sources` stay, and are not dead.** The reference router
serves both as a public registry, `announcements.source_id` has a foreign key
into `sources`, and `gates.test.ts` proves the CHECK constraints on both.
Removing a table's readers is what makes it droppable; these still have readers.

```
api tests    574 -> 341    all passing, none skipped
full suite  1616 -> 1384   all passing, none skipped
```

The 232 that went tested the removed pipeline. No test of the active product was
touched. The count is lower because the product is smaller.

### Also

Two moderate `qs` advisories, reached through express. The patched 6.16.0 sits
inside the `^6.14.0` range express itself declares, so an override takes it
without straining any constraint. Audit clean, prod and dev.

### NOT VERIFIED

- **No human has used this**, and no real device has run it.
- The disposable cluster is plain PostgreSQL 18. It is not Supabase; the RLS
  policies are byte-identical but the platform is not.
- Real-document findings are unchanged from §31.40.
