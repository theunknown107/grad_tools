# 25 — Deployment and Environments

**Status:** Phase 1 draft — design only, **no deployment configuration is created in Phase 1**
**Consistent with:** `06` (React SPA + Express API + Postgres, long-running container) and `07` (modular monolith).

---

## 25.1 Environments

| Environment | Purpose | Data | Who |
|---|---|---|---|
| **local** | Development | Seeded demo data | Developer |
| **experimental** | Stage 1 public experiment | Seeded + user-entered; **all demo data clearly labelled** | Lead + a few students |
| **staging** | Pre-release verification | Anonymised or synthetic | Lead |
| **alpha** | Stage 3 release | **Real student data. No demo data ever.** | Cohort + college demo |
| production | Future | — | Not yet defined |

**Hard rule:** the alpha environment contains **no demo or sample data**. The `DEMO` markers exist so demo data is unmistakable (`09` §9.11). **A startup check that refuses to boot alpha when a record carries a demo marker is planned, not implemented** (app-env audit, 2026-11-27): nothing scans for demo records at boot, so never run `db/seed-demo.ts` against an alpha database. A screenshot of fake results circulating out of context is the fastest way to lose institutional credibility (`15` §7).

## 25.2 Topology

> **Hosting decided on 2026-12-25: Vercel, Supabase and Clerk.** See the
> [target architecture](../architecture/TARGET_ARCHITECTURE.md). The topology and host
> comparison in §25.2 to §25.3 are the 2026-08 planning record and are no longer the plan.

```
┌──────────────────────┐
│ Static host + CDN    │   apps/web build output
│ (Netlify / Vercel /  │   immutable, content-hashed assets
│  Cloudflare Pages)   │
└──────────┬───────────┘
           │ HTTPS
           ▼
┌──────────────────────┐
│ API container        │   apps/api — Express + scheduler + workers
│ (Railway / Fly /     │   1 instance, 512 MB → 1 GB
│  Render)             │   includes pdftotext + tesseract binaries
└─────┬──────────┬─────┘
      ▼          ▼
┌──────────┐  ┌──────────────┐
│ Managed  │  │ Object store │
│ Postgres │  │ (R2 / B2)    │
│ + PITR   │  │              │
└──────────┘  └──────────────┘
```

**Provider selection is not final** (`32/OQ-020`). The requirements each must meet:

| Component | Non-negotiable requirements |
|---|---|
| Static host | CDN, custom domain, TLS, immutable asset caching, deploy previews |
| API host | **Long-running process** (not serverless — see `06` §6.2), custom Docker image (for `pdftotext`/`tesseract`), ≥ 512 MB, secret store, zero-downtime deploy |
| Postgres | Managed backups, PITR, connection pooling, and **no aggressive idle-suspend** — the cron scheduler means the API is never truly idle, and an autosuspending database would produce cold-start failures on scheduled jobs |
| Object store | S3-compatible, lifecycle rules, **a separate serving origin** for untrusted documents (`13` §T-03) |

The Postgres idle-suspend and object-store origin requirements are the two most likely to eliminate an otherwise attractive free tier, and both are listed in `06` §6.8 as validation tasks before implementation.

## 25.2.1 Hosting evaluation and recommendation (`OQ-020`)

Evaluated against the actual architectural requirement, not against price alone: a persistent process, PostgreSQL, in-process background jobs and cron, PDF/OCR workloads, future workers, scheduled ingestion, possible local model inference, backups, observability, cost at experimental scale, and a straightforward Alpha upgrade path.

**The disqualifying requirement is the scheduler.** GradTools runs `node-cron` inside the API process. Any host that suspends an idle container — and any database that auto-suspends on idle — breaks scheduled ingestion in a way that is intermittent and hard to diagnose. This eliminates several otherwise attractive free tiers, including free plans that spin down after a period of inactivity.

*Pricing below is indicative, gathered 2026-08 from secondary comparison sources and **NOT VERIFIED** against provider pricing pages. Confirm before committing.*

| | **Option A — Railway** | **Option B — Render** | **Option C — Fly.io** |
|---|---|---|---|
| Model | Per-second metered on a small plan fee | Fixed instance tiers, workspace fee for teams | Pure pay-as-you-go per second |
| Entry cost | ~$5/mo Hobby (credits included) | ~$7/mo Starter (always-on); free tier **spins down** | ~$2–5/mo for a small always-on VM |
| Free tier | None | Yes, but **disqualified** — idle spin-down breaks cron | None for new accounts |
| Persistent process | Yes | Yes (paid tiers) | Yes |
| Docker image | Yes | Yes | Yes |
| Managed Postgres | One-click, included in usage; **single node, no PITR** | Separate paid add-on with backups | Available, more manual setup |
| Ops burden (solo operator) | **Lowest** | Low | **Highest** — most configuration |
| Best at | Fastest path from zero to running | Predictable bills, complete PaaS | Cheapest steady-state, global regions |

