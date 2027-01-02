# Changelog

Notable changes, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Earlier history is in
the git log; there is no detailed record for releases before this file was
added.

## Unreleased

### Fixed

- Exam and calendar countdowns use the date where the student is. Between
  midnight and 5:30 am in India they used the previous day.

### Added

- MIT licence.
- Security policy, contributing guide, support page, issue templates
  (including an academic-rule correction template) and a pull request template.
- CodeQL and dependency-review workflows; Dependabot for npm, GitHub Actions
  and Docker.
- Architecture diagrams drawn from the code on `master` (`docs/architecture`).
- Product and research dossier (`docs/pitch`): feature baseline, register of
  official VTU documents, rule-to-code mapping, literature review, roadmap. The
  product documents describe the release-candidate line at `148046d`.
- Screenshots and short GIF recordings of the running app with an invented
  demo student (`docs/media`), captured from `148046d`.

### Changed

- CI actions pinned to commit SHAs.
- CI takes the pnpm version from `packageManager` only.
- README status, documentation and licence sections updated.

### Fixed

- The date picker opens on the month of the selected date, not the current
  month.

## v1.0.0

The `v1.0.0` tag is on the release-candidate line, not in `master`'s history;
see `git log v1.0.0`.
