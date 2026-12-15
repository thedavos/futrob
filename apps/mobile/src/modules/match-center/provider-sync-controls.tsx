import { useState } from "react";
import { Linking, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { EncounterProviderSyncDto, EncounterViewDto } from "@futrob/api-contracts";
import {
  FutrobApiError,
  isProviderSyncRefusal,
  providerSyncCooldown,
  providerSyncPollDelay,
} from "@futrob/sdk";
import { API_BASE_URL } from "@/config/env";
import { getFutrobClient } from "@/modules/api/futrob-client";
import { getSessionGeneration } from "@/modules/identity/session-store";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";
import { useActiveScreen } from "@/modules/query/use-active-screen";
import { theme } from "@/theme/theme";
import { Button, Text } from "@/ui";
import type { MatchCenterCopy } from "./match-center-copy";

/** The composite supplies an authorized initial status. Only an explicit press spends quota. */
export function ProviderSyncControls({
  view,
  initial,
  readAt,
  disabled,
  copy,
  at,
}: {
  readonly view: EncounterViewDto;
  readonly initial: EncounterProviderSyncDto;
  readonly readAt: number;
  readonly disabled: boolean;
  readonly copy: MatchCenterCopy;
  readonly at: (iso: string) => string;
}) {
  const { competition, encounterId } = view;
  const generation = useSessionGeneration();
  const active = useActiveScreen();
  const client = useQueryClient();
  const matchKey = mobileQueryKeys.matchCenter(
    generation,
    competition.organizationId,
    competition.id,
    encounterId,
  );
  const mutationKey = [...matchKey, "provider-sync"];
  // A fresh composite supersedes any poll started against the previous read.
  const statusKey = [...mutationKey, readAt];
  const refresh = () => {
    if (generation === getSessionGeneration()) {
      return client.invalidateQueries({ queryKey: matchKey, exact: true });
    }
  };
  const [planError, setPlanError] = useState(false);
  const status = useQuery({
    queryKey: statusKey,
    initialData: initial,
    enabled: (query) =>
      active &&
      !disabled &&
      !query.state.error &&
      providerSyncPollDelay(query.state.data) !== false,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchInterval: (query) => providerSyncPollDelay(query.state.data),
    queryFn: async ({ signal }) => {
      const previous = client.getQueryData<EncounterProviderSyncDto>(statusKey);
      try {
        const next = await getFutrobClient().encounters.getProviderSync(encounterId, { signal });
        if (!signal.aborted && previous?.state === "syncing" && next.state !== "syncing") {
          void refresh();
        }
        return next;
      } catch (error) {
        if (!signal.aborted && error instanceof Error && isProviderSyncRefusal(error))
          void refresh();
        throw error;
      }
    },
  });
  const request = useMutation({
    mutationKey,
    retry: false,
    // A tap while offline must never enqueue a quota-consuming request for later.
    networkMode: "always",
    mutationFn: (_readAt: number) => getFutrobClient().encounters.requestProviderSync(encounterId),
    onSuccess: async ({ sync }) => {
      await client.cancelQueries({ queryKey: statusKey, exact: true });
      if (generation !== getSessionGeneration()) return;
      if (
        sync.state !== "syncing" ||
        !client.getQueryState(statusKey) ||
        client.getQueryState(matchKey)?.dataUpdatedAt !== readAt
      ) {
        await refresh();
      } else {
        client.setQueryData(statusKey, sync);
      }
    },
    onError: (error) => {
      if (isProviderSyncRefusal(error)) void refresh();
    },
  });
  const current = status.data;
  const cooldown = providerSyncCooldown(current);
  const syncing = request.isPending || (!status.isError && current.state === "syncing");
  const error = request.variables === readAt ? request.error : null;
  const quota = error instanceof FutrobApiError && error.status === 402;
  const partial = request.data?.quotaExhausted;
  const refused = isProviderSyncRefusal(status.error) || isProviderSyncRefusal(error);
  // A transport or server failure may come after the jobs were accepted.
  const unknown =
    status.isError ||
    (error !== null && (!(error instanceof FutrobApiError) || error.status >= 500));
  const blocked = !active || disabled || syncing || !!cooldown || unknown;
  if (refused) return null;
  return (
    <View style={{ gap: theme.spacing[2] }}>
      <Button
        variant="secondary"
        label={syncing ? copy.sync.syncing : copy.syncAction}
        disabled={blocked}
        accessibilityState={{ busy: syncing }}
        onPress={() => {
          if (
            blocked ||
            generation !== getSessionGeneration() ||
            client.isMutating({ mutationKey })
          )
            return;
          setPlanError(false);
          request.mutate(readAt);
        }}
      />
      <Text role="caption" color="muted-foreground">
        {copy.syncCost}
      </Text>
      <View accessibilityLiveRegion="polite" style={{ gap: theme.spacing[1] }}>
        {unknown ? (
          <Text color="warning">{copy.syncUnknown}</Text>
        ) : (
          <Text role="caption" color={current.state === "failed" ? "warning" : "muted-foreground"}>
            {syncing ? copy.syncProgress : copy.sync[current.state]}
            {!syncing && current.state !== "idle" && current.lastCompletedAt
              ? ` · ${at(current.lastCompletedAt)}`
              : ""}
          </Text>
        )}
        {!unknown && current.state === "syncing" && current.nextRetryAt ? (
          <Text color="warning">{copy.retryAt(at(current.nextRetryAt))}</Text>
        ) : null}
        {!unknown && cooldown ? (
          <Text role="caption">{copy.syncCooldown(at(cooldown))}</Text>
        ) : null}
        {quota || partial ? (
          <>
            <Text color="warning">{partial ? copy.syncPartial : copy.syncQuota}</Text>
            <Button
              variant="outline"
              label={copy.syncPlan}
              onPress={() => {
                setPlanError(false);
                const url = `${API_BASE_URL}/orgs/${encodeURIComponent(competition.organizationId)}/settings/plan`;
                void Linking.openURL(url).catch(() => setPlanError(true));
              }}
            />
            {planError ? <Text color="warning">{copy.syncPlanError}</Text> : null}
          </>
        ) : error && !unknown ? (
          <Text color="warning">{copy.syncUnavailable}</Text>
        ) : null}
      </View>
    </View>
  );
}
