# Step 02: build

Job: make the change in the brief, with its test.

## Read

| file                           | which part                                                  | why                        |
| ------------------------------ | ----------------------------------------------------------- | -------------------------- |
| ../../shared/rules.md          | all                                                         | the limits                 |
| ../01-plan/output/brief.md     | all                                                         | what to build              |
| ../../skills.md                | "Architecture boundaries", and "UI conventions" for screens | how this code is organised |
| the code files the brief names | all, and whatever calls them                                | the change itself          |

## Do

1. Check that `git status` is clean, or that you know every change in it.
2. Write a test that fails without the change.
3. Make the smallest change that passes it.
4. Run Prettier, ESLint and the type check on what changed.
5. Update the docs that the change makes wrong.

## Check

- Does the new test fail on the old code and pass on the new code?
- Does the diff hold only what the brief asks for?
- Is every "done" line in the brief covered?

## Write

The code, not pushed. output/changes.md: files changed, why, the new test, what is still open.
