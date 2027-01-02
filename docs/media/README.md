# GradTools media gallery

Screenshots and screen recordings of the running GradTools web app. Nothing here
is a mock-up: every image was captured from the application, served locally and
driven with Playwright. Select any thumbnail to open the full-size image.

## Source revision

The three `2027-01-*` pictures in the [root README](../../README.md) were taken on 2 January 2027
from `master` at `9430a4b`, with an invented student, by a local copy of `tests/visual-qa-seeded.mjs`.
Everything else on this page is older:

All media were captured from the GradTools application at revision
[`148046d`](https://github.com/theunknown107/grad_tools/commit/148046d) (27 November
2026), on the development line that followed the milestone described in the
[root README](../../README.md). Some screens shown here, such as document import
and the account pages, come from that later work and may not exist in the code on
this branch.

## The data shown is synthetic

Every screen shows an invented student, **Demo Student**, at **Demo Institute of
Technology**:

- CSBS programme, 2022 scheme, currently in semester 5, no USN recorded.
- Course codes, titles and credits are rows from the app's bundled 2022
  catalogue: the CSE-stream first year for semesters 1–2 (the stream VTU assigns
  CSBS to) and CSBS for semesters 3–5.
- Every grade, mark, attendance count, timetable slot and room is invented.
- The import demonstration reads an invented result card built the same way as
  the application's test fixtures. Its seat number, `1XX24CB001`, is deliberately
  not a valid VTU seat number.

No real student record, name, USN, credential, token, private URL or database
detail appears in any image. The app's clock was fixed at Monday 7 September
2026, 10:15, so the "today" views show a teaching day.

## Desktop screenshots

Captured at 1440 × 900 CSS pixels at 2× (files are 2880 × 1800), light theme,
2.5 seconds after each page loaded so charts and animations had finished.

<table>
  <tr>
    <td width="50%"><a href="screenshots/dashboard-desktop.webp"><img src="screenshots/dashboard-desktop.webp" alt="Dashboard: CGPA 8.40, percentage 84.0% labelled CGPA × 10 (22OB 6.7), credits, backlogs, attendance, SGPA progression and grade distribution"></a><br><a href="screenshots/dashboard-desktop.webp"><code>dashboard-desktop.webp</code></a><br><sub>Dashboard with academic standing and charts</sub></td>
    <td width="50%"><a href="screenshots/results.webp"><img src="screenshots/results.webp" alt="Results overview: CGPA, credits earned, courses passed, backlogs and four completed semesters"></a><br><a href="screenshots/results.webp"><code>results.webp</code></a><br><sub>Results overview, every semester in one record</sub></td>
  </tr>
  <tr>
    <td><a href="screenshots/result-details.webp"><img src="screenshots/result-details.webp" alt="Semester 4: SGPA 8.58, 19 credits, grade points and the course table with internal, external and total marks"></a><br><a href="screenshots/result-details.webp"><code>result-details.webp</code></a><br><sub>One semester, course by course</sub></td>
    <td><a href="screenshots/academics.webp"><img src="screenshots/academics.webp" alt="SGPA and CGPA: cumulative CGPA 8.40, CGPA progression and SGPA history"></a><br><a href="screenshots/academics.webp"><code>academics.webp</code></a><br><sub>SGPA &amp; CGPA, credit-weighted</sub></td>
  </tr>
  <tr>
    <td><a href="screenshots/attendance.webp"><img src="screenshots/attendance.webp" alt="Attendance: the 85% rule from 22OB 3.7, overall attendance and today's classes with Attended, Missed and Cancelled"></a><br><a href="screenshots/attendance.webp"><code>attendance.webp</code></a><br><sub>Attendance against the 85% rule</sub></td>
    <td><a href="screenshots/timetable.webp"><img src="screenshots/timetable.webp" alt="Weekly timetable, Monday to Saturday, with course names, codes, times and rooms"></a><br><a href="screenshots/timetable.webp"><code>timetable.webp</code></a><br><sub>Weekly timetable</sub></td>
  </tr>
  <tr>
    <td><a href="screenshots/backlogs.webp"><img src="screenshots/backlogs.webp" alt="My Degree: semester progression S1 to S8, semester history and backlog standing"></a><br><a href="screenshots/backlogs.webp"><code>backlogs.webp</code></a><br><sub>Semester progression and backlogs</sub></td>
    <td><a href="screenshots/profile.webp"><img src="screenshots/profile.webp" alt="Academic profile: identity fields and academic snapshot"></a><br><a href="screenshots/profile.webp"><code>profile.webp</code></a><br><sub>Academic profile</sub></td>
  </tr>
