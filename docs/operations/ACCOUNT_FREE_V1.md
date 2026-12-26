# Account-free V1: audit and test results

Tested on 2026-12-26 on the local branch `feat/account-free-v1`. Not pushed, merged or deployed.
Synthetic data only.

## What was wrong

| Found | Now |
| --- | --- |
| The Vercel production project still has Supabase sign-in keys. A production build of this line would have offered sign-up against the production database. | Accounts are off unless `VITE_ACCOUNTS=on`. The keys are ignored and the page's security policy does not allow the sign-in hosts. |
| After the Terms, a new student was sent to a sign-in page that said accounts were not available. | The app opens. |
| Settings, the landing page, setup and profile offered sign-in, sync and AI reading. | That wording and those links appear only in a build with accounts. |
| Help & Support needed a signed-in user, so reports never went anywhere and the list stayed on "Loading…". | It uses the report form that needs no account. The form still needs a server (see below). |
| Marking a class with no current semester set was refused, with no way to set one. | The message has a "Set semester" button. |
| Records saved under an earlier account would have disappeared without a word. | The dashboard says they are still on the device. This version cannot open them. |
| A semester page with no result had no main heading for screen readers. | It has one. |

## What was tested

The build had synthetic Supabase and Clerk keys, and its API answered 503 to everything, as a
production deployment would today.

| Check | Browser | Result |
| --- | --- | --- |
| `account-free-qa`: new device, Terms, 23 screens on phone and desktop, removed screens, requests, marking a class and reloading | Obscura and Chrome | 251 of 251 in each |
| `local-backup-qa`: save, damaged files refused, restore | Chrome only | 8 of 8 |
| `ocr-qa`: result cards read from pictures | Chrome only | 23 of 23 |
| `import-workflow-qa`: several documents to saved results, SGPA, CGPA and dashboard | Chrome only | 99 checks, no problems, then its known stop at attendance |
| Web unit tests | none | 2,022 of 2,022 |

Chrome is needed for the middle three because Obscura cannot choose files (docs/56). No request left
the app's own address in either browser.

## Still open before launch

1. **Problem reports.** The form needs the API and its database, which production does not have. Without
   them a report fails with an error. Either connect a database for reports or show a contact address.
2. **Notices.** Without the API the list is the copy built into the app, captured on 22 November 2026.
   The page says so, but it will not update.
3. **Terms and Privacy Policy.** Every new student must accept the Terms, and both are still drafts with
   placeholders. They also describe accounts, sync and AI reading, which V1 does not have.
4. **Offline.** The app has no offline copy of itself. Opening or reloading the website needs a
   connection. Records already on the device are not affected.
5. **Not tested:** a real phone, iPhone Safari, Firefox, the Android app and real student documents.
