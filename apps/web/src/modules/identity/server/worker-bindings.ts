import type { WorkerBindings } from "../adapters/auth/worker-env.ts";

/** Lazy Worker bindings access for routes and shared infra outside the identity adapters layer. */
export async function getWorkerBindings(): Promise<WorkerBindings> {
  const { getWorkerEnv } = await import("../adapters/auth/worker-env.ts");
  return getWorkerEnv();
}

/** Workers `waitUntil`, for work that must not hold the response back. */
export async function getWorkerWaitUntil(): Promise<(task: Promise<unknown>) => void> {
  const { workerWaitUntil } = await import("../adapters/auth/worker-env.ts");
  return workerWaitUntil;
}
