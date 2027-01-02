# Inactive accounts: proposed retention policy

**Status on 2026-12-25: proposal. Not approved, not reviewed by a lawyer, and not in the product.** No account or record is deleted for inactivity, and no code exists that would do it.

## The gap

An account and its synced records stay until the student deletes the account. `docs/specs/12` once planned to delete accounts after 24 months without a sign-in, but that was never built. The draft Privacy Policy says so.

The database also does not know when someone last signed in or opened the app. It knows when an account was created, when Terms were accepted, and when a record or profile last changed. Clerk, the sign-in provider, holds sign-in times.

## The audit

```
RETENTION_AUDIT_DATABASE_URL=... pnpm --filter @gradtools/api retention:audit 24
```

It lists accounts with no recorded activity for the given number of months: Support ID, date of last activity and number of synced records. It shows no name, email, USN, account ID or academic record. It runs in a read-only transaction, so PostgreSQL refuses any write, and it stops if the database role cannot see every account.

A student who only reads the app looks inactive here. **Being on the list is a reason to check, not to delete.** It needs migration 0015. It has run only on a local test database.

## Proposed process

| Step | When | What happens |
|---|---|---|
| 1. Review | Every three months | A person runs the audit and checks the last sign-in in Clerk |
| 2. First warning | 24 months after the last activity or sign-in, whichever is later | Email: what will be deleted, on what date, how to keep the account, how to download the data |
| 3. Second warning | 30 days before deletion | The same, with the date |
| 4. Last warning | 7 days before deletion | The same, with the date |
| 5. Deletion | At least 60 days after the first warning | The activity check is repeated first. Then the normal account deletion runs: support history, account and records, Clerk sign-in |
| 6. Record | Same day | Date and number of accounts only |

Signing in at any point stops it and starts the period again.

## Exceptions

Do not delete when:

- a warning email bounced or could not be sent
- the student has an open support or privacy request
- the student asked to keep the account
- the law or a dispute requires the data to be kept
- the last sign-in could not be checked
- the account is one of the project's own test accounts

## What is missing before this could run

- **Email.** GradTools cannot send any. A free sender and a dedicated mailbox are needed.
- **Last sign-in.** Read from Clerk at review time, or stored as one date per account. Storing it is new personal data and belongs in the policy.
- **Backups.** The free Supabase plan has none, so a wrong deletion cannot be undone.

## Decisions for the owner and the lawyer

1. Is 24 months right? A degree lasts four years, and a student may return after a break or after graduating.
2. Is a warning by email enough, and in which languages?
3. Does Indian data protection law set a fixed period or notice for a service like this?
4. Should accounts with no synced records have a shorter period?
5. May the process ever run by itself, or must a person approve each batch? This proposal assumes a person does.
