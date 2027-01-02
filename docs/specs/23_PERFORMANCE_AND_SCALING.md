# 23 — Performance and Scaling

**Status:** Phase 1 draft
**Philosophy:** keep it simple until measurement proves complexity is necessary. The realistic Alpha scale is hundreds of users, not millions, and designing for the latter would guarantee never reaching the former.

---

## 23.1 The performance that actually matters

Persona A opens GradTools on a mid-range Android phone on patchy 4G, between classes, to answer one question. The binding constraints are **first load** and **perceived responsiveness**, not backend throughput.

| Priority | Target | Why |
|---|---|---|
| 1 | First contentful paint < 2.0 s on 4G | Below this, the student closes the tab |
| 2 | Calculator response < 50 ms | It must feel like a local tool, because it is one |
| 3 | Initial JS < 200 KB gzipped | Every 100 KB is roughly a second on a slow connection |
| 4 | API p95 < 300 ms | Only affects sync and content, not daily use |
| 5 | Throughput | Irrelevant at current scale |

**The architectural decision that dominates all of these:** the calculators, attendance and timetable run entirely client-side from local data (`07` §7.7). The most-used features have no network dependency at all, so their performance is unaffected by connectivity, server load or geography.

## 23.2 Frontend budget

| Resource | Budget | Enforcement |
|---|---|---|
| Initial JS (gzip) | 200 KB | CI fails on > 10% regression |
| Initial CSS | 30 KB | CI |
| Fonts | 2 files, ~60 KB, subset Latin | Review |
| Largest Contentful Paint | < 2.0 s (4G, mid-range) | Lighthouse CI |
| Cumulative Layout Shift | < 0.1 | Lighthouse CI |
| Interaction to Next Paint | < 200 ms | Lighthouse CI |
| Total transfer, first visit | < 400 KB | Review |

**Techniques applied:**
- Route-level code splitting; the dashboard and calculators are in the initial bundle, papers/syllabus/admin are lazy.
- Charts (`recharts`, the largest UI dependency) load only on screens that render one.
- Fonts self-hosted, subset, preloaded for the body weight, `font-display: swap`.
- Skeletons dimensioned to match final content, protecting CLS.
- Service worker caches the app shell, so repeat visits load from disk.
- No third-party scripts at all — no analytics, no tag manager, no embeds. This is worth more than most optimisations combined, and it is a privacy decision (`12` §7) paying a performance dividend.

**Explicitly not done:** server-side rendering, streaming, islands, prefetch-everything. The app is behind-the-fold utility with no SEO requirement; SSR would add a rendering tier for no measured user benefit.

## 23.3 Backend budget

| Operation | p50 | p95 |
|---|---|---|
| `GET /auth/me` | 20 ms | 60 ms |
| `GET /results` | 30 ms | 100 ms |
| `PUT /results/:semester` | 60 ms | 200 ms |
| `GET /papers` (paginated) | 40 ms | 150 ms |
| `GET /subjects/:code/module-priority` | 30 ms | 120 ms (precomputed) |
| `GET /announcements` | 20 ms | 80 ms (cached) |
| `POST /papers/upload` (accept only) | 200 ms | 800 ms |

Module priority is precomputed by a background job (`18` §11), never on request. Upload returns as soon as the file is stored; processing is asynchronous.

### 23.3.1 Measured in M5a — reference endpoints

Observed, not projected. Local Chromium-free measurement: Express on Node against
PostgreSQL 18 on loopback, 10 sequential requests per endpoint after one warm-up,
median reported. A loopback measurement excludes network latency and TLS, so
treat these as a **floor**, not a production forecast.

| Endpoint | Response bytes | p50 | slowest of 10 |
|---|---|---|---|
| `GET /health` | 15 | 2.3 ms | 23.4 ms |
| `GET /health/ready` | 45 | 2.6 ms | 3.1 ms |
| `GET /api/v1/universities` | 88 | 2.6 ms | 3.3 ms |
| `GET /api/v1/schemes` | 435 | 2.8 ms | 3.1 ms |
| `GET /api/v1/schemes/vtu-2022/rules` | 718 | 2.7 ms | 3.0 ms |
| `GET /api/v1/branches` | 98 | 3.3 ms | 4.3 ms |
| `GET /api/v1/colleges` | 11 | 3.6 ms | 4.7 ms |
| `GET /api/v1/subjects?scheme&branch&semester` | 5 049 | 4.3 ms | 108.9 ms |
| `GET /api/v1/subjects/BMATS101` | 501 | 3.4 ms | 5.1 ms |
| `GET /api/v1/subjects/BMATS101/syllabus` | 11 | 4.0 ms | 28.7 ms |

Database time for the heaviest query (10 subjects, filtered and sorted), from
`EXPLAIN (ANALYZE, BUFFERS)`:

```
Index Scan using subjects_scheme_id_branch_id_code_key on subjects
Planning Time: 6.821 ms
Execution Time: 0.075 ms
```

Three things this measurement settles:

1. **The query is an index scan, not a sequential scan**, which is what §23.4
   says the tests should target. Execution is 0.075 ms — the request time is
   almost entirely Node and serialisation, not the database.
