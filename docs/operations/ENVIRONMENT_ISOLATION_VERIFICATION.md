# Environment isolation: production and Preview

Checked on 2026-12-25. No secret value appears here; project references and web addresses are public.

| | Production | Preview |
| --- | --- | --- |
| Website | `dpl_xttK6VP7CF1NxDaAjuhiQjYDbM64`, redeployed 2026-12-25 by the owner. Same files as the 2026-11-22 build | `dpl_4VFno4NmadwdskYCtN2pcE3EK5RZ`, behind Vercel login |
| API | None | Same deployment and address, region `bom1`. Live, database connected |
| Supabase | `pvlplnasgufkedpozfhp` (`grad_tools`) | `rfemmvantfiumeexzags` (`grad-tools-staging`) |
| Clerk | None configured | Development instance, `pk_test_` key |
| Database credentials the API reads | None set | Three set, Preview scope only |

The API refuses to start if a Preview is given the production project or a live Clerk key, and
the reverse. That rule is in `services/api/src/vercel.ts` and has tests.

## Variables, by name and scope

| Scope | Names |
| --- | --- |
| Production only | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` |
| Preview only | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_CLERK_PUBLISHABLE_KEY`, `VITE_API_URL` (names Render; builds ignore it) |
| Preview, still to add | `GRADTOOLS_REFERENCE_DB_URL`, `SUPABASE_DB_URL`, `CLERK_SECRET_KEY` |
| All three scopes | 18 variables from an unused Neon integration. See "Found, not changed" below |

## Checked on the live Preview

| Check | Result |
| --- | --- |
| Client scripts (60 files, 8.3 MB) contain the production project, Render, a database string or a secret key | None found |
| The page may contact | Itself, staging Supabase and the development Clerk instance |
| `frame-ancestors 'none'` | Present |
| API without its secrets | 503 on every route. The response names nothing; the private log names the missing variable |
| Visitor without a Vercel login | Sent to the Vercel login page |
| Health, reference data, sign-in, 401s, two-account separation | **Not possible until the three secrets are set** |

## Old Previews that still name production

55 Previews, created from 2026-11-26 to 2026-12-18, were built before Preview moved to staging. Six
across that range were opened (`8vnwr8y23`, `hcu19dl34`, `jfudniltg`, `b1ufpofhd`, `c2w6k51cy`,
`ha4oe5rn9`), and all six carry the production project's address. The other 49 were built with the same
setting and were not opened one by one.

What they expose: the production address and its public key, the same two values the public production
website already shows. They hold no password. Row-level security protects the tables, and every one of
these Previews is behind the Vercel login. The risk is a tester using one by mistake and writing
to production. Deleting them needs the owner's approval; none has been deleted.

Every Preview created before 2026-12-24 is in this group. The five created since then are not.

---

# Record of 2026-12-24

The change that moved Preview to staging, before the API moved to Vercel.

2026-12-24. No secret value appears here. Project references and URLs are public.

| Environment       | Supabase project                       | API                                               |
| ----------------- | -------------------------------------- | ------------------------------------------------- |
| Vercel Production | `pvlplnasgufkedpozfhp` (`grad_tools`)  | none configured                                   |
| Vercel Preview    | `rfemmvantfiumeexzags` (`grad-tools-staging`) | `gradtools-api-isolated-staging.onrender.com` |

## Vercel

Project `grad-tools`, 24 environment variables. Two changed, both scoped to Preview only:

| Variable                 | Before                    | After                     |
| ------------------------ | ------------------------- | ------------------------- |
| `VITE_SUPABASE_URL`      | production project        | staging project           |
| `VITE_SUPABASE_ANON_KEY` | production key, role anon | staging key, role anon    |

`VITE_API_URL` (Preview) already named the isolated staging API. `VITE_CLERK_PUBLISHABLE_KEY` (Preview)
is a development-instance key.

