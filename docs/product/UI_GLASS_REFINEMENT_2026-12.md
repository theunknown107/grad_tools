# Interface refinement, December 2026

What changed in the look and feel of the app, and how it was checked. The rules themselves are in
[the design system](../specs/05_UI_DESIGN_SYSTEM.md), section 5.26. No route, calculation, stored data or
feature changed, and no package was added for design.

## Before

Cards, menus and the top bar each drew their own version of glass, so a page mixed flat cards,
bordered cards and shadowed ones. The top bar ended in a hard line. The import page gave the same
weight to a finished upload box as to the marks a student had to check.

## Changes

| Area | Change |
| --- | --- |
| Cards and panels | One material: a soft sheen, a rim lit from the top left, one shadow. Cards no longer blur what is behind them. There is only a soft colour field there, and a page can hold twenty cards |
| Top bar | Glass that fades out below. Off on phones, where the bar scrolls away |
| Dark mono theme | Neutral smoked glass; the blue tint is gone |
| Import steps | One track with the current step raised. On a phone only the current step shows its name |
| Upload box | Shrinks to one line once a file is added, so the review comes first. Touch devices see "Choose a document or a photo" |
| Result and grade card review | Headed by what was found ("Semester 4 result, 4 courses read from card.png"). The red file icon and the green "0 resolved" badge are gone |
| Checking marks | The student's own page is shown next to the rows. Each doubtful row has a labelled "I checked this row". A doubtful grade card cannot be saved until the student says they compared it |
| Reading progress | Lines read so far, a working cancel, and failures announced to screen readers |
| Calendar review | Says so when no dates could be read, instead of only a disabled button |
| Tablet sidebar | 104 px instead of 88 px, so every name fits; it used to show "Dash…" and "Anno…" |
| Attendance and Notifications | The view switch fits its labels from tablet width up |
| Import page | States the real limits: photos 20 MB, PDFs 10 MB |

Components changed: `FileDropzone`, `ImportStepper`, `AppShell`, `DocumentImport`, `ResultReview`,
`ReviewCard`, `GradeCardReview` (new), `SourcePreview` (new), and the shared materials in
`styles/index.css`. Dialogs, menus and forms take the new rim and shadow from those materials.

Motion was left as it was, including its reduced-motion behaviour.
Reduced transparency and the app's own Glass setting still turn blur off.

## Checks

Built app, installed Chrome, light and dark, at 1440, 1280, 768, 390 and 360 px.

| Check | Before | After |
| --- | --- | --- |
| Sideways overflow, any screen and width | 0 | 0 |
| Console errors | 0 | 0 |
| axe: visible text missing from the name, per theme | 130 screens | 10 screens |
| axe: page behind an open menu, per theme | 6 | 6 |
| axe: contrast and other WCAG A and AA rules | 0 | 0 |

The tablet sidebar was fixed after that sweep; 768 and 1280 px were then swept again.
Import checks on the built app: 23 of 23 for pictures in light and in dark, and 99 of 99 for the
import workflow.

Before and after screenshots are on the owner's machine in `.qa/before` and `.qa/after`; they are
not committed.

## Known limits

- axe still reports the day buttons of the attendance calendar, and one button on Get VTU Result,
  as "visible text missing from the name". The day buttons say the full date.
- axe reports the page behind an open menu as a scroll area without keyboard access. The page is
  deliberately out of reach while a menu is open.
- No physical phone was used. Frame rate on a low-end Android phone was not measured.