2. **Nothing here needs pagination.** The largest response is 5 KB.
3. **Nothing here needs Redis.** Every endpoint is already an order of magnitude
   inside the §23.3 budget, and reference data is served with
   `Cache-Control: public, max-age=300, stale-while-revalidate=3600`, so repeat
   loads do not reach the origin at all. §23.10 rejects caching before
   measuring; this is the measurement, and it says no.

The occasional double-digit outlier is Node GC and connection scheduling on a
laptop, not query cost — the p50 and the 0.075 ms execution time are the honest
numbers. These figures are from a **single machine with 22 rows total**; they
say the architecture is not pathological, and nothing about scale.

### 23.3.2 Measured in M5A — document processing on real PDFs

Observed on the supplied corpus, through the shipped path (`pdftotext -layout
-enc UTF-8`). One machine, one sample; nothing extrapolated.

| Document | Pages | Bytes | Validation | Extraction | Chars | Sections |
|---|---|---|---|---|---|---|
| DBMS solutions | 36 | 1 139 328 | 1.05 ms | 202.5 ms | 33 847 | 476 |
| Biology for Engineers | 2 | 988 236 | 0.66 ms | 15.7 ms | 1 677 | 42 |
| Maths (`1BMATC101`) | 2 | 377 918 | 0.31 ms | 26.1 ms | 3 948 | 57 |
| Engineering science | 4 | 343 078 | 0.28 ms | 26.2 ms | 4 968 | 84 |
| Physics | 2 | 175 805 | 0.18 ms | 21.0 ms | 3 441 | 42 |
| Scan (`BCS403`) | 3 | 446 724 | 0.37 ms | 13.1 ms | 0 | 0 |
| Scan (`BUHK408`) | 4 | 1 698 916 | 1.09 ms | 16.1 ms | 0 | 0 |
| Scan (`BPWSK106`) | 6 | 2 182 138 | 1.41 ms | 12.6 ms | 0 | 0 |

Over HTTP end to end, including database writes: import 88–188 ms, process
67–138 ms.

**Validation is effectively free** — under 1.5 ms even for a 2 MB file, because
it never decompresses anything. **Extraction is dominated by process startup**:
a 2-page document costs ~16 ms and a 36-page document ~200 ms, so the marginal
cost per page is small against the fixed cost of spawning `pdftotext`.

**Conclusion: the synchronous path is right for experimental use.** The slowest
real document took ~200 ms, which is an acceptable request. §23.10 rejects
adding infrastructure before measuring, and this is the measurement: **no queue,
no worker pool, no BullMQ.** The trigger to revisit is a document type that
takes seconds — most plausibly OCR, which is not implemented and would be the
point at which asynchronous processing genuinely earns its place.

### 23.3.3 Measured in M5A.1 — OCR cost

10 scan-like documents, 33 pages, both engines local. Full method in docs/specs/17
§17.11b.

| Stage | Tesseract | Windows OCR |
|---|---|---|
| Rasterize @300 DPI | 1 901 ms/page | (shared) |
| OCR | 1 111 ms/page | 588 ms/page |
| **Total** | **~3.0 s/page** | ~2.5 s/page |
| Peak memory | 126 MB | 197 MB |

At 150 DPI rasterization is ~3× faster and OCR ~1.5× faster, at comparable
quality — the source scans are low-resolution and upsampling adds noise.
Tuned, roughly **1.5–2 s/page**.

**This does not fit the synchronous path.** M5A measured real documents at
12–202 ms; a 4-page scan would take 6–12 s. OCR is precisely the trigger
`ED-41` named for revisiting background processing — and the first thing in this
project that genuinely justifies a queue, rather than one added because the
architecture mentions one.


| Practice | Detail |
|---|---|
| Indexes | Only for known query paths (`09` §9.8); partial indexes where the interesting rows are a small fraction |
| N+1 prevention | Joins or batched loads; a test asserts query counts on the heaviest endpoints |
| Connection pool | 10 connections, well under managed-tier limits |
| Slow query log | > 100 ms logged and reviewed |
| Pagination | Cursor-based; no `OFFSET` on large tables |
| JSONB | Only for provenance, evidence and preferences — never for anything queried by predicate |
| Data volume | Alpha: hundreds of students × 8 semesters × ~8 subjects ≈ tens of thousands of rows. **Trivially small.** |

At Alpha volume, Postgres will serve nearly everything from memory. The realistic risks are a missing index on a new query and an accidental N+1, not data volume — so those are what the tests target.

### 23.3.4 Measured in M5A.2 — OCR at the tuned configuration

20 scan-like documents, 65 pages, Tesseract 5.5.3, 150 DPI, format-appropriate
page-segmentation mode. Fully local.

| Stage | ms/page |
|---|---|
| Rasterize (`pdftoppm`, 150 DPI) | 444 |
| OCR (`tesseract`) | 630 |
| **End to end** | **1 074** |

Roughly **2.8× faster than the 300 DPI configuration** measured in M5A.1
(~3.0 s/page), at comparable or better quality — these scans are low-resolution
and upsampling adds interpolation noise, not information.

