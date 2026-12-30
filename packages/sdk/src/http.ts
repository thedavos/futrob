import {
  ETAG_HEADER,
  IF_NONE_MATCH_HEADER,
  REQUEST_ID_HEADER,
  forbidsStorage,
  requestIdSchema,
} from "@futrob/api-contracts";
import type { ConditionalReadEntry, ConditionalReadsOptions } from "./conditional-reads.ts";
import {
  FutrobApiError,
  FutrobRequestTimeoutError,
  parseApiErrorBody,
  parseRetryAfterSeconds,
} from "./errors.ts";
import type { HttpResponseBody } from "./wire-body.ts";

/** Per-request overrides layered on top of the client configuration. */
export interface RequestOptions {
  /** Aborts in-flight attempts. Aborted requests are never retried. */
  readonly signal?: AbortSignal;
  /** Per-attempt timeout in milliseconds. Overrides `HttpClientOptions.timeoutMs`. */
  readonly timeoutMs?: number;
  /**
   * Retry budget. The client default only retries idempotent verbs
   * (GET/PUT/DELETE); an explicit per-request value opts any verb in.
   */
  readonly maxRetries?: number;
  /** Extra headers merged above the client-level extras for this request. */
  readonly headers?: Record<string, string>;
}

export interface HttpClientOptions {
  readonly baseUrl: string;
  readonly getAccessToken?: () => string | undefined | Promise<string | undefined>;
  /** Extra headers merged into every request (e.g. X-Futrob-Actor-Id from BFF). */
  readonly getExtraHeaders?: () =>
    | Record<string, string>
    | undefined
    | Promise<Record<string, string> | undefined>;
  readonly fetchImpl?: typeof fetch;
  /** Generates `X-Request-ID` values. Defaults to Web Crypto, which Hermes does not provide. */
  readonly createRequestId?: () => string;
  /** Default per-attempt timeout for every request. Disabled when omitted. */
  readonly timeoutMs?: number;
  /** Default retry budget for idempotent verbs (GET/PUT/DELETE). Disabled when omitted. */
  readonly maxRetries?: number;
  /**
   * Aborts every request made through this client, alongside any per-request signal and
   * timeout. The web BFF passes the incoming `request.signal`, so a cancelled navigation stops
   * its calls to the product API.
   */
  readonly signal?: AbortSignal;
  /**
   * Revalidates JSON `GET`s with `If-None-Match` and answers a `304` from the stored body
   * (#407). Off when omitted: a `304` then only arrives if the caller sent its own validator.
   */
  readonly conditionalReads?: ConditionalReadsOptions;
}

/** Statuses after which a stored read must not answer again (refused, gone or not found). */
const DROP_STORED_READ_STATUSES = new Set([401, 403, 404, 410]);

interface ConditionalRead {
  readonly key: string;
  readonly sent: ConditionalReadEntry | undefined;
}

export interface HttpRequestInput<T> {
  readonly path: string;
  readonly method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  readonly body?: unknown;
  readonly requestId?: string;
  readonly options?: RequestOptions;
  readonly parse: (data: HttpResponseBody) => T;
  /** Error status whose body is still the resource, such as a health report sent with 503. */
  readonly resourceStatus?: number;
}

type BinaryRequest<T> = Omit<
  HttpRequestInput<T>,
  "parse" | "method" | "body" | "resourceStatus"
> & {
  readonly method: "GET";
  readonly body?: never;
  readonly accept: "image/png";
  readonly readBinary: (response: Response) => Promise<T>;
};
type RequestInput<T> = HttpRequestInput<T> | BinaryRequest<T>;

interface CallerSignal {
  readonly signal: AbortSignal | undefined;
  readonly dispose: () => void;
}

interface AttemptSignals {
  readonly signal: AbortSignal | undefined;
  /** Milliseconds of the timeout that fired, or null while still pending. */
  readonly timedOutAfterMs: () => number | null;
  readonly dispose: () => void;
}

const NON_IDEMPOTENT_METHODS = new Set(["POST", "PATCH"]);
const BASE_RETRY_DELAY_MS = 500;
const MAX_RETRY_DELAY_MS = 15_000;

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

