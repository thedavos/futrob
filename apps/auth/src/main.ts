import { existsSync } from "node:fs";
import { serve } from "@hono/node-server";
import { createConsoleLogger } from "@futrob/logger";
import { createAuth } from "./adapters/auth/better-auth.ts";
import { createAuthDb, createAuthPool } from "./adapters/auth/database.ts";
import { createSessionRevocationReader } from "./adapters/auth/session-revocations.ts";
import { createInternalActorOperations } from "./adapters/auth/internal-actor-operations.ts";
import { createAuthApp } from "./app.ts";
import { buildAuthServerConfig, collectProductionAuthWarnings } from "./auth-env.ts";
import { isAuthSchemaReady } from "./auth-readiness.ts";
import { createBackgroundTasks } from "./background-tasks.ts";
import { SystemClock } from "./clock.ts";
import { httpServerTimeouts } from "./http-timeouts.ts";
import { CryptoIdGenerator } from "./id-generator.ts";
import {
  captureAuthError,
  flushSentry,
  initSentry,
  registerGlobalSentryHandlers,
} from "./observability/sentry.ts";

/**
 * futrob-auth — standalone Better Auth server on Node (ADR-0015, ADR-0021).
 *
 * Serves `/api/auth/*` (email/password + bearer sessions) against the product
 * Postgres. Web forwards `/api/auth/*` here over HTTP and asks for `get-session`,
 * which already carries the resolved `actorId`.
 */

// Local development reads `apps/auth/.env`; deployed environments set real variables,
// which take precedence over the file.
if (existsSync(".env")) process.loadEnvFile(".env");

const config = buildAuthServerConfig(process.env);
const logger = createConsoleLogger({ format: "json", scope: "auth" });
for (const warning of collectProductionAuthWarnings(config, process.env.NODE_ENV)) {
  logger.warn(warning.code, { detail: warning.detail });
}
initSentry(process.env);
registerGlobalSentryHandlers();

const reportDefect = (cause: unknown): void => {
  captureAuthError(cause);
};

const pool = createAuthPool(
  config.databaseUrl,
  (cause) => {
    console.error(JSON.stringify({ event: "auth.database.connection_failed" }));
    reportDefect(cause);
  },
  { max: config.poolMax },
);
const db = createAuthDb(pool);
const background = createBackgroundTasks((cause) => {
  console.error(JSON.stringify({ event: "auth.background.failed" }));
  reportDefect(cause);
});

const auth = createAuth({
  db,
  env: config.auth,
  clock: new SystemClock(),
  ids: new CryptoIdGenerator(),
  runInBackground: (task) => background.run(task),
  reportDefect: (cause) => {
    console.error(JSON.stringify({ event: "auth.endpoint.failed" }));
    reportDefect(cause);
  },
});

const app = createAuthApp({
  handleAuth: (request) => auth.handler(request),
  checkHealth: () => isAuthSchemaReady(pool),
  clientIp: config.clientIp,
  reportDefect,
  internal: {
    secret: config.internalSecret,
    actors: createInternalActorOperations(db),
    resolveSession: async (token) => {
      // `auth.api` runs in process, so Better Auth's per-IP HTTP rate limit does not apply.
      const session = await auth.api.getSession({
        headers: new Headers({ authorization: `Bearer ${token}` }),
      });
      if (!session) return null;
      return {
        actorId: session.actorId ?? null,
        userId: session.user.id,
        expiresAt: new Date(session.session.expiresAt),
      };
    },
    readSessionRevocations: createSessionRevocationReader(db, reportDefect),
  },
});

const server = serve(
  { fetch: app.fetch, port: config.port, serverOptions: httpServerTimeouts(process.env) },
  (info) => {
    logger.info("auth.server.listening", { port: info.port });
  },
);

const SHUTDOWN_FLUSH_MS = 2_000;
let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info("auth.server.stopping", { signal });
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await background.drain();
  await pool.end().catch(() => undefined);
  await flushSentry(SHUTDOWN_FLUSH_MS);
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
