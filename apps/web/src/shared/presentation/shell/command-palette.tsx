"use client";

import { useMemo, useRef, useState } from "react";
import { useQueries, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { EFFECTIVE_ACCESS_BATCH_MAX_ITEMS, type EffectiveAccessDto } from "@futrob/api-contracts";
import { useExternalSync } from "@futrob/ui";
import {
  SHELL_PERMISSIONS,
  allowedPermissionSet,
  getEffectiveAccessBatch,
  normalizeAuthorizationScope,
  type CapabilityState,
} from "@/context/permissions.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { CommandPaletteDialog } from "./command-palette-dialog.tsx";
import {
  buildCommandPaletteResult,
  selectionScopeKey,
  type CommandPaletteItem,
  type ScopeAccessMap,
} from "./command-palette-model.ts";
import { useWorkspaceSelection } from "./use-workspace-selection.tsx";
import { useWorkspaceActions, WorkspaceHostDialogs } from "./use-workspace-actions.tsx";
import {
  prefetchableWorkspaceSelections,
  workspaceAccessQueryOptions,
  workspaceAuthorizationScope,
  type WorkspaceAuthorizationScope,
} from "./workspace-access.ts";

export { CommandPaletteDialog, CommandPaletteTrigger } from "./command-palette-dialog.tsx";

export type SelectableScopeEntry = {
  readonly key: string;
  readonly scope: WorkspaceAuthorizationScope;
};

/**
 * Warms missing or invalidated per-scope `EffectiveAccess` cache entries in batches,
 * respecting cancellation so a response completing after `purgeCachedIdentity` never
 * re-populates the cache for a previous session.
 */
export async function warmSelectableScopeAccess(
  queryClient: QueryClient,
  entries: readonly SelectableScopeEntry[],
  signal: AbortSignal,
): Promise<boolean> {
  if (signal.aborted) return false;

  const missing = entries.filter((entry) => {
    const state = queryClient.getQueryState<EffectiveAccessDto>(
      workspaceAccessQueryOptions(entry.scope).queryKey,
    );
    return !state?.data || state.isInvalidated;
  });

  if (missing.length === 0) return true;

  for (let i = 0; i < missing.length; i += EFFECTIVE_ACCESS_BATCH_MAX_ITEMS) {
    if (signal.aborted) return false;
    const chunk = missing.slice(i, i + EFFECTIVE_ACCESS_BATCH_MAX_ITEMS);
    const response = await getEffectiveAccessBatch(
      chunk.map((entry) => ({
        scope: entry.scope,
        permissions: [...SHELL_PERMISSIONS],
      })),
      { signal },
    );
    if (signal.aborted) return false;
    for (let j = 0; j < chunk.length; j += 1) {
      const entry = chunk[j];
      const item = response.results[j];
      if (entry && item) {
        queryClient.setQueryData(workspaceAccessQueryOptions(entry.scope).queryKey, item);
      }
    }
  }

  return true;
}

/**
 * Subscribes to each selectable workspace's canonical per-scope `EffectiveAccess` cache
 * entry and warms missing/invalidated scopes in a single cancellable batch while `open`.
 */
export function useSelectableScopeAccess(
  entries: readonly SelectableScopeEntry[],
  open: boolean,
): ScopeAccessMap {
  const queryClient = useQueryClient();

  const scopeSignature = useMemo(
    () =>
      entries
        .map(
          (entry) =>
            `${entry.key}:${entry.scope.organizationId ?? ""}:${entry.scope.competitionId ?? ""}:${entry.scope.teamId ?? ""}`,
        )
        .join("|"),
    [entries],
  );

  // Per-scope canonical queries are the sole source of truth for permissions.
  // `enabled: false` prevents N+1 per-scope requests while keeping reactive cache subscriptions.
  const scopeQueries = useQueries({
    queries: entries.map((entry) => ({
      ...workspaceAccessQueryOptions(entry.scope),
      enabled: false,
    })),
  });

  const batchWarmQuery = useQuery({
    queryKey: ["authorization", "command-palette-batch", scopeSignature],
    enabled: open && entries.length > 0,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    queryFn: ({ signal }) => warmSelectableScopeAccess(queryClient, entries, signal),
  });

  return useMemo(() => {
    const map = new Map<string, CapabilityState>();
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      const scopeQuery = scopeQueries[i];
      if (!entry || !scopeQuery) continue;

      if (scopeQuery.isError) {
        map.set(entry.key, { status: "unavailable" });
        continue;
      }

      const state = queryClient.getQueryState<EffectiveAccessDto>(
        workspaceAccessQueryOptions(entry.scope).queryKey,
      );
      const needsRefresh = !scopeQuery.data || state?.isInvalidated === true;

      if (!needsRefresh && scopeQuery.data) {
        map.set(entry.key, { status: "ready", allowed: allowedPermissionSet(scopeQuery.data) });
      } else if (open && batchWarmQuery.isFetching) {
        map.set(entry.key, { status: "loading" });
      } else if (batchWarmQuery.isError) {
        map.set(entry.key, { status: "unavailable" });
      } else if (scopeQuery.data) {
        map.set(entry.key, { status: "ready", allowed: allowedPermissionSet(scopeQuery.data) });
      } else {
        map.set(entry.key, { status: open ? "loading" : "unavailable" });
      }
    }
    return map;
  }, [batchWarmQuery.isError, batchWarmQuery.isFetching, entries, open, queryClient, scopeQueries]);
}

