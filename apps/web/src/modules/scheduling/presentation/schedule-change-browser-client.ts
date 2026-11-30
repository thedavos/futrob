import type { FutrobClient } from "@futrob/sdk";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";

export function scheduleChangeBrowserClient(): FutrobClient["encounters"] {
  return browserSdkClient().encounters;
}
