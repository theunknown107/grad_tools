# GradTools: executive summary

> Describes the release-candidate line at `148046d`, not `master`. See
> [which code this describes](README.md#which-code-this-describes).

## The problem

A VTU engineering student needs to know a few numbers to plan a semester: their
SGPA and CGPA, the percentage and class those convert to, and whether their
attendance in each course keeps them eligible for the semester-end exam. The
rules behind those numbers are in VTU's regulations, which are long PDFs,
differ between schemes (2021, 2022, 2025), and are amended by separate
circulars (see the [document register](vtu-document-register.md)).

That creates two concrete failure points:

- **Wrong formulas in circulation.** Many third-party calculators convert CGPA
  to a percentage with `(CGPA − 0.75) × 10`. VTU publishes that formula for the
  2015–2018 schemes only. For the 2022 scheme the regulation says
  `CGPA × 10` (22OB 6.7). The gap is always 7.5 percentage points. For a CGPA
  of 7.50 that is 75.0% (First Class with Distinction) against 67.5% (First
  Class).
- **Attendance is easy to misjudge.** The 2022 rule is 85% per course, with up to
  10 percentage points condonable at the Vice-Chancellor's discretion, and DX
  (barred from the exam) below 75% (22OB 3.7). Condonation is a decision, not a
  right, so a student who plans on it is taking a risk they may not see.

## What GradTools is

A local-first web and Android app that keeps a student's results, attendance and
timetable, and computes each academic figure from the regulation's own rules,
with the clause shown next to the number.

- Records stay on the device by default. Signing in is optional and only adds
  sync.
- Result sheets, timetables and exam schedules can be imported from PDFs, photos
  or Office files. Reading happens on the device, and the student confirms every
  import before it is saved.
- The rules engine is a separate, dependency-free package with 100% test
  coverage enforced. Where the regulation is silent (for example the grade
  point of AB), it refuses to compute rather than guess.

Full feature status, with the evidence for each: [product baseline](gradtools-product-baseline.md).

## Who it is for, today

Students of non-autonomous VTU-affiliated colleges under the 2022 scheme. The
bundled course catalogue covers CSBS and the first-year CSE and Civil streams;
students of other branches enter their subjects or import them. A 2025 rule set
exists and is mapped against the regulations in
[rule-to-implementation-mapping.md](rule-to-implementation-mapping.md), with
open items that must be closed before 2025 screens are switched on.

## What GradTools is not

- Not affiliated with or endorsed by VTU, and not a source of official results.
- Not a scraper. It does not fetch VTU's websites at runtime; it links to them.
- Not an AI advisor. Calculations are deterministic. An optional "Read with AI"
  import exists for signed-in students, and its output goes through the same
  review and rules as any other import.

## Where it stands

Working software with a large automated test suite, a web deployment and an
Android build verified on a real device. Not yet done: legal review of the
terms, a privacy policy, 2025-scheme screens, background notifications on
Android, and recognition accuracy measured on more than a handful of documents.
The [roadmap](roadmap.md) orders these.
