# 21 — Admin and Data Operations

**Status:** Phase 1 draft
**Why this exists:** external academic sources change without warning, extraction is imperfect, and a solo operator needs to understand *why* something broke in minutes rather than hours. Admin tooling is not optional polish here — it is what makes the data-quality promise in `01` sustainable.

---

## 21.1 Principles

1. **Diagnosis before action.** Every admin screen answers "what happened and why" before offering a fix.
2. **Admins never read individual student records.** No screen queries a named student's marks, attendance or profile (`11` §5). This bounds the damage from an admin compromise and is a direct answer to the privacy question a college will ask.
3. **Every privileged action is audited** with actor, before, after and reason.
4. **Corrections are additive.** Fixing a record creates a new state with history, never a silent overwrite.
5. **Boring and functional.** The admin UI reuses the design system with no bespoke work; time spent styling it is time not spent on the student product.

## 21.2 Access

- Membership is an environment allowlist (`ADMIN_EMAILS`), validated at boot.
- No self-service registration, no role table, no runtime privilege mutation.
- Admin routes live under `/admin/*` with their own rate limits and their own session check.
- Every admin request is audited, including reads of the audit log itself.

## 21.3 Source health dashboard

The first screen an operator opens, and the answer to "is anything broken right now."

```
SOURCES

  Name                  Health     Last success    Fails  Parser   Enabled
  VTU announcements     ● healthy  22 min ago      0      v3       yes
  VTU syllabus          ○ manual   —               —      —        no
  results.vtu.ac.in     ⊘ blocked  —               —      —        NO — robots.txt disallows

  ⊘ = permanently blocked by the robots constraint; cannot be enabled
```

Per-source detail: run timeline (status, duration, HTTP code, bytes, records found/published), a diff of the current fetch against the last good snapshot, failure classification, robots and terms review dates, and the effective rate limit.

Actions: run now, disable, adjust interval, open the failure fixture. **Enable is refused with a clear message when `robots_allows_path` is false or unchecked** (`10` §10.8) — the UI surfaces the database constraint rather than letting the operator discover it as a 500.

## 21.4 Ingestion job monitor

Chronological job list with status, duration and error class; filterable by source and status. Failed jobs expose the full error, the raw snapshot, and a one-click "save as fixture" that writes the failing response into `fixtures/` for the regression workflow in `14` §9.

That one button is the highest-leverage feature in the admin tooling: it converts an incident into a permanent test in a few seconds, at the only moment when the failing input is still available.

## 21.5 Review queue

Low-confidence extractions and every student upload.

```
REVIEW QUEUE (7)

  Type      Subject   Item                          Confidence  Age
  Upload    BCS304    2024-Jan question paper       —           2 h
  Extract   BCS301    9 questions (expected 10)     0.62        1 d
  Mapping   BCS403    Q7 module uncertain           0.51        1 d
```

The review screen shows the rendered PDF page beside the extracted text, the parsed questions with confidence, the proposed module mapping and its method, and the specific validation warnings.

Actions: approve, edit and approve, reject with reason, reprocess with a different method. Every decision is audited, and corrections are preserved across future reprocessing (`17` §10).

## 21.6 Corrections

When a published record is wrong:

```
1  Operator opens the record
2  Enters the correction AND a mandatory reason
3  System writes: audit record (before/after/reason), new record state,
   correction flag on the record
4  UI shows "Corrected on <date>" wherever the record appears
```

**Corrections are visible to users, not silent.** A quietly changed academic record is indistinguishable from an unreliable one; a visibly corrected record demonstrates the system works. The reason field is mandatory because a correction without a rationale is unreviewable six months later.

## 21.7 Reference data management

Subjects, syllabus modules, schemes and rule sets are managed here.

**Rule-set editing carries additional protection**, since a wrong rule set silently corrupts every calculation:

| Guard | Behaviour |
|---|---|
| New version, never in-place edit | Changing a rule creates version N+1 |
| Verification required | `active` cannot be set without `verified_at` (database constraint) |
| Source citation required | `source_url` and `source_clause` are `NOT NULL` |
| Preview before activation | Shows how the change alters a set of sample calculations |
| Historical records unaffected | Stored records keep their original `rule_set_id` (`09` §9.5) |

The preview step is what catches the realistic error: an operator adjusting a grade band without realising it shifts every borderline student's grade.

