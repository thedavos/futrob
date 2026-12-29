import { useCallback } from "react";
import { View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { Button, EmptyState, Screen, Text } from "@/ui";
import { theme } from "@/theme/theme";
import { EmailVerificationNotice } from "@/modules/account/email-verification-notice";
import { useMobileCopy } from "@/modules/identity/mobile-copy";
import { nativeRoute } from "@/modules/identity/native-route";
import {
  dismissInvitationLinkAccept,
  retryInvitationLinkAccept,
  type InvitationLinkAcceptOutcome,
} from "@/modules/identity/invitation-link-accept";
import { useInvitationLinkAccept } from "@/modules/identity/use-invitation-link-accept";
import { mobileQueryKeys } from "@/modules/query/query-keys";
import { useSessionGeneration } from "@/modules/query/session-query-client-provider";

export default function InvitationLinkRoute() {
  const { plainToken } = useLocalSearchParams<{ plainToken?: string }>();
  const { t } = useMobileCopy();
  const router = useRouter();
  const queryClient = useQueryClient();
  const generation = useSessionGeneration();
  const token = plainToken ?? "";
  const onReady = useCallback(
    (outcome: InvitationLinkAcceptOutcome) => {
      if (outcome.redeemed) {
        queryClient.removeQueries({
          queryKey: mobileQueryKeys.sessionGate(generation),
          exact: true,
        });
        void queryClient.invalidateQueries({ queryKey: mobileQueryKeys.meBootstrap(generation) });
        void queryClient.invalidateQueries({
          queryKey: mobileQueryKeys.workspaceOptions(generation),
        });
      } else {
        // Drop any warm cached onboarding step so returning to interrupted onboarding reads the new token.
        queryClient.removeQueries({ queryKey: mobileQueryKeys.onboardingFlowAll(generation) });
      }
    },
    [queryClient, generation],
  );
  const state = useInvitationLinkAccept(token, onReady);

  if (state.status === "ready") {
    return <Redirect href={nativeRoute(state.route)} />;
  }

  return (
    <Screen scroll>
      <View style={{ gap: theme.spacing[4] }}>
        {state.status === "error" && state.reason === "invalid" ? (
          <EmailVerificationNotice hint={t("verifyInvitationLink")} />
        ) : null}
        {state.status === "error" || token.length === 0 ? (
          <EmptyState
            title={t("invitationErrorTitle")}
            description={t("invitationErrorDescription")}
            action={
              <View style={{ gap: theme.spacing[2] }}>
                <Button
                  label={t("retry")}
                  onPress={() => retryInvitationLinkAccept(token, onReady)}
                />
                <Button
                  variant="ghost"
                  label={t("goHome")}
                  onPress={() => {
                    void dismissInvitationLinkAccept(token).then(() => {
                      queryClient.removeQueries({
                        queryKey: mobileQueryKeys.sessionGate(generation),
                        exact: true,
                      });
                      router.replace(nativeRoute("/"));
                    });
                  }}
                />
              </View>
            }
          />
        ) : (
          <Text>{t("invitationLoading")}</Text>
        )}
      </View>
    </Screen>
  );
}
