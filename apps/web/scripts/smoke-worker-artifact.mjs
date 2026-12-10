#!/usr/bin/env node
/**
 * Boots the compiled Worker (`apps/web/dist/server`, from `npm run build`) in workerd through
 * `wrangler dev --local` and drives every handler against a stub product API on 127.0.0.1:
 *
 * - `fetch`: SSR of `/` and one BFF route that calls the product API.
 * - `scheduled`: each Cron trigger runs only its own jobs (`controller.cron` dispatch).
 * - `queue`: the enqueue Cron publishes to JOB_QUEUE and the consumer runs the jobs; a job whose
 *   runner keeps answering 500 is retried until `max_retries` and logged on every attempt.
 * - Sentry: with a DSN pointing at the stub, every failed delivery of two jobs that fail the same
 *   way arrives as its own event tagged with that job. Local workerd builds a client per
 *   invocation, so this does not exercise Dedupe across invocations; sentry.test.ts covers that.
 *
 * Fails on runtime errors that unit tests cannot see (`Calling require for "events"`,
 * `Illegal invocation`). Nothing leaves the machine: every URL points at the stub.
 */
import { spawn } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const configPath = path.join(webDir, "dist/server/wrangler.json");
const DEADLINE_MS = Number(process.env.SMOKE_DEADLINE_MS ?? 120_000);
const EVERY_MINUTE = "* * * * *";
const ACCOUNT_DELETION = "7 * * * *";
const JOB_SECRET = "smoke-internal-job-secret";
const OK_JOB = { id: "smoke-ok", requestId: "11111111-1111-4111-8111-111111111111" };
/** Fail identically, so their events differ only by tags. */
const FAILING_JOBS = [
  { id: "smoke-dlq-a", requestId: "22222222-2222-4222-8222-222222222222" },
  { id: "smoke-dlq-b", requestId: "33333333-3333-4333-8333-333333333333" },
];
/** First delivery plus `max_retries` (3) in wrangler.jsonc. */
const FAILING_ATTEMPTS = 4;
const EVERY_MINUTE_PATHS = [
  "/api/v1/internal/scheduling/reschedule-expiry/run",
  "/api/v1/internal/results/confirmation-expiry/run",
  "/api/v1/internal/results/candidate-recalculation/run",
  "/api/v1/internal/notifications/upcoming-matches/run",
  "/api/v1/internal/notifications/email-dispatch/run",
  "/api/v1/internal/game-data/sync-jobs/enqueue-due",
  "/api/v1/internal/game-data/sync-jobs/run-next",
];
const ACCOUNT_DELETION_PATH = "/api/v1/internal/identity/account-deletion/run";
const FATAL_LOG = /Calling require for|Illegal invocation|Uncaught|scheduled\.job\.failed/;

if (!existsSync(configPath)) {
  console.error(
    `Missing ${path.relative(process.cwd(), configPath)}. Run \`npm run build\` first.`,
  );
  process.exit(1);
}

/** @type {Array<{ method: string; path: string; auth: string | undefined; requestId: string | undefined }>} */
const requests = [];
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
      enqueued: 1 + FAILING_JOBS.length,
      alreadyCovered: 0,
      deferred: 0,
      skippedByPlan: 0,
      jobs: [OK_JOB, ...FAILING_JOBS],
    });
  }
  if (url.pathname.endsWith(`/sync-jobs/${OK_JOB.id}/run`)) return json(200, jobBody(OK_JOB));
  if (FAILING_JOBS.some((job) => url.pathname.endsWith(`/sync-jobs/${job.id}/run`))) {
    return json(500, { error: { code: "smoke.persistent_failure" } });
  }
  if (url.pathname === ACCOUNT_DELETION_PATH) {
    return json(200, { deleted: 0, postponed: 0, revocationsFailed: 0 });
  }
  if (url.pathname.startsWith("/api/v1/internal/")) return json(200, {});
  // BFF reads: the smoke only needs to see that the Worker reached the API.
  return json(503, { error: { code: "smoke.unavailable" } });
});

const freePort = () =>
  new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

await new Promise((resolve) => stub.listen(0, "127.0.0.1", resolve));
const stubOrigin = `http://127.0.0.1:${stub.address().port}`;
const [port, inspectorPort] = [await freePort(), await freePort()];
const origin = `http://127.0.0.1:${port}`;

