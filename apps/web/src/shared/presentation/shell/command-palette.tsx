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
  WORKSPACE_ACCESS_STALE_TIME_MS,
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

function isScopeAccessFresh(
  queryClient: QueryClient,
  scope: WorkspaceAuthorizationScope,
  now: number,
): boolean {
  const state = queryClient.getQueryState<EffectiveAccessDto>(
    workspaceAccessQueryOptions(scope).queryKey,
  );
  if (!state?.data || state.isInvalidated) return false;
  return now - state.dataUpdatedAt < WORKSPACE_ACCESS_STALE_TIME_MS;
}

/**
 * Warms missing, invalidated, or stale per-scope `EffectiveAccess` cache entries in batches,
 * respecting cancellation so a response completing after `purgeCachedIdentity` never
 * re-populates the cache for a previous session.
 */
export async function warmSelectableScopeAccess(
  queryClient: QueryClient,
  entries: readonly SelectableScopeEntry[],
  signal: AbortSignal,
): Promise<boolean> {
  if (signal.aborted) return false;

  const now = Date.now();
  const staleOrMissing = entries.filter(
    (entry) => !isScopeAccessFresh(queryClient, entry.scope, now),
  );

  if (staleOrMissing.length === 0) return true;

  for (let i = 0; i < staleOrMissing.length; i += EFFECTIVE_ACCESS_BATCH_MAX_ITEMS) {
    if (signal.aborted) return false;
    const chunk = staleOrMissing.slice(i, i + EFFECTIVE_ACCESS_BATCH_MAX_ITEMS);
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
 * entry while `open`, releasing subscriptions when closed so inactive entries can be GC'd,
 * and warms missing/invalidated/stale scopes in a single cancellable batch on open.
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
  // Only mount observers while `open` so closing the palette does not pin inactive entries.
  const scopeQueries = useQueries({
    queries: open
      ? entries.map((entry) => ({
          ...workspaceAccessQueryOptions(entry.scope),
          enabled: false,
        }))
      : [],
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
    if (!open) return map;
    const now = Date.now();
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      const scopeQuery = scopeQueries[i];
      if (!entry || !scopeQuery) continue;

      if (scopeQuery.isError) {
        map.set(entry.key, { status: "unavailable" });
        continue;
      }

      const fresh = isScopeAccessFresh(queryClient, entry.scope, now);

      if (fresh && scopeQuery.data) {
        map.set(entry.key, { status: "ready", allowed: allowedPermissionSet(scopeQuery.data) });
      } else if (batchWarmQuery.isFetching) {
        map.set(entry.key, { status: "loading" });
      } else if (batchWarmQuery.isError) {
        map.set(entry.key, { status: "unavailable" });
      } else if (scopeQuery.data) {
        map.set(entry.key, { status: "ready", allowed: allowedPermissionSet(scopeQuery.data) });
      } else {
        map.set(entry.key, { status: "loading" });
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
