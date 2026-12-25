#!/usr/bin/env node
/**
 * Boots the compiled Worker (the Build Output in `apps/web/.cloudflare/output`, from
 * `npm run build`) in workerd through the Cloudflare Vite plugin's preview server, and drives
 * every handler against a stub product API on 127.0.0.1. It serves a temporary copy of the
 * output whose text bindings point at the stub; bundle, triggers and queues are the built ones.
 *
 * - `fetch`: SSR of `/`, one BFF route that calls the product API, and the error shell of an
 *   unknown `/api` path, which a cold isolate must render translated.
 * - Static assets: hashed files are immutable, but a missing one and any script whose content can
 *   change under the same name are not (public/_headers).
 * - `scheduled`: each Cron trigger runs only its own jobs (`controller.cron` dispatch), and the
 *   every-minute one only those due in its `scheduledTime`.
 * - `queue`: the enqueue Cron publishes to JOB_QUEUE and the consumer runs the jobs; a job whose
 *   runner keeps answering 500 is retried until `maxRetries`, logged on every attempt and moved
 *   to the DLQ.
 * - Sentry: with a DSN pointing at the stub, every failed delivery of two jobs that fail the same
 *   way arrives as its own event tagged with that job. Local workerd builds a client per
 *   invocation, so this does not exercise Dedupe across invocations; sentry.test.ts covers that.
 *
 * It boots twice, without and with a Sentry DSN: once initialized, Sentry wraps the global
 * `fetch` and hides an `Illegal invocation` that every Worker without a DSN would hit.
 *
 * Fails on runtime errors that unit tests cannot see (`Calling require for "events"`,
 * `Illegal invocation`). Nothing leaves the machine: every URL points at the stub.
 */
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";
import {
  BUILD_OUTPUT_ROOT,
  getWorkerConfigPath,
  readBuildOutput,
} from "@cloudflare/build-output-utils";

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEADLINE_MS = Number(process.env.SMOKE_DEADLINE_MS ?? 60_000);
const EVERY_MINUTE = "* * * * *";
const ACCOUNT_DELETION = "7,22,37,52 * * * *";
const JOB_SECRET = "smoke-internal-job-secret";
const OK_JOB = { id: "smoke-ok", requestId: "11111111-1111-4111-8111-111111111111" };
/** Fail identically, so their events differ only by tags. */
const FAILING_JOBS = [
  { id: "smoke-dlq-a", requestId: "22222222-2222-4222-8222-222222222222" },
  { id: "smoke-dlq-b", requestId: "33333333-3333-4333-8333-333333333333" },
];
/** First delivery plus `maxRetries` (3) in cloudflare.config.ts. */
const FAILING_ATTEMPTS = 4;
/** Jobs of every `* * * * *` run (src/bootstrap/scheduled-jobs.ts). */
const EACH_MINUTE_PATHS = [
  "/v1/internal/notifications/email-dispatch/run",
  "/v1/internal/notifications/upcoming-matches/run",
  "/v1/internal/game-data/sync-jobs/run-next",
];
/**
 * Staggered jobs due in each simulated minute. The smoke passes the minute as `scheduledTime`,
 * so it never depends on the clock, and these three run every staggered job exactly once.
 */
const STAGGERED_PATHS_BY_MINUTE = new Map([
  [2, ["/v1/internal/scheduling/reschedule-expiry/run"]],
  [
    3,
    [
      "/v1/internal/results/candidate-recalculation/run",
      "/v1/internal/results/confirmation-expiry/run",
    ],
  ],
  [
    4,
    ["/v1/internal/game-data/sync-jobs/enqueue-due", "/v1/internal/teams/external-club-crests/run"],
  ],
]);
const ACCOUNT_DELETION_MINUTE = 7;
const ACCOUNT_DELETION_PATH = "/v1/internal/identity/account-deletion/run";
/** Heading the error shell takes from catalog.es.ts, the default locale. */
const ERROR_SHELL_TITLE = "No pudimos cargar esta sección";
const FATAL_LOG = /Calling require for|Illegal invocation|Uncaught|scheduled\.job\.failed/;

