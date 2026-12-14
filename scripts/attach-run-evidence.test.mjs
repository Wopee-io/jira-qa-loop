import { test } from "node:test";
import assert from "node:assert/strict";
import { fileNameFor, graphqlUrl, main, parseArgs, requireEnv } from "./attach-run-evidence.mjs";

const RUN = "6aa44018-d415-4eae-b7c0-7a4865600626";
const WOPEE = { WOPEE_API_URL: "https://api.example.test", WOPEE_API_KEY: "k", WOPEE_PROJECT_UUID: "p" };
const JIRA = { JIRA_SITE: "https://team.atlassian.net/", JIRA_EMAIL: "qa@example.test", JIRA_API_TOKEN: "t" };
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Replaces fetch for one test; `routes` answers by URL substring. */
function withFetch(t, routes) {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    const hit = Object.entries(routes).find(([part]) => String(url).includes(part));
    if (!hit) throw new Error(`unexpected fetch: ${url}`);
    return hit[1](init);
  };
  t.after(() => (globalThis.fetch = original));
  return calls;
}

const evidence = (rows) => () => json({ data: { fetchRunEvidence: rows } });
const row = (over = {}) => ({
  executedTestCaseUuid: RUN,
  runUrl: "https://cmd.example.test/tests?projectId=p",
  failingStep: { name: "Expect total", source: "PLAYWRIGHT_FAILED" },
  screenshotUrl: "https://api.example.test/run-img/x.jpg",
  screenshotCaption: "Checkout",
  ...over,
});

test("parseArgs reads the issue, the runs and the flags", () => {
  assert.deepEqual(parseArgs(["--issue", "DEMO-4", "--runs", `${RUN}, b`, "--dry-run", "--out", "shots"]), {
    issue: "DEMO-4",
    runs: [RUN, "b"],
    dryRun: true,
    out: "shots",
  });
});

test("parseArgs refuses a bad issue key, no runs, too many runs and unknown flags", () => {
  assert.throws(() => parseArgs(["--issue", "demo 4", "--runs", RUN]), /--issue/);
  assert.throws(() => parseArgs(["--issue", "DEMO-4"]), /--runs/);
  assert.throws(() => parseArgs(["--issue", "DEMO-4", "--runs", Array(21).fill(RUN).join(",")]), /at most 20/);
  assert.throws(() => parseArgs(["--issue", "DEMO-4", "--runs", RUN, "--force"]), /Unknown argument/);
});

test("requireEnv names every missing variable and never prints a value", () => {
  assert.throws(() => requireEnv({ A: "secret" }, ["A", "B", "C"]), (e) => /B, C/.test(e.message) && !/secret/.test(e.message));
});

test("file names are short and unique per run; the api url gets /graphql once", () => {
  assert.equal(fileNameFor("DEMO-4", RUN), "DEMO-4-run-6aa44018.jpg");
  assert.equal(graphqlUrl("https://api.example.test/"), "https://api.example.test/graphql");
  assert.equal(graphqlUrl("https://api.example.test/graphql"), "https://api.example.test/graphql");
});

test("downloads the screenshot and attaches it to the work item", async (t) => {
  const calls = withFetch(t, {
    "/graphql": evidence([row()]),
    "/run-img/": () => new Response(JPEG),
    "/attachments": () => json([{ id: "10001", filename: "DEMO-4-run-6aa44018.jpg" }]),
  });
  const summary = await main(["--issue", "DEMO-4", "--runs", RUN], { ...WOPEE, ...JIRA });

  assert.deepEqual(summary.results, [
    {
      run: RUN,
      runUrl: "https://cmd.example.test/tests?projectId=p",
      failingStep: "Expect total",
      file: "DEMO-4-run-6aa44018.jpg",
      bytes: JPEG.length,
      attached: "10001",
    },
  ]);
  const upload = calls.find((c) => c.url.includes("/attachments"));
  assert.equal(upload.url, "https://team.atlassian.net/rest/api/3/issue/DEMO-4/attachments");
  assert.equal(upload.init.headers["x-atlassian-token"], "no-check");
  assert.match(upload.init.headers.authorization, /^Basic /);
  assert.equal(calls.find((c) => c.url.includes("/graphql")).init.headers["x-api-key"], "k");
});

test("a dry run downloads but needs no Jira settings and uploads nothing", async (t) => {
  const calls = withFetch(t, { "/graphql": evidence([row()]), "/run-img/": () => new Response(JPEG) });
  const summary = await main(["--issue", "DEMO-4", "--runs", RUN, "--dry-run"], WOPEE);
  assert.equal(summary.results[0].attached, null);
  assert.equal(summary.results[0].bytes, JPEG.length);
  assert.equal(calls.some((c) => c.url.includes("atlassian")), false);
});

test("one run failing does not stop the others, and each failure says why", async (t) => {
  const other = "7bb55129-0000-4000-8000-000000000000";
  const gone = "8cc66230-0000-4000-8000-000000000000";
  withFetch(t, {
    "/graphql": evidence([row(), row({ executedTestCaseUuid: other, screenshotUrl: null })]),
    "/run-img/": () => new Response("expired", { status: 404 }),
  });
  const { results } = await main(["--issue", "DEMO-4", "--runs", `${RUN},${other},${gone}`, "--dry-run"], WOPEE);
  assert.match(results[0].error, /HTTP 404.*1 hour/);
  assert.match(results[1].error, /no screenshot/);
  assert.match(results[2].error, /not found/);
});

test("a page that is not a JPEG is refused, and so is a Jira error", async (t) => {
  withFetch(t, {
    "/graphql": evidence([row()]),
    "/run-img/": () => new Response("<html>"),
  });
  assert.match((await main(["--issue", "DEMO-4", "--runs", RUN, "--dry-run"], WOPEE)).results[0].error, /JPEG/);

  globalThis.fetch = async (url) =>
    String(url).includes("/graphql") ? evidence([row()])() : String(url).includes("/run-img/") ? new Response(JPEG) : json({}, 403);
  assert.match((await main(["--issue", "DEMO-4", "--runs", RUN], { ...WOPEE, ...JIRA })).results[0].error, /HTTP 403/);
});

test("a Wopee.io error is reported with its reason, and missing settings before any call", async (t) => {
  const calls = withFetch(t, { "/graphql": () => json({ errors: [{ message: "Not Authorised!" }] }) });
  await assert.rejects(main(["--issue", "DEMO-4", "--runs", RUN, "--dry-run"], WOPEE), /Not Authorised!/);
  await assert.rejects(main(["--issue", "DEMO-4", "--runs", RUN], WOPEE), /JIRA_SITE, JIRA_EMAIL, JIRA_API_TOKEN/);
  assert.equal(calls.length, 1);
});
