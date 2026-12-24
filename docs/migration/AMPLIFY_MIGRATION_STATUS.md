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
- [x] Result import measured and repaired ([figures](../research/RESULT_IMPORT_ACCURACY.md))

## Blocked

- [ ] Everything that touches AWS: no account access, CLI or credentials on this machine
- [ ] Staging health: the reference schema is empty. It needs the 20 migrations and the seed, then the new `DATABASE_URL` on Render and a deploy. Each needs the owner's go-ahead
- [ ] Staying up: both projects pause again after about 7 quiet days (around 2026-12-31). The keepalive (PR #19) is not merged
- [ ] Counting and backing up production data: owner's decision

## Pending, after the two deciding checks

- [ ] Consolidated student migration with forced row-level security
- [ ] Next.js wrapper for the API, static files and headers
- [ ] Inbox polling in place of the event stream
- [ ] Preview deployment, parity checks and data copy rehearsal
- [ ] Production cutover (explicit approval)