### 21.7.1 As built in M5a

**No admin UI exists.** Reference data is managed by two committed, reviewed
scripts, both idempotent and both runnable from the repository:

```bash
pnpm --filter @gradtools/api migrate   # forward-only numbered SQL
pnpm --filter @gradtools/api seed      # deterministic reference seed
```

The two guards above that do not depend on a UI are already **enforced by the
database**, so they hold no matter what tool writes the row: `active` cannot be
set on an unverified rule set, and `source_url` is `NOT NULL` with an `http(s)`
format check. Publication carries the same gate — an unverified row cannot be
published at all.

The guards that do need a UI — new-version-never-in-place, preview before
activation — are **not implemented**, and are not needed while the only writer is
a reviewed seed script under version control. They become required the moment a
human can edit a rule set at runtime.

### 21.7.2 Running the OCR worker (M5A.3)

There is still no admin UI. The worker is a long-running process:

```
pnpm --filter @gradtools/api worker
```

It claims OCR jobs, sleeps 3 s when the queue is empty, recovers stalled jobs at
startup and every 5 minutes, and stops on Ctrl-C after the current job finishes.
A second Ctrl-C exits immediately.

**It refuses to start without `tesseract` and `pdftoppm`**, naming whichever is
missing. That is deliberate: a worker that starts and fails every job burns each
job's retry budget and leaves good documents marked unreadable for a reason that
has nothing to do with them.

Run **more than one** for more throughput. `FOR UPDATE SKIP LOCKED` means they
divide the queue with no coordination; verified with two processes against one
database (docs/specs/22).

The underlying functions remain available for one-off operator use:

```
runOneJob(deps)      claim and process exactly one job; null when idle
drain(deps, limit)   run until the queue empties or `limit` jobs have run
recoverStalled(deps) return jobs abandoned by a killed worker
```

`drain` takes a limit so an operator running it by hand cannot start an
unbounded batch by accident.

**Two states an operator will actually see:**

- `ocr_needs_review` — the text exists and should be checked before anything
  depends on it. Either the paper format was unidentifiable, or it contains
  mathematics, which OCR does not reconstruct. `review_reason` says which.
- `jobs.status = 'failed'` — attempts exhausted. The row keeps its error and is
  never deleted; the document says so rather than sitting silently.

Re-running OCR on a document is safe: sections are replaced rather than
appended, so a re-run is idempotent.

The worker needs `tesseract` and `pdftoppm` on `PATH`, or `TESSERACT_BIN` and
`PDFTOPPM_BIN` set. Kannada additionally needs `kan.traineddata` reachable via
`TESSDATA_PREFIX`.

## 21.8 System health

| Panel | Content |
|---|---|
| API | Uptime, p50/p95 latency, error rate |
| Database | Connections, slow queries, size, last backup |
| Jobs | Pending, running, failed, oldest pending |
| Storage | Object count, bytes, quarantine backlog |
| Notifications | Sent/failed today, active subscriptions, revocations |
| Sources | Count by health |

One page, refreshed on demand. Deep metrics live in the observability stack (`24`); this is the operator's daily glance.

## 21.9 Audit log

Filterable by actor, action, entity type and date range. Records what changed (before/after, personal fields redacted), who changed it, when and why.

Audited: source enable/disable and configuration, publish/unpublish, document review decisions, record corrections, rule-set changes, admin authentication, account deletions (as a system action), and audit-log reads.

Not audited: ordinary student CRUD on their own data. Logging every student action would be surveillance, contradicting `12`, and would bury the events that matter.

Retention: 2 years (`09` §9.12). The audit log contains no personal fields by construction, which is what makes that retention acceptable.

## 21.10 Operational runbooks

Short procedures for the failures that will actually occur.

**A source parser breaks** — the most common incident:
```
1  Alert fires (3 consecutive failures)
2  Open the source detail; read the failure classification
3  Compare current content against the last good snapshot
4  Save the failing response as a fixture (one click)
5  Fix the parser locally against the fixture until it passes
6  Increment parser_version; deploy
7  Run the source manually; confirm healthy
8  The fixture stays as a permanent regression test
```