`eng+kan` costs more than `eng` alone: ~1.08 s/page against ~0.6 s/page on the
same paper. Language selection is therefore a per-document decision with a real
price, not a global setting.

**Still far outside the synchronous path.** A 4-page paper is ~4.3 s and a
6-page paper ~6.5 s, against the 12–202 ms that native text extraction costs.
OCR remains the trigger for background processing that `ED-41` named, and the
first thing in this project that genuinely earns a queue.

### 23.3.5 OCR as a background job (M5A.3)

Measured through the shipped pipeline, real scans, including database writes:
**3 documents, 13 pages, 18.6 s** — roughly 1.4 s/page end to end, consistent
with the 1.07 s/page engine measurement plus the format probe and persistence.

| Document | Pages | OCR ms | Sections |
|---|---|---|---|
| `BCS403` (poor scan) | 3 | 6 255 | 110 |
| `BKSKK107` (Kannada, `eng+kan`) | 6 | 8 290 | 56 |
| `BMATS101` (maths) | 4 | 4 007 | 8 |

`eng+kan` is visibly more expensive per page, which is why it is selected per
document rather than globally.

**This is why OCR is not in the request path.** A 6-page scan is ~8 s against
the 12–202 ms that native text extraction costs. `ED-41` named OCR as the
trigger for background processing before it existed; it now is one, and it
remains the *only* thing in this project that has earned a queue.

Throughput was measured on one machine with three documents and is not a
production figure.

**Concurrency, measured.** Two worker processes against one database drained 4
real OCR jobs, split 2/2, with `attempts = 1` on every job — no double
processing. Throughput scales by running more worker processes; they coordinate
through `SKIP LOCKED` with no broker and nothing to configure between them.

The idle loop costs one indexed query every 3 s per worker, and stalled recovery
one indexed UPDATE every 5 minutes. Neither is traffic worth economising on.

### 23.3.6 Positional extraction (M5A.4)

| Stage | Cost |
|---|---|
| `pdftotext -tsv` (4-page native paper) | 32 ms |
| `tesseract tsv` (one page) | 759 ms |
| TSV parse (1 042 tokens) | 2.4 ms |
| Line grouping (130 lines) | 2.1 ms |
| Format detection | 0.6 ms |
| Structural parser | 1.9 ms |

**The positional layer itself costs ~7 ms** — parse, group, detect and parse
structure together. A native 4-page paper is fully structured in **39 ms**, well
inside a request; a scan is dominated entirely by OCR and stays a background job.

TSV and hOCR cost the same to generate (759 vs 779 ms); hOCR is 2.1× the bytes
and needs an XML parser. Nothing in this layer needs optimising.

### 23.3.7 Question persistence (M5A.5)

| Stage | Cost |
|---|---|
| Native paper: import → text → TSV → parse → persist 20 Q / 47 sub | **212 ms** |
| Native paper, re-run (idempotent no-op) | ~5 ms |
| Scanned paper: OCR → parse → persist, 6 pages | 4.3–7.0 s, **entirely OCR** |
| Geometry from OCR (parse + group + parse structure) | ~7 ms |

**The measured win is that OCR now happens once.** Emitting `txt tsv` in one
recognition pass means the geometry costs nothing beyond the text, where asking
for it separately would have doubled a ~759 ms/page workload.

The native path stays inside a request. The scanned path stays a background job,
for the same reason as before: OCR is seconds, and no request should wait on it.

Persistence itself is one transaction of small inserts and does not appear in
the measurements. No optimisation is warranted.

### 23.3.8 Review queue (M5A.6)

The queue is one `UNION ALL` over three tables, filtered to `unreviewed` rows on
the current run. Each branch has a partial index on
`review_priority(confidence)` restricted to `review_state = 'unreviewed'` — the
rows the queue asks for are a shrinking minority of a growing table, so the
index stays small as the corpus grows.

Measured on the 14-paper corpus (438 pending records): the queue endpoint
returns 50 rows well inside a request, and the page renders them without
paging. The server caps `limit` at 200 however large the caller asks for, so no
request can ask for the whole table.

Review mutations are single-row `UPDATE`s and do not appear in the numbers.

### 23.3.9 Parser v2 (M5A.7)

v2 adds two per-page passes over the token stream — one to find the marks
column, one to find the label column — before parsing. Both are linear in tokens
and neither reads the document twice.

Measured on the nine-paper corpus, v2 made no perceptible difference to
end-to-end time: the native path is still dominated by `pdftotext` (32 ms for a
four-page paper) and the scanned path still entirely by OCR (~759 ms/page). The
structural layer remains a few milliseconds.

Running BOTH parsers, as the comparison did, costs one extra structural pass per
document — not a second text extraction or a second OCR, because both parsers
consume the same token stream.

### 23.3.10 The student academic core (M6)

Everything is local and small. A degree is at most 8 semesters, ~48 subjects and
a handful of backlogs — four IndexedDB reads and a few hundred objects.

