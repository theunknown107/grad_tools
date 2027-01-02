# Migration 0014 on production

**Not approved and not started.** This plan covers one change: making the production database refuse a
record attached to another student's profile. What the change does and how it was tested is in
[staging security tests](STAGING_SECURITY_TESTS.md). The wider move is in the
[production migration plan](PRODUCTION_MIGRATION_PLAN.md).

## Production today

Read on 2026-12-25 from Supabase project `grad_tools` (`pvlplnasgufkedpozfhp`), changing nothing:

- The gap is there. All seven tables still have the separate `<table>_profile_id_fkey` key.
- No student is affected: there are no student profiles or records, and one old sign-in account.
- The website has no API and keeps records on the device.
- Migrations 0010 to 0013 are missing too.

## Order matters

Apply 0014 **last, after 0010 to 0013, in the same sitting.** All three orders were tried on throwaway
local databases:

| Order | Result |
| --- | --- |
| 0010, 0011, 0012, 0013, 0014 | Works. This is what staging has |
| 0014 first, then 0010 to 0012 | **0012 fails.** It changes the owner column from uuid to text one table at a time, and the new paired key does not allow that |
| 0014 first, undone before 0012, then applied again | Works, and ends the same as the first order |

Waiting is reasonable while production has no student records. If records could reach production before
the wider move, use the third order: apply 0014 now, and run `rollback/0014_down.sql` before 0012.

## Before starting

- [ ] The owner has approved this change by name
- [ ] The live two-account tests have passed on staging
- [ ] A backup exists and has been restored into a throwaway database
- [ ] The project reference on screen is `pvlplnasgufkedpozfhp`
- [ ] 0010 to 0013 are applied and checked

## Steps

1. Count rows that would break the rule. Expect 0 from each table:

   ```sql
   SELECT count(*) FROM semester_records r
   JOIN student_profiles p ON p.id = r.profile_id
   WHERE p.auth_user_id <> r.auth_user_id;
   ```

   Repeat for `semester_subjects`, `semester_results`, `attendance_records`, `timetable_slots`,
   `backlog_records` and `source_notifications`. If any count is not 0, stop. Do not delete or move rows
   to make it pass; find out how they got there.
2. Apply `0014_records_belong_to_their_profile.sql` as one transaction. It checks existing rows itself,
   and changes nothing if one fails. It briefly locks the student tables.
3. Check the keys. Expect `7` and `0`:

   ```sql
   SELECT count(*) FILTER (WHERE conname LIKE '%\_belong\_to\_their\_profile'),
          count(*) FILTER (WHERE conname LIKE '%\_profile\_id\_fkey')
   FROM pg_constraint WHERE connamespace = 'public'::regnamespace;
   ```

4. Repeat the attacks from the staging tests with two made-up users, inside a transaction that ends in
   `ROLLBACK`. Every insert and move must be refused on all seven tables.

## Undo

Run `rollback/0014_down.sql`. It restores the old keys and changes no rows. It must run before
`rollback/0012_down.sql`.
