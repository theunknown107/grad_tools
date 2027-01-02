# Contributing to GradTools

Thanks for helping. This file covers setup, the checks a change must pass and
the rules specific to this project.

## Setup

Requirements: Node.js 22 or newer and pnpm 10 (the exact version is pinned in
`package.json` under `packageManager`; `corepack enable` picks it up).

```sh
pnpm install --frozen-lockfile
pnpm --filter @gradtools/web dev   # web app
```

Copy `.env.example` to `.env` only if you need the API or sign-in locally. The
web app runs without any of them in local-only mode.

## Before opening a pull request

```sh
pnpm verify   # format check, lint, typecheck, tests, build
```

CI runs the same command. A pull request that fails it will not be merged.

- Keep a change to one concern. Small pull requests get reviewed faster.
- Format only the lines you changed. Do not run `prettier --write` over files
  you did not otherwise touch; it produces large unrelated diffs.
- Add or update a test when you change behaviour, especially in
  `packages/academic-rules` and the import parsers.
- Use [Conventional Commits](https://www.conventionalcommits.org/) prefixes
  (`feat:`, `fix:`, `docs:`, `chore:`, `test:`, `ci:`), as the existing history
  does.

## Academic rules

Grade points, SGPA/CGPA, attendance thresholds and eligibility rules live in
`packages/academic-rules`. A change there must cite the official VTU regulation
or circular it implements (document title, scheme year and clause or page).
Rules that differ by scheme are keyed by scheme; do not change one scheme's rule
to fix another's.

## Data and privacy

- Never commit real student data: no real USNs, names, marks cards, result PDFs
  or timetable photos from a real class. Build fixtures from made-up values.
- Never commit secrets, `.env` files, keystores or signing configuration.
- The repository is public. Anything committed should be treated as published.

## Licence

By contributing you agree that your contribution is licensed under the
[MIT License](../LICENSE).
