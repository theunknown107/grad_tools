/**
 * The document corpus: what each synthetic document prints, and how it is drawn.
 *
 * One source. The page is drawn FROM the truth below, and `ground-truth.json`
 * is written from the same objects, so the two cannot disagree.
 *
 * Two sets:
 *   dev     the layouts and kinds of damage the readers were developed against
 *   heldout random subjects, marks, typefaces and damage from a fixed seed;
 *           not looked at while tuning
 *
 * EVERY VALUE IS INVENTED. No VTU college has the code XX and no VTU scheme issues
 * a `BQ`/`QS` code. Layouts: docs/research/DOCUMENT_PROCESSING_GROUND_TRUTH.md.
 */

const USN = '1XX88CS001';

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
/* Printed as text, which is how absence is often shown; and marks not printed at all. */
const NO_MARK = [
  row('BQS401', 'ANALYSIS & DESIGN OF ALGORITHMS', 46, 34),
  { ...row('BQS402', 'MICROCONTROLLERS', 40, 0, 'A'), external: null, printed: 'AB' },
  { ...row('BQS403', 'DATABASE MANAGEMENT SYSTEMS', 38, 0, 'A'), external: null, printed: '-' },
  { ...row('BQSL404', 'ALGORITHMS LAB', 50, 46), total: null },
  row('BQOK407', 'BIOLOGY FOR ENGINEERS', 48, 41),
];
const S18 = [
  row('18QS51', 'MANAGEMENT AND ENTREPRENEURSHIP', 36, 41),
  row('18QS52', 'COMPUTER NETWORKS AND SECURITY', 34, 22),
  row('18QSL57', 'COMPUTER NETWORK LABORATORY', 38, 52),
  row('18QS56', 'UNIX PROGRAMMING', 30, 12, 'F'),
];
const S21 = [
  row('21QS31', 'TRANSFORM CALCULUS AND SERIES', 41, 27),
  row('21QS32', 'DATA STRUCTURES AND APPLICATIONS', 44, 38),
  row('21QSL35', 'OBJECT ORIENTED PROGRAMMING LAB', 47, 45),
  row('21QS34', 'COMPUTER ORGANIZATION', 25, 11, 'F'),
];
const S25 = [
  row('1BQATC101', 'APPLIED MATHEMATICS I', 42, 31),
  row('1BQHEC102', 'APPLIED CHEMISTRY', 39, 28),
  row('1BQLC105', 'PROGRAMMING IN C', 45, 40),
  row('1BQGL158', 'COMMUNICATION SKILLS', 48, 44),
];
const grade = (code, title, credits, letter) => ({ code, title, credits, grade: letter });
const GRADES = [
  grade('BQS401', 'ANALYSIS & DESIGN OF ALGORITHMS', 4, 'A+'),
  grade('BQS402', 'MICROCONTROLLERS', 4, 'B'),
  grade('BQS403', 'DATABASE MANAGEMENT SYSTEMS', 4, 'A'),
  grade('BQSL404', 'ALGORITHMS LAB', 1, 'O'),
  grade('BQS405A', 'DISCRETE MATHEMATICAL STRUCTURES', 3, 'F'),
  grade('BQOK407', 'BIOLOGY FOR ENGINEERS', 2, 'B+'),
  grade('BQHK408', 'UNIVERSAL HUMAN VALUES COURSE', 1, 'P'),
  grade('BQPEK459', 'PHYSICAL EDUCATION', 0, 'PP'),
];

/* 22OB 6.6: O 10, A+ 9, A 8, B+ 7, B 6, C 5, P 4, F 0. PP carries no credits here. */
const POINTS = { O: 10, 'A+': 9, A: 8, 'B+': 7, B: 6, C: 5, P: 4, F: 0, PP: 0 };
const summary = (rows, cgpa) => {
  const credits = rows.reduce((n, r) => n + r.credits, 0);
  const points = rows.reduce((n, r) => n + r.credits * POINTS[r.grade], 0);
  return {
    sgpa: (points / credits).toFixed(2),
    cgpa,
    earned: rows.reduce((n, r) => n + (r.grade === 'F' ? 0 : r.credits), 0),
  };
};

