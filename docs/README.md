# Documents

`specs/NN` is how code comments name the numbered documents: `docs/specs/16` is
[16_ACADEMIC_RULES_ENGINE.md](specs/16_ACADEMIC_RULES_ENGINE.md).

## Start here

| Question | Document |
| --- | --- |
| How is each figure calculated? | [16 Academic rules](specs/16_ACADEMIC_RULES_ENGINE.md), the only authority |
| What has been decided, and what is open? | [32 Decisions](specs/32_OPEN_QUESTIONS_AND_DECISIONS.md). It wins over older documents |
| How does the code fit together? | [Architecture](architecture/README.md), [hosting](architecture/TARGET_ARCHITECTURE.md) |
| What is left before version 1? | [Account-free V1](operations/ACCOUNT_FREE_V1.md), [legal checklist](legal/V1_REVIEW_CHECKLIST.md) |
| Security and privacy? | [Short version](security/SECURITY_AND_PRIVACY.md), [13 Threat model](specs/13_SECURITY_THREAT_MODEL.md) |
| How should it look? | [05 Design system](specs/05_UI_DESIGN_SYSTEM.md), [54 Themes](specs/54_THEMES.md) |
| How is it tested? | [22 Testing](specs/22_TESTING_AND_QA.md), [56 QA browser](specs/56_BROWSER_ENGINE.md) |
| Backup, and Android? | [51 Backup](specs/51_LOCAL_BACKUP.md), [48 Android](specs/48_STAGING_AND_ANDROID.md) |

## Folders

| Folder | What is in it |
| --- | --- |
| [specs/](specs/) | Numbered documents 01 to 56 |
| [architecture/](architecture/), [operations/](operations/) | How it is built, hosted and moved |
| [legal/](legal/), [security/](security/) | Draft policies' review notes, privacy, security |
| [product/](product/), [pitch/](pitch/) | Survey, priorities, the November 2026 dossier |
| [research/](research/) | VTU data findings, document-reading measurements |
| [ai/](ai/) | [Rules for coding agents](ai/skills.md) and their [research notes](ai/README.md) |
| [media/](media/README.md) | Screenshots and recordings |

## Outdated

Kept for history. Do not build from these.

| Document | Why |
| --- | --- |
| specs 06, 07, 09, 25 | August 2026 plans. They name tools never used (Drizzle, embeddings) and hosting since replaced |
| specs 11 | Plans Supabase Auth; the code uses Clerk ([49](specs/49_CLERK_CUTOVER.md)), for version 2 |
| specs 17, 18 | Describe question-paper code that was deleted ([36](specs/36_QUESTION_PAPERS_DEFERRED.md)) |
| specs 30, 33 | The first release plan and backlog, replaced by account-free version 1 |
| specs 34, 35, 46 | Audits of September 2026 code |
| specs 45, and the container steps in 48 | Replaced by the [runbook](architecture/MIGRATION_RUNBOOK.md) |
| specs 50 | Python reader, [not adopted](architecture/DOCUMENT_PROCESSING_ENGINE_DECISION.md) |
| [pitch/](pitch/README.md), [media/](media/README.md) | Describe November 2026 code, except the `2027-01` pictures |
| [research/RESULT_IMPORT_ACCURACY.md](research/RESULT_IMPORT_ACCURACY.md) | Measures the old reader |
| [research/vitest-4-upgrade-proposal.md](research/vitest-4-upgrade-proposal.md) | Done: the project uses Vitest 4 |

**For version 2 only** (accounts, sync, server): specs 10, 20, 42 to 44, 49 and 55,
[the sign-in test plan](AUTH_SESSION_TEST_PLAN.md) and the production plans in `operations/`.
