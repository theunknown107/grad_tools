# Migration runbook

Every step before 6 leaves the current services untouched. Steps marked
**owner** need the owner's hands or explicit approval.

1. **Owner:** create or choose an AWS account, turn on MFA, set a zero-spend
   budget alert, and read `docs/operations/COST_AND_DEPLOYMENT.md` on how free it is.
2. **Owner:** install AWS CLI v2 (latest) and Node 24 or later, then run
   `aws login`. Check: `aws sts get-caller-identity`, `aws amplifygen3 help`.
3. Create a throwaway preview backend in Mumbai and run the two deciding checks
   in the target architecture. Stop if row-level security cannot be enforced.
4. Build: consolidated migration, forced policies, Next.js wrapper, inbox polling.
   Run the whole suite, with the isolation tests against the new model.
5. Deploy to preview with synthetic data only. Compare with the baseline:
   `/health/ready`, `/api/v1/schemes`, sign-in, sync, account deletion, imports,
   390 px and desktop, and the response headers.
6. **Owner:** approve cutover. Back up production data, copy it, verify counts,
   deploy to production, point the domain and publish an Android build.
7. Keep Supabase, Render and Vercel for at least 30 days.

## Rollback

Point the domain and API address back to the previous hosts; nothing there has
changed. Rolling back an Amplify site does not roll back its database, so writes
made after cutover must be exported first (`aws amplifygen3 db dump`). The free
plan cannot restore a database, so take a dump before every migration.
