# Current architecture

Verified on 2026-12-24 against `3c6b0d9` (the head of PR #17) and the live
Render, Supabase and Vercel accounts. Older design documents (`docs/07`,
`docs/45`, `docs/48`) explain the reasons; this page records what exists.

| Part              | What it is                                                                                                              | Where it runs                        |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Web app           | React 19 + Vite 7 single-page app, 51 MB build (24 MB source maps)                                                      | Vercel                               |
| Android app       | The same build inside Capacitor                                                                                         | Device                               |
| Device storage    | IndexedDB. The app works fully without an account                                                                       | Device                               |
| Document reading  | PDF text layer, OCR and Office parsing on the device                                                                    | Device                               |
| AI reader         | Optional, signed in only: free OpenRouter models, zero data retention required                                          | API                                  |
| API               | Express 5 in Docker                                                                                                     | Render, two free staging services    |
| Reference data    | PostgreSQL, 20 migrations (`services/api/src/db/migrations`)                                                            | Was Render Postgres; deleted         |
| Student cloud     | PostgreSQL with row-level security, 13 migrations (`services/api/src/db/supabase`)                                      | Supabase                             |
| Sign-in           | Clerk; an older Supabase adapter remains in the web app                                                                 | Clerk                                |
| Live notification | Server-sent events, woken by PostgreSQL `LISTEN`/`NOTIFY`. The inbox itself is stored, so this is only the doorbell     | API                                  |
| VTU monitor       | A one-shot worker command. No schedule is configured in the repository                                                  | Not running                          |
| CI                | verify, CodeQL, dependency review, Docker                                                                               | GitHub Actions                       |

Cloudflare is not used. The only references are Clerk's Turnstile check and
comments. There is no server-side file storage: uploaded documents are never kept.

## How student data is isolated

The API verifies the session, then for each request opens a transaction, runs
`SET ROLE authenticated` and sets the verified identity as a claim. PostgreSQL
policies compare every row's owner with that claim. Startup refuses a database
login that could bypass those policies (`db/cloud.ts`).

## State of the environments

| Environment                      | State on 2026-12-24                                                                         |
| -------------------------------- | ------------------------------------------------------------------------------------------- |
| Production web                   | Live at `1e0ff20`. Its Supabase project (`grad_tools`) was resumed on 2026-12-24             |
| Vercel Preview                   | Web on staging Supabase and the isolated staging API since 2026-12-24                       |
| `gradtools-api-staging`          | Suspended 2026-12-24 (its database is the production project). Not deleted                  |
| `gradtools-api-isolated-staging` | `DATABASE_URL` still names a deleted database; its replacement schema exists but is empty    |

Baseline at `3c6b0d9`: format, lint, typecheck and build pass; 208 test files,
3534 tests, 0 skipped; `pnpm audit --prod` reported one high advisory
(`es-toolkit`), fixed on this branch.
