import { useQuery } from "@tanstack/react-query";
import { type WorkspaceContext } from "@futrob/sdk";
import { getFutrobClient } from "@/modules/api/futrob-client";
import {
  allowedPermissionSet,
  scopeForDestination,
  SHELL_PERMISSIONS,
} from "@/modules/authorization/permissions";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";

/**
 * `EffectiveAccess` for the context's scope, as a permission set. `undefined` while unknown or
 * after a failure: gated navigation stays hidden until the server allows it.
 */
export function useContextAccess(context: WorkspaceContext): ReadonlySet<string> | undefined {
  return useContextAccessQuery(context).data;
}

/** The access query itself, for screens that must tell «checking» from «could not check». */
export function useContextAccessQuery(context: WorkspaceContext, enabled = true) {
  const generation = useSessionGeneration();
  const scope = scopeForDestination(context);
  const query = useQuery({
    queryKey: mobileQueryKeys.contextAccess(generation, scope),
    queryFn: async ({ signal }) => {
      const access = await getFutrobClient().authorization.getEffectiveAccess(
        scope,
        SHELL_PERMISSIONS,
        { signal },
      );
      return allowedPermissionSet(access);
    },
    enabled: enabled && context.kind !== "personal",
    retry: false,
  });
  // A failed refresh can retain the previous grants in the query cache.
  return {
    data: query.isSuccess ? query.data : undefined,
    error: query.error,
    isError: query.isError,
    isFetching: query.isFetching,
    refetch: query.refetch,
  };
}
