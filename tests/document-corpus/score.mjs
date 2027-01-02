/**
 * Scores any reader's predictions against the ground truth, field by field.
 *
 *   node tests/document-corpus/score.mjs <predictions.json> [more.json ...]
 *
 * One scorer for every candidate: a reader only has to write, per document,
 *
 *   { "accepted": true,            taken for a result or grade card
 *     "usn": "...", "sgpa": "6.63", "cgpa": null,
 *     "warned": ["semester"],      document-level fields it told the student to check
 *     "rows": [{ "semester": 4, "code": "...", "title": "...", "internal": 46,
 *                "external": 34, "total": 80, "status": "P", "credits": null,
 *                "grade": null, "flagged": false }],
 *     "setAside": 0,               rows shown to the student as unreadable
 *     "ms": 1200 }
 *
 * SILENT is the word that matters: a wrong value on a row that carries no
 * warning. It is never a success, whatever the rest of the document looks like.
 * `SHOW=1` lists every miss.
 */
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const flat = (value) => String(value).toUpperCase().replace(/\s+/g, ' ').trim();
const EXACT = ['semester', 'code', 'internal', 'external', 'total', 'status', 'credits', 'grade'];
/** A wrong one of these changes a student's record or SGPA. A title does not. */
const CRITICAL = new Set([...EXACT, 'usn', 'sgpa', 'cgpa', 'invented row']);
const blank = (value) => value === null || value === undefined || value === '';

/** One document: every field as correct / wrong / missing, and whether a wrong one was flagged. */
export function scoreDocument(truth, read) {
  const events = [];
  const at = (field, printed, got, flagged, where) => {
    // Nothing printed and nothing read is agreement, but not evidence of reading.
    if (blank(printed) && blank(got)) return;
    const outcome = blank(got)
      ? 'missing'
      : !blank(printed) && flat(printed) === flat(got)
        ? 'correct'
        : 'wrong';
    events.push({ field, outcome, flagged, printed, got, where, extra: blank(printed) });
  };
  const doc = read?.accepted ? read : { rows: [], warned: [], setAside: read?.setAside ?? 0 };
  const warned = new Set(doc.warned ?? []);
  at('usn', truth.usn, doc.usn, warned.has('usn'), 'page');
  at('sgpa', truth.sgpa, doc.sgpa, warned.has('sgpa'), 'page');
  at('cgpa', truth.cgpa, doc.cgpa, warned.has('cgpa'), 'page');

  const left = [...doc.rows];
  let rowsRight = 0;
  for (const row of truth.rows) {
    const index = left.findIndex((r) => flat(r.code) === flat(row.code));
    const got = index < 0 ? undefined : left.splice(index, 1)[0];
    let right = got !== undefined;
    for (const field of [...EXACT, 'title']) {
      const before = events.length;
      const flagged = got?.flagged === true || (field === 'semester' && warned.has('semester'));
      at(field, row[field], got?.[field], flagged, row.code);
      if (field !== 'title' && events.length > before && events.at(-1).outcome !== 'correct')
        right = false;
    }
    if (right) rowsRight += 1;
  }
  for (const row of left)
    at('invented row', null, row.code || '(no code)', row.flagged === true, 'page');

  const silent = events.filter((e) => e.outcome === 'wrong' && !e.flagged);
  return {
    events,
    rowsRight,
    rowsRead: doc.rows.length,
    rowsPrinted: truth.rows.length,
    accepted: read?.accepted === true,
    exact: events.every((e) => e.outcome === 'correct'),
    silentCritical: silent.filter((e) => CRITICAL.has(e.field)).length,
    // The student is told there is something to look at.
    review:
      !read?.accepted ||
      warned.size > 0 ||
      (read.setAside ?? 0) > 0 ||
      doc.rows.some((r) => r.flagged),
  };
}

const ratio = (a, b) => (b === 0 ? null : a / b);
const pct = (value) => (value === null ? '  –  ' : `${(value * 100).toFixed(1).padStart(5)}%`);

