# Terms and Privacy Policy: review status

**Status on 2026-12-25: draft. Not published, not in force, not reviewed by a lawyer.**

| Document | Draft | Source |
|---|---|---|
| Terms & Conditions | 2.0.0-draft.1 (replaces 1.0.0) | `packages/shared-types/src/terms.ts` |
| Privacy Policy | 1.0.0-draft.1 (first) | `packages/shared-types/src/privacy.ts` |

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

- [ ] Legal name of the operator (`OPERATOR_NAME`)
- [ ] A public contact address (`CONTACT_ADDRESS`)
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

## Gaps in the product, not only in the wording

1. A deleted synced record keeps its content in the database, marked `deleted_at`, until the account is deleted. Decide on a purge period.
2. AI reading checks for a session but not for accepted Terms (`routes/documents.ts`).
3. The first-run screen checks only the browser entry, so a signed-in user who has already accepted is asked again. See below.
4. Nothing deletes inactive accounts, although `docs/12` planned to.
5. The Privacy Policy version a user saw is not recorded.

## Browser-local and account acceptance

| | Browser-local | Account |
|---|---|---|
| Made when | Accepting while signed out; also after a confirmed signed-in acceptance | Accepting while signed in |
| Stored in | `localStorage`, key `gradtools:v1:terms-accepted` | `terms_acceptances` in the staging or production database |
| Holds | Version only | Account ID, version, time |
| Scope | One browser profile and one web address | The account, everywhere |
| Used for | Skipping the first-run Terms screen | Allowing sync |
| Repeated | Overwrites the same entry | Keeps the original row; primary key is (account, version) |

A Preview has its own web address, so each one starts without a browser entry. That is why an account can have a server record while a Preview still shows the Terms.
