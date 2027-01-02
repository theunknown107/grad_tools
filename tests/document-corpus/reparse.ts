/**
 * Scores a parser change without recognising anything again: the text that
 * run-app.mjs read is parsed by the code as it is now.
 *
 *   pnpm --filter @gradtools/api exec tsx ../../tests/document-corpus/reparse.ts ../../.qa/document-corpus/app.json
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { classifyDocument } from '../../apps/web/src/domain/document-type.js';
import { parseGradeCard } from '../../apps/web/src/domain/grade-card-import.js';
import { parseResultCard } from '../../apps/web/src/domain/result-import.js';
import { prediction } from './prediction.mjs';

type Lines = Parameters<typeof classifyDocument>[0];
interface Reading {
  readonly lines?: Lines;
  readonly placed: Parameters<typeof parseGradeCard>[1];
  readonly ms: number;
  readonly error: string | null;
}

const path = process.argv[2] as string;
const run = JSON.parse(readFileSync(path, 'utf8'));
for (const [name, { lines, placed, ms, error }] of Object.entries<Reading>(run.readings)) {
  if (lines === undefined) continue;
  const type = classifyDocument(lines).type;
  run.documents[name] = prediction({
    type,
    ms,
    error,
    lines: lines.map((line) => line.text),
    grades: type === 'grade_card' ? parseGradeCard(lines, placed) : null,
    card: parseResultCard(lines, { placed }),
  });
}
writeFileSync(path, JSON.stringify(run));