const vars = {
  FUTROB_API_BASE_URL: `${stubOrigin}/api/v1`,
  FUTROB_AUTH_BASE_URL: stubOrigin,
  APP_BASE_URL: origin,
  INTERNAL_JOB_SECRET: JOB_SECRET,
  BFF_SERVICE_SECRET: "smoke-bff-service-secret",
  AUTH_PROXY_SECRET: "smoke-auth-proxy-secret-of-32-characters",
  INTERNAL_JOB_TIMEOUT_MS: "5000",
  // Sentry on, reporting to the stub; ENVIRONMENT=development still skips the BFF rate limit.
  NODE_ENV: "production",
  SENTRY_DSN: `http://smoke@127.0.0.1:${stub.address().port}/1`,
  SENTRY_ENVIRONMENT: "smoke",
  ENVIRONMENT: "development",
};
const wranglerBin = path.join(
  path.dirname(createRequire(path.join(webDir, "package.json")).resolve("wrangler/package.json")),
  "bin/wrangler.js",
);
const wrangler = spawn(
  process.execPath,
  [
    wranglerBin,
    "dev",
    "--config",
    configPath,
    "--local",
    "--ip",
    "127.0.0.1",
    "--port",
    String(port),
    "--inspector-port",
    String(inspectorPort),
    "--show-interactive-dev-session=false",
    ...Object.entries(vars).flatMap(([key, value]) => ["--var", `${key}:${value}`]),
  ],
  {
    cwd: webDir,
    detached: true,
    env: { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" },
    stdio: ["ignore", "pipe", "pipe"],
  },
);
let logs = "";
wrangler.stdout.on("data", (chunk) => (logs += chunk));
wrangler.stderr.on("data", (chunk) => (logs += chunk));
let wranglerExited = false;
wrangler.on("exit", () => (wranglerExited = true));

function stop() {
  // SMOKE_LOG_FILE keeps the full Worker output as evidence (CI uploads it on failure).
  if (process.env.SMOKE_LOG_FILE) writeFileSync(process.env.SMOKE_LOG_FILE, logs);
  if (wrangler.pid === undefined) return;
  try {
    // Negative pid: the whole process group, so workerd exits with wrangler.
    process.kill(-wrangler.pid, "SIGTERM");
  } catch {
    // Already gone.
  }
  stub.close();
}

const startedAt = Date.now();
/** Polls `check` until it returns a truthy value or the shared deadline passes. */
async function waitFor(label, check) {
  while (Date.now() - startedAt < DEADLINE_MS) {
    if (wranglerExited) throw new Error(`wrangler exited while waiting for: ${label}`);
    const result = await check();
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

const seen = (requestPath) => requests.filter((entry) => entry.path === requestPath);
const results = [];
function pass(label) {
  results.push(label);
  process.stdout.write(`ok - ${label}\n`);
}

try {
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

  const bff = await fetch(`${origin}/api/v1/public/plans`);
  await bff.arrayBuffer();
  await waitFor("BFF call to the product API", () => seen("/api/v1/public/plans").length > 0);
  pass(`fetch: BFF /api/v1/public/plans reached the product API (answered ${bff.status})`);

  const everyMinute = await fetch(
    `${origin}/cdn-cgi/handler/scheduled?cron=${encodeURIComponent(EVERY_MINUTE)}`,
  );
  if (!everyMinute.ok) throw new Error(`scheduled(${EVERY_MINUTE}) answered ${everyMinute.status}`);
  await waitFor("every-minute jobs", () => EVERY_MINUTE_PATHS.every((p) => seen(p).length > 0));
  const unauthorized = requests.filter(
    (entry) => entry.path.startsWith("/api/v1/internal/") && entry.auth !== `Bearer ${JOB_SECRET}`,
  );
  if (unauthorized.length > 0) throw new Error("An internal job POST lacked the job secret");
  if (seen(ACCOUNT_DELETION_PATH).length > 0) {
    throw new Error("The every-minute trigger ran account deletion");
  }
  pass(`scheduled: "${EVERY_MINUTE}" ran its ${EVERY_MINUTE_PATHS.length} jobs only`);

  const hourly = await fetch(
    `${origin}/cdn-cgi/handler/scheduled?cron=${encodeURIComponent(ACCOUNT_DELETION)}`,
  );
  if (!hourly.ok) throw new Error(`scheduled(${ACCOUNT_DELETION}) answered ${hourly.status}`);
  await waitFor("account deletion", () => seen(ACCOUNT_DELETION_PATH).length > 0);
  pass(`scheduled: "${ACCOUNT_DELETION}" ran account_deletion`);

  const okRun = `/api/v1/internal/game-data/sync-jobs/${OK_JOB.id}/run`;
  await waitFor("queue consumer run", () =>
    seen(okRun).some((entry) => entry.requestId === OK_JOB.requestId),
  );
  pass("queue: published job consumed with its X-Request-ID");

  for (const job of FAILING_JOBS) {
    const failingRun = `/api/v1/internal/game-data/sync-jobs/${job.id}/run`;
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
  await waitFor(
    "the move to the DLQ",
    () =>
      (
        logs.match(
          /Moving message "[^"]+" on queue "futrob-job-queue" to dead letter queue "futrob-job-dlq"/g,
        ) ?? []
      ).length >= FAILING_JOBS.length,
  );
  pass("queue: both failing messages moved to futrob-job-dlq after max_retries");

  const fatal = logs.split("\n").find((line) => FATAL_LOG.test(line));
  if (fatal) throw new Error(`Runtime error in Worker logs: ${fatal.trim()}`);
  pass("logs: no require/Illegal invocation/uncaught errors");
  stop();
  process.stdout.write(`\nWorker artifact smoke passed (${results.length} checks).\n`);
} catch (error) {
  stop();
  console.error(`\nnot ok - ${error instanceof Error ? error.message : String(error)}`);
  console.error("\n--- wrangler output (tail) ---");
  console.error(logs.split("\n").slice(-60).join("\n"));
  process.exit(1);
}