/** The brief's figures over a set of documents. */
export function summarise(scored) {
  const results = scored.filter((d) => d.truth.kind !== 'other');
  const others = scored.filter((d) => d.truth.kind === 'other');
  const events = results.flatMap((d) => d.score.events);
  const fields = {};
  for (const field of ['usn', ...EXACT, 'title', 'sgpa', 'cgpa']) {
    const mine = events.filter((e) => e.field === field);
    const correct = mine.filter((e) => e.outcome === 'correct').length;
    const wrong = mine.filter((e) => e.outcome === 'wrong').length;
    const printed = mine.filter((e) => !e.extra).length;
    const precision = ratio(correct, correct + wrong);
    const recall = ratio(correct, printed);
    fields[field] = {
      correct,
      printed,
      wrong,
      silent: mine.filter((e) => e.outcome === 'wrong' && !e.flagged).length,
      precision,
      recall,
      f1: precision && recall ? (2 * precision * recall) / (precision + recall) : ratio(0, printed),
    };
  }
  const sum = (key) => results.reduce((n, d) => n + d.score[key], 0);
  const critical = events.filter((e) => CRITICAL.has(e.field) && e.outcome !== 'missing').length;
  const accepted = results.filter((d) => d.score.accepted);
  const times = scored.map((d) => d.read?.ms ?? 0).sort((a, b) => a - b);
  return {
    documents: results.length,
    fields,
    rowMatch: ratio(sum('rowsRight'), sum('rowsPrinted')),
    rowPrecision: ratio(sum('rowsRight'), sum('rowsRead')),
    documentMatch: ratio(results.filter((d) => d.score.exact).length, results.length),
    silentCritical: sum('silentCritical'),
    silentCriticalRate: ratio(sum('silentCritical'), critical),
    // Accepted with nothing to look at, though a critical value on it is wrong.
    falseAcceptance: ratio(
      accepted.filter((d) => d.score.silentCritical > 0).length,
      accepted.length,
    ),
    notResultsAccepted: `${others.filter((d) => d.score.accepted).length}/${others.length}`,
    review: ratio(results.filter((d) => d.score.review).length, results.length),
    refused: ratio(results.length - accepted.length, results.length),
    msMedian: times[Math.floor(times.length / 2)] ?? 0,
    msWorst: times.at(-1) ?? 0,
  };
}

export async function scoreFile(path, corpusDir) {
  const { reader, documents, ...run } = JSON.parse(await readFile(path, 'utf8'));
  const truth = JSON.parse(
    await readFile(join(corpusDir ?? dirname(path), 'ground-truth.json'), 'utf8'),
  );
  const scored = Object.entries(truth)
    .filter(([name]) => name in documents)
    .map(([name, t]) => ({
      name,
      truth: t,
      read: documents[name],
      score: scoreDocument(t, documents[name]),
    }));
  return { reader, run, scored };
}

const invoked = process.argv[1]?.replaceAll('\\', '/').endsWith('document-corpus/score.mjs');
if (invoked) {
  const runs = await Promise.all(process.argv.slice(2).map((path) => scoreFile(path)));
  const table = (title, pickDocs) => {
    const all = runs.map((r) => summarise(r.scored.filter(pickDocs)));
    if (all[0].documents === 0) return;
    console.log(`\n### ${title} (${String(all[0].documents)} documents)\n`);
    const line = (label, cells) => console.log(`| ${label} | ${cells.join(' | ')} |`);
    line(
      'Field: correct / printed, wrong unflagged',
      runs.map((r) => r.reader),
    );
    line(
      '---',
      runs.map(() => '---'),
    );
    for (const field of Object.keys(all[0].fields)) {
      if (all.every((s) => s.fields[field].printed + s.fields[field].wrong === 0)) continue;
      line(
        field,
        all.map((s) => {
          const f = s.fields[field];
          return `${String(f.correct)}/${String(f.printed)}, ${String(f.silent)} (P${pct(f.precision)} R${pct(f.recall)} F1${pct(f.f1)})`;
        }),
      );
    }
    for (const [label, key] of [
      ['Exact row match', 'rowMatch'],
      ['Exact document match', 'documentMatch'],
      ['Unflagged critical error rate', 'silentCriticalRate'],
      ['False acceptance (accepted with one)', 'falseAcceptance'],
      ['Needs review or refused', 'review'],
      ['Refused', 'refused'],
    ])
      line(
        label,
        all.map((s) => pct(s[key]).trim()),
      );
    line(
      'Unflagged critical errors',
      all.map((s) => String(s.silentCritical)),
    );
    line(
      'Time per document, median / worst',
      all.map((s) => `${(s.msMedian / 1000).toFixed(1)} s / ${(s.msWorst / 1000).toFixed(1)} s`),
    );
  };
  table('Development set', (d) => d.truth.set === 'dev');
  table('Held-out set', (d) => d.truth.set === 'heldout');
  for (const group of ['text PDF', 'image PDF', 'scan', 'screenshot', 'photo'])
    table(`${group}, both sets`, (d) => d.truth.group === group);
  console.log(
    `\nNot results, taken for one: ${runs
      .map((r) => `${r.reader} ${summarise(r.scored).notResultsAccepted}`)
      .join('; ')}`,
  );
  if (process.env.SHOW)
    for (const { reader, scored } of runs)
      for (const { name, read, score } of scored) {
        const bad = score.events.filter((e) => e.outcome !== 'correct');
        if (bad.length === 0 && !read?.error) continue;
        console.log(
          `\n${reader} ${name}${read?.accepted ? '' : ' NOT ACCEPTED'} ${read?.error ?? ''}`,
        );
        for (const e of bad.slice(0, Number(process.env.SHOW) > 1 ? 999 : 8))
          console.log(
            `   ${e.where} ${e.field}: printed ${String(e.printed)}, ${e.outcome === 'missing' ? 'missing' : `read ${String(e.got)}${e.flagged ? ' (flagged)' : ' SILENT'}`}`,
          );
      }
}
