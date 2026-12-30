import { PlayerWelcome } from "./player-welcome";
import { useCallback, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useExternalSync } from "@futrob/ui/hooks/use-external-sync";
import { AppState, ActivityIndicator, View } from "react-native";
import { Redirect, useFocusEffect } from "expo-router";
import { Button, EmptyState, Screen, Text, Logo } from "@/ui";
import { theme } from "@/theme/theme";
import { DEFAULT_QUERY_STALE_TIME_MS } from "@/modules/query/create-query-client";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";
import { useSessionGateQuery, useResetSessionGate } from "./use-session-gate-query.ts";
import { useMobileCopy } from "./mobile-copy.ts";
import { nativeRoute } from "./native-route.ts";
import type { GateResult } from "./session-gate.ts";

function isInvitationResumeRoute(route: string): boolean {
  return (
    route.startsWith("/invitations/accept/") || route.startsWith("/roster-invitations/accept/")
  );
}

export function GateBoundary({
  children,
  mode,
  route,
}: {
  children?: ReactNode;
  mode: "onboarding" | "ready" | "entry" | "deletion-scheduled";
  route?: string;
}) {
  const { t } = useMobileCopy();
  const query = useSessionGateQuery();
  const queryClient = useQueryClient();
  const generation = useSessionGeneration();
  const reset = useResetSessionGate();

  // Every retained screen has its own gate: on return they share one bootstrap, not one each.
  const recheck = useCallback(() => {
    void query.refetch({ cancelRefetch: false });
  }, [query.refetch]);
  // Changing screens reuses a fresh "ready" answer (ADR-0037); any other mode or answer is re-read.
  const recheckOnFocus = useCallback(() => {
    const cached = queryClient
      .getQueryCache()
      .find<GateResult>({ queryKey: mobileQueryKeys.sessionGate(generation) });
    const reusable =
      mode === "ready" &&
      cached?.state.data?.kind === "ready" &&
      !isInvitationResumeRoute(cached.state.data.route) &&
      !cached.isStaleByTime(DEFAULT_QUERY_STALE_TIME_MS);
    if (!reusable) recheck();
  }, [queryClient, generation, mode, recheck]);
  useFocusEffect(recheckOnFocus);
  useExternalSync(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") recheck();
    });
    return () => subscription.remove();
  }, [recheck]);

  const result = query.data;
  if (!result || query.isPending) {
    return (
      <Screen edges={[]}>
        <View style={{ flex: 1, justifyContent: "center" }}>
          {mode === "entry" ? (
            <View style={{ alignItems: "center", gap: 16 }}>
              <Logo accessibilityLabel="Futrob" height={100} />
            </View>
          ) : (
            <ActivityIndicator color={theme.colors.primary} />
          )}
        </View>
      </Screen>
    );
  }
  if (mode === "entry" && result.kind === "login") return <PlayerWelcome />;
  if (result.kind === "error") {
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: "center", gap: theme.spacing[4] }}>
          <EmptyState title={t("gateErrorTitle")} description={t("gateErrorDescription")} />
          {result.retryAfterSeconds ? (
            <Text role="caption">
              {t("wait")} {result.retryAfterSeconds} s.
            </Text>
          ) : null}
          <Button label={t("retry")} onPress={reset} />
        </View>
      </Screen>
    );
  }
  const resumesInvitation = result.kind === "ready" && isInvitationResumeRoute(result.route);
  if (
    mode === "entry" ||
    resumesInvitation ||
    result.kind !== mode ||
    (mode === "onboarding" && route && result.route !== route)
  ) {
    return <Redirect href={nativeRoute(result.route)} />;
  }
  return <>{children}</>;
}
