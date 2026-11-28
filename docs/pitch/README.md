# GradTools: product and research dossier

Evidence-backed documents about what GradTools is, what it does today, and the
regulations and research it rests on. Everything here was checked against the
code at commit `148046d` or against the cited source, on 2026-11-28.

| Document | What it covers |
| --- | --- |
| [Executive summary](executive-summary.md) | The problem, the product, who it is for, and what it is not |
| [Product baseline](gradtools-product-baseline.md) | Every feature with its status, implementation, tests and limits; data provenance; security controls |
| [VTU document register](vtu-document-register.md) | 18 official VTU regulations and notifications, clause by clause, with a 2021/2022/2025 comparison |
| [Rule to implementation mapping](rule-to-implementation-mapping.md) | Each academic rule, its clause and the code that implements it, with open items |
| [Literature review](literature-review.md) | 18 verified open-access papers across nine areas |
| [Literature shortlist](literature-shortlist.md) | The five papers most relevant to GradTools' design |
| [Literature verification log](literature-verification-log.md) | How each paper was verified, and what was excluded and why |
| [references.bib](references.bib) | BibTeX for the literature review |
| [Roadmap](roadmap.md) | What comes next, in order, with a "done when" for each item |
| [Security, privacy and reliability](security-privacy-reliability.md) | Controls in the code, and known limits |
| [Validation metrics](validation-metrics.md) | What is measured, what has been measured, and what has not |

## Which code this describes

The product documents here describe the release-candidate line at commit
[`148046d`](https://github.com/theunknown107/grad_tools/tree/148046d) (branch
`integrate/rc-into-prod`), which is not yet merged into `master`. They are kept
as written so the evidence stays tied to the revision it was checked against.

`master` does not yet contain these parts of that line:

- Clerk sign-in. `master` uses optional Supabase Auth.
- The Android (Capacitor) build.
- Import of Office files (DOCX, XLSX, ODT). `master` reads images and PDFs.
- The optional "Read with AI" document import and its server router.
- The terms-acceptance gate.
- The 2025 rule set (`packages/academic-rules/src/rulesets/vtu-2025.ts`).
  `master` implements the 2022 scheme only.

The regulation register and the literature documents do not depend on the code
revision. For the code on `master`, see the
[architecture diagrams](../architecture/README.md), which describe `master`.

GradTools is not affiliated with or endorsed by VTU. Regulation summaries here
are paraphrases for reference; the official documents linked in the register
are authoritative.
