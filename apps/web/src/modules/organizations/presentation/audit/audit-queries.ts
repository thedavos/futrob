import { useQuery } from "@tanstack/react-query";
import type { ListOrganizationAuditQuery } from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { shouldRetryQuery } from "@/shared/presentation/query/create-query-client.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";

export function isAuditRefusal(error: Error | null): boolean {
  return (
    error instanceof FutrobApiError &&
    (error.status === 401 || error.status === 403 || error.status === 404)
  );
}

export function isAuditForbidden(error: Error | null): boolean {
  return error instanceof FutrobApiError && error.status === 403;
}

export function useOrganizationAuditQuery(
  organizationId: string,
  query: ListOrganizationAuditQuery,
  enabled: boolean,
) {
  return useQuery({
    queryKey: queryKeys.organizations.audit(organizationId, query),
    queryFn: ({ signal }) => browserSdkClient().audit.list(organizationId, query, { signal }),
    enabled,
    retry: shouldRetryQuery,
  });
}
