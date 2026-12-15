import {
  ETAG_HEADER,
  IF_NONE_MATCH_HEADER,
  NOT_MODIFIED_HEADERS,
  PRIVATE_REVALIDATE_CACHE_CONTROL,
  REQUEST_ID_HEADER,
  forbidsStorage,
  ifNoneMatchSatisfied,
  weakEtag,
} from "@futrob/api-contracts";

function base64url(bytes: ArrayBuffer): string {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** Weak validator of a serialized body: 128 bits of SHA-256, base64url (same as `apps/api`). */
export async function representationEtag(body: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body));
  return weakEtag(base64url(digest).slice(0, 22));
}

/** A bodiless `304` that repeats the validator headers RFC 9110 asks for. */
export function notModifiedResponse(from: Response): Response {
  const headers = new Headers();
  for (const name of [...NOT_MODIFIED_HEADERS, REQUEST_ID_HEADER]) {
    const value = from.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  return new Response(null, { status: 304, headers });
}

function isRevalidatable(request: Request, response: Response): boolean {
  const method = request.method.toUpperCase();
  return (
    (method === "GET" || method === "HEAD") &&
    response.status === 200 &&
    !forbidsStorage(response.headers.get("cache-control"))
  );
}

/**
 * Adds a body-derived `ETag` to a successful read (unless it already carries one) and answers
 * `304` when the browser's `If-None-Match` still matches (#407). It runs on the answer the read
 * produced, so the product API has already applied the publication gate or the actor's
 * authorization: a refused read keeps its own status and `no-store`.
 */
export async function withConditionalGet(request: Request, response: Response): Promise<Response> {
  if (!isRevalidatable(request, response)) return response;
  let etag = response.headers.get(ETAG_HEADER);
  let answer = response;
  if (!etag) {
    const body = await response.text();
    etag = await representationEtag(body);
    answer = new Response(body, response);
    answer.headers.set(ETAG_HEADER, etag);
  }
  if (!ifNoneMatchSatisfied(request.headers.get(IF_NONE_MATCH_HEADER), etag)) return answer;
  // Not awaited: cancelling one branch of a cloned (teed) body waits for the other branch.
  void answer.body?.cancel().catch(() => undefined);
  return notModifiedResponse(answer);
}

/**
 * A signed-in read the browser may keep but must revalidate on every use (statistics, #407):
 * `private, no-cache`, varying by the session cookie, with `ETag` / `304`.
 */
export async function privateConditionalRead(
  request: Request,
  response: Response | Promise<Response>,
): Promise<Response> {
  const answer = await response;
  if (answer.status !== 200) return answer;
  answer.headers.set("cache-control", PRIVATE_REVALIDATE_CACHE_CONTROL);
  answer.headers.append("vary", "Cookie");
  return withConditionalGet(request, answer);
}
