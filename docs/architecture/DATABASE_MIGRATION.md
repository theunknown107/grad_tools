# Database migration

## Tested on 2026-12-24

Local PostgreSQL 18, with a login that owns the schema, cannot create roles and
cannot switch role; `auth.uid()` returns text. Amplify runs PostgreSQL 17.

| Set                         | Result                                                                                                    |
| --------------------------- | --------------------------------------------------------------------------------------------------------- |
| Reference, 20 files         | 20 applied                                                                                                |
| Student cloud, 13 files     | 0 applied. `0001` gives a `uuid` column a text default, and the rest depend on it. `0009` creates a role  |
| `SET ROLE authenticated`    | Refused                                                                                                   |
| Forced policies             | Owner login sees only the claimed student's rows, none without a claim, and cannot write another's        |

## Plan

1. Build one consolidated student migration from the schema the 13 files produce
   today. Do not edit the originals: Supabase deployments have applied them.
2. Add `FORCE ROW LEVEL SECURITY` to every student table, and a test that lists
   the tables from the catalogue, so a new table cannot miss it.
3. Replace the startup check: refuse to start if the login has `BYPASSRLS` or any
   student table is not forced.
4. Load reference data with the existing idempotent seed.
5. Copy student rows with a repeatable script that keeps ids, then compare row
   counts and a checksum per table.

## Student data to move

- `grad-tools-staging`: 0 rows in every student table when last read (2026-12-05).
- `grad_tools` (production): **unknown.** It is paused and off limits, so nothing
  has been counted or backed up. Resuming it and taking a backup is the owner's
  decision, and needs doing before Supabase's one-year restore window closes.

The source database is never dropped as part of the migration.
