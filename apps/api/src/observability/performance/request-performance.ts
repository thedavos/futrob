import { AsyncLocalStorage } from "node:async_hooks";

/** What one HTTP request has spent on Postgres so far. */
export interface RequestPerformance {
  readonly route: string;
  /** Statements sent, `BEGIN` and `COMMIT` included: each is a round trip. */
  queries: number;
  /** Sum of statement times; parallel statements add up past the wall clock. */
  dbMs: number;
  /** Sum of the time spent waiting for a pooled connection. */
  poolWaitMs: number;
  /** Omits public `Server-Timing` and redacts raw path params in access logs on concealed errors. */
  concealPublicDiagnostics: boolean;
}

const storage = new AsyncLocalStorage<RequestPerformance>();

export function runWithRequestPerformance<T>(route: string, operation: () => T): T {
  return storage.run(
    { route, queries: 0, dbMs: 0, poolWaitMs: 0, concealPublicDiagnostics: false },
    operation,
  );
}

export function currentRequestPerformance(): RequestPerformance | undefined {
  return storage.getStore();
}

export function concealRequestPublicDiagnostics(): void {
  const spent = storage.getStore();
  if (spent) spent.concealPublicDiagnostics = true;
}
