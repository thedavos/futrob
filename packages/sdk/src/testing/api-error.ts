import type { RequestId } from "@futrob/api-contracts";
import { FutrobApiError } from "../errors.ts";

/** A `FutrobApiError` as the client builds it from a typed API error body. */
export function futrobApiError(
  status: number,
  code: string,
  extras: { readonly requestId?: RequestId; readonly retryAfterSeconds?: number } = {},
): FutrobApiError {
  return new FutrobApiError({
    status,
    body: { code, messageKey: `errors.${code}`, ...extras },
  });
}
