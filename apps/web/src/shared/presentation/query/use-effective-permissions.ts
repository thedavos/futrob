import { useMemo } from "react";
import { queryOptions, useQuery } from "@tanstack/react-query";
import type { AuthorizationScopeDto, PermissionDto } from "@futrob/api-contracts";
import {
  allowedFromCapabilityState,
  capabilityStateFromQuery,
  getEffectiveAccess,
  normalizeAuthorizationScope,
  resolvePermissionProbeSet,
  type CapabilityState,
} from "@/context/permissions.ts";
import { queryKeys } from "./query-keys.ts";

/**
 * Cache key the hook reads for a scope and permission list. Fixtures and stories that seed
 * `effective-access` data must use it, because the hook normalizes both inputs.
 */
export function effectiveAccessQueryKey(
  scope: AuthorizationScopeDto,
  permissions: readonly PermissionDto[],
) {
  return queryKeys.authorization.effectiveAccess(
    normalizeAuthorizationScope(scope),
    resolvePermissionProbeSet(permissions),
  );
}

/** Shared by `useEffectivePermissions` and route loaders so preloads hit the exact same entry. */
export function effectiveAccessQueryOptions(
  scope: AuthorizationScopeDto,
  permissions: readonly PermissionDto[],
) {
  const normalizedScope = normalizeAuthorizationScope(scope);
  const probePermissions = resolvePermissionProbeSet(permissions);
  return queryOptions({
    queryKey: queryKeys.authorization.effectiveAccess(normalizedScope, probePermissions),
    queryFn: ({ signal }) => getEffectiveAccess(normalizedScope, probePermissions, { signal }),
    staleTime: 30_000,
  });
}

export interface UseEffectivePermissionsOptions {
  readonly enabled?: boolean;
}

export function useEffectivePermissions(
  scope: AuthorizationScopeDto,
  permissions: readonly PermissionDto[],
  options?: UseEffectivePermissionsOptions,
) {
  const query = useQuery({
    ...effectiveAccessQueryOptions(scope, permissions),
    enabled: options?.enabled ?? true,
  });
  const capability: CapabilityState = useMemo(
    () =>
      capabilityStateFromQuery({
        fetchStatus: query.isError ? "error" : query.isPending ? "pending" : "success",
        data: query.data,
      }),
    [query.data, query.isError, query.isPending],
  );
  const allowed = useMemo(() => allowedFromCapabilityState(capability), [capability]);
  return { allowed, capability, query };
}
