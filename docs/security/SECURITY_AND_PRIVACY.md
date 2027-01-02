# Security and privacy

The threat model is `docs/specs/13`; data governance is `docs/specs/12`. This page is the
short version, plus what any hosting change must not lose.

## Where a student's data is

| Data                                              | Where                                                                                   |
| ------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Everything, when not signed in                    | On the device only                                                                      |
| Profile, results, attendance, timetable, backlogs | Also in the cloud database once the student signs in and accepts the Terms              |
| Imported PDFs and photos                          | Read on the device and not uploaded, unless the student chooses AI reading              |
| A document sent for AI reading                    | Sent through the API to a zero-retention model, and not stored by GradTools             |
| Alert settings and personal attendance target     | On the device only                                                                      |

So "your data never leaves your device" is true only for a student who has not
signed in and has not used AI reading. Do not claim more than that.

## Controls that must survive the migration

- Identity comes only from a verified session. No route accepts a user id.
- Row-level security on every student table, enforced for the API's own login.
- The API refuses to start with a database login that can bypass it.
- `frame-ancestors 'none'` as a response header, and the strict page policy.
- No documents, marks, USNs or tokens in logs.
- No production records in preview or staging.

## Open findings

1. **Production does not send the clickjacking header.** The fix is in PR #17 and
   reaches production only when that line is released.
2. Closed 2026-12-24: Vercel Preview used the production Supabase project, and so did the first
   staging API. Preview now uses staging and that API is suspended
   ([evidence](../operations/ENVIRONMENT_ISOLATION_VERIFICATION.md)). Still open from the same check:
   an unused Neon integration keeps database passwords in all three Vercel environments.
3. Ten `js/missing-rate-limiting` CodeQL alerts on `routes/me.ts` (master) need review.
