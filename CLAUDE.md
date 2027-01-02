# GradTools

Start at `docs/ai/CONTEXT.md`. Open one step, read its contract and only the files it names.

@docs/ai/skills.md

`docs/ai/skills.md` holds the commands, boundaries, academic rules and sync invariants.
This file adds only what it does not say.

## Working here

- Read the code a change touches before editing, reuse what exists, and keep the
  diff small. Fix causes in the shared path, not in each caller.
- Preserve uncommitted work in every worktree. Commit messages and PR bodies
  carry no attribution trailers.
- Pushing, merging, deploying, changing hosted settings, or anything that costs
  money needs the owner's explicit approval. The operating budget is ₹0.
- The Supabase project `grad_tools` is production: never query, resume or
  migrate it.

## Standards

- **Types:** strict TypeScript, no `any`. Validate untrusted input with the zod
  schemas in `packages/shared-types`.
- **Database:** forward-only SQL migrations. Every student table has row-level
  security, and a test proves one student cannot read another's rows.
- **Errors:** API failures use `ApiError` with fixed wording. Never log
  documents, marks, USNs, tokens or connection strings.
- **Accessibility and mobile:** real labels and keyboard access; never state by
  colour alone; check 390px width.
- **Hosting:** Vercel (website and API function), Supabase PostgreSQL, Clerk. This is
  final; do not propose another host or database.
- **Student AI reader:** free OpenRouter models only, zero data retention
  required, reply validated and confirmed by the student. Do not swap provider.

## Done means

Format, lint, typecheck, build and the full suite pass with 0 skipped tests
(all four database URLs set), `pnpm audit --prod` is clean, and docs match the
code. Report failures and unverified steps as they are.

## Where things are documented

Hosting, cutover and recovery: `docs/architecture/`, `docs/operations/`. Security:
`docs/security/SECURITY_AND_PRIVACY.md`, `docs/specs/13`. Product evidence and
priorities: `docs/product/`. Decisions: `docs/specs/32`.
