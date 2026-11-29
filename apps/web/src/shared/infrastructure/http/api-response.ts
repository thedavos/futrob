import { REQUEST_ID_HEADER, type ApiErrorBody, type RequestId } from "@futrob/api-contracts";

export type JsonSerializable =
  | string
  | number
  | boolean
  | null
  | ApiErrorBody
  | readonly JsonSerializable[]
  | { readonly [key: string]: JsonSerializable };

export function jsonResponse(data: JsonSerializable, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

export function textResponse(body: string, contentType: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: {
      "content-type": contentType,
      "cache-control": "no-store",
    },
  });
}

export function apiErrorResponse(
  status: number,
  body: ApiErrorBody,
  requestId?: RequestId,
): Response {
  const resolvedRequestId = requestId ?? body.requestId;
  const response = jsonResponse(
    resolvedRequestId ? { ...body, requestId: resolvedRequestId } : body,
    status,
  );
  if (resolvedRequestId) response.headers.set(REQUEST_ID_HEADER, resolvedRequestId);
  return response;
}

export function queryRecord(url: URL) {
  const out: Record<string, string> = {};
  for (const [key, value] of url.searchParams.entries()) {
    out[key] = value;
  }
  return out satisfies Readonly<Record<string, string>>;
}