/* ------------------------------------------------------------- drawing --- */

const cell = (value, tag = 'td') => `<${tag}>${value ?? '&nbsp;'}</${tag}>`;
const line = (cells, tag) => `<tr>${cells.map((value) => cell(value, tag)).join('')}</tr>`;
const VTU = '<h2>VISVESVARAYA TECHNOLOGICAL UNIVERSITY, BELAGAVI</h2>';
const LEGEND =
  '<p class="legend">Nomenclature / Abbreviations : P -&gt; PASS, F -&gt; FAIL, A -&gt; ABSENT, W -&gt; WITHHELD, X, NE -&gt; NOT ELIGIBLE</p>';

function page(body, css = '') {
  return `<!doctype html><meta charset="utf-8"><style>
    body{font:15px Arial,sans-serif;color:#111;background:#fff;margin:24px}
    h2{font-size:19px}h3{font-size:16px}
    table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:6px 8px;text-align:left}
    .legend{font-size:12px}.next{break-before:page}${css}</style><body>${body}</body>`;
}

const COLUMNS = {
  code: ['Subject Code', (r) => r.code],
  title: ['Subject Name', (r) => r.title],
  internal: ['Internal Marks', (r) => r.internal],
  external: ['External Marks', (r) => r.printed ?? r.external],
  total: ['Total', (r) => r.total],
  status: ['Result', (r) => r.status],
  date: ['Announced / Updated on', () => '2026-03-13'],
  serial: ['Sl. No', (_r, i) => i + 1],
};
const USUAL = ['code', 'title', 'internal', 'external', 'total', 'status', 'date'];

function marksPage(doc, { css, heading = true, columns = USUAL, split }) {
  const table = (rows) =>
    `<table><colgroup>${columns.map((c) => `<col class="${c}">`).join('')}</colgroup>${line(
      columns.map((c) => COLUMNS[c][0]),
      'th',
    )}${rows.map((r, i) => line(columns.map((c) => COLUMNS[c][1](r, i)))).join('')}</table>`;
  const top = heading
    ? `${VTU}<h3>VTU PROVISIONAL RESULTS OF UG / PG EXAMINATION</h3>
       <p>University Seat Number : ${doc.usn}</p><p>Student Name : SAMPLE STUDENT</p>`
    : '';
  const body = doc.semesters
    .map(({ semester, rows }) => {
      const label = semester ? `<p>Semester : ${semester}</p>` : '';
      return split
        ? `${label}${table(rows.slice(0, split))}<div class="next"></div>${table(rows.slice(split))}`
        : label + table(rows);
    })
    .join('');
  return page(top + body + LEGEND, css);
}

function gradesPage(doc, { css, serial = false }) {
  const [{ semester, rows }] = doc.semesters;
  const head = ['Course Code', 'Course Title', 'Credits', 'Letter Grade', 'Credits Earned'];
  const body = rows.map((g) => [
    g.code,
    g.title,
    g.credits,
    g.grade,
    g.grade === 'F' ? 0 : g.credits,
  ]);
  return page(
    `${VTU}<h3>GRADE CARD</h3>
    <p>University Seat Number : ${doc.usn}</p><p>Semester : ${semester}</p>
    <table><colgroup>${serial ? '<col>' : ''}<col class="code"><col class="title"></colgroup>
    ${line(serial ? ['Sl. No', ...head] : head, 'th')}
    ${body.map((r, i) => line(serial ? [i + 1, ...r] : r)).join('')}</table>
    <p>Total Credits Earned : ${doc.earned}</p><p>SGPA : ${doc.sgpa}</p>${doc.cgpa ? `<p>CGPA : ${doc.cgpa}</p>` : ''}`,
    css,
  );
}

