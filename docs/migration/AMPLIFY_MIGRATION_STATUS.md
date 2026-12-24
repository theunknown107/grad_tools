# Amplify migration status

Updated 2026-12-24. Branch `feat/aws-amplify-migration`, not pushed.

## Done

- [x] Repository and live infrastructure audit; baseline recorded
- [x] Project standards: `CLAUDE.md`, `.claude/settings.json`
- [x] Migrations tested against Amplify's documented database limits
- [x] Target design, matrix, runbook, cost and security documents
- [x] `es-toolkit` advisory fixed
- [x] Low-attendance alert
- [x] Both Supabase projects resumed on the Free plan, at no cost
- [x] Staging reference role connects; all read-only checks pass
- [x] Result import: Python and browser readers compared, the better deployable one integrated ([decision](../architecture/DOCUMENT_PROCESSING_ENGINE_DECISION.md), [figures](../research/PYTHON_VS_TYPESCRIPT_DOCUMENT_BENCHMARK.md))
- [x] Interface refinement: one glass material, clearer import review ([record](../product/UI_GLASS_REFINEMENT_2026-12.md))
- [x] Vercel Preview points at staging Supabase; Production variables unchanged ([record](../operations/ENVIRONMENT_ISOLATION_VERIFICATION.md))
- [x] Duplicate Render service `gradtools-api-staging` suspended, not deleted
- [x] Staging migration commands written and rehearsed on a local database ([commands](../operations/STAGING_MIGRATION_COMMANDS.md))

## Blocked

- [ ] Everything that touches AWS: no account access, CLI or credentials on this machine
- [ ] Staging health: the reference schema is empty. The owner runs [the commands](../operations/STAGING_MIGRATION_COMMANDS.md), then sets `DATABASE_URL` on Render
- [ ] Staying up: both projects pause again after about 7 quiet days (around 2026-12-31). The keepalive (PR #19) is not merged
- [ ] Counting and backing up production data: owner's decision

## Pending, after the two deciding checks

- [ ] Consolidated student migration with forced row-level security
- [ ] Next.js wrapper for the API, static files and headers
- [ ] Inbox polling in place of the event stream
- [ ] Preview deployment, parity checks and data copy rehearsal
- [ ] Production cutover (explicit approval)
