# Terms and Privacy Policy: review status

**Status on 2026-12-25: draft. Not published, not in force, not reviewed by a lawyer.**

These are the account-based documents, kept for V2. The account-free V1 has its own shorter drafts and
its own list: [V1_REVIEW_CHECKLIST.md](V1_REVIEW_CHECKLIST.md).

| Document | Draft | Source |
|---|---|---|
| Terms & Conditions | 2.0.0-draft.3 (replaces 1.0.0) | `packages/shared-types/src/terms.ts` |
| Privacy Policy | 1.0.0-draft.3 (first) | `packages/shared-types/src/privacy.ts` |

Redrafting a clause is not legal review. Every item in the first table stays open until a qualified lawyer signs it off here.

## The nine clauses flagged in version 1.0.0

| Clause | What the draft changes | Question for the lawyer | Review |
|---|---|---|---|
| 2. Eligibility and account | Says when an account is needed; adds under-18s | Is parental permission needed, and how must it be verified? | Open |
| 7. Reviewing results | Says the university record prevails | Is this enough notice for students relying on a wrong figure? | Open |
| 8. Storage and deletion | Points to the policy; discloses administrator access | Is the disclosure adequate? | Open |
| 9. Third parties | Named companies moved to the policy | Are processor agreements and transfer terms in place? | Open |
| 11. Availability | Plain wording; advises a backup | Is "as it is" enforceable for a free student service? | Open |
| 12. Intellectual property | Adds third-party licences and a narrow permission to process synced data | Who owns the project? Does this fit the repository licence? | Open |
| 13. Termination | Adds reasons, notice and a chance to export | Are the grounds and notice fair? | Open |
| 14. Liability | Limits the disclaimer to what the law allows | Is it valid under Indian consumer law? | Open |
| 15. Changes and contact | Adds operator and contact placeholders | Governing law, disputes, how changes are notified | Open |

Clause 1 is now flagged too, because it states the effect of signed-out acceptance. The draft has ten flagged Terms clauses.

## Privacy Policy sections needing review

1 (operator), 6 (AI reading), 7 (legal basis), 8 (administrator access), 9 (processors and transfers), 11 (retention), 12 (deletion and export), 13 (rights and complaints), 14 (under-18s), 15 (breach notice). The lawyer should also confirm how and when India's Digital Personal Data Protection Act 2023 and its 2025 Rules apply; secondary sources put the main notice and consent duties in May 2027.

## Only the operator can supply

The public name is set: **GradTools — Independent Student Project** (`PRODUCT_NAME`). It is a project name, not a company.

- [x] Name of the operator (`OPERATOR_NAME`): Salman Kadalgi, supplied 2027-01-02
- [x] A public contact address (`CONTACT_ADDRESS`): support.gradtools@gmail.com
- [ ] Publication dates (`effectiveDate`) and final version numbers without `-draft`

## Statements corrected, with the evidence

| Earlier statement | What the code does |
|---|---|
| Without an account, nothing is sent anywhere | Vercel serves pages, notices and reference data; Clerk is contacted before sign-in |
| Synced data is readable only by your own account | Other users are blocked by row-level security; database administrators are not |
| Signing in uploads nothing | No academic records, but the first request creates an `accounts` row (`db/cloud.ts`, `withUser`) |
| Documents are read locally | Unless Read with AI is on (`routes/documents.ts`) |
| The profile is stored only on this device | It syncs (`student_profiles`) |
| My Degree: everything here stays on this device | Semesters and results sync |
| The export is everything the servers hold | It omits support records, notices, Terms acceptance and Clerk data (`routes/me.ts`) |

## Product gaps found, and where each stands

Changed on the branch `draft/terms-and-privacy` only. Nothing is merged, deployed or applied to a database.

| Gap | Now | Still to decide |
|---|---|---|
| A deleted synced record kept its content | Fixed. The row is erased and a line without content stays (migration 0015) | Is keeping that line until account deletion acceptable? Applying 0015 erases rows already hidden, for good |
| AI reading checked only for a session | Fixed. The server requires accepted Terms and agreement to the AI notice, each time it is turned on | Is the notice adequate? Should each agreement be recorded? It is not kept today. Is a parent needed for under-18s? |
| A signed-in user who had accepted was asked again | Fixed. The account's record is checked first | None |
| Nothing deletes inactive accounts | Unchanged. A read-only audit and a [proposal](RETENTION_PROPOSAL.md) exist | The whole policy |
| The Privacy Policy version a user saw is not recorded | Unchanged | Is a record needed, or is the notice enough? |

An old copy still on another device is not erased by a deletion. That device removes it at its next sync, or keeps it and says so if it was edited there. It cannot be uploaded again.

## The acceptances already on staging

Three accounts hold one acceptance each, all of version 1.0.0. None counts for a later version: acceptance is matched on the exact version, so each account will be asked again.

| Account | Account entry created (UTC) | Accepted (UTC) |
|---|---|---|
| First test account | 2026-10-10 14:50:07 | 14:50:24, 17 seconds later |
| Account A | 2026-12-25 10:49:18 | The same moment |
| Account B | 2026-12-25 10:51:01 | The same moment |

**What the evidence supports.** Every version of the code was searched, in every branch. One place in the app sends an acceptance: the button on the Terms page, which works only after the box is ticked. The box starts empty. No sign-in step, database rule, script or test tool writes one to staging. For A and B, equal times mean the acceptance was the account's first request, which fits signing up and then pressing the button.

**What Clerk's history adds.** Read on 2026-12-25, changing nothing. Accounts A and B were made through the ordinary sign-up page in a desktop browser, with the bot check passed, and not by an administrator or an API call. The acceptances came about 7 and 6 seconds after each first session began. Clerk keeps this history for 7 days, so it does not cover the first account.

**What none of it can show.** Who ticked the box, or whether the Terms were read. The person who created the accounts cannot confirm it either.

**Status of A and B: provenance unverified.** Do not use either 1.0.0 record as evidence of consent. The rows have not been created, changed or deleted by this review. The first test account's origin has not been checked.

## Browser-local and account acceptance

| | Browser-local | Account |
|---|---|---|
| Made when | Accepting while signed out; also after a confirmed signed-in acceptance | Accepting while signed in |
| Stored in | `localStorage`, key `gradtools:v1:terms-accepted` | `terms_acceptances` in the staging or production database |
| Holds | Version only | Account ID, version, time |
| Scope | One browser profile and one web address | The account, everywhere |
| Used for | Skipping the first-run Terms screen | Allowing sync |
| Repeated | Overwrites the same entry | Keeps the original row; primary key is (account, version) |

A Preview has its own web address, so each one starts without a browser entry. The Terms page now offers sign-in first, and after sign-in it checks the account:

- the account has accepted this exact version: go on to the app; nothing is recorded again
- it has not, or accepted another version: show the Terms, box empty
- the check fails: show the Terms; not knowing is never treated as accepted

Terms and Privacy Policy have separate version numbers. Changing the policy does not ask anyone to accept the Terms again.