export class HttpClient {
  private readonly baseUrl: string;
  private readonly getAccessToken?: HttpClientOptions["getAccessToken"];
  private readonly getExtraHeaders?: HttpClientOptions["getExtraHeaders"];
  private readonly fetchImpl: typeof fetch;
  private readonly createRequestId: () => string;
  private readonly defaultTimeoutMs: number | undefined;
  private readonly defaultMaxRetries: number;
  private readonly clientSignal: AbortSignal | undefined;
  private readonly conditionalReads: ConditionalReadsOptions | undefined;

  constructor(options: HttpClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, "");
    this.getAccessToken = options.getAccessToken;
    this.getExtraHeaders = options.getExtraHeaders;
    // Keep a bound/wrapper fetch — bare `fetch` as a method reference throws
    // "Illegal invocation" in browsers when called as `this.fetchImpl(...)`.
    const unbound = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.fetchImpl = (input, init) => unbound(input, init);
    this.createRequestId = options.createRequestId ?? (() => crypto.randomUUID());
    this.defaultTimeoutMs = options.timeoutMs;
    this.defaultMaxRetries = normalizeRetryBudget(options.maxRetries);
    this.clientSignal = options.signal;
    this.conditionalReads = options.conditionalReads;
  }

  async request<T>(input: RequestInput<T>): Promise<T> {
    const callerSignal = mergeCallerSignals(this.clientSignal, input.options?.signal);
    try {
      return await this.send(input, callerSignal.signal);
    } finally {
      callerSignal.dispose();
    }
  }

  private async send<T>(input: RequestInput<T>, signal: AbortSignal | undefined): Promise<T> {
    const options = input.options ?? {};
    const url = `${this.baseUrl}${input.path}`;
    const timeoutMs = options.timeoutMs ?? this.defaultTimeoutMs;
    const maxAttempts = this.resolveMaxAttempts(input.method, options);
    const conditional = await this.conditionalRead(input, url, options);
    // Cleared once a stored body fails to parse, so the read is retried without a validator.
    let stored = conditional?.sent;

    for (let attempt = 1; ; attempt += 1) {
      const attemptSignals = composeAttemptSignals(signal, timeoutMs);

      let response: Response;
      let raw: HttpResponseBody;
      let text = "";
      let replay: ConditionalReadEntry | undefined;
      try {
        try {
          const headers = await this.buildHeaders(input, options);
          // A validator from `getExtraHeaders` is the caller's: a 304 would answer it, not ours.
          const callerValidator = Object.keys(headers).some(
            (name) => name.toLowerCase() === IF_NONE_MATCH_HEADER,
          );
          const sent = callerValidator ? undefined : stored;
          if (sent) headers[IF_NONE_MATCH_HEADER] = sent.etag;
          response = await this.fetchImpl(url, {
            method: input.method,
            headers,
            body: input.body === undefined ? undefined : JSON.stringify(input.body),
            signal: attemptSignals.signal,
          });
          if (response.status === 304 && sent) {
            void response.body?.cancel().catch(() => undefined);
            replay = sent;
            raw = null;
          } else {
            try {
              if (response.ok && "readBinary" in input) {
                // Keep the attempt timeout and cancellation attached until all bytes are read.
                return await input.readBinary(response);
              }
              text = response.status === 204 ? "" : await response.text();
              raw = response.status === 204 ? null : parseResponseBody(text);
            } catch (bodyError) {
              // A refusal must stay a refusal when its body is cut off: callers drop cached data
              // on 401/403/404 and would keep showing it for a status-less network error.
              // Cancellation and timeouts still surface through the outer handler.
              if (response.ok || attemptSignals.signal?.aborted) throw bodyError;
              raw = null;
            }
          }
        } finally {
          attemptSignals.dispose();
        }
      } catch (error) {
        if (signal?.aborted) throw signal.reason ?? error;
        const timedOutAfterMs = attemptSignals.timedOutAfterMs();
        if (timedOutAfterMs !== null) throw new FutrobRequestTimeoutError(timedOutAfterMs);
        if (error instanceof Error && error.name === "AbortError") throw error;
        if (attempt < maxAttempts) {
          await delayWithSignal(nextRetryDelayMs(null, attempt), signal);
          continue;
        }
        throw error;
      }

      if (replay && conditional && "parse" in input) {
        // The server checked access before answering; the stored body is the current one.
        try {
          return input.parse(parseResponseBody(replay.body));
        } catch {
          // A stored body the schema no longer accepts: forget it and read the full body.
          this.conditionalReads?.store.delete(conditional.key);
          stored = undefined;
          continue;
        }
      }

      if (response.status === 304) {
        // Without a validator of ours there is no body to answer with.
        throw this.toApiError(response, null);
      }

      if ("parse" in input && response.status === input.resourceStatus) {
        try {
          return input.parse(raw);
        } catch {
          // A proxy in front of the API answers the same status with a body of its own.
        }
      }

      if (!response.ok) {
        if (isRetryableStatus(response.status) && attempt < maxAttempts) {
          const retryAfterRaw = response.headers.get("Retry-After");
          await delayWithSignal(nextRetryDelayMs(retryAfterRaw, attempt), signal);
          continue;
        }
        if (conditional && DROP_STORED_READ_STATUSES.has(response.status)) {
          this.conditionalReads?.store.delete(conditional.key);
        }
        throw this.toApiError(response, raw);
      }

      if ("parse" in input) {
        const parsed = input.parse(raw);
        if (conditional) this.rememberRead(conditional.key, response, text);
        return parsed;
      }
      throw new Error("Expected a binary response");
    }
  }

  /** The store key and validator of a JSON `GET`, unless the caller sent its own validator. */
  private async conditionalRead<T>(
    input: RequestInput<T>,
    url: string,
    options: RequestOptions,
  ): Promise<ConditionalRead | undefined> {
    const reads = this.conditionalReads;
    if (!reads || input.method !== "GET" || !("parse" in input)) return undefined;
    const ownValidator = Object.keys(options.headers ?? {}).some(
      (name) => name.toLowerCase() === IF_NONE_MATCH_HEADER,
    );
    if (ownValidator) return undefined;
    const key = `${await reads.partition()}\n${url}`;
    return { key, sent: reads.store.get(key) };
  }

  private rememberRead(key: string, response: Response, text: string): void {
    const store = this.conditionalReads?.store;
    if (!store) return;
    const etag = response.headers.get(ETAG_HEADER);
    if (response.status !== 200 || !etag || forbidsStorage(response.headers.get("cache-control"))) {
      store.delete(key);
      return;
    }
    store.set(key, { etag, body: text });
  }

  private async buildHeaders<T>(
    input: RequestInput<T>,
    options: RequestOptions,
  ): Promise<Record<string, string>> {
    const headerMap = new Map<string, string>([
      ["Accept", "accept" in input ? input.accept : "application/json"],
    ]);

    const extra = this.getExtraHeaders ? await this.getExtraHeaders() : undefined;
    if (extra) {
      for (const [key, value] of Object.entries(extra)) {
        headerMap.set(key, value);
      }
    }
    if (options.headers) {
      for (const [key, value] of Object.entries(options.headers)) {
        headerMap.set(key, value);
      }
    }

    const token = this.getAccessToken ? await this.getAccessToken() : undefined;
    if (token) {
      headerMap.set("Authorization", `Bearer ${token}`);
    }

    if (input.requestId) {
      headerMap.set(REQUEST_ID_HEADER, input.requestId);
    } else if (!hasRequestIdHeader(headerMap)) {
      headerMap.set(REQUEST_ID_HEADER, this.createRequestId());
    }

    if (input.body !== undefined) {
      headerMap.set("Content-Type", "application/json");
    }

    return Object.fromEntries(headerMap);
  }

  private resolveMaxAttempts(
    method: HttpRequestInput<unknown>["method"],
    options: RequestOptions,
  ): number {
    const explicit = options.maxRetries;
    const budget = normalizeRetryBudget(explicit ?? this.defaultMaxRetries);
    if (budget === 0) return 1;
    // Client-level budgets only cover idempotent verbs; an explicit per-request
    // budget opts the caller's specific endpoint in regardless of verb.
    const eligible = explicit !== undefined || !NON_IDEMPOTENT_METHODS.has(method);
    return eligible ? budget + 1 : 1;
  }

  private toApiError(response: Response, raw: HttpResponseBody): FutrobApiError {
    const responseRequestId = requestIdSchema.safeParse(response.headers.get(REQUEST_ID_HEADER));
    const apiError = parseApiErrorBody(raw);
    if (apiError) {
      return new FutrobApiError({
        status: response.status,
        body: {
          ...apiError,
          requestId:
            apiError.requestId ?? (responseRequestId.success ? responseRequestId.data : undefined),
          retryAfterSeconds:
            apiError.retryAfterSeconds ??
            parseRetryAfterSeconds(response.headers.get("Retry-After")),
        },
      });
    }
    return new FutrobApiError({
      status: response.status,
      body: {
        code: "sdk.http_error",
        messageKey: "errors.http",
        requestId: responseRequestId.success ? responseRequestId.data : undefined,
        // An unreadable body must not drop the server's wait: rate-limit UIs count down from it.
        retryAfterSeconds: parseRetryAfterSeconds(response.headers.get("Retry-After")),
      },
    });
  }
}

