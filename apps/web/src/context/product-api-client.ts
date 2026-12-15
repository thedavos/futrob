import {
  createFutrobClient,
  createMemoryConditionalReadStore,
  type ConditionalReadsOptions,
  type FutrobClient,
} from "@futrob/sdk";
import { REQUEST_ID_HEADER, type RequestId } from "@futrob/api-contracts";
import type { ActorId } from "@futrob/shared-kernel";

import { readNodeEnv } from "@/shared/infrastructure/node-env.ts";

const DEFAULT_API_BASE_URL = "http://localhost:8787/api/v1";

export class ProductApiUnreachableError extends Error {
  readonly code = "product_api.unreachable" as const;

  constructor() {
    super("Product API unreachable");
    this.name = "ProductApiUnreachableError";
  }
}

export function resolveProductApiBaseUrl(explicit?: string): string {
  return (
    explicit ??
    readNodeEnv("FUTROB_API_BASE_URL") ??
    readNodeEnv("VITE_FUTROB_API_BASE_URL") ??
    DEFAULT_API_BASE_URL
  ).replace(/\/$/, "");
}

/**
 * Validators of the product API's public and statistics reads, kept per isolate (#407). Entries
 * are partitioned by actor, so one visitor's body never answers another's revalidation; the API
 * still runs the publication gate or authorization before each `304`. Only transfer is saved.
 */
const conditionalReadStore = createMemoryConditionalReadStore({
  maxEntries: 256,
  maxBytes: 4 * 1024 * 1024,
});

/** Conditional reads for one partition: an actor, or a caller without one. */
export function productApiConditionalReads(
  partition: `actor:${string}` | "service" | "anonymous",
): ConditionalReadsOptions {
  return { store: conditionalReadStore, partition: () => partition };
}

/** Server-only SDK client: Bearer INTERNAL_JOB_SECRET + trusted ActorId. */
export function createProductApiClient(input: {
  readonly actorId: ActorId;
  readonly internalJobSecret: string;
  readonly requestId: RequestId;
  readonly baseUrl?: string;
  readonly fetchImpl?: typeof fetch;
  /** The incoming request's signal: a cancelled navigation aborts its product API calls. */
  readonly signal?: AbortSignal;
}): FutrobClient {
  const baseUrl = resolveProductApiBaseUrl(input.baseUrl);
  return createFutrobClient({
    baseUrl,
    getAccessToken: () => input.internalJobSecret,
    getExtraHeaders: () => ({
      "X-Futrob-Actor-Id": input.actorId,
      [REQUEST_ID_HEADER]: input.requestId,
    }),
    fetchImpl: withUnreachableMapping(input.fetchImpl),
    signal: input.signal,
    conditionalReads: productApiConditionalReads(`actor:${input.actorId}`),
  });
}

/**
 * Server-only SDK client with the service secret and no actor, for actor-free routes such as
 * a signed-out visitor's invitation preview.
 */
export function createServiceProductApiClient(input: {
  readonly internalJobSecret: string;
  readonly requestId: RequestId;
  readonly baseUrl?: string;
  readonly fetchImpl?: typeof fetch;
  /** The incoming request's signal: a cancelled request aborts its product API calls. */
  readonly signal?: AbortSignal;
}): FutrobClient {
  return createFutrobClient({
    baseUrl: resolveProductApiBaseUrl(input.baseUrl),
    getAccessToken: () => input.internalJobSecret,
    getExtraHeaders: () => ({ [REQUEST_ID_HEADER]: input.requestId }),
    fetchImpl: withUnreachableMapping(input.fetchImpl),
    signal: input.signal,
    conditionalReads: productApiConditionalReads("service"),
  });
}

function withUnreachableMapping(fetchImpl: typeof fetch | undefined): typeof fetch {
  const unbound = fetchImpl ?? globalThis.fetch.bind(globalThis);
  const mappedFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    try {
      return await unbound(input, init);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") throw error;
      throw new ProductApiUnreachableError();
    }
  };
  return mappedFetch satisfies typeof fetch;
}