</table>

## Mobile screenshots

Captured at 390 × 844 CSS pixels at 3×, saved at 780 px wide.

<table>
  <tr>
    <td width="50%"><a href="screenshots/dashboard-mobile.webp"><img src="screenshots/dashboard-mobile.webp" alt="Dashboard on a phone with the bottom navigation bar" width="260"></a><br><a href="screenshots/dashboard-mobile.webp"><code>dashboard-mobile.webp</code></a><br><sub>Dashboard on a phone</sub></td>
    <td width="50%"><a href="screenshots/attendance-mobile.webp"><img src="screenshots/attendance-mobile.webp" alt="Attendance on a phone: the 85% rule and today's classes" width="260"></a><br><a href="screenshots/attendance-mobile.webp"><code>attendance-mobile.webp</code></a><br><sub>Attendance on a phone</sub></td>
  </tr>
</table>

## Light and dark themes

The same pages in the app's light and dark appearances. The dark captures use
the app's own dark appearance setting.

<table>
  <tr>
    <td width="50%"><a href="screenshots/dashboard-desktop.webp"><img src="screenshots/dashboard-desktop.webp" alt="Dashboard, light theme"></a><br><a href="screenshots/dashboard-desktop.webp"><code>dashboard-desktop.webp</code></a> (light)</td>
    <td width="50%"><a href="screenshots/dashboard-desktop-dark.webp"><img src="screenshots/dashboard-desktop-dark.webp" alt="Dashboard, dark theme"></a><br><a href="screenshots/dashboard-desktop-dark.webp"><code>dashboard-desktop-dark.webp</code></a> (dark)</td>
  </tr>
  <tr>
    <td><a href="screenshots/academics.webp"><img src="screenshots/academics.webp" alt="SGPA and CGPA, light theme"></a><br><a href="screenshots/academics.webp"><code>academics.webp</code></a> (light)</td>
    <td><a href="screenshots/academics-dark.webp"><img src="screenshots/academics-dark.webp" alt="SGPA and CGPA, dark theme"></a><br><a href="screenshots/academics-dark.webp"><code>academics-dark.webp</code></a> (dark)</td>
  </tr>
</table>

## Animated workflow demonstrations

Recorded at a 1280 × 800 viewport and converted to GIF at 1100 × 688 with an
FFmpeg palette (112 colours). The pointer is an overlay drawn only in the
recording browser so the viewer can follow it; it is not part of the app.
Longer recordings were played back slightly faster, as noted, to stay near
10–12 seconds. Select a name to open the recording.

| Demonstration | Workflow | Length |
| --- | --- | --- |
| [`result-import.gif`](demos/result-import.gif) | Results (semesters 1–3) → Add document → select a result card → read on the device → review 8 courses → confirm → semester 4 saved. Seeded without a semester 4 result, because the app refuses to overwrite a saved semester; until the import, the Results page says CGPA is unavailable for that reason. 10 fps, about 1.6× speed | 11.4 s |
| [`attendance-management.gif`](demos/attendance-management.gif) | Attendance → mark the class on now as attended (Theory of Computation, 78.6% → 79.1%) → Undo restores it. 12 fps, real time | 11.3 s |
| [`academic-performance.gif`](demos/academic-performance.gif) | Results → semester 4 → SGPA &amp; CGPA → formula tooltip citing 22OB 6.6 → the calculator's "How it works" with 22OB 6.7. 12 fps, 1.55× speed | 12.3 s |
| [`timetable-navigation.gif`](demos/timetable-navigation.gif) | Timetable week view → day view → Wednesday → back to the week. 12 fps, 1.15× speed | 11.3 s |

## Regenerating

The capture scripts are not committed. To reproduce at revision `148046d`: build
the web app, serve `apps/web/dist`, seed the synthetic student into IndexedDB as
`tests/visual-qa-seeded.mjs` does, accept the current terms version in
`localStorage`, and capture with Playwright at the sizes above.
