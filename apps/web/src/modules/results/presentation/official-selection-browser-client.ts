import type { FutrobClient } from "@futrob/sdk";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";

/** Same-origin SDK client for the web BFF; errors arrive as `FutrobApiError` with status and code. */
export function officialSelectionBrowserClient(): FutrobClient["results"] {
  return browserSdkClient().results;
}