The analytics module is pure and memoised per render with `useMemo`. Its cost is
dominated by `calculateSGPA` once per completed semester: eight calls over a few
dozen courses, which does not appear in a profile.

No pagination, no virtualisation and no caching layer were added, because
nothing here grows: the degree is bounded at eight semesters by definition.

## 23.5 Caching

Full table in `07` §7.8. The performance-relevant points:

- Static assets are content-hashed and cached for a year.
- Reference content (syllabus, subjects, papers metadata) uses `max-age=300, stale-while-revalidate=3600` — near-instant repeat loads with bounded staleness.
- Announcements use `max-age=60, stale-while-revalidate=600`.
- Student-scoped responses are `private, no-store`; caching them would be a privacy defect for a marginal gain.
- In-process LRU holds the source registry, rule sets and subject tables — small, hot, rarely changing.
- The client caches API reads for 60 s via TanStack Query.

## 23.6 Result-day spike

The one predictable load event. Expected shape: 10–50× normal read traffic, concentrated on announcements, over a few hours.

| Mechanism | Effect |
|---|---|
| CDN + `stale-while-revalidate` | Most requests never reach the API |
| Precomputed, cached announcements | The API serves from cache |
| Read path independent of upstream | **User demand cannot increase source load** |
| Calculators client-side | Students computing SGPA generate zero traffic |
| Polling interval unchanged | Never shortened under load; lengthened if the source degrades |

**The invariant, restated because it is the one that matters:** a user request never triggers an upstream fetch. Only the scheduler does. This is verified by a load test (`22` §9) that asserts upstream request count stays flat while user traffic multiplies.

## 23.7 Document processing

The only genuinely expensive workload.

| Stage | Cost |
|---|---|
| Validation | < 1 s |
| Text extraction (text layer) | 1–5 s |
| OCR (scanned) | 30–120 s |
| Segmentation | < 1 s |
| Embeddings (~50 questions) | 2–10 s |
| Clustering per subject | < 5 s |

Handling: queued, never synchronous; concurrency of 1–2 so it cannot starve the API; per-job CPU, memory and wall-clock limits; bulk imports run off-peak. The user-visible operation is the upload accept, which is fast; everything after is asynchronous.

## 23.8 Scaling triggers

Nothing is scaled preemptively. Each row states the measurement that triggers the change.

| Trigger (measured) | Action |
|---|---|
| API p95 > 500 ms sustained | Profile; index or cache before adding capacity |
| Container memory > 80% sustained | Increase to 1 GB |
| PDF processing degrades API latency | Extract the worker to its own process (`06` §6.3) |
| Job throughput > 1/s sustained | Adopt Redis + BullMQ |
| Question corpus > 50k, or similarity p95 > 200 ms | Adopt pgvector |
| Database CPU > 70% sustained | Review queries, then upgrade the tier |
| Single instance saturated | Add a second instance behind a load balancer — this is the point at which session storage, rate-limit counters and job claiming must already be shared, which they are by design |
| Read-heavy load persists after caching | Read replica |

**The design already anticipates horizontal scaling without requiring it now:** sessions live in Postgres (not memory), rate limits count in Postgres (not memory), jobs are claimed with `SKIP LOCKED`. Adding a second instance is a configuration change, not a rewrite — which is why deferring the extra infrastructure is safe rather than reckless.

## 23.9 Cost envelope

| Stage | Monthly (approximate) |
|---|---|
| Experimental | ~$0 — free tiers throughout |
| Stage 2 | $0–10 |
| Alpha | $20–40 (API container, Postgres with PITR, object storage, domain, email) |
| Pilot | $40–80 |

Cost matters because this is a self-funded student project, and a design that only works on a $200/month platform is a design that stops.

**Cost-driven decisions already taken:** local embeddings rather than a per-query API (`19` §9), no vector database, no APM subscription, no managed queue, the hosted LLM disabled by default.

## 23.10 Anti-patterns rejected

| Rejected | Why |
|---|---|
| Microservices | Nothing scales independently; would multiply latency and failure modes |
| Kubernetes | One container |
| Multi-region | Users are in one state |
| Aggressive prefetching | Wastes mobile data — a real cost for the target user |
| Infinite scroll | Breaks back navigation and accessibility; pagination is better here |
| Client-side heavy computation | The heaviest client computation is an SGPA over ~8 rows |
| Premature denormalisation | Data volume does not justify it |
| Caching before measuring | Adds invalidation bugs to solve a problem that may not exist |

## 23.11 Monitoring

Tracked continuously (`24`): Core Web Vitals from real users where measurable without third-party scripts, API latency percentiles per endpoint, error rate, database connections and slow queries, job queue depth and oldest pending age, ingestion duration and success rate, bundle size per build.

**Alert thresholds:** API p95 > 1 s for 5 minutes; error rate > 5%; oldest pending job > 1 hour; any source unhealthy for 24 hours; database connections > 80% of pool.

Thresholds are deliberately loose. A solo operator paged by a noisy alert twice a week stops reading alerts, at which point monitoring is worse than none.

---

## 23.12 Measured in M5 — documents and sources

