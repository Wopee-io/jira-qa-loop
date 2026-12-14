---
name: jira-qa-loop
description: Test a Jira story with Wopee.io and put the verdict back on the ticket. Use when asked to test, verify or QA a Jira work item (for example "test DEMO-4", "run QA on this story", "is this ticket ready"), or to post Wopee.io results to Jira.
---

# Jira QA loop

Takes one Jira story from "Ready for QA" to a verdict on the same ticket: a results comment, screenshots, a label and a status. A person still decides what happens next.

Needs two MCP servers and one script:

- **Atlassian MCP** (`https://mcp.atlassian.com/v2/mcp`): reads the story, comments, labels, moves it.
- **Wopee.io MCP** (`wopee-mcp` 1.46.1 or newer): creates the tests and runs them in a real browser.
- **`scripts/attach-run-evidence.mjs`**: uploads the run screenshots. The Atlassian MCP cannot attach files, and a Wopee.io screenshot link works for 1 hour only.

## Steps

1. **Read the story.** `getJiraIssue` with the key. Take the acceptance criteria and any test data (codes, accounts, URLs) from the description. If it has no acceptance criteria, stop and say so: there is nothing to verify against.
2. **Check the Wopee.io project.** `wopee_setup_check`. The App URL must be the app the story is about. If it is another app, stop and ask.
3. **Write one test case per acceptance criterion.** `wopee_fetch_analysis_suites` for the analysis, `wopee_fetch_artifact` (`USER_STORIES`) for what is there, then `wopee_update_artifact` with the story as one user story and each criterion as a test case. It replaces the whole artifact, so keep the existing user stories in the content you send. In each description give the objective (quote the criterion), preconditions, steps and the expected result, with the exact values from the story. Write what the story asks for, not what the app does today.
4. **Run.** `wopee_dispatch_agent` with every test case, then `wopee_wait_for_execution` with the same input until all have a verdict. Runs take a few minutes each. Never report a verdict before the run has one.
5. **Attach the screenshots.** Within the hour:

   ```sh
   node scripts/attach-run-evidence.mjs --issue DEMO-4 --runs <executedTestCaseUuid>,<executedTestCaseUuid>
   ```

   It prints, per run, the attached file name, the Commander link and the failing step. `--dry-run --out shots` downloads without touching Jira.
6. **Comment.** `addCommentToJiraIssue`: one line with the count ("2 of 3 acceptance criteria passed"), where it was tested, then a table with the criterion, the verdict and one sentence on what the agent saw. Link the run in Commander (`runUrl`) and name the attached files. Do not paste a `screenshotUrl`: it stops working after an hour.
7. **Label and status.** All passed: label `wopee-passed`, status "QA passed". Anything else: label `wopee-failed`, status "QA failed". Replace the other label if it is there. Get the transition id from `getTransitionsForJiraIssue`; if the status does not exist on this board, leave the status and say so in the comment.

## Rules

- Do not close the ticket or move it to Done. "QA passed" is the furthest this goes unless the user asks.
- A run that ended `INCOMPLETE`, or one a verdict gate flagged (`integrityFlagged`), is not a pass. Report it as it is.
- One comment per round. On a rerun, add a new comment; do not edit the old one.
- If a screenshot cannot be attached, say so in the comment and keep the Commander link. Do not drop the verdict because the picture failed.
- Screenshots can show data of the app under test. Attach them only to the ticket the run belongs to.

## Settings

| Variable | For |
| --- | --- |
| `WOPEE_API_URL`, `WOPEE_API_KEY`, `WOPEE_PROJECT_UUID` | The Wopee.io project (Commander › More › Settings › API Keys) |
| `JIRA_SITE`, `JIRA_EMAIL`, `JIRA_API_TOKEN` | The Jira site, for the script only. Token from id.atlassian.com › Security › API tokens |

Keep them in a git-ignored `.env`. Never print them.