/** Text, secret, trigger and queue settings the build recorded for the default Worker. */
let artifact;
try {
  const { rootConfig, workers } = await readBuildOutput(webDir);
  artifact = { mode: rootConfig.buildContext.mode, config: workers.default.config };
} catch (error) {
  console.error(
    `${error instanceof Error ? error.message : String(error)}\nRun \`npm run build\` first.`,
  );
  process.exit(1);
}
const schedules = artifact.config.triggers.filter((trigger) => trigger.type === "scheduled");
const consumer = artifact.config.triggers.find((trigger) => trigger.type === "queue");

/** @type {Array<{ method: string; path: string; auth: string | undefined; requestId: string | undefined }>} */
const requests = [];
/** Jobs the stub hands to the enqueue Cron; the boot without Sentry only gets the healthy one. */
let enqueuedJobs = [OK_JOB];
/** Tags of each Sentry error event the Worker sent to the stub DSN. */
const sentryEvents = [];

function jobBody(job) {
  return {
    id: job.id,
    organizationId: "smoke-org",
    providerKey: "ea-clubs",
    status: "succeeded",
    attempt: 1,
    maxAttempts: 4,
    requestId: job.requestId,
    availableAt: null,
    leaseExpiresAt: null,
    updatedAt: new Date().toISOString(),
  };
}

/** Reads the error events of a Sentry envelope (newline-delimited JSON: header, then item pairs). */
function recordSentryEnvelope(raw) {
  const lines = raw.split("\n").filter(Boolean);
  for (let index = 1; index + 1 < lines.length; index += 2) {
    const item = JSON.parse(lines[index]);
    if (item.type !== "event") continue;
    sentryEvents.push(JSON.parse(lines[index + 1]).tags ?? {});
  }
}

const stub = createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", "http://stub");
  if (url.pathname.endsWith("/envelope/")) {
    let raw = "";
    for await (const chunk of request) raw += chunk;
    recordSentryEnvelope(raw);
    response.writeHead(200, { "content-type": "application/json" });
    return response.end("{}");
  }
  requests.push({
    method: request.method ?? "",
    path: url.pathname,
    auth: request.headers.authorization,
    requestId: request.headers["x-request-id"]?.toString(),
  });
  const json = (status, body) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(body));
  };
  if (url.pathname.endsWith("/sync-jobs/enqueue-due")) {
    return json(200, {
      enqueued: enqueuedJobs.length,
      alreadyCovered: 0,
      deferred: 0,
      skippedByPlan: 0,
      jobs: enqueuedJobs,
    });
  }
  if (url.pathname.endsWith(`/sync-jobs/${OK_JOB.id}/run`)) return json(200, jobBody(OK_JOB));
  if (FAILING_JOBS.some((job) => url.pathname.endsWith(`/sync-jobs/${job.id}/run`))) {
    return json(500, { error: { code: "smoke.persistent_failure" } });
  }
  if (url.pathname === ACCOUNT_DELETION_PATH) {
    return json(200, { deleted: 0, postponed: 0, revocationsFailed: 0 });
  }
  if (url.pathname.startsWith("/v1/internal/")) return json(200, {});
  // BFF reads: the smoke only needs to see that the Worker reached the API.
  return json(503, { error: { code: "smoke.unavailable" } });
});

await new Promise((resolve) => stub.listen(0, "127.0.0.1", resolve));
const stubHost = `127.0.0.1:${stub.address().port}`;

const textBindings = {
  FUTROB_API_BASE_URL: `http://${stubHost}/v1`,
  FUTROB_AUTH_BASE_URL: `http://${stubHost}`,
  APP_BASE_URL: `http://${stubHost}`,
  INTERNAL_JOB_TIMEOUT_MS: "5000",
  // Production code paths; ENVIRONMENT=development still skips the BFF rate limit.
  NODE_ENV: "production",
  ENVIRONMENT: "development",
};
const sentryBindings = {
  SENTRY_DSN: `http://smoke@${stubHost}/1`,
  SENTRY_ENVIRONMENT: "smoke",
};
const secrets = {
  INTERNAL_JOB_SECRET: JOB_SECRET,
  BFF_SERVICE_SECRET: "smoke-bff-service-secret",
  AUTH_PROXY_SECRET: "smoke-auth-proxy-secret-of-32-characters",
};

