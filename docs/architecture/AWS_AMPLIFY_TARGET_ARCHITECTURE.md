# AWS Amplify target architecture

Status: **proposed, not deployed.** No AWS account, CLI or credentials were
available when this was written. Facts about Amplify come from its user guide,
read on 2026-12-24; "tested" means tested on local PostgreSQL under the same
restrictions, not on Amplify.

## What Amplify does not allow, and what replaces it

| GradTools today                                     | Amplify                                                                      | Replacement                                                                                                                                       |
| --------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Express 5 in Docker                                 | No container or plain Node server. Next.js, Nuxt, Astro, SvelteKit only      | A thin Next.js app: one catch-all route hands requests to the existing Express app; the Vite build is served as static files                       |
| `frame-ancestors` header (clickjacking)             | Static sites cannot set response headers                                     | Next.js `headers()`, which Amplify applies to static files too                                                                                    |
| `SET ROLE authenticated`                            | The database login cannot switch role                                        | `FORCE ROW LEVEL SECURITY`, same policies, same verified claim. Tested: own rows only, no rows without a claim, foreign writes refused             |
| `CREATE ROLE` for the monitor                       | Refused (`42501`)                                                            | A narrow policy on a monitor claim, set only by the worker                                                                                        |
| User ids as `uuid` in early migrations              | `auth.uid()` returns text                                                    | One consolidated student migration starting from today's final text-id schema                                                                     |
| `LISTEN`/`NOTIFY` and a long-lived event stream     | No realtime; one request lasts at most 60 s                                  | The app polls the stored inbox while it is open                                                                                                   |
| AI read allowed 90 s                                | 60 s                                                                         | Reduce the limit to 50 s; the on-device reader stays the fallback                                                                                 |
| Clerk                                               | Amplify sign-in issues its own accounts; password hashes cannot be imported  | **Keep Clerk.** The API verifies it already, so nobody loses an account or resets a password                                                      |

The 20 reference migrations applied unchanged in the same test.

## Shape

- One Amplify app in Asia Pacific (Mumbai), with `preview` and `production`.
- One PostgreSQL 17 database per environment: schema `reference` for shared VTU
  data, `public` for student data.
- The API connects with short-lived AWS tokens, so there is no stored database
  password.
- The Data API is not used: it cannot accept Clerk sessions. No table is granted
  to `anon` or `authenticated`.
- The Android app keeps its own Vite build and points at the new API address.
- S3, Bedrock and Amplify sign-in are not used.

## Two checks that decide the design

Both need a real Amplify backend, take minutes, and come before any code is moved.

1. **Does `FORCE ROW LEVEL SECURITY` bind `amplify_admin`?** The guide says
   row-level security "doesn't apply to it" but not whether that is ownership
   (which `FORCE` overrides) or a `BYPASSRLS` attribute (which it does not).
   `SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user;`
   If it is `true`, isolation would rest on application code alone. That weakens
   a security control, so the migration stops there and goes back to the owner.
2. **Does Next.js on Amplify run the Express app inside one route?** The guide
   documents Next.js route handlers, not Express.

AI reading accepts files up to 8 MB (`AI_DOCUMENT_MAX_BYTES`) and Amplify caps a
request at 6 MB, so photos must be shrunk on the device before upload, or the
limit lowered. On-device reading is not affected.

## Sources

[Database connections](https://docs.aws.amazon.com/amplify/latest/userguide/backend-database-connect.html),
[Postgres differences](https://docs.aws.amazon.com/amplify/latest/userguide/backend-postgres.html),
[headers](https://docs.aws.amazon.com/amplify/latest/userguide/custom-headers.html),
[quotas](https://docs.aws.amazon.com/amplify/latest/userguide/quotas-chapter.html),
[users](https://docs.aws.amazon.com/amplify/latest/userguide/backend-users.html),
[pricing](https://docs.aws.amazon.com/amplify/latest/userguide/pricing.html).
