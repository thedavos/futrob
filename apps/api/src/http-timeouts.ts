/** Headers of a reused connection must be able to arrive after its idle wait. */
const HEADERS_MARGIN_MS = 1_000;
/** Node's own idle keep-alive, in effect while `HTTP_KEEP_ALIVE_TIMEOUT_MS` is unset. */
const NODE_KEEP_ALIVE_TIMEOUT_MS = 5_000;
/** Node's default `requestTimeout`; it refuses to start with a longer `headersTimeout`. */
const MAX_HEADERS_TIMEOUT_MS = 300_000;

export interface HttpServerTimeouts {
  readonly keepAliveTimeout?: number;
  readonly headersTimeout?: number;
}

/**
 * Opt-in timeouts of the HTTP server, from `HTTP_KEEP_ALIVE_TIMEOUT_MS` and
 * `HTTP_HEADERS_TIMEOUT_MS`. Unset or invalid values leave Node's defaults alone.
 *
 * Node closes an idle keep-alive socket after 5 s. Behind a proxy that keeps it for longer, a
 * request can reach a socket Node is closing and surface as a reset or a 502. Whether that happens
 * between Railway's proxy and Node has not been measured (#408), so no default is imposed.
 * `headersTimeout` always stays at least 1 s above the keep-alive in effect.
 */
export function httpServerTimeouts(
  source: Readonly<Record<string, string | undefined>>,
): HttpServerTimeouts {
  const keepAliveTimeout = parseTimeout(
    source.HTTP_KEEP_ALIVE_TIMEOUT_MS,
    MAX_HEADERS_TIMEOUT_MS - HEADERS_MARGIN_MS,
  );
  const headersTimeout = parseTimeout(source.HTTP_HEADERS_TIMEOUT_MS, MAX_HEADERS_TIMEOUT_MS);
  if (keepAliveTimeout === undefined) {
    if (headersTimeout === undefined) return {};
    return {
      headersTimeout: Math.max(headersTimeout, NODE_KEEP_ALIVE_TIMEOUT_MS + HEADERS_MARGIN_MS),
    };
  }
  const minimumHeadersTimeout = keepAliveTimeout + HEADERS_MARGIN_MS;
  return {
    keepAliveTimeout,
    headersTimeout: Math.max(headersTimeout ?? minimumHeadersTimeout, minimumHeadersTimeout),
  };
}

function parseTimeout(raw: string | undefined, max: number): number | undefined {
  const value = Number(raw?.trim() || Number.NaN);
  return Number.isInteger(value) && value > 0 && value <= max ? value : undefined;
}
