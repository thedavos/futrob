import type { ListActivitiesInput } from "@futrob/sdk";
import type { ListActivitiesResponse } from "@futrob/api-contracts";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";

/** Omit `status` and `requiresAction` for the full feed; pending lists set both. */
export type ActivityListQuery = ListActivitiesInput;

/**
 * Activity feeds through the shared browser SDK (web BFF). Errors arrive as `FutrobApiError`.
 * Kept as a seam so screens and tests swap the feed source in one place.
 */
export const activityBrowserClient = {
  listForOrganization(
    organizationId: string,
    query: ActivityListQuery = {},
  ): Promise<ListActivitiesResponse> {
    return browserSdkClient().activities.listForOrganization(organizationId, query);
  },
  listMine(query: ActivityListQuery = {}): Promise<ListActivitiesResponse> {
    return browserSdkClient().activities.listMine(query);
  },
};