**A wrong academic value is reported by a student** — the most serious:
```
1  Reproduce with the student's inputs
2  Determine layer: rules engine, rule-set data, or user entry
3  If the rules engine: STOP. Treat as Sev-1.
   Assess how many students are affected, fix, test, deploy, notify affected users
4  If the rule set: create a new version; historical records keep the old one
5  If user entry: help the student correct it; consider whether the UI invited the mistake
6  Add a regression test in every case
```

Step 3's "notify affected users" is unusual for a small project and is deliberate: a student who acted on a wrong CGPA deserves to be told, and doing so is the difference between a defensible product and an untrustworthy one.

**Ingestion backlog:** check for a stuck job holding a lock; clear the lock; reduce concurrency; investigate whether a document is pathologically slow to process.

**Suspected abuse:** identify the pattern via rate-limit logs; tighten the limit for that dimension; revoke sessions if an account is involved; record it in the audit log.

## 21.11 Data quality metrics

Tracked continuously, reviewed before every release:

| Metric | Target |
|---|---|
| Sources healthy | 100% |
| Ingestion success rate (7 days) | ≥ 95% |
| Documents pending review | < 20 |
| Documents rejected (7 days) | < 10% of uploads |
| Extraction confidence, median | ≥ 0.85 |
| Questions needing review | < 15% |
| Records missing provenance | **0** — a hard invariant |
| Rule sets active without verification | **0** — enforced by constraint |

The last two are invariants rather than targets: a non-zero value is a defect, not a trend to improve.

## 21.12 What admin tooling deliberately omits

| Omitted | Reason |
|---|---|
| Student record browser | Privacy boundary (`11` §5) — no legitimate operator need |
| Impersonation / "log in as user" | Extremely useful for support, and an extremely dangerous capability. Rejected: debugging proceeds from the student's own description and from logs |
| Bulk email to all users | Not needed for Alpha; an abuse vector; announcements are the existing channel |
| Feature flags per user | No use case yet; global flags via environment variables suffice |
| Analytics dashboard | Aggregate counters only (`12` §7); a rich dashboard would invite collecting more than needed |
| Self-service admin invitation | Environment allowlist is sufficient and safer for one operator |

---

## 21.13 Source and document operations (M5)

Still no admin UI. Sources and documents carry enough status for one to be built
without a schema change: `health`, `consecutive_failures`, `last_checked_at`,
`parser_version`, `verification`, `robots_status`, `terms_status`,
`rights_status`, `enabled` on sources; `state`, `extraction_status`,
`rights_status`, `presentation`, `rejection_reason` on documents.

Two operator actions the constraints already guarantee, whatever tool is
eventually built:

- **A source cannot be switched on past its gates.** Not by an admin screen, not
  by a script, not by a direct `UPDATE`.
- **A document cannot be published without a dated rights determination**, and a
  student's own document cannot be published at all.

The takedown path `17` §11 requires is one `UPDATE` setting `presentation` to
`blocked`, which the constraints permit from any state.

---

### 21.13.1 Two more things the constraints guarantee (M5.1)

Whatever admin tooling is eventually built:

- **A manual source cannot be turned into an automated one by enabling it.**
  Switching `access_method` to `manual_upload` or `manual_entry` on an enabled
  source is refused, as is enabling one.
- **A document cannot be published out of quarantine.** Marking a document
  `host` or `link` before it has been validated is refused, whatever its rights
  say.

## 21.14 Question review operations (M5A.5)

The first operator surface over academic CONTENT rather than over sources.

### What an operator can see

| Question | Where it is answered |
|---|---|
| What did the parser find? | `GET /api/v1/documents/:id/paper` — format, source, counts |
| How much did the geometry agree? | `confidenceSummary`: high · medium · low · review_required |
| What has a person checked? | `reviewSummary`: unreviewed · accepted · corrected · rejected |
| Did an upgrade change the answer? | `history` — every run, newest first, all still queryable |
| Where did this row come from? | Every record carries page number and bounding box |

### What an operator can change

`accept`, `correct`, `reject` — nothing else. The machine's values are not
writable by any request the API accepts; a correction is stored beside them.
`reject` marks a record spurious and KEEPS it, because a deleted row cannot tell
a later reader whether the parser was wrong or the scan was.

### Reprocessing after a parser fix

Bump `PARSER_VERSION` and re-run. That creates a new `extraction_version`, moves
`is_current`, and leaves the previous run and every review recorded against it
untouched. Running the same version again does nothing at all, so a re-run is
never a way to lose someone's work.