const root = mkdtempSync(path.join(tmpdir(), "futrob-worker-smoke-"));
// Outside the shared registry, so a local dev server's `futrob-web` is neither seen nor replaced.
process.env.CLOUDFLARE_DEV_REGISTRY_PATH = path.join(root, "registry");
process.env.CLOUDFLARE_SEND_METRICS = "false";

/** Copies the Build Output and replaces its text bindings, so no URL leaves the machine. */
function prepareArtifact(bindings) {
  cpSync(path.join(webDir, BUILD_OUTPUT_ROOT), path.join(root, BUILD_OUTPUT_ROOT), {
    recursive: true,
  });
  const configPath = getWorkerConfigPath(root);
  const config = JSON.parse(readFileSync(configPath, "utf8"));
  for (const [name, value] of Object.entries(bindings)) {
    config.env[name] = { type: "text", value };
  }
  writeFileSync(configPath, JSON.stringify(config));
  const devVars = Object.entries(secrets).map(([name, value]) => `${name}=${value}`);
  writeFileSync(path.join(root, ".dev.vars"), `${devVars.join("\n")}\n`);
}

let logs = "";
const record = (message) => (logs += `${stripVTControlCharacters(String(message))}\n`);
const logger = {
  hasWarned: false,
  info: record,
  warn: record,
  warnOnce: record,
  error: record,
  clearScreen() {},
  hasErrorLogged: () => false,
};

async function startWorker(bindings) {
  prepareArtifact(bindings);
  const [{ preview }, { cloudflare }] = await Promise.all([
    import("vite-plus"),
    import("@cloudflare/vite-plugin"),
  ]);
  return preview({
    root,
    configFile: false,
    customLogger: logger,
    preview: { host: "127.0.0.1", port: 0 },
    plugins: [
      cloudflare({
        viteEnvironment: { name: "ssr" },
        inspectorPort: false,
        persistState: false,
        remoteBindings: false,
        types: { generate: false },
      }),
    ],
  });
}

let server;
async function stop() {
  // SMOKE_LOG_FILE keeps the full Worker output as evidence (CI uploads it on failure).
  if (process.env.SMOKE_LOG_FILE) writeFileSync(process.env.SMOKE_LOG_FILE, logs);
  await server?.close();
  stub.closeAllConnections();
  stub.close();
  rmSync(root, { recursive: true, force: true });
}

function failOnFatalLog() {
  const fatal = logs.split("\n").find((line) => FATAL_LOG.test(line));
  if (fatal) throw new Error(`Runtime error in Worker logs: ${fatal.trim()}`);
}