Observed on the development machine against synthetic fixtures. Median of
repeated runs. Synthetic PDFs are small and simple, so **extraction on real
scanned papers will be substantially slower** — these figures bound the pipeline
overhead, not real-world document cost.

| Operation | Input | Median |
|---|---|---|
| Validation | 1-page PDF, 624 B | 0.007 ms |
| Validation | 12-page PDF, 3,989 B | 0.024 ms |
| Validation | 120-page PDF, 37,458 B | 0.160 ms |
| Extraction (`pdftotext`, child process) | 1 page | 28.6 ms |
| Extraction | 12 pages | 30.3 ms |
| Extraction | 120 pages | 48.7 ms |
| Adapter parse + normalize + validate | 3-item fixture | 0.020 ms |
| Change detection | 3 items | 0.0007 ms |

| Endpoint | Response bytes | p50 |
|---|---|---|
| `GET /api/v1/sources` | 1,857 | 3.4 ms |
| `GET /api/v1/sources/:id` | 936 | 3.0 ms |
| `GET /api/v1/documents` | 11 (empty) | 2.5 ms |

**What the numbers settle.**

1. **Validation is free.** Sub-millisecond even at 120 pages, because it never
   decompresses and never opens a parser. There is no case for moving it off the
   request path.
2. **Extraction is dominated by process startup**, not by page count — 1 page
   and 120 pages differ by 20 ms while the floor is ~28 ms. Batching would help
   far more than parallelism if extraction ever becomes hot.
3. **No queue is warranted yet.** §23.10 rejects infrastructure added before
   measurement. At ~30 ms per document there is nothing to defer, and adding
   BullMQ would buy retry semantics for a workload with no backlog. The trigger
   to revisit is real scanned papers with OCR, where per-document cost rises by
   orders of magnitude — that is when a queue earns its place (M5 §23).
4. **12 pages of extracted text is 627 characters across 12 sections**, so
   `document_sections` rows are small and per-document row counts are modest.

## 23.13 Measured in M7 — announcements and notifications

Local PostgreSQL, 11 published announcements, 50 runs per endpoint.

| Operation | p50 | p95 |
|---|---|---|
| `GET /announcements` (20) | 15.4 ms | 17.1 ms |
| `GET /announcements?limit=100` | 15.4 ms | 16.5 ms |
| `GET /announcements?category=results` | 15.6 ms | 16.3 ms |
| `GET /announcements/filters` | 15.6 ms | 16.6 ms |

Client-side, over a **synthetic 500-notice feed** — far larger than a real one,
so these are ceilings rather than best cases (200 runs each):

| Operation | p50 | p95 |
|---|---|---|
| Relevance filter | 0.01 ms | 0.04 ms |
| `sortForStudent` | 3.77 ms | 4.19 ms |
| `buildNotifications` | 0.18 ms | 0.29 ms |
| Unread count | 0.00 ms | 0.01 ms |

**This is the number that justifies the privacy design.** Client-side relevance
was chosen so the server cannot profile (§12.12); the measurement says the cost
of that choice is hundredths of a millisecond at five times a realistic feed
size. The sort is the slowest local step because it recomputes priority per
comparison — irrelevant at 100 notices, and the place to memoise if a feed ever
reaches thousands.

The feed is `Cache-Control: public, max-age=60`, which is only correct because
the response is identical for every visitor.

## 23.14 Measured in M8 — the question-paper library

Local PostgreSQL, **2,008 publicly visible question papers** (a synthetic set
built for measurement, not 20 rows), 40 runs per endpoint.

| Operation | p50 | p95 |
|---|---|---|
| `GET /question-papers` (20) | 15.4 ms | 21.8 ms |
| `GET /question-papers?limit=100` | 14.7 ms | 28.2 ms |
| Filtered by semester | 15.4 ms | 23.7 ms |
| Filtered by semester + year + format | 15.8 ms | 16.9 ms |
| Search by subject code | 16.3 ms | 33.1 ms |
| Search by free text | 31.0 ms | 38.5 ms |
| Deep page (offset 1000) | 39.8 ms | 51.1 ms |
| `GET /question-papers/filters` | 15.4 ms | 17.3 ms |
| `GET /question-papers/:id` | 15.0 ms | 16.8 ms |
| `GET /question-papers/:id/file` (1.4 kB) | 15.2 ms | 17.0 ms |

### What the plan says

```
Limit (actual time=0.435..0.438 rows=20)
  -> Incremental Sort  (Presorted Key: exam_year, created_at)
       -> Index Scan using documents_library on documents
```

**0.44 ms in the database.** The ~15 ms floor across every row above is HTTP
and connection overhead in this environment, not query time — which is why the
filtered and unfiltered numbers are indistinguishable.

### What this justifies, and what it does not

**No search infrastructure.** `ILIKE` over a partial index answers a free-text
search across 2,008 papers in 31 ms end to end. Elasticsearch, `pg_trgm` and a
tsvector column are all unnecessary, and adding any of them would be
infrastructure bought on a guess (M8 §38).

**No per-filter indexes.** Every filter narrows the same indexed result set and
none of them changed the timing.

