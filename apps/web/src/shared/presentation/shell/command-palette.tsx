"use client";

import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
} from "./workspace-access.ts";

export { CommandPaletteDialog, CommandPaletteTrigger } from "./command-palette-dialog.tsx";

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
  const queryClient = useQueryClient();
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

  const selectableScopes = useMemo(
    () =>
      prefetchableWorkspaceSelections(selectionState.selectorModel).map((option) => ({
        key: selectionScopeKey(option),
        scope: normalizeAuthorizationScope(
          workspaceAuthorizationScope(option, selectionState.teams),
        ),
      })),
    [selectionState.selectorModel, selectionState.teams],
  );

  const scopeSignature = useMemo(
    () => selectableScopes.map((entry) => entry.key).join("|"),
    [selectableScopes],
  );

  const batchAccessQuery = useQuery({
    queryKey: ["authorization", "command-palette-batch", scopeSignature],
    enabled: open && selectableScopes.length > 0,
    staleTime: 30_000,
    queryFn: async () => {
      const resolved: Record<string, EffectiveAccessDto> = {};
      const missing: typeof selectableScopes = [];

      for (const entry of selectableScopes) {
        const key = workspaceAccessQueryOptions(entry.scope).queryKey;
        const state = queryClient.getQueryState<EffectiveAccessDto>(key);
        if (state?.data && !state.isInvalidated) {
          resolved[entry.key] = state.data;
        } else {
          missing.push(entry);
        }
      }

      for (let i = 0; i < missing.length; i += EFFECTIVE_ACCESS_BATCH_MAX_ITEMS) {
        const chunk = missing.slice(i, i + EFFECTIVE_ACCESS_BATCH_MAX_ITEMS);
        const response = await getEffectiveAccessBatch(
          chunk.map((entry) => ({
            scope: entry.scope,
            permissions: [...SHELL_PERMISSIONS],
          })),
        );
        for (let j = 0; j < chunk.length; j += 1) {
          const entry = chunk[j];
          const item = response.results[j];
          if (entry && item) {
            resolved[entry.key] = item;
            queryClient.setQueryData(workspaceAccessQueryOptions(entry.scope).queryKey, item);
          }
        }
      }

      return resolved;
    },
  });

  const scopeAccess: ScopeAccessMap = useMemo(() => {
    const map = new Map<string, CapabilityState>();
    for (const entry of selectableScopes) {
      const resolved =
        batchAccessQuery.data?.[entry.key] ??
        queryClient.getQueryData<EffectiveAccessDto>(
          workspaceAccessQueryOptions(entry.scope).queryKey,
        );
      if (batchAccessQuery.isError && !resolved) {
        map.set(entry.key, { status: "unavailable" });
      } else if (resolved) {
        map.set(entry.key, { status: "ready", allowed: allowedPermissionSet(resolved) });
      } else if (open) {
        map.set(entry.key, { status: "loading" });
      } else {
        map.set(entry.key, { status: "unavailable" });
      }
    }
    return map;
  }, [batchAccessQuery.data, batchAccessQuery.isError, open, queryClient, selectableScopes]);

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
