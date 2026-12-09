import { PUBLIC_READ_CACHE_CONTROL } from "@futrob/api-contracts";

type JsonSerializable = Parameters<typeof JSON.stringify>[0];

export function jsonResponse(data: JsonSerializable, status = 200): Response {
  const body = JSON.stringify(data);
  return new Response(body, {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      // Fresh headers every call — a shared object gets mutated by
      // @hono/node-server when it assigns Content-Length, which then
      // leaks across requests and truncates larger JSON bodies.
      // `hono/compress` reads this length to leave small bodies alone and removes it when it
      // encodes, so a compressed response never carries the uncompressed length.
      "content-length": String(Buffer.byteLength(body)),
    },
  });
}

export { PUBLIC_READ_CACHE_CONTROL };

/**
 * Successful, shareable JSON for the public portal. Only 2xx bodies use it: error bodies
 * carry the per-request `requestId`, so they stay `no-store` through `jsonResponse`.
 */
export function publicJsonResponse(data: JsonSerializable): Response {
  const response = jsonResponse(data);
  response.headers.set("cache-control", PUBLIC_READ_CACHE_CONTROL);
  return response;
}

export function textResponse(body: string, contentType: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: {
      "content-type": contentType,
      "cache-control": "no-store",
      "content-length": String(Buffer.byteLength(body)),
    },
  });
}