### Recommendation

**Experimental (Stage 1): Railway Hobby**, API container plus its managed Postgres.

Reasoning: the experimental website's binding constraint is *operator time*, not money. The difference between the options is a few dollars a month; the difference in setup and debugging time is hours. Railway gives a persistent container, a Docker build, a Postgres instance and a secret store with the least configuration, which is the correct optimisation while the goal is validating a product rather than running infrastructure.

**Alpha (Stage 3): re-evaluate, expecting to move Postgres to a provider with PITR.** Railway's bundled Postgres being single-node without point-in-time recovery is acceptable for an experiment whose data is also local-first, and **not** acceptable for Alpha, which holds real student records (`24` §8 requires PITR plus a rehearsed restore). The likely Alpha shape is the API on Railway or Render, with Postgres on a managed provider offering PITR.

### Why deferring the Alpha decision is safe

The migration cost is deliberately low, and that is an architectural property rather than an assumption:

- The API is a **Docker image** — portable across all three options unchanged.
- The database is reached by a **standard `DATABASE_URL`** — no provider-specific client, no proprietary extension (`pgvector` is deferred, `09` §9.2).
- Object storage is **S3-compatible** and already independent of the API host.
- The frontend is **static files on a CDN**, independent of all of it.
- Configuration is **environment variables validated at boot** (§25.4), so moving hosts is a matter of re-entering values.

Nothing in the stack binds to a vendor API. Choosing a host now is therefore a reversible decision, which is exactly why it should not consume more deliberation than it already has.

**Not doing:** deploying anything. This is a recommendation for M3, pending approval.

## 25.3 Containerisation

The API ships as a Docker image because it needs system binaries that no buildpack provides.

```dockerfile
# Multi-stage: build with full toolchain, run with minimal surface
# Runtime stage requirements:
#   - node:22-slim base
#   - poppler-utils      (pdftotext)   REQUIRED
#   - tesseract-ocr      (OCR)         OPTIONAL — feature degrades if absent
#   - non-root user
#   - HEALTHCHECK hitting /health
#   - only production dependencies
```

Image size target < 400 MB. The ONNX embedding model (~90 MB) is baked into the image rather than downloaded at boot, so a cold start does not depend on network access to a model host.

## 25.4 Configuration

All configuration via environment variables, **validated by a Zod schema at boot**. The process refuses to start on a missing or malformed variable rather than failing later at first use.

| Variable | Purpose | Secret |
|---|---|---|
| `NODE_ENV`, `APP_ENV` | Runtime and environment identity | No |
| `PORT` | Listen port | No |
| `DATABASE_URL` | Postgres connection | **Yes** |
| `WEB_ORIGIN` | CORS allowlist | No |
| `SESSION_COOKIE_DOMAIN` | Cookie scope | No |
| `EMAIL_API_KEY`, `EMAIL_FROM` | Magic-link delivery | **Yes** / No |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push | Partly |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | Object storage | **Yes** |
| `DOCUMENT_SERVE_ORIGIN` | Separate origin for untrusted files | No |
| `ADMIN_EMAILS` | Operator allowlist | No |
| `SENTRY_DSN` | Error reporting | Partly |
| `LLM_ENABLED`, `LLM_API_KEY` | Optional explanations — **default off** | **Yes** |
| `INGESTION_ENABLED` | Master switch for all source polling — **default off** | No |

Client-side variables are prefixed `VITE_` and contain **no secrets**; a build-time check fails if any non-prefixed variable is referenced in client code, and a second check scans the built bundle for known secret patterns.

**`INGESTION_ENABLED` defaults to off in every environment.** Combined with the per-source `enabled` flag and the robots constraint (`09` §9.7), three independent things must be true before any external request is made. This is deliberate belt-and-braces on the highest-consequence external behaviour.

### 25.4.1 HOST, OPERATOR_TOKEN and the deployed-environment guard

