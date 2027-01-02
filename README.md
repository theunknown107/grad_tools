# GradTools

GradTools helps students at Visvesvaraya Technological University (VTU) keep their results,
SGPA and CGPA, attendance and timetable in one place. It is a web app, with an Android version
built from the same code.

It is an independent student project, not affiliated with or endorsed by VTU. For official
results and regulations, use VTU's own website.

<p>
  <img src="docs/media/screenshots/2027-01-dashboard.webp" alt="GradTools dashboard for an invented student">
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/media/screenshots/2027-01-results.webp" alt="Results page for an invented student"></td>
    <td width="50%"><img src="docs/media/screenshots/2027-01-attendance.webp" alt="Attendance page for an invented student"></td>
  </tr>
</table>

Screenshots: 2 January 2027, with an invented student. [More pictures](docs/media/README.md), from an
older version.

## What it does

- **Results:** type them in, or read them from a PDF, photo, Office file or saved web page. Reading
  happens on the device, can make mistakes, and nothing is saved until the student checks it.
- **SGPA, CGPA and percentage:** calculated by fixed rules that name the VTU regulation clause they
  come from. Where a regulation does not say what to do, GradTools says so and gives no figure.
- **Attendance:** how each course stands against the 85% rule, and how many classes can be missed.
- **Timetables:** weekly classes, and exam dates.
- **VTU notices:** a copy built into the app, not a live feed.
- **Backup:** save everything to a file and restore it later.

Version 1 has no accounts. Records stay in the browser or on the phone. Sign-in and sync are in the
code but switched off.

## Status

Not released yet. The Terms and Privacy Policy are drafts awaiting details and legal review, and the
website currently online is an older version than this code.
[What is still open](docs/operations/ACCOUNT_FREE_V1.md#still-open-before-launch).

## Run it

You need Node.js 22 or newer and pnpm 10.

```bash
pnpm install
pnpm --filter @gradtools/web dev   # http://localhost:5173
```

Nothing else is needed for version 1: no database, server or keys. `pnpm verify` runs every check
(format, lint, types, build, tests). The database tests need PostgreSQL:
[how to set it up](services/api/README.md). For the Android app, see
[the Android guide](docs/specs/48_STAGING_AND_ANDROID.md).

## Where things are

| Folder                             | What is in it                                                  |
| ---------------------------------- | -------------------------------------------------------------- |
| `apps/web/`                        | The app, and its Android project in `apps/web/android/`        |
| `packages/academic-rules/`         | Every academic calculation, with no dependencies               |
| `packages/vtu-catalogue/`          | VTU schemes and courses                                        |
| `packages/shared-types/`           | Types and validation shared by the app and the API             |
| `services/api/`, `api/`            | The API, and its Vercel entry point. Version 1 does not use it |
| `services/parser-python/`, `rust/` | Document-reading experiments the app does not use              |
| `tests/`                           | Checks that run the built app in a browser                     |
| `tools/`                           | Database and research scripts                                  |
| `docs/`                            | Documents: [start at the index](docs/README.md)                |

## Contributing and help

[Contributing](.github/CONTRIBUTING.md) · [Getting help](.github/SUPPORT.md) ·
[Reporting a security problem](.github/SECURITY.md) · [Changelog](docs/CHANGELOG.md)

Licence: [MIT](LICENSE). Dependencies, fonts, icons and the text-reading engine keep their own licences.