function normalizeRetryBudget(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.trunc(value));
}

function nextRetryDelayMs(retryAfterRaw: string | null, attempt: number): number {
  const seconds = parseRetryAfterSeconds(retryAfterRaw);
  if (seconds !== undefined) return Math.min(seconds * 1000, MAX_RETRY_DELAY_MS);
  const backoff = Math.min(BASE_RETRY_DELAY_MS * 2 ** (attempt - 1), MAX_RETRY_DELAY_MS);
  return backoff + Math.random() * BASE_RETRY_DELAY_MS;
}

function createAbortError(): Error {
  const error = new Error("The operation was aborted");
  error.name = "AbortError";
  return error;
}

/**
 * Joins the client-level and per-request signals into one caller signal, without
 * `AbortSignal.any` (unavailable on Hermes). Either one firing aborts the request.
 */
function mergeCallerSignals(
  clientSignal: AbortSignal | undefined,
  requestSignal: AbortSignal | undefined,
): CallerSignal {
  if (!clientSignal || !requestSignal) {
    return { signal: clientSignal ?? requestSignal, dispose: () => {} };
  }
  const controller = new AbortController();
  const aborted = [clientSignal, requestSignal].find((source) => source.aborted);
  if (aborted) {
    controller.abort(aborted.reason);
    return { signal: controller.signal, dispose: () => {} };
  }
  const forwardClient = () => controller.abort(clientSignal.reason);
  const forwardRequest = () => controller.abort(requestSignal.reason);
  clientSignal.addEventListener("abort", forwardClient);
  requestSignal.addEventListener("abort", forwardRequest);
  return {
    signal: controller.signal,
    dispose() {
      clientSignal.removeEventListener("abort", forwardClient);
      requestSignal.removeEventListener("abort", forwardRequest);
    },
  };
}