| Variable | Default | Meaning |
|---|---|---|
| `HOST` | `127.0.0.1` | The interface the API binds to. The Dockerfile sets `0.0.0.0` |
| `OPERATOR_TOKEN` | unset | **SECRET.** Bearer credential for announcement entry and publication. Unset: those routes are not mounted (404). Minimum 32 characters, generated |
| `DOCUMENT_STORAGE_ROOT` | `./.local-storage` | Object-store root. Must be outside the repository and outside any served directory |

The bind address **used to be** the security control (`ALLOW_PUBLIC_BIND`,
§13.4a): unauthenticated operator writes were kept off the network by binding
loopback. It no longer is. No route is unauthenticated — operator writes need
`OPERATOR_TOKEN`, `/api/v1/me` needs a Supabase session, the rest are public
reads — so binding publicly is safe, and `ALLOW_PUBLIC_BIND` no longer exists.
**CORS is still not a control**: it is a browser policy that `curl` ignores.

`assertSafeExposure()` runs before the server listens. In `APP_ENV=staging` or
`alpha` it **refuses to start** unless `WEB_ORIGIN` is set explicitly and every
origin in it is `https://` — the `http://localhost:5173` default would silently
refuse the real web app. The Android app's origin, `https://localhost`,
qualifies. Staging and Android setup: `docs/specs/48_STAGING_AND_ANDROID.md`.

The same guard refuses `DOCUMENT_AI_REQUIRE_ZDR=false`, and, when Clerk is the
authority, an empty `CLERK_AUTHORIZED_PARTIES` or any non-`https://` party.

**`APP_ENV` is read in exactly two places:** this guard (`staging`, `alpha`) and
the startup log line. It switches nothing else — no data, jobs, logging level,
flags or authentication path. Accepted values are `local`, `test`,
`experimental`, `staging`, `alpha`; anything else (including `production`, which
is "future, not defined" above) fails at load. **A production build
(`NODE_ENV=production`, set by the Dockerfile) must run as `APP_ENV=alpha` or
`staging`**, or the API refuses to start: an unset value (`local`) or `local` /
`experimental` copied from an example file can no longer skip the guard. This
applies to every `loadConfig()` entry point (the server, `db/migrate.ts`,
`db/seed.ts`), so a migration run in a production environment needs `APP_ENV`
too. To run the image locally, set `NODE_ENV=development`.

**`alpha` is the public release** and must use a Clerk **production** instance:
the guard refuses `sk_test_`/`pk_test_` keys in `alpha` (staging may use them).

Residual: a deployment that uses neither the Dockerfile's `NODE_ENV=production`
nor `APP_ENV=staging|alpha` still runs unguarded; the deploy checklist
(`docs/specs/49`) is what covers it.

### 25.4.2 The OCR worker process (M5A.3)

A second process, from the same image and the same configuration:

```
pnpm --filter @gradtools/api start    # the API
pnpm --filter @gradtools/api worker   # the OCR worker
```

The worker binds nothing and serves nothing, so `HOST` does not apply to it —
but it reads the same configuration and fails identically on a misconfiguration,
which is why `assertSafeExposure` runs there too.

| Variable | Purpose |
|---|---|
| `TESSERACT_BIN` | Path to `tesseract`, when not on `PATH` |
| `PDFTOPPM_BIN` | Path to `pdftoppm`, when not on `PATH` |
| `TESSDATA_PREFIX` | Directory holding `eng.traineddata` and `kan.traineddata` |
| `DOCUMENT_STORAGE_ROOT` | Shared with the API — both processes need the same object store |

**The worker must reach the same object store as the API.** With the local
filesystem driver that means the same path; production storage is `OQ-027` and
undecided.

Scale by running more worker processes. They coordinate through PostgreSQL, so
there is no leader, no broker and nothing to configure between them.

## 25.5 Secrets

- Stored only in the host platform's secret manager. Never in the repository, never in the image, never in logs, never in the client bundle.
- `.env` is gitignored; `.env.example` is committed with keys and no values.
- Secret scanning runs pre-commit and in CI.
- **Rotation:** documented procedure per secret. Note that no secret currently protects stored personal data — removing DOB (`DEC-008`) eliminated the only application-managed encryption key and its rotation migration. Rotating any secret listed above is a config change plus a redeploy, with no data re-encryption step.
- Compromise response: rotate, redeploy, revoke all sessions, audit access.

## 25.6 Database migrations

```
Deploy sequence:
  1  Build and push the image
  2  Run migrations as a SEPARATE step, under the DDL-privileged role
  3  Only on success, roll out the new application version
  4  Health check
  5  Smoke tests
  6  Watch the error rate for 15 minutes
```

