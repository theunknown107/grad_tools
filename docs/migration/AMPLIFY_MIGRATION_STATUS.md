# Amplify migration status

Updated 2026-12-24. Branch `feat/aws-amplify-migration`, not pushed.

## Done

- [x] Repository and live infrastructure audit; baseline recorded
- [x] Project standards: `CLAUDE.md`, `.claude/settings.json`
- [x] Migrations tested against Amplify's documented database limits
- [x] Target design, matrix, runbook, cost and security documents
- [x] `es-toolkit` advisory fixed
- [x] Low-attendance alert

## Blocked

- [ ] Everything that touches AWS: no account access, CLI or credentials on this machine
- [ ] Staging health: both Supabase projects are paused; the staging role has no password yet
- [ ] Counting and backing up production data: owner's decision

## Pending, after the two deciding checks

- [ ] Consolidated student migration with forced row-level security
- [ ] Next.js wrapper for the API, static files and headers
- [ ] Inbox polling in place of the event stream
- [ ] Preview deployment, parity checks and data copy rehearsal
- [ ] Production cutover (explicit approval)
