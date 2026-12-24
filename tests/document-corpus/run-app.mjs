/**
 * The whole corpus through the shipped reader, in parallel, then scored.
 *
 *   CHANNEL=chrome node tests/document-corpus/run-app.mjs
 *
 * JOBS=2 browsers at once (each needs about 1 GB); ONLY, SHOW and LABEL pass through. Exits 1 if any critical value is wrong
 * without a warning, or a document that is not a result was taken for one.
 */
import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { scoreFile, summarise } from './score.mjs';

const CORPUS = resolve(process.env.CORPUS ?? '.qa/document-corpus');
const label = process.env.LABEL ?? 'app';
const jobs = Number(process.env.JOBS ?? 2);
const run = (args, env) =>
  new Promise((done) => {
    const child = spawn(process.execPath, [...process.execArgv, ...args], {
      stdio: ['ignore', 'ignore', 'inherit'],
      env: { ...process.env, ...env },
    });
    child.on('exit', done);
  });
const parts = Array.from({ length: jobs }, (_, i) =>
  join(CORPUS, `${label}.part${String(i)}.json`),
);
const codes = await Promise.all(
  parts.map((path, i) =>
    run(['tests/document-corpus/read-app.mjs', path], {
      SHARD: `${String(i + 1)}/${String(jobs)}`,
      PORT: String(4331 + i),
    }),
  ),
);
if (codes.some((code) => code !== 0)) process.exit(1);
const read = await Promise.all(parts.map(async (p) => JSON.parse(await readFile(p, 'utf8'))));
const out = join(CORPUS, `${label}.json`);
await writeFile(
  out,
  JSON.stringify({
    ...read[0],
    documents: Object.assign({}, ...read.map((r) => r.documents)),
    readings: Object.assign({}, ...read.map((r) => r.readings)),
  }),
);
await new Promise((done) =>
  spawn(process.execPath, ['tests/document-corpus/score.mjs', out], { stdio: 'inherit' }).on(
    'exit',
    done,
  ),
);
const { scored } = await scoreFile(out);
const all = summarise(scored);
process.exit(all.silentCritical > 0 || !all.notResultsAccepted.startsWith('0/') ? 1 : 0);
