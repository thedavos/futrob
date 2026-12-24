/** Longer than the 60 s Railway documents for its edge, so the proxy closes idle sockets first. */
export const DEFAULT_KEEP_ALIVE_TIMEOUT_MS = 65_000;
export const DEFAULT_HEADERS_TIMEOUT_MS = 66_000;

/** Headers of a reused connection must be able to arrive after its idle wait. */
const HEADERS_MARGIN_MS = 1_000;
/** Node's default `requestTimeout`; it refuses to start with a longer `headersTimeout`. */
const MAX_HEADERS_TIMEOUT_MS = 300_000;

export interface HttpServerTimeouts {
  readonly keepAliveTimeout: number;
  readonly headersTimeout: number;
}

/**
 * Node closes an idle keep-alive socket after 5 s by default. Behind a proxy that keeps it for
 * longer, a request can reach a socket Node is closing and surface as a reset or a 502. Reads
 * `HTTP_KEEP_ALIVE_TIMEOUT_MS` and `HTTP_HEADERS_TIMEOUT_MS`; an invalid value keeps its default
 * and `headersTimeout` always stays at least 1 s above `keepAliveTimeout`.
 */
export function httpServerTimeouts(
  source: Readonly<Record<string, string | undefined>>,
): HttpServerTimeouts {
  const keepAliveTimeout = parseTimeout(
    source.HTTP_KEEP_ALIVE_TIMEOUT_MS,
    MAX_HEADERS_TIMEOUT_MS - HEADERS_MARGIN_MS,
    DEFAULT_KEEP_ALIVE_TIMEOUT_MS,
  );
  const headersTimeout = parseTimeout(
    source.HTTP_HEADERS_TIMEOUT_MS,
    MAX_HEADERS_TIMEOUT_MS,
    DEFAULT_HEADERS_TIMEOUT_MS,
  );
  return {
    keepAliveTimeout,
    headersTimeout: Math.max(headersTimeout, keepAliveTimeout + HEADERS_MARGIN_MS),
  };
}

function parseTimeout(raw: string | undefined, max: number, fallback: number): number {
  const value = Number(raw?.trim() || Number.NaN);
  return Number.isInteger(value) && value > 0 && value <= max ? value : fallback;
}
