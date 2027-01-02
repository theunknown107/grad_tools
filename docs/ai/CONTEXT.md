# GradTools: the map

One change goes through these steps in order. Feedback starts the next round.

| Step                                        | Job                                            | Result                        |
| ------------------------------------------- | ---------------------------------------------- | ----------------------------- |
| [01-plan](steps/01-plan/CONTEXT.md)         | Pick the next change and define "done"         | `output/brief.md`             |
| [02-build](steps/02-build/CONTEXT.md)       | Make that change, with its test                | the code, `output/changes.md` |
| [03-test](steps/03-test/CONTEXT.md)         | Test it and record the real results            | `output/test-report.md`       |
| [04-release](steps/04-release/CONTEXT.md)   | Check that it is ready, then stop for approval | `output/release-check.md`     |
| [05-feedback](steps/05-feedback/CONTEXT.md) | Turn student feedback into a ranked list       | `output/feedback.md`          |

- Every step also follows [shared/rules.md](shared/rules.md).
- Run a step with "run step 01". The next step starts only when the owner says so.
- `output/` stays on this computer. Git ignores it, because the repository is public.
- Code, tests and docs stay where they are. The contracts name their paths.
- A second result gets `-v2`, then `-v3`. The next step reads the newest one.