const startedAt = Date.now();
/** Polls `check` until it returns a truthy value or the shared deadline passes. */
async function waitFor(label, check) {
  while (Date.now() - startedAt < DEADLINE_MS) {
    const result = await check();
    if (result) return result;
    failOnFatalLog();
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

const seen = (requestPath) => requests.filter((entry) => entry.path === requestPath);
const okRun = `/v1/internal/game-data/sync-jobs/${OK_JOB.id}/run`;
const workerOrigin = () => `http://127.0.0.1:${server.httpServer.address().port}`;
async function runCron(cron, minute) {
  const query = new URLSearchParams({ cron, time: String(minute * 60_000) });
  const response = await fetch(`${workerOrigin()}/cdn-cgi/local/scheduled?${query}`);
  await response.arrayBuffer();
  if (!response.ok) throw new Error(`scheduled(${cron}) answered ${response.status}`);
}
const internalPaths = () =>
  requests
    .map((entry) => entry.path)
    // Queue deliveries run on their own schedule; only the Cron POSTs belong to a minute.
    .filter((p) => p.startsWith("/v1/internal/") && !/\/sync-jobs\/smoke-[^/]+\/run$/.test(p));
/** Fires the every-minute trigger for each simulated minute and checks exactly what it ran. */
async function runStaggeredMinutes() {
  for (const [minute, staggered] of STAGGERED_PATHS_BY_MINUTE) {
    const before = internalPaths().length;
    const expected = [...EACH_MINUTE_PATHS, ...staggered].sort();
    await runCron(EVERY_MINUTE, minute);
    await waitFor(
      `the jobs of minute ${minute}`,
      () => internalPaths().length >= before + expected.length,
    );
    const ran = internalPaths().slice(before).sort();
    if (ran.join() !== expected.join()) {
      throw new Error(`Minute ${minute} ran ${ran.join(", ")}; expected ${expected.join(", ")}`);
    }
  }
}
const results = [];
function pass(label) {
  results.push(label);
  process.stdout.write(`ok - ${label}\n`);
}

try {
  const crons = schedules.map((trigger) => trigger.schedule).sort();
  if (crons.join() !== [EVERY_MINUTE, ACCOUNT_DELETION].sort().join()) {
    throw new Error(`Unexpected Cron triggers in the build: ${crons.join(", ")}`);
  }
  if (consumer?.maxConcurrency !== 1) throw new Error("The Queue consumer is not limited to 1");
  if (!consumer.deadLetterQueue) throw new Error("The build has no Queue consumer with a DLQ");
  if (artifact.config.observability?.enabled !== true) throw new Error("Workers Logs are off");
  pass(`build: ${artifact.config.name} (mode ${artifact.mode}) declares both Crons, Queue and DLQ`);

  server = await startWorker(textBindings);
  await runStaggeredMinutes();
  await runCron(ACCOUNT_DELETION, ACCOUNT_DELETION_MINUTE);
  await waitFor("every job without Sentry", () =>
    [ACCOUNT_DELETION_PATH, okRun].every((p) => seen(p).length > 0),
  );
  pass("without Sentry: both Crons and the Queue consumer reached the product API");
  await server.close();

  requests.length = 0;
  enqueuedJobs = [OK_JOB, ...FAILING_JOBS];
  server = await startWorker({ ...textBindings, ...sentryBindings });
  const origin = workerOrigin();

  // First request of this isolate, so nothing has loaded a catalog yet. The path has no `/api`
  // handler and matches the public portal, whose loader fails against the stub.
  const shell = await waitFor("SSR of an unknown /api path", async () => {
    try {
      return await fetch(`${origin}/api/smoke-unknown`, { headers: { accept: "text/html" } });
    } catch {
      return null;
    }
  });
  const shellHtml = await shell.text();
  if (shell.status !== 500 || !shellHtml.includes(`>${ERROR_SHELL_TITLE}</h2>`)) {
    throw new Error(`Unknown /api path answered ${shell.status} without a translated error shell`);
  }
  pass("fetch: an unknown /api path renders the translated error shell on a cold isolate");

  const ssr = await waitFor("SSR of /", async () => {
    try {
      const response = await fetch(`${origin}/`);
      return response.status === 200 ? response : null;
    } catch {
      return null;
    }
  });
  const html = await ssr.text();
  if (!/<html/i.test(html) || !ssr.headers.get("content-type")?.includes("text/html")) {
    throw new Error("SSR of / did not return an HTML document");
  }
  pass("fetch: SSR renders /");

  const assetsDir = path.join(path.dirname(getWorkerConfigPath(root)), "assets/assets");
  const assetFiles = readdirSync(assetsDir);
  const stylesheet = assetFiles.find((file) => /^styles-[\w-]{8}\.css$/.test(file));
  if (!stylesheet) throw new Error("The build has no root stylesheet");
  // StyleX renames the stylesheet after the scripts are named, and rewrites its URL in them.
  const rewritten = assetFiles.filter(
    (file) =>
      file.endsWith(".js") && readFileSync(path.join(assetsDir, file), "utf8").includes(stylesheet),
  );
  if (rewritten.length === 0) throw new Error("No script links the root stylesheet");
  const isImmutable = async (assetPath, status) => {
    const response = await fetch(`${origin}${assetPath}`);
    await response.arrayBuffer();
    if (status && response.status !== status) {
      throw new Error(`${assetPath} answered ${response.status}; expected ${status}`);
    }
    const cacheControl = response.headers.get("cache-control") ?? "";
    // A short max-age would bring the revalidations back even with `immutable`.
    if (cacheControl.includes("immutable") && !cacheControl.includes("max-age=31536000")) {
      throw new Error(`${assetPath} is immutable for less than a year: ${cacheControl}`);
    }
    return cacheControl.includes("immutable");
  };
  if (!(await isImmutable(`/assets/${stylesheet}`, 200))) {
    throw new Error("The hashed stylesheet is not immutable");
  }
  for (const file of rewritten) {
    if (await isImmutable(`/assets/${file}`, 200)) {
      throw new Error(`${file} is immutable, but StyleX rewrites it after hashing`);
    }
  }
  if (await isImmutable("/favicon.ico", 200)) throw new Error("The unhashed favicon is immutable");
  // A client from before a deploy can ask for a chunk that no longer exists.
  if (await isImmutable("/assets/removed-00000000.js")) {
    throw new Error("A missing asset is cached as immutable");
  }
  pass("assets: hashed files are immutable; rewritten, unhashed and missing ones are not");

  const bff = await fetch(`${origin}/api/v1/public/plans`);
  await bff.arrayBuffer();
  await waitFor("BFF call to the product API", () => seen("/v1/public/plans").length > 0);
  pass(`fetch: BFF /api/v1/public/plans reached the product API (answered ${bff.status})`);

  await runStaggeredMinutes();
  const unauthorized = requests.filter(
    (entry) => entry.path.startsWith("/v1/internal/") && entry.auth !== `Bearer ${JOB_SECRET}`,
  );
  if (unauthorized.length > 0) throw new Error("An internal job POST lacked the job secret");
  if (seen(ACCOUNT_DELETION_PATH).length > 0) {
    throw new Error("The every-minute trigger ran account deletion");
  }
  pass(
    `scheduled: "${EVERY_MINUTE}" ran only the jobs due in each of ${STAGGERED_PATHS_BY_MINUTE.size} minutes`,
  );

  await runCron(ACCOUNT_DELETION, ACCOUNT_DELETION_MINUTE);
  await waitFor("account deletion", () => seen(ACCOUNT_DELETION_PATH).length > 0);
  pass(`scheduled: "${ACCOUNT_DELETION}" ran account_deletion`);

  await waitFor("queue consumer run", () =>
    seen(okRun).some((entry) => entry.requestId === OK_JOB.requestId),
  );
  pass("queue: published job consumed with its X-Request-ID");

  for (const job of FAILING_JOBS) {
    const failingRun = `/v1/internal/game-data/sync-jobs/${job.id}/run`;
    await waitFor(
      `${FAILING_ATTEMPTS} attempts of ${job.id}`,
      () => seen(failingRun).length >= FAILING_ATTEMPTS,
    );
    await waitFor(`a failure log per attempt of ${job.id}`, () => {
      const pattern = new RegExp(`queue\\.message\\.failed[^\\n]*jobId=${job.id} `, "g");
      return (logs.match(pattern) ?? []).length >= FAILING_ATTEMPTS;
    });
  }
  pass(
    `queue: persistent 500 retried ${FAILING_ATTEMPTS - 1} times, each attempt logged with jobId and requestId`,
  );
  for (const job of FAILING_JOBS) {
    await waitFor(`a Sentry event per failed delivery of ${job.id}`, () => {
      const events = sentryEvents.filter(
        (tags) =>
          tags.job === "game_data_sync" &&
          tags.job_id === job.id &&
          tags.request_id === job.requestId,
      );
      return events.length >= FAILING_ATTEMPTS;
    });
  }
  pass(`sentry: ${FAILING_ATTEMPTS} events per failing job, tagged job/job_id/request_id`);
  const moved = `on queue "${consumer.name}" to dead letter queue "${consumer.deadLetterQueue}"`;
  await waitFor("the move to the DLQ", () => logs.split(moved).length > FAILING_JOBS.length);
  pass(`queue: both failing messages moved to ${consumer.deadLetterQueue} after maxRetries`);

  failOnFatalLog();
  pass("logs: no require/Illegal invocation/uncaught errors");
  await stop();
  process.stdout.write(`\nWorker artifact smoke passed (${results.length} checks).\n`);
} catch (error) {
  await stop();
  console.error(`\nnot ok - ${error instanceof Error ? error.message : String(error)}`);
  console.error("\n--- Worker output (tail) ---");
  console.error(logs.split("\n").slice(-60).join("\n"));
  process.exit(1);
}
