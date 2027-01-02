# Staging security tests

Made-up records only. Production is not involved. Each section says what ran on staging and what ran only on a local database.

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

**Undo.** `rollback/0014_down.sql`. Run it before `rollback/0012_down.sql`, and after `rollback/0015_down.sql` where 0015 is applied.

**Applied to staging** on 2026-12-25 (`20261225113108`). Not applied to production. The attacks were then
repeated on staging, again rolled back:

| Attack, on each of the seven tables | Result |
| --- | --- |
| Insert against another student's profile | Refused, 7 of 7 |
| Move an own row to another student's profile | Refused, 7 of 7 |
| Give an own row to another student, with or without their profile | Refused, 7 of 7 |
| Read another student's row by its id | Nothing returned, 7 of 7 |
| Change or delete another student's row by its id | No rows affected, 14 of 14 |
| Delete one account | All its rows go; the other student's stay |

## Change 0015 and the four privacy changes

Branch `draft/terms-and-privacy`. A Preview runs `6c938fb`, and 0015 was applied to staging on 2026-12-26.
Signed-in reads are tested on it; anything that needs the draft Terms accepted is not.

### Live Preview, 2026-12-26

Test account A, signed in by the owner. Terms not accepted. Staging was identical afterwards.

- The database is reachable. Signed-out requests and altered or damaged tokens get 401.
- Asking for account B's data as A returns only A's.
- The server asks for 2.0.0-draft.2 and reports it as not accepted; A's 1.0.0 record does not count.
- The export downloads with all seven record types and no records, because A has none. Sync download works.
- Sync upload is refused for the missing profile, so its Terms check was not reached.
- **AI consent could not be tested.** This Preview has no AI key, so the AI route does not exist (404).

### Applied to staging, 2026-12-26

Before: project `grad-tools-staging`, 0001 to 0014 recorded, 0 rows to erase, checksum equal to the
rehearsed file. After:

- 0015 is recorded once, with the same checksum. Columns, constraints, policies and indexes equal those of
  a local database built from the files.
- The 3 accounts and 3 acceptances are unchanged. There are no markers, because nothing was erased.
- With made-up students, using the API's own queries, then rolled back: all seven record types were
  written, pulled, deleted, and left one marker each. Another student could not read, change, delete,
  attach to or forge any of them.
- The API's tests pass on a local database with the same structure: 978.

### Rehearsals on the staging database

One statement applied 0015, tested it with made-up accounts, undid it, applied it again, and ended in a
deliberate error so that PostgreSQL discarded everything. Read afterwards: 3 accounts, 3 Terms
acceptances (all 1.0.0), no student rows, no `record_tombstones` table. The same as before.

0015 then gained one line, which locks `accounts` first. **The full rehearsal was repeated on 2026-12-26
with the final file** (MD5 `420e510e…8df918`, computed by the staging database itself), and rolled back
again. All checks above passed, and also: an error at the last step undoes everything; 6 of 9 made-up
rows erased and 6 markers written; a subject hidden inside a visible result is erased without its
result; a second run is refused and changes nothing.

Two connections at once were tested only on a local database: a migration that cannot get its lock
gives up after the timeout and changes nothing; a sync that arrives during it waits, then saves; ten
devices editing and deleting one record leave either the record or its marker, never both.

| Script, run while made-up students sync | Runs | Syncs | Deadlocks |
| --- | --- | --- | --- |
| 0015 without the `accounts` lock | 8 | 1,752 | 20 |
| Final 0015 | 54 | 8,351 | 0 |
| Undo script without locks | 8 | 1,251 | 18 |
| Undo script with the same locks (now in the file) | 51 | 6,572 | 0 |

| Check on staging | Result |
| --- | --- |
| Rows 0015 would erase today | 0, in all seven tables |
| Made-up hidden result with two subjects, and one hidden attendance row | All 4 erased, 4 lines written, the visible row kept |
| Hiding a row instead of deleting it | Refused |
| Student deletes their own record | Erased; the line is there for other devices to read |
| Another student reads or deletes that record, or forges a line for it | Nothing returned, no rows affected, refused |
| A student removes a deletion line; the public role reads the table | Refused; no permission |
| Account deleted | Its lines go with it |
| Undo, then apply again | Both work. Erased rows do not come back |
| Inactive for 12 months | Real accounts: 0 of 3. A made-up 30-month-old account was found. This used the audit's rules in SQL, not the script itself |
| Duplicate acceptances | None. The key is (account, version), and the app's role can only read and insert |

### Only on a local database

The real API and PostgreSQL, over HTTP, with made-up accounts. Devices use the web app's own sync rules.

| Check | Result |
| --- | --- |
| Deletion reaches a second device, a device offline through several syncs, and never appears on a new one | Pass |
| Stale device with an offline edit of a deleted record | Not uploaded. The edit stays on that device and the student is told |
| Device that lost its sync history | Its old copy is refused |
| Both devices delete the same record offline | Settles, one line |
| Deletion still being saved while another device syncs | Reaches it at the next sync, after the fix below |
| AI reading without agreement or without accepted Terms | Refused by the server; the app asks first. Tested with a stand-in database and AI service |
| Account that accepted the current Terms | Recognised from the server, not asked again |
| Ten acceptances at once | One row, first time kept |
| Acceptance of 1.0.0 | Does not count, and is not changed |
| Inactive-account audit script | Reports, changes nothing |

### Found by these tests, and fixed

1. **Every first sync could report a false conflict.** Dates, times and marks came back in the
   database's format (`09:00:00` for `09:00`, the text `"8.50"` for 8.5). The device took its own record
   for someone else's change, and a second device stored marks as text. Older than this branch.
2. **A change could be missed for good** if it was still being saved while another device synced. Each
   sync now looks back two minutes further, the longest a request may run.
3. **0015 could erase a row without leaving a line, or stop,** if a row was hidden while it ran. It now
   locks the tables first, starting with `accounts`, the one every request writes first.
4. **Some edits could never sync.** An edit was saved one field at a time, so going from 5 of 10 classes
   to 12 of 14 was refused halfway. The same held for moving a class to a later time and for turning a
   subject slot into an activity. Older than this branch.
5. **A subject could be deleted from the cloud by a device that never showed it**, if it arrived before
   its result. Older than this branch.
6. **An edit made while a sync was running could be overwritten.** Local records are now read again
   before anything pulled is written. Older than this branch.
7. **A changed subject moved to the end of its result, and one conflict could be listed twice.** Both
   older than this branch.

### Still needed for a live result

A test account that has accepted the draft Terms, which needs the owner's approval: sync, deletion across
devices, stale devices and an export with records. AI consent also needs an AI key on Preview.

## Open findings

- The database role `authenticated` holds `TRUNCATE` on nine student tables, a Supabase default. Row-level
  security does not apply to `TRUNCATE`. Neither the GradTools API nor Supabase's data API offers it, so
  it needs a direct database login. Revoking it is one line; not done yet.
- Supabase email sign-up is on in staging, though GradTools signs in through Clerk. Turning it off
  closes the data-API route for strangers. A dashboard setting for the owner.
- Vercel answers a burst from one address with a browser check (HTTP 403, a web page) instead of data.
