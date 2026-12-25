/* eslint-disable no-console */
/* global console, process, URL */
/**
 * Puts the three staging secrets into Vercel's PREVIEW scope. Run by the owner:
 *
 *   node services/api/scripts/set-preview-secrets.mjs
 *
 * Nothing secret is printed, passed on a command line or written anywhere except
 * an owner-only file beside staging-ref.secret. It only ever names `preview`, and
 * it refuses anything that belongs to the production project or a live Clerk key.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import postgres from 'postgres';

const STAGING = 'rfemmvantfiumeexzags';
const ops = join(homedir(), 'gradtools-ops');
const referenceFile = join(ops, 'staging-ref.secret');
const runtimeFile = join(ops, 'staging-runtime.secret');

const stop = (message) => {
  console.error(`STOPPED: ${message}`);
  process.exit(1);
};

/** Reads a staging connection string, moved to the transaction pooler. Never shows it. */
function staging(file, role) {
  if (!existsSync(file)) stop(`${file} is missing.`);
  let url;
  try {
    url = new URL(readFileSync(file, 'utf8').trim());
  } catch {
    stop(`${file} is not a connection string.`);
  }
  if (
    url.username !== `${role}.${STAGING}` ||
    !/^aws-\d+-ap-south-1\.pooler\.supabase\.com$/.test(url.hostname)
  ) {
    stop(`${file} is not ${role} in grad-tools-staging.`);
  }
  url.port = '6543';
  return url;
}

async function connects(url, role) {
  const sql = postgres(url.href, { max: 1, prepare: false, connect_timeout: 15 });
  try {
    const [row] = await sql`
      SELECT current_user AS role, rolsuper OR rolbypassrls AS unsafe
      FROM pg_roles WHERE rolname = current_user`;
    return row.role === role && row.unsafe === false;
  } catch (error) {
    console.log(`  not yet: ${String(error.code ?? 'connection failed')}`);
    return false;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

function ask(question, hidden = false) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer.trim());
    });
    if (hidden) rl._writeToOutput = () => {};
  });
}

function save(name, value) {
  // The value goes through stdin: a command line is visible to other programs.
  const result = spawnSync(`vercel env add ${name} preview --sensitive --force --yes`, {
    input: value,
    shell: true,
    encoding: 'utf8',
  });
  if (result.status !== 0) stop(`Vercel did not accept ${name}. Try "vercel whoami".`);
  console.log(`  saved ${name} (Preview only, Secret)`);
}

console.log('1/3 Reference database');
const reference = staging(referenceFile, 'gradtools_reference');
if (!(await connects(reference, 'gradtools_reference'))) stop('the reference role cannot connect.');
if (process.argv.includes('--check')) {
  console.log('  connects on port 6543. Check only: nothing was changed.');
  process.exit(0);
}
save('GRADTOOLS_REFERENCE_DB_URL', reference.href);

console.log('2/3 Student database (gradtools_runtime)');
if (!existsSync(runtimeFile)) {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const password = Array.from({ length: 40 }, () => letters[randomInt(letters.length)]).join('');
  const url = `postgresql://gradtools_runtime.${STAGING}:${password}@${reference.hostname}:6543/postgres?sslmode=require`;
  writeFileSync(runtimeFile, url, { flag: 'wx', mode: 0o600 });
  if (process.platform === 'win32') {
    execFileSync('icacls', [
      runtimeFile,
      '/inheritance:r',
      '/grant:r',
      `${userInfo().username}:(R,W)`,
    ]);
  }
}
const runtime = staging(runtimeFile, 'gradtools_runtime');
while (!(await connects(runtime, 'gradtools_runtime'))) {
  const verifier = execFileSync('node', [join(ops, 'scram-verifier.mjs'), runtimeFile], {
    encoding: 'utf8',
  }).trim();
  console.log(`
  Open https://supabase.com/dashboard/project/${STAGING}/sql/new
  Check that the project is grad-tools-staging, then run this line. It holds a
  salted hash, not the password:

  ALTER ROLE gradtools_runtime PASSWORD '${verifier}';
`);
  await ask('  Press Enter when it has run (Ctrl+C to stop): ');
}
save('SUPABASE_DB_URL', runtime.href);

console.log('3/3 Clerk');
console.log('  https://dashboard.clerk.com -> GradTools -> Development -> API keys -> Secret keys');
const clerk = await ask('  Paste the key that starts sk_test_ (it will not show): ', true);
if (!/^sk_test_[A-Za-z0-9]{20,}$/.test(clerk)) stop('that is not a Clerk development secret key.');
save('CLERK_SECRET_KEY', clerk);

console.log('Done. A new Preview deployment is needed for these to take effect.');
