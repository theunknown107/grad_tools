# Staging: load the reference database

For the person running it. Windows PowerShell, about five minutes, ₹0.

This fills the empty `gradtools_reference` schema in the Supabase project `grad-tools-staging`
(`rfemmvantfiumeexzags`) with 20 migrations and the seeded VTU reference data. It holds no student
data. Production (`grad_tools`) is refused by name at every step.

Rehearsed on 2026-12-24 against local PostgreSQL 18 with a role restricted the same way
(no superuser, no `CREATE` on `public`, `search_path = gradtools_reference, extensions`). The
expected output below is from that rehearsal. It has **not** been run against staging.

## What runs

| Item               | Detail                                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------------------------ |
| Migrations         | `services/api/src/db/migrations/0001…0020`, in file-name order                                                 |
| History            | table `schema_migrations` in the same schema; one row per applied file                                       |
| Safety             | one transaction per file, one runner at a time (advisory lock); running again applies nothing                |
| Reference data     | `services/api/src/db/seed.ts`; every insert is an upsert, so running again changes nothing                   |
| Data files needed  | none to download: `scheme-2022-cse.ts` and `@gradtools/vtu-catalogue` are in the repository                  |
| Environment needed | `DATABASE_URL` only                                                                                          |
| Extension needed   | `pgcrypto`, already installed in staging                                                                     |

The student tables in `public` (11 of them, all empty) are a separate set, already in place, and are not touched.

## 1. Open PowerShell and define the runner

Paste this block. It contains no secret. It reads the connection string from the file created
earlier by `new-staging-ref-secret.ps1`, refuses anything that is not the staging reference role,
hands it to one command, and removes it from the environment afterwards. Nothing is displayed, and
the string never enters your PowerShell history.

```powershell
Set-Location D:\gradtools-amplify
$ops    = "$env:USERPROFILE\gradtools-ops"
$secret = "$ops\staging-ref.secret"

function Invoke-StagingReference([scriptblock]$Command) {
  $url = (Get-Content -LiteralPath $secret -Raw).Trim()
  if ($url -match 'pvlplnasgufkedpozfhp') { throw 'REFUSED: this is the PRODUCTION project.' }
  if ($url -notmatch '^postgres(ql)?://gradtools_reference\.rfemmvantfiumeexzags:[^@]+@aws-\d+-ap-south-1\.pooler\.supabase\.com:5432/postgres\?sslmode=require$') {
    throw 'REFUSED: not the grad-tools-staging session pooler as gradtools_reference.'
  }
  try {
    $env:DATABASE_URL = $url
    & $Command
    if ($LASTEXITCODE -ne 0) { throw "Stopped: the command exited with code $LASTEXITCODE." }
  } finally {
    Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
    Remove-Variable url -ErrorAction SilentlyContinue
  }
}
```

**Always go through `Invoke-StagingReference`.** On the owner's machine a Windows user variable
`DATABASE_URL` already points at an old Neon database, so a bare `pnpm db:migrate` would write there.

## 2. Check the tools and the target (reads only)

```powershell
node --version                      # v22 or newer
pnpm --version                      # 10.26.1
git branch --show-current           # feat/vercel-functions
pnpm install --frozen-lockfile
(Get-ChildItem services\api\src\db\migrations\*.sql).Count      # 20
node "$ops\reference-db-check.mjs" D:\gradtools-amplify $secret
```

Go on only if the last command ends with `ALL CHECKS PASSED` and reports `0 objects`.

If it reports `ECONNREFUSED` or a timeout, open the project in the Supabase dashboard: a free
project pauses after about a week without use, and needs **Resume** (free).

## 3. Apply the migrations

```powershell
Invoke-StagingReference { pnpm --silent --filter '@gradtools/api' migrate }
```

Expected: `migrations: 20 applied, 0 already present`, then the 20 file names.

## 4. Load the reference data

```powershell
Invoke-StagingReference { pnpm --silent --filter '@gradtools/api' seed }
```

Expected: `universities: 1, schemes: 1, branches: 56, ruleSets: 1, subjects: 57, syllabusModules: 0`.
Zero syllabus modules is correct: the source document contains none.

## 5. Verify (reads only)

```powershell
Invoke-StagingReference { pnpm --silent --filter '@gradtools/api' exec tsx scripts/verify-reference.ts }
```

Expected:

```
role gradtools_reference, schema gradtools_reference
PASS  20 of 20 migrations applied
PASS  no migration recorded that this checkout does not have
30 tables, 87 indexes, 237 constraints
PASS  every constraint validated
PASS  every index valid
PASS  universities: 1 rows
PASS  schemes: 1 rows
PASS  rule_sets: 1 rows
PASS  branches: 56 rows
PASS  subjects: 57 rows
PASS  sources: 9 rows
```

The constraint total can differ between PostgreSQL 17 (staging) and 18 (rehearsal). The `PASS` lines must not.

## 6. Connect the API

The API on Vercel uses the same role through port **6543**. This puts the string on the clipboard with
that port, without showing it:

```powershell
Set-Clipboard -Value ((Get-Content -LiteralPath $secret -Raw).Trim() -replace ':5432/', ':6543/')
```

Paste it into Vercel as `GRADTOOLS_REFERENCE_DB_URL`, **Preview only**, marked Sensitive, then clear the
clipboard (and its history if you use Win+V):

```powershell
Set-Clipboard -Value ' '
```

The other variables, the deployment and the checks are in the
[cutover runbook](../architecture/MIGRATION_RUNBOOK.md), steps 2 to 4.

## If something goes wrong

| What you see                                   | What to do                                                                                                                                |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `REFUSED: …`                                   | Nothing ran. The secret file is not the staging one. Do not edit it by hand; recreate it with `new-staging-ref-secret.ps1`                   |
| `password authentication failed`               | Nothing ran. The role's password and the file differ. Repeat "Block B" (set the role's verifier) and then step 2                          |
| A migration fails                              | That file was rolled back; the ones before it are kept. Fix the cause and repeat step 3: it continues from the failed file                  |
| The connection drops during step 3 or 4        | Repeat the step. Both are safe to repeat                                                                                                  |
| Verification says `missing …`                  | Repeat step 3, then 5                                                                                                                     |
| The API is unhealthy after step 6              | The database is fine if step 5 passed. Compare the variable's name and check there is no trailing space                                    |

To start again from nothing, run this in the SQL editor of **grad-tools-staging** and check the
project name at the top of the page first. It deletes the reference schema only, which can be
rebuilt by steps 3 and 4:

```sql
DROP SCHEMA gradtools_reference CASCADE;
CREATE SCHEMA gradtools_reference AUTHORIZATION gradtools_reference;
```

When everything passes, delete `staging-ref.secret`; Vercel then holds the only copy.
