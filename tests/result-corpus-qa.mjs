/**
 * How well the shipped reader reads result documents, measured field by field
 * over a corpus of SYNTHETIC documents.
 *
 *   node tests/result-corpus-qa.mjs            all documents
 *   ONLY=scan node tests/result-corpus-qa.mjs  documents whose name contains "scan"
 *   REAL=path/to/truth.json ...               also read your own documents, counts only
 *   SHOW=1 ...                                 also print every wrong or missing value
 *
 * NOT A CLAIM ABOUT REAL VTU DOCUMENTS. Each fixture is an HTML table drawn by
 * Chromium: real photographs, print, paper and VTU's own typefaces are absent.
 * What it can show is that a layout or a degree of damage breaks the reader.
 *
 * Every name, number and code is invented: the seat number is impossible and
 * no VTU scheme issues a `BQ` code. The layouts come from:
 *   - provisional result page: USN / name / semester, then Subject Code, Subject
 *     Name, Internal Marks, External Marks, Total, Result, Announced / Updated on
 *   - grade card: VTU B.E./B.Tech Regulations 2022, 22OB 6.9(1) — course code,
 *     title, credits, letter grade, credits earned, total credits, SGPA, CGPA
 *     (the regulation lists the contents; it prints no specimen, so the
 *     arrangement here is ours)
 *
 * It runs the app's own modules through Vite, so what is measured is the code
 * that ships: `readPdfFile` / `readImageFile`, `classifyDocument`,
 * `parseResultCard`. Nothing leaves this machine.
 */
import { chromium } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Buffer } from 'node:buffer';
import { scannedPdf } from './lib/documents.mjs';

const WEB = resolve('apps/web');
const OUT = resolve(process.env.OUT ?? '.qa/result-corpus');
const PORT = Number(process.env.PORT ?? 4327);
const ORIGIN = `http://127.0.0.1:${String(PORT)}`;
const USN = '9AB88CS001'; // no VTU region is numbered 9

/* ---------------------------------------------------------------- truth --- */

const row = (code, title, internal, external, status = 'P', extra = {}) => ({
  code,
  title,
  internal,
  external,
  total: internal + external,
  status,
  ...extra,
});

const STANDARD = [
  row('BQS401', 'ANALYSIS & DESIGN OF ALGORITHMS', 46, 34),
  row('BQS402', 'MICROCONTROLLERS', 40, 18),
  row('BQS403', 'DATABASE MANAGEMENT SYSTEMS', 38, 38),
  row('BQSL404', 'ALGORITHMS LAB', 50, 46),
  row('BQS405A', 'DISCRETE MATHEMATICAL STRUCTURES', 45, 9, 'F'),
  row('BQOK407', 'BIOLOGY FOR ENGINEERS', 48, 41),
  row('BQHK408', 'UNIVERSAL HUMAN VALUES COURSE', 47, 45),
  row('BQPEK459', 'PHYSICAL EDUCATION', 100, 0),
];
/* The cases where a card is not eight tidy passes. */
const AWKWARD = [
  row('BQS401', 'ANALYSIS & DESIGN OF ALGORITHMS', 46, 0, 'A'),
  row('BQS402', 'MICROCONTROLLERS', 12, 0, 'NE'),
  row('BQS403', 'DATABASE MANAGEMENT SYSTEMS', 38, 38, 'W'),
  row('BQSL404', 'ALGORITHMS LAB', 50, 46, null),
  row('BQS405A', 'INTRODUCTION TO C PROGRAMMING 2', 45, 30),
  row('BQOK407', '', 48, 41),
];
/* The external column printed as text, which is how absence is often shown. */
const NO_MARK = [
  row('BQS401', 'ANALYSIS & DESIGN OF ALGORITHMS', 46, 34),
  { ...row('BQS402', 'MICROCONTROLLERS', 40, 0, 'A'), external: null, printed: 'AB' },
  { ...row('BQS403', 'DATABASE MANAGEMENT SYSTEMS', 38, 0, 'A'), external: null, printed: '-' },
];
const OLDER = [
  row('18QS51', 'MANAGEMENT AND ENTREPRENEURSHIP', 36, 41),
  row('18QS52', 'COMPUTER NETWORKS AND SECURITY', 34, 22),
  row('18QSL57', 'COMPUTER NETWORK LABORATORY', 38, 52),
  row('18QS56', 'UNIX PROGRAMMING', 30, 12, 'F'),
];
const GRADES = [
  ['BQS401', 'ANALYSIS & DESIGN OF ALGORITHMS', 4, 'A+'],
  ['BQS402', 'MICROCONTROLLERS', 4, 'B'],
  ['BQS403', 'DATABASE MANAGEMENT SYSTEMS', 4, 'A'],
  ['BQSL404', 'ALGORITHMS LAB', 1, 'O'],
  ['BQS405A', 'DISCRETE MATHEMATICAL STRUCTURES', 3, 'F'],
  ['BQPEK459', 'PHYSICAL EDUCATION', 0, 'PP'],
].map(([code, title, credits, grade]) => ({ code, title, credits, grade }));

