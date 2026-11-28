# Changelog

Notable changes, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Earlier history is in
the git log; there is no detailed record for releases before this file was
added.

## Unreleased

### Added

- MIT licence.
- Security policy, contributing guide, support page, issue templates
  (including an academic-rule correction template) and a pull request template.
- CodeQL and dependency-review workflows; Dependabot for npm, GitHub Actions and
  Docker.
- Architecture diagrams drawn from the current code (`docs/architecture`).
- Product and research dossier (`docs/pitch`): feature baseline, register of
  official VTU documents, rule-to-code mapping, literature review, roadmap.
- Screenshots and short GIF recordings of the running app with an invented
  demo student (`docs/media`), and a README built around them.

### Changed

- CI actions pinned to commit SHAs.
- README rewritten to match what the code does today.

### Fixed

- `tests/visual-qa-seeded.mjs` now seeds terms acceptance. Before this, every
  route rendered the terms gate and the sweep reported clean without checking
  any other page.

## v1.0.0

Tagged earlier; see `git log v1.0.0`.
