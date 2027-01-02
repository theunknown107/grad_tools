# Step 04: release

Job: say whether this version can go to students, then stop for the owner's approval.

## Read

| file                                       | which part                                                     | why                        |
| ------------------------------------------ | -------------------------------------------------------------- | -------------------------- |
| ../../shared/rules.md                      | all                                                            | the limits                 |
| ../03-test/output/test-report.md           | all; if there is none, "What was tested" in ACCOUNT_FREE_V1.md | is it tested               |
| ../../skills.md                            | "Release verification"                                         | the checks a release needs |
| ../../../operations/ACCOUNT_FREE_V1.md     | "Still open before launch"                                     | what is missing            |
| ../../../legal/V1_REVIEW_CHECKLIST.md      | sections 1 and 5, "Sign-off"                                   | the legal texts            |
| ../../../operations/SERVICE_ACCOUNTS.md    | "Still to do"                                                  | mailbox and services       |
| ../../../operations/COST_AND_DEPLOYMENT.md | the part on what a push deploys                                | how a release happens      |

## Do

1. List every open item: what blocks the launch, what can wait, and who has to do it.
2. Compare the tested commit with the current one. If the code differs, go back to step 03.
3. Say go or no-go, with the reason.
4. Write the exact release steps and how to undo them.
5. Stop. Do not push, merge, deploy, publish legal text or change hosted settings.

## Check

- Does every blocker have a person next to it?
- Is it no-go while a legal text is a draft or a phone test is missing?
- Is there a way back to the version before?

## Write

output/release-check.md: go or no-go, blockers, what can wait, release steps, how to undo them.
