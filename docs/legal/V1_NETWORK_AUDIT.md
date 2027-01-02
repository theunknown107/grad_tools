# V1 network audit

What the account-free V1 sends while a student uses it, checked on 2026-12-26 before the V1 Privacy
Policy was written to say so. Local branch `feat/account-free-v1`, synthetic records only.

## Result

In the recorded runs (443 and 48 requests, 45 of 45 checks) the app sent no academic record, document, name or USN. Every request was a plain
download of the app's own files from its own address.

That is not the same as "nothing ever leaves the device", so the drafts do not say that. The host still
receives connection data, and a student can move records themselves by email, backup file, print or copy.

## How it was checked

[account-free-network-audit.mjs](../../tests/account-free-network-audit.mjs) uses the production build in
Chrome with a made-up student. It types a name and USN, imports and saves a PDF result and a timetable,
reads a photo and a Word file, opens 20 pages and saves a backup. The name, USN and course codes carry
markers. Requests are recorded by the browser and again by the local server, with their headers and
bodies. The build had leftover Clerk and Supabase keys and an API address, which it must ignore.

The run fails if it sees another host, a request that is not a GET, a request body, an API call, a live
connection, a cookie, a service worker, a blocked request, or a marker in an address, header or body. It
also fails if the marked records were not really saved.

Chrome was used because Obscura cannot choose files or save downloads. The walkthrough in
[account-free-qa.mjs](../../tests/account-free-qa.mjs), which checks for API calls and other hosts, runs
in Obscura and also marks attendance.

## What the host receives

| Item | Detail |
| --- | --- |
| Address of the page or file | Some show a semester: `/results/4`, `/results/statement?semester=4`. They are sent when a page is opened directly or reloaded, and as the referring page when its files load |
| Which files | The photo reader is downloaded on first use, so the host can tell that a photo was read, not what was in it |
| Browser headers | Browser and system type, language, and the standard fetch headers |
| IP address and time | Part of any connection. Not visible in a local run |

Vercel says it also derives a location from the IP address
([privacy notice](https://vercel.com/legal/privacy-notice)).

## Third parties

| Integration | In V1 |
| --- | --- |
| Vercel | Hosts the site. The only company the app contacts by itself |
| Clerk, Supabase, AI reader | Not contacted. The page's security policy (`connect-src 'self' blob: data:`) blocks them |
| GradTools API | Not called |
| Analytics, adverts, error reporting | None in the code |
| Fonts, icons, photo reader | Served from the site itself |
| VTU and other websites | Links the student presses. No record or USN is added, and the referring address is withheld |
| Email | The student's own email app, only if they send the message |

## What was changed because of the audit

Before this, a build with a server address asked for subjects with the student's scheme, branch and
semester, and for notices, colleges and branches. V1 has no server, so it no longer makes any of these
requests, even if an address is set (`apiConfigured()` in `apps/web/src/repositories/reference.ts`).

## What is stored on the device

IndexedDB holds the profile, results, attendance, timetable, exams, calendars and settings, unencrypted.
Local storage holds small settings and notes such as the theme and that the first screen was seen.
Exam timetable imports keep the file's name. No document is kept.

## What this cannot show

- What the browser, its extensions, keyboard or operating system send, such as browser sync or cloud
  copies of the downloads folder
- What Vercel adds, logs or keeps. The live site was only checked for its response headers: no cookie and
  no analytics header
- The Android app, Safari and Firefox
- Later versions. Run the audit again on the build to be released