- **Forward-only.** No down-migrations in production (`09` §10).
- **Expand/contract** for every breaking change, so the previous application version remains compatible with the new schema. This is what makes code rollback safe — and without it, rollback becomes impossible precisely when it is most needed.
- Index creation uses `CONCURRENTLY`.
- Any migration touching a large table documents its locking behaviour before merge.

### 25.6.1 As built in M5a

The runner exists (`services/api/src/db/migrate.ts`) and implements the parts of
the sequence that apply without a deployment target: it is forward-only, applies
each file inside a transaction, records applied files in `schema_migrations`, and
is a separate step from starting the application.

**Nothing has been deployed.** Steps 1, 3–6 of the sequence above are `NOT RUN`;
there is no image, no environment and no pipeline yet. The runner is exercised
locally and by the integration suite from a clean database.

`CONCURRENTLY` is not used in `0001` because it creates the initial schema, where
every table is empty and no lock is contended. It becomes mandatory from the
first migration that touches a populated table.

## 25.7 Deployment pipeline

```
main branch push
  ├─ CI (lint, typecheck, tests, build, E2E, a11y, security)  ~12 min
  ├─ Build web → deploy to static host
  ├─ Build API image → push to registry
  ├─ Run migrations
  ├─ Deploy API (rolling, zero-downtime)
  ├─ Health + readiness checks
  ├─ Smoke tests against the deployed environment
  └─ Tag the release; record commit SHA, time and migrations applied
```

Pull requests get a preview deployment of the web app pointed at staging. Alpha deploys are **manually triggered** from a green `main`, not automatic — an automatic push to an environment holding real student data is an unnecessary risk for a project that ships weekly, not hourly.

## 25.8 Rollback

| Failure | Action |
|---|---|
| Bad application version | Redeploy the previous image — seconds |
| Bad migration | **Fix forward.** Expand/contract means the previous code still works against the new schema, so code rollback alone usually resolves it |
| Bad data (a wrong rule set) | Deactivate the rule-set version; the previous version reactivates; stored records are unaffected because they reference their own version |
| Catastrophic | Restore from backup (RPO 24 h; local-first data on devices unaffected) |

**Rollback criteria** (`30`): error rate > 5%, any wrong academic value confirmed, sign-in broken, or data loss. Any of these triggers rollback without deliberation.

## 25.9 Domain and TLS

- Web: `gradtools.<domain>` · API: `api.gradtools.<domain>` · Documents: a **distinct** origin
- TLS via the platform's automated certificates; HSTS with preload
- The document origin is separate specifically so untrusted PDFs cannot script the application origin (`13` §T-03) — it is a security boundary, not a tidiness preference

## 25.10 Environment differences

| Setting | local | experimental | staging | alpha |
|---|---|---|---|---|
| Demo data | Yes | Yes, labelled | Synthetic | **Never** |
| `INGESTION_ENABLED` | false | false | true (staging sources) | true, per-source |
| Accounts | Optional | **Disabled** (no server-side student data in Stage 1) | Enabled | Enabled |
| Notifications | Disabled | Disabled | Enabled | Enabled |
| `LLM_ENABLED` | false | false | false | **false** |
| Error reporting | Console | Sentry | Sentry | Sentry |
| Log level | debug | info | info | info |
| Rate limits | Relaxed | Normal | Normal | Normal |
| Robots policy | — | `noindex` | `noindex` | Indexable |

The experimental environment has **accounts disabled entirely**, which is what makes Stage 1's promise honest: during the experiment, GradTools holds no student data on any server (`02` §2.4).

## 25.11 Pre-launch checklist (Alpha)

| Item | Gate |
|---|---|
| All CI checks green | Required |
| Migrations tested on a production-shaped copy | Required |
| Backup taken immediately before deploy | Required |
| **Restore rehearsal completed** | Required |
| Secrets set and validated in the target environment | Required |
| Security headers verified against the live deployment | Required |
| Rate limits verified live | Required |
| Health and readiness responding | Required |
| Alerts firing to a channel that is actually monitored | Required |
| Status page live | Required |
| Demo data absent — verified by the startup check | Required |
| Robots/terms review recorded for every enabled source | Required |
| Rollback rehearsed | Required |
| Release notes and known limitations published | Required |

## 25.12 Open items

