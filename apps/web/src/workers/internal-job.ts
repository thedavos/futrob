/** Default cap for one internal job request; `INTERNAL_JOB_TIMEOUT_MS` overrides it per environment. */
export const DEFAULT_INTERNAL_JOB_TIMEOUT_MS = 30_000;

/** What every Cron and Queue worker needs to wake a product API runner. */
export interface InternalJobDeps {
  readonly fetcher: typeof fetch;
  readonly apiBaseUrl: string;
  readonly internalJobSecret: string;
  /** Aborts the POST after this many milliseconds; defaults to {@link DEFAULT_INTERNAL_JOB_TIMEOUT_MS}. */
  readonly timeoutMs?: number;
}

/**
 * POSTs to an internal runner of the product API with service auth. A hung API must not hold
 * the Cron or Queue invocation, so the request aborts with a `TimeoutError` after `timeoutMs`.
 */
export function postInternalJob(
  deps: InternalJobDeps,
  path: string,
  headers: Readonly<Record<string, string>> = {},
): Promise<Response> {
  // Called unbound: workerd's global `fetch` throws "Illegal invocation" when `this` is `deps`.
  const { fetcher } = deps;
  return fetcher(`${deps.apiBaseUrl.replace(/\/$/, "")}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${deps.internalJobSecret}`, ...headers },
    signal: AbortSignal.timeout(deps.timeoutMs ?? DEFAULT_INTERNAL_JOB_TIMEOUT_MS),
  });
}

/** Parses the `INTERNAL_JOB_TIMEOUT_MS` var; anything that is not a positive integer keeps the default. */
export function internalJobTimeoutMs(raw: string | undefined): number {
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : DEFAULT_INTERNAL_JOB_TIMEOUT_MS;
}
