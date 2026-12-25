# Target architecture

Decided by the owner on 2026-12-25 and final: **Vercel** for the website and the API,
**Supabase PostgreSQL** for staging and production, **Clerk** for sign-in, and document reading in
TypeScript on the student's device. There is no other host and no other database. Budget: ₹0.

```mermaid
flowchart LR
  subgraph device["Student's device"]
    web["Website or Android app<br/><code>apps/web</code>"]
    reader["Document reader<br/>PDF text, PP-OCR, Office files<br/><code>lib/ocr.ts</code>"]
    idb[("IndexedDB<br/>records")]
  end
  subgraph vercel["Vercel, Mumbai (bom1)"]
    static["Static files"]
    fn["One function: the Express API<br/><code>api/index.mjs</code> → <code>services/api/src/vercel.ts</code>"]
  end
  subgraph supabase["Supabase project, Mumbai"]
    ref[("<code>gradtools_reference</code> schema<br/>schemes, subjects, notices")]
    student[("<code>public</code> schema<br/>student rows, row-level security")]
  end
  clerk["Clerk"]
  router["OpenRouter<br/>free, zero-retention models"]

  web --- reader
  web --- idb
  static --> web
  web -- "/api/*" --> fn
  web --> clerk
  fn -- "check session" --> clerk
  fn -- "port 6543" --> ref
  fn -- "port 6543" --> student
  fn -. "only if the student chooses AI reading" .-> router
```

## Environments

| | Preview (staging) | Production |
| --- | --- | --- |
| Vercel scope | Preview | Production |
| Branch | any except the production branch | `feat/figma-frontend` |
| Supabase project | `grad-tools-staging` (`rfemmvantfiumeexzags`) | `grad_tools` (`pvlplnasgufkedpozfhp`) |
| Clerk | development instance | production instance |
| `APP_ENV`, set by the code | `staging` | `alpha` |
| Data | synthetic only | real students |

The API enforces this table. `vercelEnvironment` in `services/api/src/vercel.ts` stops the API with
a 503 if a database address belongs to the other project, does not use port 6543, or if Preview is
given a live Clerk key. It never reads `DATABASE_URL`: an unused Neon integration sets that name in
every Vercel environment.

## How a student's rows stay private

1. The API verifies the Clerk session. No route accepts a user id from the client.
2. Each request opens a transaction, runs `SET LOCAL ROLE authenticated` and sets the verified id as
   a claim, so it is safe on a shared pooler connection.
3. PostgreSQL policies compare every row's owner with that claim.
4. The API refuses to start with a login that can bypass those policies (`db/cloud.ts`).

## What changes when the API is a function

| Before (container) | Now | Effect on students |
| --- | --- | --- |
| Live notification stream | `/api/v1/me/notifications/stream` answers 204 | The inbox refreshes when the app opens or comes back to the front, not while it sits open. Nothing is lost: the inbox is stored |
| 8 MB limit for AI reading | 4 MB, because Vercel stops a request at 4.5 MB | Larger photos are shrunk on the device first. A larger PDF must be read on the device |
| One process counts requests for rate limits | Each instance counts its own | Limits are looser under load. The per-person limits still apply inside an instance |
| Daily clean-up of old support reports | Runs when an instance starts | None |

All other routes, bodies, status codes and error shapes are the same Express app. It is still a
normal server for local work: `pnpm --filter @gradtools/api start`.

**Not running anywhere:** the VTU monitor worker. It has no schedule, and live fetching from VTU is
refused by design. If it is ever scheduled, use GitHub Actions or Vercel's scheduler, both free.

## Document reading

The PP-OCR reader runs in the browser and, from the same build, in the Android app. The models ship
with the site and inside the APK, so photos are not uploaded. How it was chosen:
[DOCUMENT_PROCESSING_ENGINE_DECISION.md](DOCUMENT_PROCESSING_ENGINE_DECISION.md).

See also the [cutover runbook](MIGRATION_RUNBOOK.md),
[limits and recovery](../operations/COST_AND_DEPLOYMENT.md) and
[security](../security/SECURITY_AND_PRIVACY.md).
