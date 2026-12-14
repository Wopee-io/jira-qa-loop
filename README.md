# Jira QA loop with Wopee.io

A coding agent reads a Jira story, Wopee.io tests each acceptance criterion in a real browser, and the verdict goes back onto the same ticket: a results comment, screenshots, a label and a status.

What is in here:

- `skills/jira-qa-loop/SKILL.md`: the steps the agent follows (Claude Code skill format).
- `scripts/attach-run-evidence.mjs`: uploads the run screenshots to the Jira work item through the Jira REST API. The Atlassian MCP server cannot attach files, and a Wopee.io screenshot link works for 1 hour.

## Set up

1. Connect the Atlassian MCP server (`https://mcp.atlassian.com/v2/mcp`) and the Wopee.io MCP server (`wopee-mcp` 1.46.1 or newer) to your agent.
2. Copy `.env.example` to `.env` and fill it in. The Jira token is only for the script.
3. Copy `skills/jira-qa-loop` into your project's `.claude/skills/`.

Then ask: "Test DEMO-4 with Wopee.io and post the result on the ticket."

## The script on its own

```sh
node --env-file=.env scripts/attach-run-evidence.mjs --issue DEMO-4 --runs <executedTestCaseUuid>,<executedTestCaseUuid>
```

`--dry-run --out shots` downloads the screenshots without touching Jira. Node 20 or newer, no dependencies. Tests: `npm test`.

## Status

Checked against Wopee.io with a dry run and 9 unit tests. The upload to Jira is covered by unit tests only, not yet by a real upload.

## Licence

MIT, see `LICENSE`.