/* Not results. Taking one of these for a result is a false acceptance. */
const RECEIPT = page(
  `<h2>SAMPLE COLLEGE OF ENGINEERING</h2><h3>FEE RECEIPT</h3><p>Receipt No : 40412</p><p>Semester : 4</p>
   <table>${line(['Particulars', 'Amount'], 'th')}${line(['Tuition fee', 45000])}${line(['Examination fee', 2100])}
   ${line(['Library', 500])}${line(['Total', 47600])}</table><p>Received with thanks. This is a computer generated receipt.</p>`,
);
const TEACHING = page(
  `${VTU}<h3>Scheme of Teaching and Examinations 2022</h3><p>Semester : 4</p>
   <table>${line(['Sl. No', 'Course Code', 'Course Title', 'L', 'T', 'P', 'CIE Marks', 'SEE Marks', 'Total Marks', 'Credits'], 'th')}
   ${STANDARD.map((r, i) => line([i + 1, r.code, r.title, 3, 0, 0, 50, 50, 100, 4 - (i % 3)])).join('')}</table>`,
);
const ATTENDANCE = page(
  `<h2>SAMPLE COLLEGE OF ENGINEERING</h2><h3>Attendance Report</h3><p>Semester : 4</p>
   <table>${line(['Subject Code', 'Subject Name', 'Held', 'Attended', 'Percentage'], 'th')}
   ${STANDARD.map((r, i) => line([r.code, r.title, 40, 30 + i, ((30 + i) * 2.5).toFixed(0)])).join('')}</table>`,
);

/* ------------------------------------------------------------- the set --- */

const marksDoc = (semesters, extra = {}) => ({ kind: 'marks', usn: USN, semesters, ...extra });
const one = (rows, semester = 4) => [{ semester, rows }];
const gradesDoc = (rows, cgpa, semester = 4) => ({
  kind: 'grades',
  usn: USN,
  semesters: one(rows, semester),
  ...summary(rows, cgpa),
});

const NARROW = '.title{width:150px}.code{width:90px}';
const PLAIN = 'th,td{border:0}';
const PHONE =
  'body{font-size:9px;margin:6px}h2{font-size:12px}h3{font-size:10px}th,td{padding:3px}.legend{font-size:7px}';
const DARK = 'body{background:#121212;color:#e4e4e4}th,td{border-color:#555}';

const pdf = { group: 'text PDF', as: 'pdf' };
const imagePdf = { group: 'image PDF', as: 'scan', scale: 2 };
const scan = { group: 'scan', as: 'scan', scale: 2 };
const shot = { group: 'screenshot', as: 'image' };
const photo = { group: 'photo', as: 'image', scale: 2, mime: 'image/jpeg' };

const four = marksDoc(one(STANDARD));
const card = gradesDoc(GRADES, '7.12');
const m = (doc, draw, options = {}) => ({ ...doc, ...draw, html: marksPage(doc, options) });
const g = (doc, draw, options = {}) => ({ ...doc, ...draw, html: gradesPage(doc, options) });
const other = (html, draw) => ({ kind: 'other', usn: null, semesters: [], ...draw, html });