/* ------------------------------------------------------------- drawing --- */

const cell = (value, tag = 'td') => `<${tag}>${value === null ? '&nbsp;' : String(value)}</${tag}>`;
const line = (cells, tag) => `<tr>${cells.map((value) => cell(value, tag)).join('')}</tr>`;

function table(rows) {
  const head = [
    'Subject Code',
    'Subject Name',
    'Internal Marks',
    'External Marks',
    'Total',
    'Result',
    'Announced / Updated on',
  ];
  return `<table><colgroup><col class="code"><col class="title"></colgroup>${line(head, 'th')}${rows
    .map((r) =>
      line([r.code, r.title, r.internal, r.printed ?? r.external, r.total, r.status, '2026-03-13']),
    )
    .join('')}</table>`;
}

const LEGEND =
  '<p class="legend">Nomenclature / Abbreviations : P -&gt; PASS, F -&gt; FAIL, A -&gt; ABSENT, W -&gt; WITHHELD, X, NE -&gt; NOT ELIGIBLE</p>';

/** `blocks` is a list of [semester | null, rows]; the page prints one table each. */
function provisional(blocks, { heading = true, css = '' } = {}) {
  const top = heading
    ? `<h2>VISVESVARAYA TECHNOLOGICAL UNIVERSITY, BELAGAVI</h2>
       <h3>VTU PROVISIONAL RESULTS OF UG / PG EXAMINATION</h3>
       <p>University Seat Number : ${USN}</p><p>Student Name : SAMPLE STUDENT</p>`
    : '';
  const body = blocks
    .map(([semester, rows]) => (semester ? `<p>Semester : ${semester}</p>` : '') + table(rows))
    .join('');
  return page(`${top}${body}${LEGEND}`, css);
}

function gradeCard() {
  const rows = GRADES.map((g) => [
    g.code,
    g.title,
    g.credits,
    g.grade,
    g.grade === 'F' ? 0 : g.credits,
  ]);
  return page(`<h2>VISVESVARAYA TECHNOLOGICAL UNIVERSITY, BELAGAVI</h2><h3>GRADE CARD</h3>
    <p>University Seat Number : ${USN}</p><p>Semester : 4</p>
    <table><colgroup><col class="code"><col class="title"></colgroup>
    ${line(['Course Code', 'Course Title', 'Credits', 'Letter Grade', 'Credits Earned'], 'th')}
    ${rows.map((r) => line(r)).join('')}</table>
    <p>Total Credits Earned : 13</p><p>SGPA : 6.63</p><p>CGPA : 7.12</p>`);
}

function page(body, css = '') {
  return `<!doctype html><meta charset="utf-8"><style>
    body{font:15px Arial,sans-serif;color:#111;background:#fff;margin:24px}
    h2{font-size:19px}h3{font-size:16px}
    table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:6px 8px;text-align:left}
    .legend{font-size:12px}${css}</style><body>${body}</body>`;
}

const NARROW = '.title{width:150px}.code{width:90px}';
const PLAIN = 'th,td{border:0}';

/* -------------------------------------------------------------- corpus --- */

const four = [[4, STANDARD]];
const marks = (html, blocks, extra) => ({ html, blocks, ...extra });

