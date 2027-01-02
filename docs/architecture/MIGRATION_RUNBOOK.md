# Cutover runbook

Moves the API from Render to Vercel. The databases do not move. Steps marked **owner** need the
owner's hands or explicit approval.

## Status on 2026-12-25

- [x] API builds and runs as one Vercel function
- [x] Staging reference data (step 1): 20 migrations and the VTU data, verified
- [x] Preview is up (`dpl_4VFno4NmadwdskYCtN2pcE3EK5RZ`). Its API answers 503 until step 2 is done, by design
- [ ] Preview variables and checks (steps 2 to 4)
- [ ] Render removed (step 5)
- [ ] Production (step 6)

## 1. Staging reference data

Done on 2026-12-25. The record is in
[STAGING_MIGRATION_COMMANDS.md](../operations/STAGING_MIGRATION_COMMANDS.md).

## 2. Preview variables (**owner**)

Three secrets are needed. In your own terminal, from the repository root:

```bash
node services/api/scripts/set-preview-secrets.mjs --check   # reads only
node services/api/scripts/set-preview-secrets.mjs
```

It writes to the Preview scope only, shows no secret, and refuses production values.

| Variable | Where the value comes from |
| --- | --- |
| `GRADTOOLS_REFERENCE_DB_URL` | Read from `~/gradtools-ops/staging-ref.secret`, moved to port 6543 |
| `SUPABASE_DB_URL` | A new password for the staging role `gradtools_runtime`. The script prints one SQL line to run in the **grad-tools-staging** SQL editor, then checks that it works. The old Render staging service loses its login |
| `CLERK_SECRET_KEY` | You type it at a hidden prompt. Clerk dashboard → GradTools → **Development** → API keys, `sk_test_…` |

By hand instead: Vercel → grad-tools → Settings → Environment Variables, **Preview only**, Sensitive.

Optional: `OPENROUTER_API_KEY` (without it, AI reading is off) and `OPERATOR_TOKEN` (without it, the
operator routes do not exist).

Nothing else is needed. The code works out its own web addresses and allows the Android app, and it
uses the website's public Clerk key. Vercel builds ignore `VITE_API_URL`, so the old Render value in
Preview has no effect and can be deleted at any time. Android builds must set it, to the full
address of the site.

## 3. Deploy a Preview

Push the branch, or from the repository root:

```bash
vercel deploy --yes --archive=tgz
```

This builds on Vercel with the Preview variables. New variables only apply to a new deployment.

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

No current build uses Render. What is left: `gradtools-api-isolated-staging`, which only old Previews name, and
`gradtools-api-staging`, already suspended. Both databases they used on Render are gone.

1. Suspend `gradtools-api-isolated-staging` and use the Preview for a week.
2. Delete both services. This cannot be undone, but they hold no data.
3. Close PR #19. Its keepalive calls the Render address; `tools/database-ops` replaces it.
4. Remove `CLIENT_IP_HEADER`, which only Render needed. `Dockerfile` and its workflow can go in the
   same change, or stay as a tested way to run the API elsewhere.

## 6. Production (**owner**, needs separate approval)

See the [production migration plan](../operations/PRODUCTION_MIGRATION_PLAN.md). Not started.

## Rollback

Website and API are one deployment, so one action returns both: Vercel → Deployments → the previous
production deployment → **Promote**. Today that is `dpl_xttK6VP7CF1NxDaAjuhiQjYDbM64`, which has no API
and keeps records on the device. Database migrations only add to the schema, except 0012, whose
rollback is in docs/specs/49.
