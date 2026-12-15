#!/usr/bin/env node
// Attaches the screenshots of Wopee.io test runs to a Jira work item.
//
// Why a script: a Wopee.io screenshot link opens for 1 hour only, so the picture has to be copied
// onto the ticket. This does it in one command through the Jira REST API. The Atlassian MCP tool
// uploadAttachmentToJiraIssue is the route without a Jira API token. Node 20.6 or newer, no
// dependencies.
//
//   node scripts/attach-run-evidence.mjs --issue DEMO-4 --runs <uuid>,<uuid> [--dry-run] [--out dir]
//
// Environment:
//   WOPEE_API_URL, WOPEE_API_KEY, WOPEE_PROJECT_UUID   the Wopee.io project the runs belong to
//   JIRA_SITE, JIRA_EMAIL, JIRA_API_TOKEN              e.g. yourteam.atlassian.net (not needed with --dry-run)
//
// Prints one JSON document: per run, its Commander link, failing step and the attached file.

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const EVIDENCE_QUERY = `query RunEvidence($projectUuid: ID!, $uuids: [ID!]!) {
  fetchRunEvidence(projectUuid: $projectUuid, executedTestCaseUuids: $uuids) {
    executedTestCaseUuid runUrl failingStep { name source } screenshotUrl screenshotCaption
  }
}`;

export function parseArgs(argv) {
  const args = { runs: [], dryRun: false, out: null, issue: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") args.dryRun = true;
    else if (arg === "--issue") args.issue = argv[++i];
    else if (arg === "--out") args.out = argv[++i];
    else if (arg === "--runs") args.runs = (argv[++i] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!args.issue || !/^[A-Z][A-Z0-9_]*-\d+$/.test(args.issue)) throw new Error("--issue needs a key such as DEMO-4");
  if (args.runs.length === 0) throw new Error("--runs needs at least one executedTestCaseUuid");
  if (args.runs.length > 20) throw new Error("--runs takes at most 20 runs per call");
  return args;
}

export function requireEnv(env, names) {
  const missing = names.filter((name) => !env[name]);
  if (missing.length) throw new Error(`Missing environment variables: ${missing.join(", ")}`);
  return Object.fromEntries(names.map((name) => [name, env[name]]));
}

/** "DEMO-4" + run uuid -> "DEMO-4-run-6aa44018.jpg": short, unique per run, safe as a file name. */
export const fileNameFor = (issue, runUuid) => `${issue}-run-${runUuid.slice(0, 8)}.jpg`;

export const graphqlUrl = (apiUrl) => (/\/graphql\/?$/.test(apiUrl) ? apiUrl : `${apiUrl.replace(/\/$/, "")}/graphql`);

async function fetchEvidence({ WOPEE_API_URL, WOPEE_API_KEY, WOPEE_PROJECT_UUID }, uuids) {
  const response = await fetch(graphqlUrl(WOPEE_API_URL), {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": WOPEE_API_KEY },
    body: JSON.stringify({ query: EVIDENCE_QUERY, variables: { projectUuid: WOPEE_PROJECT_UUID, uuids } }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.errors?.length) {
    const reason = body?.errors?.map((e) => e.message).join("; ") ?? `HTTP ${response.status}`;
    throw new Error(`Wopee.io did not return the run evidence: ${reason}`);
  }
  return body.data.fetchRunEvidence;
}

async function downloadScreenshot(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`screenshot link answered HTTP ${response.status} (links expire after 1 hour)`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error("screenshot link did not return a JPEG");
  return bytes;
}

async function attachToJira({ JIRA_SITE, JIRA_EMAIL, JIRA_API_TOKEN }, issue, fileName, bytes) {
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: "image/jpeg" }), fileName);
  const site = JIRA_SITE.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const response = await fetch(`https://${site}/rest/api/3/issue/${issue}/attachments`, {
    method: "POST",
    headers: {
      authorization: `Basic ${Buffer.from(`${JIRA_EMAIL}:${JIRA_API_TOKEN}`).toString("base64")}`,
      "x-atlassian-token": "no-check",
      accept: "application/json",
    },
    body: form,
  });
  if (!response.ok) throw new Error(`Jira refused the attachment: HTTP ${response.status}`);
  const [attachment] = await response.json();
  return { id: attachment.id, fileName: attachment.filename };
}

export async function main(argv, env) {
  const args = parseArgs(argv);
  const wopee = requireEnv(env, ["WOPEE_API_URL", "WOPEE_API_KEY", "WOPEE_PROJECT_UUID"]);
  const jira = args.dryRun ? null : requireEnv(env, ["JIRA_SITE", "JIRA_EMAIL", "JIRA_API_TOKEN"]);

  const evidence = await fetchEvidence(wopee, args.runs);
  const byRun = new Map(evidence.map((row) => [row.executedTestCaseUuid, row]));
  if (args.out) await mkdir(args.out, { recursive: true });

  const results = [];
  for (const runUuid of args.runs) {
    const row = byRun.get(runUuid);
    const result = { run: runUuid, runUrl: row?.runUrl ?? null, failingStep: row?.failingStep?.name ?? null };
    try {
      if (!row) throw new Error("run not found in this Wopee.io project");
      if (!row.screenshotUrl) throw new Error("the run has no screenshot");
      const bytes = await downloadScreenshot(row.screenshotUrl);
      const fileName = fileNameFor(args.issue, runUuid);
      if (args.out) await writeFile(join(args.out, fileName), bytes);
      result.file = fileName;
      result.bytes = bytes.length;
      result.attached = jira ? (await attachToJira(jira, args.issue, fileName, bytes)).id : null;
    } catch (error) {
      result.error = error.message;
    }
    results.push(result);
  }
  return { issue: args.issue, dryRun: args.dryRun, results };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main(process.argv.slice(2), process.env).then(
    (summary) => {
      console.log(JSON.stringify(summary, null, 2));
      if (summary.results.some((r) => r.error)) process.exitCode = 1;
    },
    (error) => {
      console.error(error.message);
      process.exitCode = 2;
    },
  );
}
