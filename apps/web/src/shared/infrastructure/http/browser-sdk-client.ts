import { createFutrobClient, type FutrobClient } from "@futrob/sdk";

let sharedClient: FutrobClient | undefined;

/**
 * Shared same-origin `@futrob/sdk` client for browser requests through the web BFF (`/api/v1`).
 * Forwards session cookies and throws typed `FutrobApiError` instances.
 */
export function browserSdkClient(): FutrobClient {
  sharedClient ??= createFutrobClient({
    baseUrl: "/api/v1",
    fetchImpl: (input, init) => fetch(input, { ...init, credentials: "include" }),
  });
  return sharedClient;
}
