# Security, privacy and reliability

> Describes the release-candidate line at `148046d`, not `master`. See
> [which code this describes](README.md#which-code-this-describes).

A summary for reviewers. The controls listed are the ones found in the code at
commit `148046d`; each points to where it lives. The full list, with
limitations, is section 6 of the [product baseline](gradtools-product-baseline.md).

## Privacy by default

- **Local-first.** Records are stored in IndexedDB on the device, scoped per
  account. Without sign-in, nothing about the student leaves the device.
- **Documents are read on the device.** pdf.js, ONNX Runtime and officeparser
  run in the browser. The OCR engine and model are served from GradTools' own
  origin, not a third-party CDN.
- **Sync is allowlisted.** Only listed fields sync (`SYNCED_FIELDS`). Computed
  figures are not stored over printed ones.
- **Optional AI reading.** Only for signed-in students who press "Read with AI".
  The first page goes to the API and then to a provider that must be free-tier
  and zero-data-retention. Neither the API nor the provider keeps it, and
  nothing is logged.
- **Export and delete.** `GET /api/v1/me/export` and `DELETE /api/v1/me`.

## Access control

- Clerk verifies sessions; the API trusts exactly one identity authority per
  deployment.
- Row-level security is enabled and forced on every student table, with the
  owner taken from the verified token. The API refuses to start if its database
  role can bypass RLS (`assertCloudRoleIsSafe`).
- Operator endpoints are absent unless a long operator token is configured.

## Web and API hardening

- A generated Content Security Policy with hashed inline scripts, and
  `frame-ancestors 'none'`.
- helmet headers, HSTS, an explicit CORS allowlist, request body limits, and
  per-route rate limits.
- Startup refuses unsafe configuration: a production build without a guarded
  `APP_ENV`, test sign-in keys in the release environment, or http origins.
- Outbound fetches go through a permission gate that refuses private addresses
  and any source whose terms have not been reviewed.

## Supply chain

- CI actions pinned to commit SHAs. Dependabot (grouped, capped), CodeQL and
  dependency review on pull requests.
- CI refuses commits containing secret patterns or tracked `.env` files.
- Android release builds must be signed and refuse web assets with source maps.

## Known limits

- Rate limits and realtime connection tracking are per instance in memory, so
  they assume one API instance.
- One shared operator token, not per-person operator accounts.
- No third-party security or accessibility audit yet.
- No privacy policy yet, and the terms need legal review.

Report vulnerabilities through [SECURITY.md](../../.github/SECURITY.md).