/**
 * Combines the caller's signal and the per-attempt timeout without
 * `AbortSignal.any`, which is unavailable on some runtimes (e.g. Hermes).
 */
function composeAttemptSignals(
  userSignal: AbortSignal | undefined,
  timeoutMs: number | undefined,
): AttemptSignals {
  if (userSignal === undefined && timeoutMs === undefined) {
    return { signal: undefined, timedOutAfterMs: () => null, dispose: () => {} };
  }

  const controller = new AbortController();
  let timeoutUsed: number | null = null;

  const forwardAbort = () => controller.abort(userSignal?.reason);
  if (userSignal) {
    if (userSignal.aborted) forwardAbort();
    else userSignal.addEventListener("abort", forwardAbort);
  }

  const timer =
    timeoutMs === undefined
      ? undefined
      : setTimeout(() => {
          timeoutUsed = timeoutMs;
          controller.abort(new FutrobRequestTimeoutError(timeoutMs));
        }, timeoutMs);

  return {
    signal: controller.signal,
    timedOutAfterMs: () => timeoutUsed,
    dispose() {
      if (timer !== undefined) clearTimeout(timer);
      userSignal?.removeEventListener("abort", forwardAbort);
    },
  };
}

function delayWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      reject(signal?.reason ?? createAbortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener("abort", onAbort);
    }
  });
}

function hasRequestIdHeader(headers: Map<string, string>): boolean {
  return [...headers.keys()].some((key) => key.toLowerCase() === REQUEST_ID_HEADER.toLowerCase());
}

/**
 * `JSON.parse` only ever yields JSON values, so the body goes straight to the resource's
 * contract schema; walking the whole tree with a generic recursive schema first doubled the
 * parse cost of large payloads.
 */
function parseResponseBody(text: string): HttpResponseBody {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null;
  }
  // SAFETY: `JSON.parse` returns only null, booleans, numbers, strings, arrays and plain
  // objects of those, which is exactly `HttpResponseBody`.
  return json as HttpResponseBody;
}