### A failure this milestone surfaced

`tesseract -l eng+kan` on a machine WITHOUT `kan.traineddata` returned
English-only output byte-for-byte identical to an `eng` run, with no error and
no Kannada recovered — a silent degradation that would have been reported as a
successful bilingual reading. The engine's language list is now established
before the request: a missing pack means English and a stated reason, and the
worker warns at startup. Installed languages belong on the operator's checklist
alongside binary availability.

## 21.15 The review workbench (M5A.6)

The operator surface for turning machine output into confirmed data.

### The queue

`GET /api/v1/review/queue` — one flat list across questions, sub-questions and
MCQ items, ordered `review_required → low → medium → high`, then by document and
position so a reviewer works down a page rather than jumping between documents.

**An ordering, never a score.** A number would have to be invented and would
blend two incomparable things: how much the geometry agreed, and how much work a
record needs (`ED-46`). The order is defined once, in the `review_priority`
function in migration 0008.

The queue holds only `unreviewed` records on the CURRENT run. A superseded run's
rows are kept for audit; queueing them would ask a person to review history.

### Three verbs

| Action | Meaning | Effect on the machine value |
|---|---|---|
| Accept | The machine value stands | Untouched; any earlier correction is cleared |
| Correct | Here is the right value | Untouched; the correction is stored beside it |
| Reject | This is not a question at all | Untouched; **the row stays** |

`reject` never deletes. A removed row cannot tell a later reader whether the
parser was wrong or the scan was — and that distinction is the whole point of
the corpus.

### The five audit questions

For any reviewed record: what the machine produced (the machine columns), what a
person changed it to (`reviewed_*`), when and by whom (`reviewed_at`,
`reviewed_by`, `review_note`), and under which parser and extraction version
(its paper). All five come from the record and its paper, with no separate log.

### Reviewer identity is recorded, never assumed

The UI says "Checked", not "checked by a person": who did the checking is a fact
in `reviewed_by`, not something a count can assert. The M5A.6 corpus was
adjudicated by an AI agent and is stored under `agent-adjudication` precisely so
it can be told apart from human review — or removed with one predicate.

## 21.16 Parser versions in the workbench (M5A.7)

A reviewer must be able to tell three things apart, and the workbench now shows
all three:

| Question | Where it is answered |
|---|---|
| Which parser produced this? | "Worked out automatically by **positional-v2** (version 2)" |
| Is there an older run? | "**1 earlier run** kept for comparison: positional-v1." |
| Who reached this conclusion? | "Checked **by agent**" / "Checked **by local-operator**" |

**`by agent` is not human review.** The M5A.6 corpus was adjudicated by an AI
agent and stored under `agent-adjudication`; those records are diagnostic
evidence (OQ-031). Showing the reviewer is what stops a reader taking one for
the other.

### Reprocessing after a parser fix

Bump the parser version and re-run. The new run becomes current; the old run,
and every review recorded against it, stays exactly where it was. Verified on a
real document during M5A.7: a v1 record reviewed as `accepted` remained
`accepted`, while its v2 counterpart stayed `unreviewed`.

### An operational note found this milestone

`postgres.exe` and `pg_ctl.exe` drifted to different patch versions on the
development machine (18.3 vs 18.6), and `pg_ctl` refuses to start a mismatched
server. Starting `postgres.exe` directly is the workaround; a stale
`postmaster.pid` from an unclean shutdown must be removed first.

## 21.17 M6 has no operator surface, by design

The student academic core is local and has no admin dimension: there is no
server record to inspect, correct or audit, and no operator can see a student's
degree because it never leaves their device.

What an operator still owns is unchanged — reference data, sources, documents
and the extraction review workbench. A student's semesters, subjects, results
and backlogs are outside that boundary entirely, and M6 did not move them into
it.

## 21.18 Announcement entry and verification (M7)

The only way an announcement becomes student-visible.

```
POST /api/v1/announcements/entry     → draft, unpublished, invisible
POST /api/v1/announcements/:id/publish (verifiedBy) → verified, published
```

Both require `Authorization: Bearer <OPERATOR_TOKEN>` and are not mounted at
all when the deployment sets no `OPERATOR_TOKEN` (originally loopback-only;
see docs/specs/13 §13.4a). There is no public write and no admin UI. `verifiedBy` is
a label, not an identity — there is one operator credential, not accounts.

