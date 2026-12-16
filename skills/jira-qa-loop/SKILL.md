---
name: jira-qa-loop
description: Test a Jira story with Wopee.io and put the verdict back on the ticket. Use when asked to test, verify or QA a Jira work item (for example "test DEMO-4", "run QA on this story", "is this ticket ready"), or to post Wopee.io results to Jira.
---

# Jira QA loop

Takes one Jira story from "Ready for QA" to a verdict on the same ticket: a results comment, screenshots, a label and a status. A person still decides what happens next.

Needs two MCP servers and one script:

- **Atlassian MCP** (`https://mcp.atlassian.com/v2/mcp`): reads the story, comments, labels, moves it. Add `?tools=all` to the URL if you attach screenshots without a Jira API token.
- **Wopee.io MCP** (`wopee-mcp` 1.46.1 or newer): creates the tests and runs them in a real browser.
- **`scripts/attach-run-evidence.mjs`** from this repository, copied into your project: uploads the run screenshots. A Wopee.io screenshot link works for 1 hour only, so the picture must be copied onto the ticket.

## Steps

1. **Read the story.** `getJiraIssue` with the key. Take the acceptance criteria and any test data (codes, accounts, URLs) from the description. If it has no acceptance criteria, stop and say so: there is nothing to verify against.
2. **Check the Wopee.io project.** `wopee_setup_check`. The App URL must be the app the story is about. If it is another app, stop and ask.
3. **Write one test case per acceptance criterion.** `wopee_fetch_analysis_suites` for the analysis, `wopee_fetch_artifact` (`USER_STORIES`) for what is there. Look for a user story whose name starts with the ticket key followed by a space (`DEMO-4 `, so that `DEMO-40` does not match). If more than one matches, stop and say so. If one matches and its test cases still carry the story's current criteria, preconditions and test data (codes, amounts, accounts), keep it and go to step 4. Otherwise `wopee_update_artifact` with the story as one user story and each criterion as a test case, in place of the old one if there was one. Start the names with the ticket key: the user story `DEMO-4 <ticket title>`, the test cases `DEMO-4 AC1: <title>`, `DEMO-4 AC2: <title>` and so on, where the title is two to five words in the style of a film title that say what the criterion checks (`DEMO-4 AC1: The Vanishing Delivery Fee`). The update replaces the whole artifact, so keep the other user stories in the content you send. In each description give the objective (quote the criterion), preconditions, steps and the expected result, with the exact values from the story. Write what the story asks for, not what the app does today.
4. **Run.** `wopee_dispatch_agent` with the test cases of this ticket's user story only, then `wopee_wait_for_execution` with `suiteUuid` set to the `analysisSuiteUuid` the dispatch returned, and with its `executedTestCaseUuids`. Call it again with the same input until all have a verdict. Runs take a few minutes each. Never report a verdict before the run has one.
5. **Attach the screenshots.** Within the hour:

   ```sh
   node --env-file=.env scripts/attach-run-evidence.mjs --issue DEMO-4 --runs <executedTestCaseUuid>,<executedTestCaseUuid>
   ```

   It prints, per run, the attached file name, the Commander link and the failing step. A run whose line has an `error` was not attached. It takes at most 20 runs per call, and one wait result carries screenshot links for at most 20 runs: with more, work in batches of 20. `--dry-run --out shots` downloads without touching Jira. Without a Jira API token, download each `screenshotUrl` from the `wopee_wait_for_execution` result to a file named `DEMO-4-run-<first 8 characters of the run UUID>.jpg`, check that the file is a JPEG (an expired link returns a web page), and attach it with `uploadAttachmentToJiraIssue` and the file's absolute path: the first call returns an upload command to run in the shell, the second call attaches the uploaded file. The tool is in the full tool list (`https://mcp.atlassian.com/v2/mcp?tools=all`).
6. **Comment.** First call `listJiraIssueTransitions`, so that the comment can say which status the ticket gets. Then `addOrEditJiraIssueComment`, with no `commentId`: one line with the count ("2 of 3 acceptance criteria passed"), where it was tested, then a table with the criterion, the verdict and one sentence on what the agent saw. Link the run in Commander (`runUrl`) and name only the files that were attached. Do not paste a `screenshotUrl`: it stops working after an hour.
7. **Label and status.** All passed: label `wopee-passed`, status "QA passed". Anything else: label `wopee-failed`, status "QA failed". `editJiraIssue` replaces the label list: read the labels again with `getJiraIssue` just before the edit, take out the other result label, add the new one if it is not there yet and send the full list. Then `transitionJiraIssue` with the id of the transition that leads to that status. If no transition leads there from the current status, leave the status as it is; the comment already says so. If Jira refuses the transition, add a one-line comment that the status did not change and why.

## Rules

- Do not close the ticket or move it to Done. "QA passed" is the furthest this goes unless the user asks.
- A run that ended `INCOMPLETE`, or one a verdict gate flagged (`integrityFlagged`), is not a pass. Report it as it is. Do not overrule a flag from your own reading of a screenshot: only the user can, and the comment then names who checked.
- On a rerun, use the test cases of the ticket's user story (step 3). Write them again only when the acceptance criteria, the preconditions or the test data in the story changed.
- One results comment per round. On a rerun, add a new comment; do not edit the old one. The one-line note about a refused transition (step 7) is the only addition.
- If a screenshot cannot be attached, say so in the comment and keep the Commander link. Do not drop the verdict because the picture failed.
- Screenshots can show data of the app under test. Attach them only to the ticket the run belongs to.

## Settings

| Variable | For |
| --- | --- |
| `WOPEE_API_URL`, `WOPEE_API_KEY`, `WOPEE_PROJECT_UUID` | The Wopee.io project (Commander › More › Settings › API Keys) |
| `JIRA_SITE`, `JIRA_EMAIL`, `JIRA_API_TOKEN` | The Jira site, for the script only. Token from id.atlassian.com › Security › API tokens |

Keep them in a git-ignored `.env`. Never print them.