/** `as`: pdf (text layer), scan (picture inside a PDF), image. */
const CORPUS = {
  'text-pdf': marks(provisional(four), four, { as: 'pdf' }),
  'text-pdf-wrapped-titles': marks(provisional(four, { css: NARROW }), four, { as: 'pdf' }),
  'text-pdf-no-rules': marks(provisional(four, { css: PLAIN }), four, { as: 'pdf' }),
  'text-pdf-older-scheme': marks(provisional([[5, OLDER]]), [[5, OLDER]], { as: 'pdf' }),
  'text-pdf-awkward': marks(provisional([[4, AWKWARD]]), [[4, AWKWARD]], { as: 'pdf' }),
  'text-pdf-mark-as-text': marks(provisional([[4, NO_MARK]]), [[4, NO_MARK]], { as: 'pdf' }),
  'text-pdf-no-semester': marks(provisional([[null, STANDARD]]), [[null, STANDARD]], { as: 'pdf' }),
  'text-pdf-two-semesters': marks(
    provisional([
      [4, STANDARD],
      [2, OLDER],
    ]),
    [
      [4, STANDARD],
      [2, OLDER],
    ],
    { as: 'pdf' },
  ),
  'image-pdf': marks(provisional(four), four, { as: 'scan', scale: 2 }),
  'scan-skewed-noisy': marks(provisional(four), four, {
    as: 'scan',
    scale: 2,
    turn: 1.5,
    noise: 28,
  }),
  'scan-grey-paper': marks(
    provisional(four, { css: 'body{background:#cfcabc;color:#4a4a4a}' }),
    four,
    { as: 'scan', scale: 2, blur: 0.8, noise: 18 },
  ),
  'screenshot-desktop': marks(provisional(four), four, { as: 'image', width: 1280 }),
  'screenshot-phone': marks(
    provisional(four, {
      css: `body{font-size:9px;margin:6px}h2{font-size:12px}h3{font-size:10px}th,td{padding:3px}`,
    }),
    four,
    {
      as: 'image',
      width: 390,
      scale: 3,
    },
  ),
  'screenshot-cropped': marks(
    provisional([[null, STANDARD]], { heading: false }),
    [[null, STANDARD]],
    {
      as: 'image',
      scale: 1.5,
      usn: null,
    },
  ),
  'screenshot-low-res': marks(provisional(four), four, { as: 'image', width: 1000, resize: 0.65 }),
  'photo-soft': marks(provisional(four), four, {
    as: 'image',
    scale: 2,
    turn: -2,
    blur: 1.6,
    noise: 24,
    mime: 'image/jpeg',
  }),
  'grade-card-pdf': { html: gradeCard(), as: 'pdf', grades: true },
  'grade-card-image': { html: gradeCard(), as: 'image', scale: 2, grades: true },
};

/* In the page: damage a clean render the way a scanner or a phone would. */
const DAMAGE = async ({ url, turn = 0, blur = 0, noise = 0, resize = 1, mime = 'image/png' }) => {
  const image = document.createElement('img');
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * resize);
  canvas.height = Math.round(image.height * resize);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (blur) ctx.filter = `blur(${String(blur)}px)`;
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((turn * Math.PI) / 180);
  ctx.drawImage(image, -canvas.width / 2, -canvas.height / 2, canvas.width, canvas.height);
  if (noise) {
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let seed = 7; // fixed, so a run can be compared with the last one
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (seed * 16807) % 2147483647;
      const shift = (seed / 2147483647 - 0.5) * 2 * noise;
      for (let c = 0; c < 3; c += 1) pixels.data[i + c] += shift;
    }
    ctx.putImageData(pixels, 0, 0);
  }
  return { url: canvas.toDataURL(mime, 0.85), width: canvas.width, height: canvas.height };
};

/* In the page: exactly what DocumentImport does with a file it is handed. */
const READ = async ({ base64, name, type }) => {
  const [files, kinds, results, ocr] = await Promise.all([
    import('/src/lib/result-file.ts'),
    import('/src/domain/document-type.ts'),
    import('/src/domain/result-import.ts'),
    import('/src/lib/ocr.ts'),
  ]);
  const bytes = new Uint8Array(await (await fetch(`data:;base64,${base64}`)).arrayBuffer());
  const file = new File([bytes], name, { type });
  window.__ocr ??= await ocr.startOcr();
  const recognize = (...args) => window.__ocr.recognize(...args);
  try {
    const reading =
      type === 'application/pdf'
        ? await files.readPdfFile(await file.arrayBuffer(), recognize)
        : await files.readImageFile(file, recognize);
    return {
      type: kinds.classifyDocument(reading.lines).type,
      source: reading.source,
      card: results.parseResultCard(reading.lines),
      lines: reading.lines.map((l) => l.text),
    };
  } catch (cause) {
    return { type: 'refused', error: String(cause.message ?? cause), card: null, lines: [] };
  }
};

/* ------------------------------------------------------------- scoring --- */

const same = (a, b) =>
  String(a).toUpperCase().replace(/\s+/g, ' ').trim() ===
  String(b).toUpperCase().replace(/\s+/g, ' ').trim();

/**
 * `silent` is the figure that matters: a wrong value on a row that carries no
 * warning, which a student has no reason to look at twice.
 */
