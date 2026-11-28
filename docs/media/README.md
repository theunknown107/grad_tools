# Media

Screenshots and screen recordings of the running GradTools web app, used by the
root README. Nothing here is a mock-up: every image was captured from the app
built from this repository (`apps/web`), served locally and driven with
Playwright.

## The data shown is synthetic

Every screen shows an invented student, **Demo Student**, at **Demo Institute of
Technology**:

- CSBS programme, 2022 scheme, currently in semester 5, no USN recorded.
- Course codes, titles and credits are rows from the app's own bundled 2022
  catalogue (`packages/vtu-catalogue`): the CSE-stream first year for semesters
  1–2 (the stream VTU assigns CSBS to) and CSBS for semesters 3–5.
- Every grade, mark, attendance count, timetable slot and room is invented.
- The import demonstration reads an invented result card built the same way as
  the repository's test fixtures (`apps/web/test/fixtures/office/make-fixtures.mjs`).
  Its seat number, `1XX24CB001`, is deliberately not a valid VTU seat number.

No real student record, name, USN, credential, token, private URL or database
detail appears in any image.

The app's clock was fixed at Monday 7 September 2026, 10:15, so the "today"
views show a teaching day.

## Screenshots

Desktop captures are 1440 × 900 CSS pixels at 2× (saved at 2880 × 1800). Phone
captures are 390 × 844 at 3×, saved at 780 px wide. Each page was given 2.5
seconds after loading so charts and entrance animations had finished. Light
theme unless marked dark; the dark captures use the app's own dark appearance
setting.

| File | What it shows |
| --- | --- |
| `screenshots/dashboard-desktop.webp` | Dashboard: CGPA, percentage with its clause, credits, backlogs, attendance, SGPA progression and grade distribution |
| `screenshots/dashboard-desktop-dark.webp` | The same dashboard in the dark theme |
| `screenshots/dashboard-mobile.webp` | Dashboard on a phone, with the bottom navigation |
| `screenshots/results.webp` | Results overview: CGPA, credits, courses passed, backlogs and each semester's SGPA |
| `screenshots/result-details.webp` | Semester 4: SGPA, credits, grade points and the course table |
| `screenshots/academics.webp` | SGPA & CGPA: cumulative CGPA, CGPA progression and SGPA history |
| `screenshots/academics-dark.webp` | The same page in the dark theme |
| `screenshots/attendance.webp` | Attendance: the 85% rule (22OB 3.7), overall figures and today's classes |
| `screenshots/attendance-mobile.webp` | Attendance on a phone |
| `screenshots/timetable.webp` | Weekly timetable, Monday to Saturday |
| `screenshots/backlogs.webp` | My Degree: semester progression, semester history and backlog standing |
| `screenshots/profile.webp` | Academic profile: identity fields and academic snapshot |

## Demonstrations

Recorded at a 1280 × 800 viewport, converted to GIF at 1100 px wide with an
FFmpeg palette (112 colours). The pointer is an overlay drawn only in the
recording browser so the viewer can follow it; it is not part of the app. Long
recordings were played back slightly faster (noted below) to stay near
10–12 seconds.

| File | Workflow | Length | Notes |
| --- | --- | --- | --- |
| `demos/result-import.gif` | Results (semesters 1–3) → Add document → select a result card → read on the device → review 8 courses → confirm → semester 4 saved | 11.4 s | 10 fps, about 1.6× speed. Seeded without a semester 4 result, because the app correctly refuses to overwrite a saved semester; until the import, the Results page says CGPA is unavailable for that reason |
| `demos/attendance-management.gif` | Attendance → mark the class on now as attended → figures update → Undo restores them | 11.3 s | 12 fps, real time |
| `demos/academic-performance.gif` | Results → semester 4 → SGPA & CGPA → formula tooltip citing 22OB 6.6 → calculator's "How it works" with 22OB 6.7 | 12.3 s | 12 fps, 1.55× speed |
| `demos/timetable-navigation.gif` | Timetable week view → day view → Wednesday → back to week | 11.3 s | 12 fps, 1.15× speed |

## Brand

The logo is `apps/web/src/brand/gradtools-logo.png`, the asset the app's header,
launch splash and Android icons use. The README shows
`apps/web/public/gradtools-favicon.png`, the 256 px copy the app's icon script
(`apps/web/scripts/android-icons.mjs`) generates from it. No copy is kept here,
so there is one source. `apps/web/src/brand/gradtools-mark.svg` is an older
vector mark that the app no longer uses (`apps/web/test/brand-monochrome.test.ts`
checks that no surface references it); do not use it for branding.

## Regenerating

The capture scripts are not committed. To reproduce: build the web app
(`pnpm build`), serve `apps/web/dist`, seed the synthetic student into
IndexedDB as `tests/visual-qa-seeded.mjs` does, accept the current terms
version in `localStorage`, and capture with Playwright at the sizes above.
