# Migration 0015 on production

**Not approved and not started.** This plan covers one change: deleting a synced record erases it, and
leaves one line without content. It **permanently erases** rows that are already hidden. How it was
tested is in [staging security tests](STAGING_SECURITY_TESTS.md); the wider move is in the
[production migration plan](PRODUCTION_MIGRATION_PLAN.md).

## What it erases

Until 0015, a deleted record kept its content behind a `deleted_at` date. The migration erases:

1. every row with `deleted_at` set in `semester_records`, `semester_subjects`, `semester_results`,
   `result_subjects`, `attendance_records`, `timetable_slots` and `backlog_records`;
2. **every subject row of a hidden result, including rows never marked as deleted themselves.** They
   go with the result by foreign key.

Nothing else is erased. Rows without `deleted_at`, profiles, accounts, Terms acceptances, notices and
support records stay. For each erased row, one line stays in `record_tombstones`: account, collection,
record id, revision and time.

On 2026-12-25 production had no student rows, so the expected number is 0. Staging also had 0. Count
again on the day: that reading does not cover anything written since.

## Before starting

- [ ] The owner has approved this change by name, and accepted that the erasure is permanent
- [ ] 0010 to 0014 are applied and checked. 0015 comes after 0014 and **before** the API version that uses it
- [ ] The four changes on `draft/terms-and-privacy` have passed on a live staging Preview
- [ ] The project reference on screen is `pvlplnasgufkedpozfhp`

## Back up first

Supabase's free plan has no backups to fall back on.

1. Run `tools/database-ops/backup.sh production <folder>`. It restores the copy into a temporary
   database and compares every table before it keeps anything. If it stops, so does this plan.
2. Restore that file yourself with `restore.sh` into an empty database, and run the count below there.
   The numbers must match production.
3. Note the time. Keep the encrypted file until the owner says otherwise. It still contains the erased
   records, so a deletion promise made to students does not hold for it. Its keeping time belongs in the
   [retention decision](../legal/RETENTION_PROPOSAL.md).

## Steps

1. Count what will be erased, changing nothing:

   ```sql
   SELECT 'subjects of a hidden result, not hidden themselves' AS erased, count(*)
     FROM result_subjects s JOIN semester_results r ON r.id = s.result_id
     WHERE r.deleted_at IS NOT NULL AND s.deleted_at IS NULL
   UNION ALL SELECT 'semester_records', count(*) FROM semester_records WHERE deleted_at IS NOT NULL
   UNION ALL SELECT 'semester_subjects', count(*) FROM semester_subjects WHERE deleted_at IS NOT NULL
   UNION ALL SELECT 'semester_results', count(*) FROM semester_results WHERE deleted_at IS NOT NULL
   UNION ALL SELECT 'result_subjects', count(*) FROM result_subjects WHERE deleted_at IS NOT NULL
   UNION ALL SELECT 'attendance_records', count(*) FROM attendance_records WHERE deleted_at IS NOT NULL
   UNION ALL SELECT 'timetable_slots', count(*) FROM timetable_slots WHERE deleted_at IS NOT NULL
   UNION ALL SELECT 'backlog_records', count(*) FROM backlog_records WHERE deleted_at IS NOT NULL;
   ```

   Add up all eight numbers and write the total down. If it is not what the owner approved, **stop**.
2. In one transaction, run `SET LOCAL lock_timeout = '5s';` and then
   `0015_deletion_erases_content.sql`. It locks `accounts` and the seven tables, so syncing waits for a
   moment. If a lock is not free within 5 seconds, or PostgreSQL reports a deadlock, nothing changes;
   try again later.
3. Check. Expect the total from step 1, then `7`, then `0` from every line of the count above:

   ```sql
   SELECT count(*) FROM record_tombstones;
   SELECT count(*) FROM pg_constraint WHERE conname LIKE '%\_deleted\_means\_gone';
   ```

4. Only then deploy the API. An older API keeps working in between, except that a deletion is refused,
   reported to the device, and tried again at its next sync.

## Stop if

- the backup does not restore, or its counts differ
- the total in step 1 is not the approved number
- `record_tombstones` already exists
- any check in step 3 differs. Do not deploy the API

## Undo

| Situation | Do | What you get back |
| --- | --- | --- |
| The migration stops with an error | Nothing. It is one transaction | Everything |
| Applied, and the old shape is needed | Put the older API back, export `record_tombstones`, then run `rollback/0015_down.sql` | The old tables. **Not the erased content** |
| An erased record is needed | Restore the backup into a separate database and copy that record from there | That record, as it was at backup time |

Undoing also forgets which records were deleted, so a device with an old copy could upload it again.
The export is what allows those lines to be put back. Undo 0015 before 0014.

## Rehearsed

On 2026-12-25, on throwaway local databases with made-up rows: the count said 5, a backup restored with
the same counts, the migration erased those 5 and wrote 5 lines, the export held 5, and the undo removed
the table. The commands above were used, except `backup.sh` itself, which needs the backup role and key.