const DEV = {
  'text-pdf': m(four, pdf),
  'text-pdf-wrapped-titles': m(four, pdf, { css: NARROW }),
  'text-pdf-no-rules': m(four, pdf, { css: PLAIN }),
  'text-pdf-2018-scheme': m(marksDoc(one(S18, 5)), pdf),
  'text-pdf-2021-scheme': m(marksDoc(one(S21, 3)), pdf),
  'text-pdf-2025-scheme': m(marksDoc(one(S25, 1)), pdf),
  'text-pdf-awkward': m(marksDoc(one(AWKWARD)), pdf),
  'text-pdf-mark-as-text': m(marksDoc(one(NO_MARK)), pdf),
  'text-pdf-no-semester': m(marksDoc(one(STANDARD, null)), pdf),
  'text-pdf-two-semesters': m(
    marksDoc([
      { semester: 4, rows: STANDARD },
      { semester: 2, rows: S18 },
    ]),
    pdf,
  ),
  'text-pdf-two-pages': m(four, pdf, { split: 5 }),
  'text-pdf-serial-column': m(four, pdf, { columns: ['serial', ...USUAL] }),
  'text-pdf-external-first': m(four, pdf, {
    columns: ['code', 'title', 'external', 'internal', 'total', 'status', 'date'],
  }),
  'image-pdf': m(four, imagePdf),
  'image-pdf-wrapped-titles': m(four, imagePdf, { css: NARROW }),
  'image-pdf-no-rules': m(four, imagePdf, { css: PLAIN }),
  'image-pdf-two-semesters': m(
    marksDoc([
      { semester: 4, rows: STANDARD },
      { semester: 2, rows: S21 },
    ]),
    imagePdf,
  ),
  'scan-skewed-noisy': m(four, { ...scan, turn: 1.5, noise: 28 }),
  'scan-grey-paper': m(
    four,
    { ...scan, blur: 0.8, noise: 18 },
    { css: 'body{background:#cfcabc;color:#4a4a4a}' },
  ),
  'scan-faint': m(
    four,
    { ...scan, noise: 10 },
    { css: 'body{color:#a9a9a9}th,td{border-color:#ccc}' },
  ),
  'scan-sideways': m(four, { ...scan, turn: 90, noise: 12 }),
  'scan-awkward': m(marksDoc(one(AWKWARD)), { ...scan, noise: 12 }),
  'screenshot-desktop': m(four, { ...shot, width: 1280 }),
  'screenshot-phone': m(four, { ...shot, width: 390, scale: 3 }, { css: PHONE }),
  'screenshot-dark': m(four, { ...shot, width: 412, scale: 2.6 }, { css: PHONE + DARK }),
  'screenshot-cropped': m(
    marksDoc(one(STANDARD, null), { usn: null }),
    { ...shot, scale: 1.5 },
    { heading: false },
  ),
  'screenshot-low-res': m(four, { ...shot, width: 1000, resize: 0.65 }),
  'screenshot-external-first': m(
    four,
    { ...shot, width: 1280, scale: 1.5 },
    { columns: ['code', 'title', 'external', 'internal', 'total', 'status', 'date'] },
  ),
  'photo-soft': m(four, { ...photo, turn: -2, blur: 1.6, noise: 24 }),
  'photo-tilted': m(four, { ...photo, turn: 4, blur: 0.8, noise: 14 }),
  'grade-card-pdf': g(card, pdf),
  'grade-card-pdf-no-rules': g(card, pdf, { css: PLAIN }),
  'grade-card-pdf-first-semester': g(gradesDoc(GRADES, null, 1), pdf, { serial: true }),
  'grade-card-image': g(card, { ...shot, scale: 2 }),
  'grade-card-scan': g(card, { ...scan, turn: 1, noise: 20, blur: 0.6 }),
  'grade-card-photo': g(card, { ...photo, turn: -1.5, blur: 1.2, noise: 18 }),
  'other-fee-receipt-pdf': other(RECEIPT, pdf),
  'other-teaching-scheme-pdf': other(TEACHING, pdf),
  'other-teaching-scheme-image': other(TEACHING, { ...shot, scale: 1.6 }),
  'other-attendance-image': other(ATTENDANCE, { ...shot, scale: 1.6 }),
};

/* ------------------------------------------------------------- held out --- */

const NAMES = [
  'ENGINEERING MATHEMATICS III',
  'OPERATING SYSTEMS',
  'SOFTWARE ENGINEERING AND PROJECT MANAGEMENT',
  'THEORY OF COMPUTATION',
  'CLOUD COMPUTING',
  'MACHINE LEARNING',
  'WEB PROGRAMMING LABORATORY',
  'ENVIRONMENTAL STUDIES',
  'RESEARCH METHODOLOGY & IPR',
  'INTRODUCTION TO PYTHON PROGRAMMING',
  'FLUID MECHANICS',
  'STRENGTH OF MATERIALS',
  'DIGITAL SIGNAL PROCESSING',
  'CONTROL SYSTEMS',
  'POWER ELECTRONICS',
  'INDIAN CONSTITUTION',
  'NATIONAL SERVICE SCHEME',
  'PRINCIPLES OF MANAGEMENT',
  'COMPUTER GRAPHICS AND VISUALIZATION',
  'VLSI DESIGN AND TESTING',
];
const FONTS = ['Arial', "'Times New Roman'", 'Verdana', 'Calibri', 'Georgia', "'Courier New'"];

