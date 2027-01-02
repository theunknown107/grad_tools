# Step 03: test

Job: test the change and record what really happened.

## Read

| file                          | which part                                | why                   |
| ----------------------------- | ----------------------------------------- | --------------------- |
| ../../shared/rules.md         | all                                       | the limits            |
| ../01-plan/output/brief.md    | "done"                                    | what must be true     |
| ../02-build/output/changes.md | all                                       | what to test          |
| ../../skills.md               | "Commands" and "Database tests"           | how to run the checks |
| ../../../../tests/README.md   | the table, then only the scripts you need | the browser checks    |

## Do

1. Run the type check, lint, Prettier on the changed files, and the related unit tests.
2. Before a release, run the full suite, with the database addresses set.
3. Build again, then run `tests/account-free-qa.mjs`.
4. If the change touches requests, files or saved data, run `tests/account-free-network-audit.mjs`.
5. Answer each "done" line with yes or no.

## Check

- Does every result come from a run on this code, with its numbers?
- Are skipped and missing tests listed as not tested?
- Was only made-up data used?

## Write

output/test-report.md: passed, failed, not tested, the commit tested. A failure goes back to step 02.