**Two things to watch rather than pre-solve.** Free-text search is twice the
cost of a code search, and deep paging grows with the offset — both are the
first places to look if the library reaches tens of thousands of papers. Neither
is a problem at any size this product has.

**Do not read scalability into this.** 2,008 synthetic rows on a local database
says the design is not obviously wrong. It says nothing about a hosted database
under concurrent load.

## 23.15 Measured in M9 — the student cloud

A synthetic four-year degree: **134 synced records** (8 semesters, 48 subjects,
48 attendance rows, 30 timetable slots), through the RLS-scoped connection.

| Operation | p50 | p95 |
|---|---|---|
| Read profile | 0.71 ms | 1.01 ms |
| Full pull (a new device) | 2.73 ms | 4.31 ms |
| Incremental pull (nothing new) | 1.84 ms | 3.14 ms |
| Push one changed record | 1.63 ms | 2.67 ms |
| Export everything | 2.62 ms | 3.93 ms |
| Account deletion (cascade) | 0.91 ms | — |

### What this says and does not say

**RLS is not the cost.** A per-owner policy on an indexed column adds nothing
measurable at this size, which is the number that matters — it removes the usual
argument for enforcing authorization in the application instead.

**A whole degree is small.** 134 records is what a student accumulates in four
years, so a full pull is a single-digit-millisecond operation and there was no
reason to build pagination into sync.

**These are local-database figures.** They exclude the network, and the real
deployment talks to Supabase across the internet — where round-trip time will
dominate every row above. Nothing here should be read as a claim about hosted
latency, which has not been measured.

**Nothing blocks the UI on the cloud.** Local reads and writes never wait for a
sync (M9 §40), so the numbers above set how quickly a sync finishes, not how
quickly a screen appears.

## 23.16 Measured in M9.2 — live provider latency

**The two halves are kept apart** because mixing them would present loopback
figures as cloud figures (M9.2 §28).

### Live Supabase, over the real network

The project is in `ap-northeast-1`; these were measured from a machine in India.

| Operation | p50 | p95 |
|---|---|---|
| Password grant — a real sign-in | 258 ms | 437 ms |
| JWKS fetch, uncached | 222 ms | 292 ms |
| First JWT verification (includes the JWKS fetch) | 307 ms | — |
| **JWT verification, key cached** | **0 ms** | **0 ms** |

The last row is the one that matters for steady state: **verification costs
nothing once the key is cached**, so the JWKS fetch is a one-off per process
rather than a per-request tax. That is why `createRemoteJWKSet` is built once at
startup and never per request.

Sign-in costing a quarter of a second is a network round trip to Tokyo, not
computation, and there is nothing in the application to optimise about it.

### The API, on loopback

| Operation | p50 | p95 |
|---|---|---|
| `GET /me` — auth bootstrap | 16 ms | 19 ms |
| `GET /me/sync` — full pull | 17 ms | 36 ms |
| `GET /me/sync?since=` — incremental | 17 ms | 31 ms |
| `GET /me/export` | 16 ms | 23 ms |

**These are loopback numbers and must not be read as hosted ones.** Express and
PostgreSQL were on the same machine; a deployment talking to Supabase across the
internet will add the sort of round trip the table above measures. Hosted
end-to-end latency has **not** been measured, because the API has never been
pointed at the hosted database (§25.16).

## 23.17 Measured in M9.3 — the redesign's cost

**No runtime dependency was added.** The redesign is CSS and component
structure; nothing was installed to achieve it.

| | Before | After |
|---|---|---|
| JS bundle | 693.3 kB (200.9 kB gzip) | **693.8 kB (201.1 kB gzip)** |
| CSS bundle | 55.9 kB (9.9 kB gzip) | **55.5 kB (9.9 kB gzip)** |

CSS got slightly smaller: the new primitives replaced more rules than they
added, because a section that draws nothing needs fewer declarations than a
card. The 0.5 kB of JS is the `layout.tsx` primitives.

### The number that actually improved

Page height, which is what a student pays for in scrolling:

| Page | Before | After | |
|---|---|---|---|
| Dashboard (390) | 2,819 px | 1,399 px | **−50%** |
| Dashboard (1280) | 2,053 px | 1,101 px | −46% |
| Attendance (1280) | 2,049 px | 1,353 px | −34% |
| Question papers (1280) | 7,436 px | 5,031 px | −32% |

The paper library's remaining height is 50 result rows, not decoration; the
figure is measured against the 2,008-row synthetic library from §23.14.

**The bundle budget is unchanged and was not renegotiated.**

## 23.18 Measured in M9.4 — what the visual identity cost

**No runtime dependency was added.** No CSS framework, no icon pack, no
animation library. The whole visual language is custom properties and CSS.

| | Before (M9.3) | After (M9.4) |
|---|---|---|
| JS | 693.76 kB (201.07 kB gzip) | **694.22 kB (201.25 kB gzip)** |
| CSS | 55.49 kB (9.88 kB gzip) | **60.40 kB (10.69 kB gzip)** |