| ID | Question | Needed by |
|---|---|---|
| `OQ-020` | Final provider selection for API host, database and object storage, validated against §25.2's requirements | Milestone 3 |
| `OQ-021` | Domain name and registrar | Before the experimental launch |
| `OQ-013` | Where the DOB encryption key lives and how it rotates | Before any DOB is stored |
| `OQ-014` | Whether the chosen object store supports a separate serving origin with attachment disposition | Before uploads open |

---

### 25.6.2 Migrations are now concurrency-safe (M5)

The runner takes a PostgreSQL advisory lock before applying anything. Without
it, two instances starting together both read `schema_migrations`, both see a
pending migration, and the second fails on a duplicate type — which is precisely
what step 2 of the deploy sequence does under a rolling deploy. The lock blocks
rather than failing, so the second caller waits and finds nothing to apply.

### 25.6.3 Document storage (M5)

Documents are stored through an `ObjectStore` interface with a local-filesystem
driver. **No cloud provider is chosen** (M5 §7): S3, R2 or Blob storage is one
more implementation, not a change to any caller.

Three properties make the local driver safe to run outside a container:

1. Keys derive from the content hash, so nothing attacker-controlled reaches a
   path — traversal is designed out rather than filtered.
2. The root is configured **outside the repository and outside any served
   directory**. The web server never maps a URL onto it.
3. Every resolved path is re-checked to be inside the root, which property 1
   should make unreachable — asserted anyway, because "should be unreachable" is
   how traversal bugs get written.

## 25.9 M6 changed nothing about deployment

No new environment variable, service, migration or build step. The student
academic core is local-first and ships inside the existing web bundle.

The September 2026 pilot is a **roadmap date, not configuration** (M6 §3).
Nothing in the build, the environment or the business logic knows about it, and
nothing may be made to: a semester's status is set by the student, never derived
from the calendar.

## 25.13 M7 deployment notes

One migration, no new service, no new infrastructure.

| Change | Effect |
|---|---|
| `0009_announcements.sql` | One table, two enums, five indexes. Forward-only, additive; nothing existing is altered |
| `seed-demo.ts` | **A separate command**, never part of `seed.ts` and never run automatically |

### Demo data is opt-in, by command

```
pnpm --filter @gradtools/api seed:demo
```

Kept out of the ordinary seed on purpose: synthetic notices labelled DEMO DATA
are useful in development and a liability anywhere a real student might read
them. Nothing runs it implicitly, so no environment gets demo content by
default.

### Environment variables

**None were added.** In particular there is no flag that enables a VTU
announcement source — the gate is terms status in the database, not
configuration, so it cannot be opened by editing an environment (§14.15).

### The operator boundary

`POST /announcements/entry` and `/publish` require `OPERATOR_TOKEN` and do not
exist without it (§25.4.1). *Originally loopback-only; superseded by the token
in the deployment-readiness change.*

## 25.14 M8 deployment notes

One migration, no new service, no new infrastructure, **no new environment
variable**.

| Change | Effect |
|---|---|
| `0010_question_paper_library.sql` | One enum, seven columns, two indexes on `documents`. Forward-only and additive; every existing row becomes `document_kind = 'unknown'` and is therefore invisible to the library until classified |
| `seed:demo-papers` | A separate command, never part of `seed.ts`, never run automatically |

### The file route needs object storage to be reachable

This is the first deployment in which the API reads bytes back out of the
object store to serve them. `DOCUMENT_STORAGE_ROOT` must therefore be readable
by the API process, and must remain **outside any directory the web server maps
to a URL** — files are streamed by the application, never served by path
(§13.16, T-42). The storage provider itself is still undecided (`OQ-027`); the
`ObjectStore` interface means that choice is one implementation, not a rewrite.

### Framing

The API's default `frame-ancestors 'none'` is unchanged. The file route sets its
own, from the same `WEB_ORIGIN` list CORS uses — so **a deployment whose web
origin is not in that list will show an empty paper viewer** while everything
else works. That is the first thing to check if a hosted paper looks blank.

### The loopback boundary

*Historical.* The document routes — import, process, extract, review — were
reachable only from the machine running the API. They are no longer mounted by
the API at all (§13.4a); the library reads are the public surface.

## 25.15 M9 deployment — the student cloud

### New configuration

