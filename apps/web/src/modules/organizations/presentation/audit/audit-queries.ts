import { useContext } from "react";
import { hashKey, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  listOrganizationAuditQuerySchema,
  type ListOrganizationAuditQuery,
  type ListOrganizationAuditResponse,
} from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { shouldRetryQuery } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import {
  purgeSiblingScopeOnRefusal,
  scopedPlaceholderData,
} from "@/shared/presentation/query/scoped-placeholder-data.ts";
import { SessionActorContext } from "@/shared/presentation/query/session-actor.ts";

export function isAuditRefusal(error: Error | null): boolean {
  return (
    error instanceof FutrobApiError &&
    (error.status === 401 || error.status === 403 || error.status === 404)
  );
}

/** The API refuses a cursor it did not issue for these filters (hand-edited or stale link). */
export function isAuditCursorRefused(error: Error | null): boolean {
  return error instanceof FutrobApiError && error.status === 400;
}

export function isAuditForbidden(error: Error | null): boolean {
  return error instanceof FutrobApiError && error.status === 403;
}

export function useOrganizationAuditQuery(
  organizationId: string,
  query: ListOrganizationAuditQuery,
  enabled: boolean,
) {
  const actorId = useContext(SessionActorContext);
  const queryClient = useQueryClient();
  const queryKey = queryKeys.organizations.auditForActor(organizationId, query, actorId);
  return useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      try {
        return await browserSdkClient().audit.list(organizationId, query, { signal });
      } catch (error) {
        if (error instanceof Error && isAuditRefusal(error)) {
          purgeSiblingScopeOnRefusal(
            queryClient,
            ["organizations", organizationId, "audit"],
            hashKey(queryKey),
          );
          queryClient
            .getQueryCache()
            .find({ queryKey, exact: true })
            ?.setState({ data: undefined, dataUpdatedAt: 0 });
        }
        throw error;
      }
    },
    enabled,
    retry: shouldRetryQuery,
    // Retain dimmed rows only across filter/page changes inside the same session, organization,
    // and competition scope. Account, organization, competition, or 403 transitions drop them.
    placeholderData: scopedPlaceholderData<
      ListOrganizationAuditResponse,
      ReturnType<typeof queryKeys.organizations.auditForActor>
    >({
      queryClient,
      isSameScope: (previousKey) => {
        if (previousKey[0] !== "organizations" || previousKey[2] !== "audit") return false;
        if (previousKey[1] !== organizationId || previousKey[4] !== actorId) return false;
        const parsed = listOrganizationAuditQuerySchema.safeParse(previousKey[3]);
        return parsed.success && parsed.data.competitionId === query.competitionId;
      },
    }),
  });
}
