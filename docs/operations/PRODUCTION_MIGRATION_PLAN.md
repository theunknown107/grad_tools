# Production migration plan

**Not started, and not approved.** Nothing here may run until the owner approves it. It moves
production to the same shape as the staging Preview: website and API in one Vercel deployment,
Supabase project `grad_tools` (`pvlplnasgufkedpozfhp`), Clerk for sign-in.

**This is the V2 plan.** V1 launches without accounts (docs/specs/32, 2026-12-26) and needs none of these
steps. When V2 starts, the web build also needs `VITE_ACCOUNTS=on`.

## Where production is today

Read on 2026-12-25, without changing anything:

- The website is `dpl_xttK6VP7CF1NxDaAjuhiQjYDbM64`, commit `2580fec`. It has no API and keeps records on the device.
- One old sign-in account and no student rows.
- Supabase migrations 0010 to 0014 are missing. So is 0015, which exists only on the branch `draft/terms-and-privacy` and was applied to staging on 2026-12-26.
- There is no reference schema and no `gradtools_reference` role.

## Before starting

- [ ] The live Preview passes every check in step 4 of the [runbook](../architecture/MIGRATION_RUNBOOK.md)
- [ ] PR #17 is reviewed, and its 36 known conflicts with `feat/figma-frontend` are settled
- [ ] The backup set-up in [tools/database-ops](../../tools/database-ops/README.md) is done
- [ ] **A domain the owner controls.** A Clerk production instance will not accept `*.vercel.app`. A
      domain normally costs money, so this is the one step that may break the ₹0 budget. Without it,
      production can still get the API and reference data, but not Clerk sign-in. Never use the
      development keys there instead

## Steps

| # | Do | Check before going on | To undo |
| --- | --- | --- | --- |
| 1 | Back up with `tools/database-ops/backup.sh` | It restores into a throwaway database | Nothing changed |
| 2 | Create the role and schema `gradtools_reference`, as on staging | The role is not a superuser and cannot bypass row security | Drop both; they are empty |
| 3 | Load the reference data with the same 20 migrations and seed | 20 applied; 1 university, 1 scheme, 56 branches, 57 subjects | Drop that schema; it holds no student data |
| 4 | Apply Supabase migrations 0010 to 0014 in order. 0014 has [its own plan](PRODUCTION_0014_PLAN.md). Then 0015, which erases hidden rows for good and also has [its own plan](PRODUCTION_0015_PLAN.md) | Policies, grants and constraints match staging | `rollback/0015_down.sql`, `rollback/0014_down.sql`, then `rollback/0012_down.sql`, in that order. For the rest, use the backup |
| 5 | Create the Clerk production instance ([docs/specs/49](../specs/49_CLERK_CUTOVER.md)) | Sign-up email arrives | Remove the keys |
| 6 | Add `GRADTOOLS_REFERENCE_DB_URL`, `SUPABASE_DB_URL`, `CLERK_SECRET_KEY` and `VITE_CLERK_PUBLISHABLE_KEY` to the **Production** scope | Names and scope only | Delete them |
| 7 | Merge to `feat/figma-frontend`. **That push deploys production** | Runbook step 4, on the production address | Promote `dpl_xttK6VP7CF1NxDaAjuhiQjYDbM64` |
| 8 | Publish an Android build that names the production address | Sign in and sync on a phone | Publish the previous build |

Steps 4 to 7 belong in one sitting. Rehearse 0012 first with
`services/api/scripts/migration-0012-dryrun.mjs`; it cannot be run twice.

The staging commands refuse the production project by name. Do not edit them to get past that: write a
production version with its own check, and have it reviewed.

## Stop if

- the backup does not restore
- any count in step 3 differs
- a second test account can see the first one's records
- the API answers 503 after step 7. Promote the old deployment first, then read the log
