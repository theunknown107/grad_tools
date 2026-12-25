# Cutover runbook

Moves the API from Render to Vercel. The databases do not move. Steps marked **owner** need the
owner's hands or explicit approval.

## Status on 2026-12-25

- [x] API builds and runs as one Vercel function
- [x] First Preview deployment is up. Its API answers 503 until step 2 is done, by design
- [ ] Staging reference data (step 1)
- [ ] Preview variables and checks (steps 2 to 4)
- [ ] Render removed (step 5)
- [ ] Production (step 6)

## 1. Staging reference data

Follow [STAGING_MIGRATION_COMMANDS.md](../operations/STAGING_MIGRATION_COMMANDS.md).

## 2. Preview variables (**owner**)

Vercel → grad-tools → Settings → Environment Variables. Tick **Preview only** for each, and mark the
secrets as Sensitive. Do not change anything in the Production scope.

| Variable | Secret | Value |
| --- | --- | --- |
| `GRADTOOLS_REFERENCE_DB_URL` | yes | The staging string for `gradtools_reference`, with port **6543** instead of 5432 |
| `SUPABASE_DB_URL` | yes | The staging string for `gradtools_runtime`, port **6543** |
| `CLERK_SECRET_KEY` | yes | From Clerk's **development** instance (`sk_test_…`) |
| `CLERK_PUBLISHABLE_KEY` | no | The same value as `VITE_CLERK_PUBLISHABLE_KEY` |
| `WEB_ORIGIN` | no | `https://localhost` (the Android app; the Preview's own address is added by the code) |
| `CLERK_AUTHORIZED_PARTIES` | no | `https://localhost` |
| `OPENROUTER_API_KEY` | yes | Optional. Without it, AI reading is off |
| `OPERATOR_TOKEN` | yes | Optional. Without it, the operator routes do not exist |

Then **delete `VITE_API_URL` from the Preview scope.** It still names Render; without it the website
calls its own address. Android builds must set it when they are built, to the full address of the site.

## 3. Deploy a Preview

Push the branch, or from the repository root:

```bash
vercel build && vercel deploy --prebuilt
```

Never add `--prod`.

## 4. Check it

Previews are private, so open them in a browser signed in to Vercel.

| Check | Expect |
| --- | --- |
| `/health` and `/health/ready` | `ok` and `ready` |
| `/api/v1/schemes/vtu-2022` | the 2022 scheme |
| `/api/v1/me/results` signed out | 401 |
| Send a problem report from the app | accepted. This proves request bodies arrive intact |
| Two test accounts | each sees only its own records |
| Sign in, sync, export, delete account | all work, and the Clerk test user is removed |
| Import a synthetic result photo and PDF | read on the device, nothing saved before confirming |
| Response headers | `frame-ancestors 'none'` present |

If it answers 503, the function's log in Vercel names the variable that is wrong, never its value.

## 5. Remove Render (**owner**, only after step 4 passes)

Used today: `gradtools-api-isolated-staging`, reached only through the Preview `VITE_API_URL`, and
`gradtools-api-staging`, already suspended. Both databases they used on Render are gone.

1. Suspend `gradtools-api-isolated-staging` and use the Preview for a week.
2. Delete both services. This cannot be undone, but they hold no data.
3. Close PR #19. Its keepalive calls the Render address; `tools/database-ops` replaces it.
4. Remove `CLIENT_IP_HEADER`, which only Render needed. `Dockerfile` and its workflow can go in the
   same change, or stay as a tested way to run the API elsewhere.

## 6. Production (**owner**, needs separate approval)

Production has no API today, and its database is behind. Read on 2026-12-25: one old sign-in account,
no student rows, Supabase migrations 0010 to 0013 missing, no reference schema and no
`gradtools_reference` role.

1. Take a backup with `tools/database-ops/backup.sh` and check that it opens.
2. Apply Supabase migrations 0010 to 0013, as in [docs/49](../49_CLERK_CUTOVER.md).
3. Create the reference role and schema, then migrate and seed them as for staging.
4. Create the Clerk production instance. It needs a domain the owner controls;
   `*.vercel.app` is not accepted.
5. Add the variables from step 2 to the **Production** scope, with production values.
6. Merge to `feat/figma-frontend`. That push deploys production.
7. Repeat step 4, then publish an Android build that names the production address.

## Rollback

Website and API are one deployment, so one action returns both: Vercel → Deployments → the previous
production deployment → **Promote**. Today that is `dpl_FoR19rjr494stRLwLxPhgjRYxLDh`, which has no API
and keeps records on the device. Database migrations only add to the schema, except 0012, whose
rollback is in docs/49.
