import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AssignOrganizationPlanRequest,
  GetOrganizationPlanResponse,
  OrganizationPlan,
  RequestOrganizationPlanRequest,
} from "@futrob/api-contracts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { readKeepingRefusal, type StoredRead } from "@/shared/presentation/query/stored-refusal.ts";
import { FutrobApiError } from "@futrob/sdk";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";

/** A refusal is stored as data so a cached plan never reappears after a 403 and a 500. */
export type OrganizationPlanRead = StoredRead<GetOrganizationPlanResponse>;

export function loadOrganizationPlan(organizationId: string): Promise<OrganizationPlanRead> {
  return readKeepingRefusal(
    () => browserSdkClient().billing.getOrganizationPlan(organizationId),
    (error) => (error instanceof FutrobApiError ? error.status : undefined),
  );
}

export function useOrganizationPlanQuery(organizationId: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.billing.plan(organizationId),
    queryFn: () => loadOrganizationPlan(organizationId),
    enabled,
  });
}

/**
 * The public plan catalog. Errors propagate to TanStack Query so callers distinguish
 * loading from failed loads and can retry without caching a synthetic null.
 */
export function usePublicPlansQuery(
  load: () => Promise<readonly OrganizationPlan[]>,
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.billing.publicPlans(),
    queryFn: load,
    enabled,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });
}

/** Both writes refresh the plan page, whose `pendingRequest` and plan they change. */
export function useRequestPlanMutation(organizationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: RequestOrganizationPlanRequest) =>
      browserSdkClient().billing.requestOrganizationPlan(organizationId, input),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.billing.plan(organizationId) }),
  });
}

export function useCancelPlanRequestMutation(organizationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => browserSdkClient().billing.cancelOrganizationPlanRequest(organizationId),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.billing.plan(organizationId) }),
  });
}

/** Superuser queue; a 403 is data, not an error, so a revoked superuser sees the denial. */
export function usePlanRequestsQuery() {
  return useQuery({
    queryKey: queryKeys.billing.planRequests(),
    meta: { requiresFreshAccess: true },
    queryFn: ({ signal }) =>
      readKeepingRefusal(
        () => browserSdkClient().billing.listPlanRequests({ signal }),
        (error) => (error instanceof FutrobApiError ? error.status : undefined),
      ),
  });
}

export function useAssignPlanMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { readonly organizationId: string } & AssignOrganizationPlanRequest) => {
      const { organizationId, ...body } = input;
      return browserSdkClient().billing.assignOrganizationPlan(organizationId, body);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.billing.all }),
  });
}
