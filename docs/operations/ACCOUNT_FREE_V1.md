# Account-free V1: audit and test results

Tested on 2026-12-26 on the local branch `feat/account-free-v1`. Not pushed, merged or deployed.
Synthetic data only.

## What was wrong

| Found | Now |
| --- | --- |
| The Vercel production project still has Supabase sign-in keys. A production build of this line would have offered sign-up against the production database. | Accounts are off unless `VITE_ACCOUNTS=on`. The keys are ignored and the page's security policy does not allow the sign-in hosts. |
| After the Terms, a new student was sent to a sign-in page that said accounts were not available. | The app opens. |
| Settings, the landing page, setup and profile offered sign-in, sync and AI reading. | That wording and those links appear only in a build with accounts. |
| Help & Support needed a signed-in user, so reports never went anywhere and the list stayed on "Loading…". | Reports go by email to a support address, with a copy button. The address is support.gradtools@gmail.com. |
| Marking a class with no current semester set was refused, with no way to set one. | The message has a "Set semester" button. |
| Records saved under an earlier account would have disappeared without a word. | The dashboard says they are still on the device. This version cannot open them. |
| A semester page with no result had no main heading for screen readers. | It has one. |
| Subjects, notices, colleges and branches were requested from a server V1 does not have. The subject request carried scheme, branch and semester. | V1 makes no server requests. |
| The Terms and Privacy Policy described accounts, sync and AI. | V1 has its own short drafts, marked "Draft — not in force". They are shown once. Nobody is asked to accept them and no acceptance is stored. |
| A push to the production branch would have published draft legal text. | A production build stops with an error while they are drafts. |

## What was tested

The build had leftover Supabase and Clerk keys and an API address. It ignores all of them.

| Check | Browser | Result |
| --- | --- | --- |
| `account-free-qa`: new device, draft Terms, 25 screens, removed screens, requests, marking a class and reloading | Obscura | phone 139 of 139, desktop 139 of 139 |
| `account-free-network-audit`: every request while records are entered, imported, opened and backed up | Chrome only | 45 of 45 |
| `local-backup-qa`: save, damaged files refused, restore | Chrome only | 8 of 8 |
| `ocr-qa`: result cards read from pictures | Chrome only | 23 of 23 |
| `import-workflow-qa`: several documents to saved results, SGPA, CGPA and dashboard | Chrome only | 99 checks, no problems, then its known stop at attendance |
| Web unit tests | none | 2,025 of 2,025 |
| Production build with draft legal text | none | Refused, with and without accounts |

Chrome is needed for the middle four because Obscura cannot choose files (docs/specs/56). What the audit found
is in [legal/V1_NETWORK_AUDIT.md](../legal/V1_NETWORK_AUDIT.md).

## Still open before launch

1. **Support mailbox.** support.gradtools@gmail.com is set in the app. Still to do: turn on 2-Step
   Verification and send a test email. See [SERVICE_ACCOUNTS.md](SERVICE_ACCOUNTS.md).
2. **Terms and Privacy Policy.** Postal address if required, legal review and publication:
   [legal/V1_REVIEW_CHECKLIST.md](../legal/V1_REVIEW_CHECKLIST.md).
3. **Notices.** The list is the copy built into the app, captured on 22 November 2026. The page says so
   and points to vtu.ac.in. It changes only with a new release.
4. **Offline.** The app has no offline copy of itself. Opening or reloading the website needs a
   connection. Records already on the device are not affected.
5. **Not tested:** a real phone, iPhone Safari, Firefox, the Android app and real student documents.
