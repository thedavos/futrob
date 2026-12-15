import { env, waitUntil } from "cloudflare:workers";

export type WorkerBindings = typeof env;

/** Reads Worker bindings. Prefer secrets via Wrangler; process.env is a local fallback. */
export function getWorkerEnv(): WorkerBindings {
  return env;
}

/** Runs `task` after the response, within this invocation (Workers `waitUntil`). */
export function workerWaitUntil(task: Promise<unknown>): void {
  waitUntil(task);
}