CSS grew 4.9 kB (0.8 kB gzipped). Most of it is the second full theme block —
the light palette is written out twice, once under `prefers-color-scheme` and
once under `[data-theme]`, so a future toggle wins in both directions. That
duplication is deliberate and cheap.

The 0.46 kB of JS is the `current` prop on `Row`, the next-class lookup and the
mobile top-bar link.

### The effects, and why they are affordable

| Effect | Cost |
|---|---|
| Ambient radial | One fixed background-image on `<body>`. Painted once, does not repaint on scroll |
| `backdrop-filter` on two bars | Composited. Two elements, both small, both with a solid fallback under `@supports` and `prefers-reduced-transparency` |
| Glow | `box-shadow`. Two elements per screen at most |
| Bar fill transition | `inline-size` on a 6px bar — not a layout property on anything that matters |

**No animated gradient, no parallax, no scroll-driven effect, no blurred
background blob.** The only keyframe animation in the product remains the
skeleton pulse, and it is still suppressed under `prefers-reduced-motion`.

**The bundle budget is unchanged and was not renegotiated.**

## 23.19 Measured in M9.5

**No dependency added.** Still no CSS framework, no icon pack, no animation
library.

| | M9.4 | M9.5 |
|---|---|---|
| JS | 694.22 kB (201.25 kB gzip) | **695.33 kB (201.56 kB gzip)** |
| CSS | 60.40 kB (10.69 kB gzip) | **63.00 kB (11.07 kB gzip)** |

1.1 kB of JS is the two-tier navigation and `groupForPath`; 2.6 kB of CSS
(0.4 kB gzipped) is the new bar, the `Module` primitive and the dashboard's
two-column grid.

**Removing the sidebar did not cost a repaint anywhere.** The bars are
`position: sticky` with one `backdrop-filter` each, as before; the horizontal
scrolling in both tiers is native overflow with no scroll listener, no
IntersectionObserver and no JavaScript at all.

The dashboard rail is `position: sticky` rather than `fixed`, so it participates
in normal layout and needs no scroll handler either.

## 23.20 Measured in M9.5.1

| | M9.5 | M9.5.1 |
|---|---|---|
| JS | 695.33 kB (201.56 kB gzip) | **694.59 kB (201.43 kB gzip)** |
| CSS | 63.00 kB (11.07 kB gzip) | **62.53 kB (11.07 kB gzip)** |

**Both got smaller.** Deleting the `Section` primitive and merging `Module`
into `Panel` removed more code than the surfaces added, and giving `Panel` a
border is a handful of declarations against three primitives' worth of rules.

No dependency added. The `mask-image` on the two scrolling navigation rows is
composited and applies to at most two elements; it is dropped entirely above
1024px where the rows fit.

## 23.21 Measured in M9.5.2

| | M9.5.1 | M9.5.2 |
|---|---|---|
| JS | 695,190 B (201.14 kB gzip) | **695,098 B (201.13 kB gzip)** |
| CSS | 63,496 B (11.07 kB gzip) | **63,496 B (11.30 kB gzip)** |

Flat — and **one dependency lighter**. `lucide-react` is removed; 32 hand-drawn shapes
cost about what 22 tree-shaken Lucide icons did.

The 16 shapes that nothing rendered were pruned rather than kept for completeness:
measured at **1.77 kB (0.53 kB gzipped)**. A name registry cannot tree-shake, so an
unused shape is not free the way an unused library export is.

## 23.22 Measured in M10A

| | M9.5.2 | M10A |
|---|---|---|
| JS | 695,098 B (201.13 kB gzip) | **699,290 B (202.40 kB gzip)** |
| CSS | 63,496 B (11.07 kB gzip) | **65,150 B (11.54 kB gzip)** |

+4.2 kB JS (1.3 kB gzipped) for two analysis functions and a panel; +1.7 kB CSS
for the history rows. **No dependency added.**

### Cost of the analysis itself

Both functions are O(8) — they walk a fixed eight-element array of semesters
that the page had already built for other panels. `semesterHistory` does one
pass to find the comparable set and one to build the rows; `dataCompleteness`
does one pass. Both run inside `useMemo`, keyed on the same `views` the rest of
the page uses, so they recompute only when a result or a semester status
changes.

**Nothing was measured because nothing is measurable at this size.** Eight
iterations over an array in a `useMemo` does not register against a 200 kB
bundle parse, and instrumenting it would produce a number that says more about
the timer than the code. §44 says not to optimise prematurely; it also means not
to *measure* theatrically. If a future milestone computes across many students
or many terms, that is when a measurement becomes worth taking.

## 23.23 Measured in M10B

| | M10A | M10B |
|---|---|---|
| JS | 699,290 B (202.40 kB gzip) | **704,000 B (203.58 kB gzip)** |
| CSS | 65,150 B (11.54 kB gzip) | **66,880 B (11.77 kB gzip)** |

+4.7 kB JS for the search hook and results component, +1.7 kB CSS. **No
dependency added.**

### Search cost

The corpus measurement compared **1,770 pairs** — all 60 usable questions
against each other — in well under a second on a laptop, inside a script that
also normalised every record. At this size the interesting number is not latency
but the fact that a full pairwise comparison is affordable at all.