| Variable | Secret? | Effect |
|---|---|---|
| `VITE_ACCOUNTS` | Public | `on` gives the build accounts. Anything else is the account-free V1, which ignores the sign-in keys (docs/specs/32) |
| `VITE_SUPABASE_URL` | Public | Browser: which project to authenticate against |
| `VITE_SUPABASE_ANON_KEY` | Public | Browser: the publishable key. Reaches only RLS-protected tables, only as whoever is signed in |
| `SUPABASE_URL` | Public | API: the issuer a token must carry, and where the JWKS lives |
| `SUPABASE_DB_URL` | **SECRET** | API: the student cloud. **Must name `authenticator`** |
| `SUPABASE_ADMIN_DB_URL` | **SECRET**, optional | Account deletion only |

**Absent `SUPABASE_URL` or `SUPABASE_DB_URL`, the student routes are not
mounted at all.** There is no half-configured state where `/api/v1/me` exists
but cannot authorize anybody, and the web app reports that accounts are
unavailable rather than showing a form that cannot work.

### The connection string is the trust boundary

`postgres` and `service_role` both carry `bypassrls`. Pointing `SUPABASE_DB_URL`
at either would disable every RLS policy in the schema while leaving all the
tests passing. **The API asserts the role at startup and refuses to serve
student data otherwise.**

### Never in a committed file, and never in a `VITE_` variable

Everything prefixed `VITE_` is compiled into the browser bundle. The
service-role key, the database password, OAuth client secrets, the Apple
Sign-In private key and any JWT signing secret must reach the API through the
platform's secret store and nothing else. Browser QA checks the built bundle for
each of them (docs/specs/22 §22.17).

### Applying the schema

`services/api/src/db/supabase/0001_student_cloud.sql`, a separate lineage from
the reference migrations. `0000_local_substrate.sql` is **for tests only** and
must never be applied to Supabase — it would attempt to redefine the platform's
own auth schema.

### Outstanding provider configuration

Not code, and not done:

| Item | Status |
|---|---|
| Google OAuth client + redirect URLs in the Supabase dashboard | **Outstanding** |
| Apple Sign-In: Apple Developer account, Services ID, signing key | **Outstanding** |
| Site URL and redirect allowlist for the deployed origin | **Outstanding** |
| **Leaked-password protection** (HaveIBeenPwned check) | **Outstanding** — Supabase's advisor flags it, and email/password is now a supported method |
| Email confirmation policy | Outstanding — the app handles both, and says "check your email" when confirmation is required |

Until the first three are done, the Google and Apple buttons reach a provider
that is not configured. That is a dashboard task, not a code one, and no claim
that those methods work may be made before it is finished (docs/specs/22 §22.17).

## 25.16 What is configured, and what is not (M9.2)

### Read from the live project

| Setting | Value |
|---|---|
| Email provider | **enabled** |
| Google provider | **not configured** |
| Apple provider | **not configured** |
| Signup | open |
| Email confirmation | required (`mailer_autoconfirm: false`) |
| Leaked-password protection | **DISABLED** — Supabase's own advisor flags it |

**Leaked-password protection is off and matters now**, because email/password is
a live sign-in method. It is a dashboard toggle, not code, and it is recorded as
outstanding rather than quietly ignored (`32/OQ-036`).

### Still outstanding, and all external

| Item | Needs |
|---|---|
| Google | An OAuth client in Google Cloud Console, plus redirect URLs in Supabase |
| Apple | A paid Apple Developer account, a Services ID and a signing key |
| Redirect allowlist for a deployed origin | A deployed origin, which does not exist yet |
| Leaked-password protection | One dashboard toggle |

### `SUPABASE_ADMIN_DB_URL` now has a consumer

It was defined in M9 and **read by nothing**, so account deletion reported itself
unavailable on every possible deployment. It is now wired through
`createAccountDeleter`, and deletion was exercised for real (docs/specs/22 §22.19).

Where it is absent the route still reports itself unavailable — that behaviour
was correct and is unchanged; what was wrong is that no deployment could ever
have configured it.

### What has never been run against the hosted database

The API has only ever talked to a **local** PostgreSQL carrying the same schema
and the same policies. `SUPABASE_DB_URL` pointing at Supabase has not been
exercised, so hosted end-to-end latency and connection behaviour are unmeasured
(§23.16). The hosted database was verified separately, at the SQL level.

### CI

`.github/workflows/verify.yml` runs install, format, lint, typecheck, test and
build against a real PostgreSQL service, plus a guard that fails if a credential
pattern or an `.env` file is ever committed.

**It contains no `secrets.` expression at all.** Real-provider tests need
credentials, and putting them in CI would make every workflow run a path to
production identity — so those stay a separate, controlled, human process.