function score(spec, read, note) {
  const tally = {};
  const bump = (field, truth, got, warned = false) => {
    const count = (tally[field] ??= { correct: 0, wrong: 0, silent: 0, missing: 0 });
    const empty = got === null || got === undefined || got === '';
    if (truth === null || truth === '') {
      // Not printed: right only if the reader leaves it blank.
      if (empty) count.correct += 1;
      else miss(count, field, truth, got, warned);
    } else if (empty) {
      count.missing += 1;
      note(`${field}: missing (printed ${String(truth)})`);
    } else if (same(truth, got)) count.correct += 1;
    else miss(count, field, truth, got, warned);
  };
  const miss = (count, field, truth, got, warned) => {
    count.wrong += 1;
    if (!warned) count.silent += 1;
    note(
      `${field}: printed ${String(truth)}, read ${String(got)}${warned ? ' (flagged)' : ' SILENT'}`,
    );
  };
  /* What the app shows: nothing at all when the document was not taken for a result. */
  const card = read.type === 'result' ? read.card : null;

  bump('seat number', spec.usn === null ? null : USN, card?.seatNumber);
  if (spec.grades) {
    bump('semester', 4, card?.semester);
    for (const g of GRADES) {
      const got = card?.rows.find((r) => r.subjectCode === g.code);
      bump('subject code', g.code, got?.subjectCode);
      bump('title', g.title, got?.subjectTitle);
      bump('credits', g.credits, got?.credits);
      bump('grade', g.grade, got?.gradeLetter);
    }
    bump('SGPA', '6.63', card?.sgpa);
    bump('CGPA', '7.12', card?.cgpa);
    return tally;
  }

  const rows = spec.blocks.flatMap(([semester, list]) => list.map((r) => ({ ...r, semester })));
  for (const truth of rows) {
    const got = card?.rows.find((r) => same(r.subjectCode, truth.code));
    const warned = (got?.warnings.length ?? 0) > 0;
    bump('semester', truth.semester, got ? card.semester : null, card?.warnings.length > 0);
    bump('subject code', truth.code, got?.subjectCode);
    /* A row the reader set aside is shown to the student as unreadable, so a
       value absent from it is missing, not blank. */
    const field = (name, value, read_) =>
      got ? bump(name, value, read_, warned) : bump(name, value ?? 'blank', null);
    field('title', truth.title, got?.subjectTitle);
    field('internal', truth.internal, got?.internal);
    field('external', truth.external, got?.external);
    field('total', truth.total, got?.total);
    field('result status', truth.status, got?.resultStatus);
    /* What SGPA needs from the card itself. Credits come from the catalogue. */
    const usable =
      got &&
      same(got.total, truth.total) &&
      (truth.status === null || same(got.resultStatus, truth.status));
    bump('SGPA input', 'usable', usable ? 'usable' : null);
  }
  for (const extra of card?.rows ?? []) {
    if (!rows.some((r) => same(r.code, extra.subjectCode)))
      bump('invented row', null, extra.subjectCode, extra.warnings.length > 0);
  }
  return tally;
}

/* ----------------------------------------------------------------- run --- */

await mkdir(OUT, { recursive: true });
const { createServer } = await import(
  pathToFileURL(createRequire(join(WEB, 'package.json')).resolve('vite')).href
);
const server = await createServer({
  root: WEB,
  configFile: join(WEB, 'vite.config.ts'),
  logLevel: 'error',
  server: { port: PORT, strictPort: true, host: '127.0.0.1', hmr: false },
});
await server.listen();
// CHANNEL=chrome uses the installed Chrome when Playwright's own is not downloaded.
const browser = await chromium.launch({ channel: process.env.CHANNEL });
const app = await browser.newPage();
const strayed = [];
app.on('request', (r) => {
  if (!/^(data|blob):/.test(r.url()) && !r.url().startsWith(ORIGIN)) strayed.push(r.url());
});
/* A blank page on the app's origin: the modules run, the app does not. */
await app.route(`${ORIGIN}/__corpus`, (r) =>
  r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
);
await app.goto(`${ORIGIN}/__corpus`);

/*
 * REAL=<truth.json>: your own documents, kept outside the repository. Counts
 * only — no value from them is printed or written — so two versions of the
 * reader can be compared on real print without disclosing anything.
 */
if (process.env.REAL) {
  const { documents } = JSON.parse(await readFile(process.env.REAL, 'utf8'));
  const types = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };
  for (const [index, { file }] of documents.entries()) {
    const extension = file.split('.').pop().toLowerCase();
    const read = await app.evaluate(READ, {
      base64: (await readFile(file)).toString('base64'),
      name: `document.${extension}`,
      type: types[extension],
    });
    const rows = read.card?.rows ?? [];
    const { otherSemesterRows, ...card } = read.card ?? {};
    const digest = createHash('sha256').update(JSON.stringify(card)).digest('hex').slice(0, 8);
    console.log(
      `real ${String(index + 1)}: ${read.type} via ${read.source ?? '-'}, ${String(rows.length)} rows, ` +
        `${String(rows.filter((r) => r.internal + r.external === r.total).length)} add up, ` +
        `${String(rows.filter((r) => r.subjectTitle).length)} titled, ` +
        `${String(rows.filter((r) => r.warnings.length > 0).length)} flagged, ` +
        `${String((read.card?.unreadableRows.length ?? 0) + (otherSemesterRows?.length ?? 0))} set aside, semester ${read.card?.semester ? 'read' : 'not read'}, digest ${digest}`,
    );
  }
}

