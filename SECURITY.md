# Security policy

## Reporting a vulnerability

Please report security problems privately, not in a public issue.

1. Open the repository's **Security** tab and choose **Report a vulnerability**.
2. If that button is not shown, open a public issue titled "Security contact
   request" with no technical details, and a maintainer will reply with a
   private channel.

Include what you found, how to reproduce it, and what an attacker could do with
it. Do not include real student data, credentials or tokens in a report; a
synthetic example is enough.

We aim to acknowledge a report within 7 days and to agree a disclosure date with
you once a fix is ready.

## Supported versions

Only the latest release of the web app and the Android build made from it
receive fixes. Older APKs are not patched.

## Scope

In scope: this repository's web app (`apps/web`), API (`services/api`), shared
packages, CI workflows and Android project.

Out of scope: third-party services GradTools uses (Clerk, Supabase, Render,
Vercel, VTU websites). Report those to their owners. Automated scanner output
without a demonstrated impact, and denial-of-service by volume, are also out of
scope.

## Handling of student data

GradTools is local-first: academic records stay on the device unless the student
signs in and turns on sync. Test fixtures in this repository must be synthetic.
If you find real personal data in the repository or its history, report it
through the process above rather than opening an issue that repeats it.
