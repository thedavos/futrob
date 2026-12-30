import type { ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button, Text } from "@/ui";
import { useMobileCopy } from "./mobile-copy";
import { retryPendingInvitation } from "./onboarding-draft";
import { useSessionGateQuery } from "./use-session-gate-query";

export function DeferredInvitationAction({ fallback = null }: { fallback?: ReactNode }) {
  const { t } = useMobileCopy();
  const gate = useSessionGateQuery();
  const retry = useMutation({
    mutationFn: async () => {
      await retryPendingInvitation();
      await gate.refetch();
    },
  });
  if (gate.data?.kind !== "ready" || !gate.data.hasDeferredInvitation) return fallback;
  return (
    <>
      {retry.isError ? (
        <Text accessibilityRole="alert" color="danger">
          {t("invitationErrorTitle")}
        </Text>
      ) : null}
      <Button
        variant="outline"
        label={t("retryInvitation")}
        loading={retry.isPending}
        onPress={() => retry.mutate()}
      />
    </>
  );
}