/**
 * Shell-connected Command Palette: listens for `Cmd/Ctrl + K`, fetches per-scope `EffectiveAccess`
 * in one batch when opened, reuses `WorkspaceSelector` actions and `nav-registry`, and returns
 * focus to the triggering element on dismissal.
 */
export function ShellCommandPalette({
  open,
  onOpenChange,
  onRequestAddClub,
  returnFocusRef,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onRequestAddClub: () => void;
  readonly returnFocusRef: React.RefObject<HTMLElement | null>;
}) {
  const { t } = useI18n();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const selectionState = useWorkspaceSelection();
  const workspaceActions = useWorkspaceActions({ onSelect: selectionState.select });
  const [query, setQuery] = useState("");
  const executedActionRef = useRef(false);

  // Global Cmd/Ctrl + K shortcut synchronized with window keydown.
  useExternalSync(() => {
    function handleWindowKeyDown(event: KeyboardEvent) {
      if (event.isComposing || event.defaultPrevented) return;
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey) {
        if (event.key.toLowerCase() === "k") {
          event.preventDefault();
          if (!open) {
            returnFocusRef.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
            executedActionRef.current = false;
            setQuery("");
          }
          onOpenChange(!open);
        }
      }
    }
    window.addEventListener("keydown", handleWindowKeyDown);
    return () => window.removeEventListener("keydown", handleWindowKeyDown);
  }, [onOpenChange, open, returnFocusRef]);

  const selectableScopes: readonly SelectableScopeEntry[] = useMemo(
    () =>
      prefetchableWorkspaceSelections(selectionState.selectorModel).map((option) => ({
        key: selectionScopeKey(option),
        scope: normalizeAuthorizationScope(
          workspaceAuthorizationScope(option, selectionState.teams),
        ),
      })),
    [selectionState.selectorModel, selectionState.teams],
  );

  const scopeAccess = useSelectableScopeAccess(selectableScopes, open);

  const result = useMemo(
    () =>
      buildCommandPaletteResult({
        selection: selectionState.selection,
        pathname,
        model: selectionState.selectorModel,
        activeCapability: selectionState.capability,
        scopeAccess,
        query,
        t,
      }),
    [
      pathname,
      query,
      scopeAccess,
      selectionState.capability,
      selectionState.selection,
      selectionState.selectorModel,
      t,
    ],
  );

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      executedActionRef.current = false;
      setQuery("");
    }
    onOpenChange(nextOpen);
  }

  function handleSelectItem(item: CommandPaletteItem) {
    executedActionRef.current = true;
    onOpenChange(false);
    setQuery("");

    switch (item.action.kind) {
      case "navigate":
        workspaceActions.navigateToHref(item.action.href, item.action.selection);
        return;
      case "select-workspace":
        workspaceActions.chooseWorkspace(item.action.selection);
        return;
      case "select-club":
        workspaceActions.chooseClub(item.action.externalClubId);
        return;
      case "create-competition":
        workspaceActions.startCreateCompetition(
          selectionState.selectorModel.createCompetitionIntent,
          item.action.permittedHostOrganizations,
        );
        return;
      case "create-organization":
        workspaceActions.startCreateOrganization();
        return;
      case "add-club":
        onRequestAddClub();
        return;
      default: {
        const _exhaustive: never = item.action;
        return _exhaustive;
      }
    }
  }

  return (
    <>
      <CommandPaletteDialog
        finalFocus={() => {
          if (executedActionRef.current) {
            executedActionRef.current = false;
            return false;
          }
          const target = returnFocusRef.current;
          return target?.isConnected ? target : true;
        }}
        onOpenChange={handleOpenChange}
        onQueryChange={setQuery}
        onSelectItem={handleSelectItem}
        open={open}
        query={query}
        result={result}
      />
      <WorkspaceHostDialogs
        dialog={workspaceActions.dialog}
        onClose={() => workspaceActions.setDialog({ kind: "closed" })}
      />
    </>
  );
}
