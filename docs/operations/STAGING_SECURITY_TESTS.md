# Staging security tests

Two test accounts on the live Preview, with made-up records only. Production is not involved.

## Change 0014: a record belongs to the same student as its profile

**The problem.** Seven student tables checked the owner and the profile separately. Row-level security
checks the owner only. A student writing directly to the database could therefore save their own row
against another student's profile, by insert or by update. Found on 2026-12-25 by attacking staging
with two made-up users in a transaction that was rolled back.

| Question | Answer |
| --- | --- |
| Tables | `semester_records`, `semester_subjects`, `semester_results`, `attendance_records`, `timetable_slots`, `backlog_records`, `source_notifications` |
| Could it show another student's data? | No |
| Could it do harm? | Yes, in `semester_records`: it could take a semester number on another student's profile, and that student could then not save it |
| Through the GradTools API? | No. The API sets the profile from the signed-in session |
| Another way in? | Supabase's own data API. Its public key is in every web page, and email sign-up is on. The attacker would also need the other student's profile id, which is random and never shown to anyone else |
| Real records affected | None. Staging had no student records |

**The fix.** [`0014_records_belong_to_their_profile.sql`](../../services/api/src/db/supabase/0014_records_belong_to_their_profile.sql)
makes the database check profile and owner as a pair, as migration 0002 already did for result
subjects. No policy, row or API code changes. If any existing row breaks the rule, the migration
stops and changes nothing.

**Tests.** `services/api/test/profile-ownership.test.ts` covers insert and update on all seven tables, plus
the blocked semester. All 8 fail without the migration and pass with it.

**Undo.** `rollback/0014_down.sql`. Run it before `rollback/0012_down.sql`.