`searchQuestions` is one ILIKE query with a bounded limit and a count over the
same predicate. **No index was added and none is proposed**: 126 rows do not
need one, and adding an index sized for a corpus that does not exist is the
premature optimisation §44 and §50 both prohibit.

**No Redis, no vector store, no search engine, no queue** (§27, §32). The
existing PostgreSQL is the whole infrastructure.

## 23.24 Measured in M10B.1 — the real populated search path

Against the verification database (47 searchable questions), five requests each,
via `curl` from the same machine:

| Query | Mean |
|---|---|
| `search=explain&limit=30` | 252 ms |
| `search=anodizing` | 220 ms |
| no filter, `limit=30` | 226 ms |
| `search=e&limit=100` | 225 ms |

**The interesting result is that these are all the same.** A one-row match, a
twenty-row match and an unfiltered hundred-row page cost the same, because the
cost is process start, TCP connect and TLS-free HTTP round trip — not the query.
At 126 rows the database work is not measurable through this path.

**No index was added and none is proposed.** Adding one sized for a corpus that
does not exist is the premature optimisation §44 and §50 both prohibit; the
figure to watch is the one that appears when the library grows, not this one.

Bundle unchanged from M10B apart from the module label: JS 704.03 kB
(203.59 kB gzip), CSS 66.88 kB (11.77 kB gzip).

## 23.25 Measured in M10B.2

The search query now scans a `UNION ALL` of two tables instead of one, and the
searchable set grew from 47 rows to 188.

### Inside PostgreSQL — where the answer is unambiguous

`EXPLAIN (ANALYZE)` on the post-fix query, three runs:

| | |
|---|---|
| Execution time | **0.68, 0.70, 1.20 ms** |
| Planning time | 13.8, 15.2, 37.1 ms |

**The database is not the cost.** Four times the rows and an extra join cost
about a millisecond of execution; planning dominates, and planning is a fixed
overhead of a query this shape rather than of its size.

### Over HTTP — noisy, and honestly so

| | |
|---|---|
| `search=explain&limit=30` | 252 ms |
| `search=anodizing`, five runs | 243 ms … 824 ms |
| `/api/v1/schemes` (control, no question search) | 218–243 ms, stable |

~220 ms is the floor for any endpoint here — it is `curl` process start and the
round trip, not the server. The spikes to 800 ms appeared on question search and
not on the control, and **I did not isolate their cause.** Given the query
itself executes in a millisecond, the cause is above the database: Node,
serialisation, connection handling or machine noise. Naming one without evidence
would be a guess.

**No index added, and none is warranted:** an index cannot improve a 0.7 ms
execution.

Bundle: JS 704.05 kB (203.60 kB gzip), CSS unchanged at 66.88 kB.

## 23.x What recognition costs, and where it was measured (M10A.6B)

### The bundle

> **Superseded 2026-12-24.** The reader described here was Tesseract. It has been
> replaced: [`architecture/DOCUMENT_PROCESSING_ENGINE_DECISION.md`](../architecture/DOCUMENT_PROCESSING_ENGINE_DECISION.md).

| | Before | After | Delta |
|---|---|---|---|
| Main chunk | 807,892 B (235,682 gzip) | 815,476 B (238,468 gzip) | **+7,584 B (+2,786 gzip)** |
| Lazy OCR chunk | — | 15,872 B (6,811 gzip) | fetched on first picture import |

The engine itself is not in either: the worker (111kB), one core variant
(~3.9MB) and the language model (2.95MB) — **≈6.65MB** — are fetched from our
own origin on the first picture import and then browser-cached. A student who
only ever imports text PDFs downloads none of it.

Three core variants sit in `public/ocr/` (14.08MB on disk) because `getCore`
chooses by SIMD support at runtime. A browser fetches exactly one; in Chromium
it was `tesseract-core-relaxedsimd-lstm.wasm.js`.

### The measurement, and its limits

On a desktop machine over localhost, a 1000×700 card went from chosen file to
reviewable rows in **~1.3s including the first fetch of the engine**. That
number is close to useless as a phone estimate and is recorded only as a floor.

**No real phone was measured.** The honest statement is what the design assumes
rather than what was observed:

- **Memory** is the constraint that kills a tab, not time. One worker serves a
  whole batch, scanned pages are rendered one at a time and their canvases
  released immediately, and images are downscaled to a 2000px longest edge —
  a 12MP photo is ~4000px wide, which costs several times as much to recognise
  and finds no more text, because Tesseract wants roughly 30px of glyph height
  and a card reaches that long before 4000px.
- **Refusals are cheap and come first.** Under 600px on the longest edge, and
  over four pages for a scan, are rejected before the engine is started.
- **Sequential beats parallel** on a phone: two pages competing for the same
  cores finish later than the same two in order, and a second worker doubles
  the resident engine.

### What is still unknown

How long a 12MP photo takes on a mid-range Android phone, and how often such a
device runs out of memory during the wasm instantiation. Both need a real
device; neither is guessed at here.