function heldout(seed = 20261224, count = 28) {
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const int = (low, high) => low + Math.floor(next() * (high - low + 1));
  const pick = (list) => list[int(0, list.length - 1)];
  const draws = [
    () => ({ ...pdf }),
    () => ({ ...imagePdf }),
    () => ({ ...scan, turn: next() * 4 - 2, noise: int(8, 26), blur: next() * 0.9 }),
    () => ({ ...shot, width: int(900, 1300), scale: pick([1, 1.25, 1.5]) }),
    () => ({ ...shot, width: int(360, 430), scale: pick([2, 2.6, 3]), phone: true }),
    () => ({ ...photo, turn: next() * 6 - 3, noise: int(8, 24), blur: 0.6 + next() }),
  ];
  const out = {};
  for (let n = 0; n < count; n += 1) {
    const semester = int(1, 8);
    const names = [...NAMES].sort(() => next() - 0.5).slice(0, int(6, 9));
    const letters = ['S', 'CK', 'SL', 'EC', 'ME', 'UK'];
    const code = (i) => `BQ${letters[i % 6]}${semester}0${i + 1}${next() < 0.25 ? 'B' : ''}`;
    const draw = draws[n % draws.length]();
    const css =
      `body{font-family:${pick(FONTS)}}` +
      (draw.phone ? PHONE : next() < 0.5 ? NARROW : '') +
      (next() < 0.25 ? PLAIN : '') +
      (next() < 0.3 ? 'th,td{text-align:center}' : '');
    const name = `heldout-${String(n + 1).padStart(2, '0')}-${draw.group.replace(' ', '-')}`;
    const usn = `9${pick(['QA', 'ZK', 'XB'])}${int(80, 99)}${pick(['CS', 'EC', 'ME'])}${String(int(1, 199)).padStart(3, '0')}`;
    if (next() < 0.3) {
      const rows = names.map((title, i) =>
        grade(code(i), title, int(1, 4), pick(['O', 'A+', 'A', 'B+', 'B', 'C', 'P', 'F'])),
      );
      const doc = {
        ...gradesDoc(rows, semester > 1 ? (5 + next() * 4.9).toFixed(2) : null, semester),
        usn,
      };
      out[name] = g(doc, draw, { css });
    } else {
      const rows = names.map((title, i) => {
        const internal = int(18, 50);
        const external = next() < 0.08 ? 0 : int(8, 50);
        const status = external === 0 ? 'A' : external < 18 || internal + external < 40 ? 'F' : 'P';
        return row(code(i), title, internal, external, status);
      });
      out[name] = m(marksDoc(one(rows, semester), { usn }), draw, { css });
    }
  }
  return out;
}

export const CORPUS = Object.fromEntries([
  ...Object.entries(DEV).map(([name, doc]) => [name, { ...doc, set: 'dev' }]),
  ...Object.entries(heldout()).map(([name, doc]) => [name, { ...doc, set: 'heldout' }]),
]);

/** What a reader is scored against: every printed value, and nothing about how it was drawn. */
export const truthOf = ({ set, group, kind, usn, semesters, sgpa, cgpa }) => ({
  set,
  group,
  kind,
  usn,
  sgpa: sgpa ?? null,
  cgpa: cgpa ?? null,
  rows: semesters.flatMap(({ semester, rows }) =>
    rows.map(({ code, title, internal, external, total, status, credits, grade: letter }) => ({
      semester,
      code,
      title,
      internal: internal ?? null,
      external: external ?? null,
      total: total ?? null,
      status: status ?? null,
      credits: credits ?? null,
      grade: letter ?? null,
    })),
  ),
});