```
curl -X POST "$API/api/v1/announcements/<id>/publish"   -H "Authorization: Bearer $OPERATOR_TOKEN" -H 'Content-Type: application/json'   -d '{"verifiedBy":"<operator name>"}'
```

**Entry cannot publish.** The two acts are separate because storing a notice and
vouching for it are different decisions; collapsing them would mean anything
typed in was published by the act of typing it. `verifiedBy` is required — an
unattributed verification is not a verification.

### Operator entries have no source row

`source_id` is `NULL`. Inventing a registry entry would put a fetch target in
the source registry that nobody fetches, and would make an operator's typing
look like an automated ingestion. `publisher` is a required field on every
announcement instead.

### Correcting a notice

Re-entering changed content updates the row and **withdraws verification** — it
returns to draft and unpublished, and must be verified again. The audience can
be re-targeted without this happening, because re-targeting is a correction, not
a new announcement.

### Demo data

`pnpm --filter @gradtools/api seed:demo` writes ten synthetic notices with
`origin = 'demo_fixture'` and fictional publishers ("Demo University
(synthetic)"). They pass the same publication gate as everything else, and the
interface labels them **DEMO DATA**. It is a deliberate separate command: demo
content never enters `seed.ts` and never reaches an environment by default.

## 21.19 Putting a paper in the library (M8)

There is no library write endpoint. A paper reaches students through the
document routes that already existed, plus the taxonomy that M8 added.

1. **Import** the bytes (`POST /documents/import`) — arrives `user_private`.
2. **Classify** it: set `document_kind = 'question_paper'` and the taxonomy —
   the catalogued `subject_id`, or the loose subject/scheme/branch/semester,
   never both (§9.17).
3. **Determine rights.** `presentation` may only become `host` with a dated
   `rights_status = 'permitted'`, which the database enforces.
4. **Validate.** `state` must reach `validated` or `extracted`, or the row
   cannot be publicly visible at all.

Steps 3 and 4 are independent and both are required. **While `OQ-008` is open,
step 3 cannot honestly be completed for a third party's paper** — so the
default outcome for real material is `link` or `private`, and that is the
intended outcome, not a limitation to work around (M8 §42).

### Nothing is inferred at any step

Not the year from a filename, not the semester from a number in a title, not
the branch from subject text. An operator who does not know a field leaves it
null, and the interface shows nothing rather than a guess.

### Demo papers

```
pnpm --filter @gradtools/api seed:demo-papers
```

Ten synthetic papers covering every availability mode and every format,
including deliberately incomplete metadata and one very long title. The PDFs are
**generated at seed time, never committed** — which also means the demo corpus
cannot accidentally acquire a real paper by someone dropping one into a
fixtures directory (M8 §18, §19).

It is a separate command from `seed:demo` and from `seed`. Nothing runs it
implicitly.

### Extraction is still a separate act

Seeding writes documents; it does not parse them. Structure appears in the
library only after the existing pipeline has run over a paper, which is why a
freshly seeded library shows no question counts.

## 21.20 There is no admin plane over student data (M9)

The existing decision holds and M9 strengthened it: **admins have no ordinary
access to individual student academic records** (M9 §17).

Not built, and not to be built without a separate approved decision:

- Student search
- "View this student's marks"
- Profile lookup by email or USN
- Account impersonation
- A convenience SQL route

There is no code path in the API that reads a student record without a verified
session belonging to that student. `withUser` is the only way student tables are
reached and it takes a session, not a user id.

### The one privileged operation

Account deletion has to remove a row from `auth.users`, a schema the
`authenticated` role cannot write. That path is:

- a single named function, not a general escape hatch;
- reachable only from `DELETE /api/v1/me`, which requires a verified session;
- scoped to the id in that session and no other;
- documented as a trust boundary (docs/specs/13 §13.17).

If a lower-privilege route becomes available it should replace this rather than
sit alongside it.

### Operating the cloud

Applying the schema: `services/api/src/db/supabase/0001_student_cloud.sql`, a
separate lineage from the reference migrations (docs/specs/09 §9.18).

An operator checking the database directly is using a privileged connection and
**is outside the authorization model** — that is what makes it an exceptional
act rather than a routine one, and it is the reason no such connection is
configured into the running API.