const report = {};
for (const [name, spec] of Object.entries(CORPUS)) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) continue;
  const view = await browser.newPage({
    viewport: { width: spec.width ?? 1000, height: 700 },
    deviceScaleFactor: spec.scale ?? 1,
  });
  await view.setContent(spec.html);
  let bytes;
  let type = 'application/pdf';
  if (spec.as === 'pdf') bytes = await view.pdf({ format: 'A4', printBackground: true });
  else {
    const png = await view.screenshot({ fullPage: true });
    type = spec.as === 'scan' ? 'image/jpeg' : (spec.mime ?? 'image/png');
    const { html: _html, blocks: _blocks, ...damage } = spec;
    const drawn = await app.evaluate(DAMAGE, {
      ...damage,
      mime: type,
      url: `data:image/png;base64,${png.toString('base64')}`,
    });
    bytes = Buffer.from(drawn.url.split(',')[1], 'base64');
    if (spec.as === 'scan') {
      bytes = scannedPdf(bytes, drawn.width, drawn.height);
      type = 'application/pdf';
    }
  }
  await view.close();
  const extension = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg' }[type];
  await writeFile(join(OUT, `${name}.${extension}`), bytes);

  const read = await app.evaluate(READ, {
    base64: Buffer.from(bytes).toString('base64'),
    name: `${name}.${extension}`,
    type,
  });
  const notes = [];
  report[name] = {
    outcome: read.type,
    lines: read.lines,
    via: read.source ?? null,
    error: read.error,
    unreadable: read.card?.unreadableRows.map((l) => l.text) ?? [],
    fields: score(spec, read, (text) => notes.push(text)),
    notes,
  };
  const all = Object.values(report[name].fields);
  const sum = (key) => all.reduce((n, count) => n + count[key], 0);
  console.log(
    `${name.padEnd(26)} ${read.type.padEnd(12)} correct ${String(sum('correct')).padStart(3)}  missing ${String(sum('missing')).padStart(3)}  wrong ${String(sum('wrong')).padStart(2)} (${String(sum('silent'))} silent)`,
  );
  if (process.env.SHOW) for (const text of notes) console.log(`    ${text}`);
}

const totals = (names) => {
  const out = {};
  for (const name of names)
    for (const [field, count] of Object.entries(report[name].fields)) {
      out[field] ??= { correct: 0, wrong: 0, silent: 0, missing: 0 };
      for (const key of Object.keys(count)) out[field][key] += count[key];
    }
  return out;
};
const names = Object.keys(report);
const groups = {
  'MARKS CARDS, TEXT PDF': names.filter((n) => CORPUS[n].as === 'pdf' && !CORPUS[n].grades),
  'MARKS CARDS, FROM A PICTURE': names.filter((n) => CORPUS[n].as !== 'pdf' && !CORPUS[n].grades),
  'GRADE CARDS': names.filter((n) => CORPUS[n].grades),
};
for (const [group, members] of Object.entries(groups)) {
  if (members.length === 0) continue;
  console.log(`\n${group} (synthetic, ${String(members.length)} documents)`);
  for (const [field, count] of Object.entries(totals(members))) {
    const n = count.correct + count.wrong + count.missing;
    console.log(
      `  ${field.padEnd(14)} ${String(count.correct).padStart(3)}/${String(n).padEnd(3)} correct  ${String(count.missing).padStart(3)} missing  ${String(count.wrong).padStart(2)} wrong (${String(count.silent)} silent)`,
    );
  }
}
if (strayed.length) console.log(`\nREQUESTS LEFT THIS MACHINE: ${strayed.join(', ')}`);
await writeFile(join(OUT, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(`\nDocuments and report: ${OUT}`);

await app.evaluate(() => window.__ocr?.close());
await browser.close();
await server.close();

/* A wrong value nobody is told about is the one outcome that is never acceptable. */
const silent = names
  .flatMap((n) => Object.values(report[n].fields))
  .reduce((n, c) => n + c.silent, 0);
process.exit(silent > 0 || strayed.length > 0 ? 1 : 0);
