# Database backups and keepalive

Copy this folder into a **private** GitHub repository (for example `gradtools-ops`). It must not run
from the public code repository: anyone can download a public repository's artifacts. A private
repository on GitHub Free includes 2,000 workflow minutes and 500 MB of artifact storage a month,
and its schedules are not switched off after 60 quiet days as a public repository's are.

| File                              | What it does                                                                     |
| --------------------------------- | -------------------------------------------------------------------------------- |
| `backup.sh`                       | Dumps, restores into a temporary PostgreSQL, compares every table, then encrypts |
| `restore.sh`                      | Decrypts and restores into an empty database; refuses one that has tables        |
| `create-backup-role.sql`          | The read-only login the backup uses                                              |
| `.github/workflows/backup.yml`    | Runs `backup.sh` every Sunday; keeps each copy for 90 days                       |
| `.github/workflows/keepalive.yml` | Three small reads a day against each project                                     |

## Set up once

1. **Make the key pair on your own computer** and choose a strong passphrase:

   ```bash
   gpg --quick-gen-key "GradTools backups" rsa4096 encr never
   gpg --armor --export "GradTools backups" > backup-public-key.asc
   gpg --armor --export-secret-keys "GradTools backups" > gradtools-backup-PRIVATE.asc
   ```

   Commit only `backup-public-key.asc`. Keep the private file and the passphrase in two places
   away from GitHub, such as a password manager and a USB stick. **Without them no backup can be opened.**

2. Run `create-backup-role.sql` in the production project, then set a long random password for the role.
3. In the private repository, under Settings → Secrets and variables → Actions:

   | Kind     | Name                                                                      | Value                                     |
   | -------- | ------------------------------------------------------------------------- | ----------------------------------------- |
   | Secret   | `BACKUP_PGPASSWORD`                                                       | the role's password                       |
   | Variable | `BACKUP_PGHOST`                                                           | the project's **session pooler** host     |
   | Variable | `BACKUP_PGUSER`                                                           | `gradtools_backup.<project reference>`    |
   | Variable | `STAGING_SUPABASE_URL`, `PRODUCTION_SUPABASE_URL`                         | `https://<project reference>.supabase.co` |
   | Variable | `STAGING_SUPABASE_PUBLISHABLE_KEY`, `PRODUCTION_SUPABASE_PUBLISHABLE_KEY` | the publishable keys                      |

4. Run both workflows once by hand and check they are green.

Set a $0 spending limit in GitHub billing so that nothing beyond the free allowance can be charged.

## Restore

1. Download the artifact and unzip it.
2. Create a new, empty Supabase project. Never restore over the running one.
3. Run `restore.sh` with that project's session-pooler details. It lists the row counts to check.
4. Set new passwords for the `gradtools_*` roles and allow the ones that need it to log in.
5. Point the Vercel variables at the new project and redeploy.

Practise this every three months. The weekly check proves the data restores; only a practice proves
that you still have the private key.

## What a backup does not contain

- Sign-in accounts. Clerk holds them; accounts from the older Supabase sign-in live in Supabase's
  `auth` schema, which this role cannot read. While production tables still refer to those accounts,
  a backup with student rows would **fail its restore check** and say so. Move production to the Clerk
  schema (Supabase migrations 0010 to 0013) before relying on it.
- The reference catalogue, unless `BACKUP_SCHEMAS` names it. It can be rebuilt from the code
  repository with `migrate` and `seed`.
- Anything changed since the last run: up to a week.