A listing of all 24 entries (id, name, scope, type, last-changed time) taken before and after differs
in those two lines only. Production was not redeployed by this change: its live deployment was then
`dpl_FoR19rjr494stRLwLxPhgjRYxLDh`, commit `1e0ff20`, of 2026-11-22.

Rebuilt Preview: `dpl_2opYizUd6iZjDqpBEh9LdsDd1ZvH`, commit `3c6b0d9`, READY, no production target.

### What was verified, and how

| Check                                        | Result | How                                                                                                                                   |
| -------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| Preview variables name staging               | Pass   | Read back from Vercel after the change                                                                                                |
| A Preview build contains no production reference | Pass | Local build with the exact Preview values: staging project and staging API only                                                      |
| The browser cannot reach production from it  | Pass   | The page's own `connect-src` policy lists staging Supabase, the staging API and the development Clerk instance, nothing else             |
| Production still uses production             | Pass   | Live production bundle names `pvlplnasgufkedpozfhp` and no Render host                                                                |
| Staging accepts its key                      | Pass   | Auth settings and health return 200                                                                                                   |
| Anonymous users cannot read student tables   | Pass   | Staging refuses with `42501`; every table has row-level security and no rows                                                           |
| Sign-in page loads with Preview configuration | Pass  | Served locally in Chrome; only the page and the development Clerk instance were contacted                                              |
| Staging API is up                            | Pass   | `/health` returned `ok` in Chrome                                                                                                    |
| Staging API serves reference data            | **Blocked** | Its database address is a deleted one. See [STAGING_MIGRATION_COMMANDS.md](STAGING_MIGRATION_COMMANDS.md)                         |
| A person signs in on the hosted Preview      | **Not done** | Previews sit behind Vercel login, and Chrome was not signed in. No bypass secret was created to get around it                    |

To finish the last check: open
<https://grad-tools-git-integrate-master-into-staging-softcore-hustler.vercel.app> signed in to Vercel,
sign in with a test account, and confirm in the Network tab that no request names `pvlplnasgufkedpozfhp`.

Older Preview deployments keep the values they were built with. They still contain the production
address and its public key. Row-level security protects the data; deleting those deployments would
remove the route entirely, and was not authorised.

### Found, not changed

An unused Neon integration puts 18 database variables, including passwords, in Production, Preview and
Development together. The code reads none of them on the web side. One, `VITE_NEON_AUTH_URL`, has the `VITE_`
prefix, so its address (not a credential) is compiled into the public bundle. They share one entry across
scopes, so removing them from Preview would edit Production; that needs a decision. Disconnecting the
integration in Vercel removes all of them.

## Render

`gradtools-api-staging` (`srv-daufpte0tbcc73f8vns0`) is **suspended**, not deleted.

Before: free plan, Singapore, Docker (`./Dockerfile`), branch `feat/figma-frontend`, deploy on commit, health
check `/health`, no custom domain, database `grad_tools` (production). Variable names kept on the service:
`APP_ENV`, `DATABASE_URL`, `DOCUMENT_AI_REQUIRE_ZDR`, `HOST`, `OPENROUTER_API_KEY`, `RESEND_API_KEY`,
`RESEND_FROM_EMAIL`, `SUPABASE_ADMIN_DB_URL`, `SUPABASE_DB_URL`, `SUPABASE_URL`, `WEB_ORIGIN`.

Why it was safe: no request recorded since 2026-11-28; its last three deploys failed and the process
was exiting with an error; neither the production bundle nor the Preview one names it; no branch
refers to it. Only one old local Android build (October, `gradtools-audit`) does. A phone still
running that build loses its API, which was already failing.

`gradtools-api-isolated-staging` (`srv-db53qk8473hc739pdiog`): not suspended, last changed 2026-11-05, not touched.

## Undo

- Preview: set the two variables back to the production project's URL and anon key (Supabase dashboard,
  project `grad_tools`, API settings), Preview scope only, then redeploy a Preview.
- Render: open the service and choose **Resume**. Settings and variables are kept.
