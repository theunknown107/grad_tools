# Media

## Screenshots

| File | What it shows |
| --- | --- |
| [dashboard-desktop.webp](screenshots/dashboard-desktop.webp) | Dashboard at 1440 px, light theme |
| [sgpa-cgpa-desktop.webp](screenshots/sgpa-cgpa-desktop.webp) | SGPA & CGPA page at 1440 px |
| [attendance-phone.webp](screenshots/attendance-phone.webp) | Attendance page at 390 px (phone) |

**All data in these images is invented.** They were captured by
`tests/visual-qa-seeded.mjs`, which seeds a made-up semester-5 student ("Demo
Student") with made-up subject codes, grades and attendance counts, and pins the
clock to Monday 7 September 2026, 10:15. No real academic record was used.

The seed gives grades but no marks, so the dashboard shows "0 credits earned" and
says 24 courses could not be read as passed or failed. That is the app refusing
to guess, not a fault in the capture.

To regenerate (after `pnpm build`):

```sh
SCHEME=light OUT=.qa/light node tests/visual-qa-seeded.mjs
```

The harness writes every route at nine widths; pick from its output and convert
to WebP at 1440 px (desktop) or 390 px (phone) wide.
