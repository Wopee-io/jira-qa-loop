<h1 align="center">Jira QA loop with Wopee.io</h1>

<p align="center">
  <b>Ask your coding agent to test a Jira story. It comes back with a verdict on the ticket.</b><br>
  Wopee.io tests every acceptance criterion in a real browser, then the result goes onto the same ticket:<br>
  a comment, screenshots, a label and a status.
</p>

<p align="center">
  <a href="https://github.com/Wopee-io/jira-qa-loop/actions/workflows/ci.yml"><img src="https://github.com/Wopee-io/jira-qa-loop/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-blue.svg" alt="MIT licence"></a>
  <a href="https://www.npmjs.com/package/wopee-mcp"><img src="https://img.shields.io/npm/v/wopee-mcp?label=wopee-mcp" alt="wopee-mcp on npm"></a>
  <img src="https://img.shields.io/badge/node-%E2%89%A5%2020.6-brightgreen.svg" alt="Node 20.6 or newer">
</p>

<p align="center">
  <img src="docs/demo.gif" alt="35 second walkthrough: the agent reads a Jira story, Wopee.io tests it, the verdict lands on the ticket" width="860">
</p>

<p align="center">
  <sub>35 second walkthrough, built from the screenshots of the recorded run of 16 Dec 2026. <a href="docs/demo.mp4">Download as MP4</a>.</sub>
</p>

## One sentence in, a tested ticket out

```text
> Test DEMO-4 with Wopee.io and post the result on the ticket.
```

That is all you type. The agent does the rest:

```mermaid
flowchart LR
    A["Jira story<br>Ready for QA"] --> B["Agent reads the<br>acceptance criteria"]
    B --> C["One Wopee.io test<br>per criterion"]
    C --> D["Runs in a<br>real browser"]
    D --> E{"All passed?"}
    E -- yes --> F["Comment + screenshots<br>QA passed"]
    E -- no --> G["Comment + screenshots<br>QA failed"]
```

## What it looks like

The story is a checkout feature for a demo food delivery shop, with three acceptance criteria and a table of promo codes.

<p align="center"><img src="docs/img/jira-story.png" alt="The Jira story with acceptance criteria, test data, the QA passed status, the wopee-passed label and the attached screenshots" width="820"></p>

### Round 1: the app has a defect, the ticket says so

The promo code is accepted, but nothing comes off the total. Wopee.io catches it, and the ticket gets the verdict, what the agent saw, and the screenshot.

| What Wopee.io saw in the browser | What landed on the ticket |
| :---: | :---: |
| <img src="docs/img/app-failed.png" alt="Checkout order summary: promo FREESHIP shows minus 0 dollars and the total stays 17.44" width="300"> | <img src="docs/img/jira-failed.png" alt="Jira comment: 1 of 3 acceptance criteria passed, with one row per criterion, the run link and the attached screenshot name" width="430"> |

### Round 2: after the fix, the retest passes

Same story, same tests. The delivery fee now comes off, and the ticket moves to "QA passed".

| What Wopee.io saw in the browser | What landed on the ticket |
| :---: | :---: |
| <img src="docs/img/app-passed.png" alt="Checkout order summary: promo FREESHIP takes 2.99 dollars off and the total is 14.45" width="300"> | <img src="docs/img/jira-passed.png" alt="Jira comment: 3 of 3 passed, with a link to each run and the name of each screenshot" width="430"> |

## What is in here

| File | What it does |
| --- | --- |
| [`skills/jira-qa-loop/SKILL.md`](skills/jira-qa-loop/SKILL.md) | The seven steps the agent follows, in Claude Code skill format. Read it, change it, make it yours. |
| [`scripts/attach-run-evidence.mjs`](scripts/attach-run-evidence.mjs) | Uploads the run screenshots to the Jira work item through the Jira REST API. A Wopee.io screenshot link works for 1 hour, so the picture is copied onto the work item. The Atlassian tool `uploadAttachmentToJiraIssue` does the same without a Jira API token. |

No dependencies. One skill, one small script, two MCP servers.

## Set up in 3 steps

1. **Connect two MCP servers to your agent:** the Atlassian MCP server (`https://mcp.atlassian.com/v2/mcp`, or `https://mcp.atlassian.com/v2/mcp?tools=all` to attach screenshots without a Jira API token) and the Wopee.io MCP server ([`wopee-mcp`](https://www.npmjs.com/package/wopee-mcp) 1.46.1 or newer).
2. **Fill in the settings:** copy `.env.example` to `.env`. The Jira token is only for the script.
3. **Add the skill and the script:** copy `skills/jira-qa-loop` into your project's `.claude/skills/` and `scripts/attach-run-evidence.mjs` into its `scripts/`.

Then ask:

```text
> Test DEMO-4 with Wopee.io and post the result on the ticket.
```

No Wopee.io project yet? Start at [wopee.io](https://wopee.io).

## The script on its own

```sh
node --env-file=.env scripts/attach-run-evidence.mjs --issue DEMO-4 --runs <executedTestCaseUuid>,<executedTestCaseUuid>
```

`--dry-run --out shots` downloads the screenshots without touching Jira. Node 20.6 or newer. Tests: `npm test`.

## What the agent will not do

- It does not close the ticket. "QA passed" is as far as it goes; a person decides what happens next.
- It does not hide a run that did not finish or was marked for review. The comment says so, and the skill leaves that decision to you: the agent does not overrule such a mark on its own.
- It does not edit an old result. Every round gets a new comment, so the history stays on the ticket.

## Status

This is a demo, not a product. The loop was run end to end on the story shown above. The script is checked against Wopee.io with a dry run and 9 unit tests; its upload to Jira is covered by unit tests only, not yet by a real upload (the screenshots above were attached through the Jira page). The Atlassian tool `uploadAttachmentToJiraIssue` attached three screenshots to the same story on 15 Dec 2026. The pictures of both rounds, the story picture and the walkthrough video are from the recorded rounds of 16 Dec 2026, which use the file names `DEMO-4-run-<id>.jpg` that the skill now uses. The skill's titled test names (`DEMO-4 AC1: The Vanishing Delivery Fee`) came after those rounds, so the pictures and the video do not show them.

## Licence

MIT, see [`LICENSE`](LICENSE).
