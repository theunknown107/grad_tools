# Cost, limits and recovery

Budget: ₹0 a month. Vercel Hobby, Supabase Free, Clerk free, GitHub Free and free OpenRouter models.
No card should be on file with any of them. Limits below were read on 2026-12-25 and can change.

## Limits

| Service | Free allowance | When it runs out |
| --- | --- | --- |
| [Vercel functions](https://vercel.com/docs/functions/usage-and-pricing) | 4 CPU-hours, 360 GB-hours and 1 million calls a month | The project can be [paused](https://vercel.com/docs/limits/fair-use-guidelines), usually until 30 days have passed. It may need resuming by hand |
| [Vercel transfer](https://vercel.com/docs/limits) | 100 GB a month | The same |
| [Vercel request size](https://vercel.com/docs/functions/limitations) | 4.5 MB in or out, 300 seconds | That request fails |
| [Supabase database](https://supabase.com/pricing) | 500 MB in each project, 2 active projects | See the pricing page; watch the size in the dashboard |
| [Supabase transfer](https://supabase.com/docs/guides/platform/manage-your-usage/egress) | 5 GB a month for both projects together, never billed | Restricted until the next cycle |
| [Supabase connections](https://supabase.com/docs/guides/platform/compute-and-disk) | 200 through the pooler, 60 direct | New connections are refused |
| GitHub Actions, private repository | 2,000 minutes, 500 MB of artifacts | Backups stop until the next month |

Two more limits matter to the plan:

- **Vercel Hobby is for personal, non-commercial use.** Charging for GradTools, or a college paying
  for it, needs a paid plan. Settle this before any sale.
- **Supabase Free has no automatic backups.** Ours are the only ones.

## Supabase pauses quiet projects

A free project is paused after about a week of low activity. `tools/database-ops` sends three small
reads a day to each project. **That makes a pause unlikely. It does not guarantee uptime:** Supabase
decides what counts as activity, and GitHub can delay or skip a scheduled run.

PR #19 does not solve this. It calls the Render API's `/health/ready`, so it depends on a service being
removed, and while that API points at a deleted database the call never reaches Supabase.

| If a project is paused | Do this |
| --- | --- |
| Within 90 days | Supabase dashboard → project → **Resume**. Free; it takes a few minutes |
| After 90 days | It can no longer be resumed there. Restore the last backup into a new project |

While it is paused the website still opens, and records on a device still work. Sync, sign-in checks
and reference data return 503.

## Recovery

| What happened | What to do | What is lost |
| --- | --- | --- |
| A bad release | Vercel → Deployments → promote the previous one | Nothing |
| API answers 503 | Read the function log. It names the variable, or the database is paused | Nothing |
| Rows deleted or damaged | Restore the backup into a **new** project, compare, then copy back | Up to a week of cloud changes. Records on a student's device are still there |
| Supabase project lost | Restore into a new project, change the Vercel variables and the two project ids in `vercel.ts`, redeploy | Up to a week |
| A key leaked | Rotate it at its provider, update Vercel, redeploy | Nothing |
| Vercel paused | Wait or resume in the dashboard. The Android app and saved records keep working offline | Nothing |

Backups run weekly, are test-restored before they are kept, and are encrypted with a key only the owner
holds. Set-up and the restore steps: [tools/database-ops/README.md](../../tools/database-ops/README.md).
**They do not run until the owner has done that set-up.**

## Deploying

Pushing `feat/figma-frontend` deploys production, with no approval step in between. Any other branch
gets a Preview. See the [runbook](../architecture/MIGRATION_RUNBOOK.md).
