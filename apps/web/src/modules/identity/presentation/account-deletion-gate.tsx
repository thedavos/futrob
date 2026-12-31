import { useContext, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as stylex from "@stylexjs/stylex";
import { Alert, AlertDescription, applyStyles, Body, Button, Logo, useToast } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { accountDeletionGate } from "@futrob/sdk";
import { authClient } from "@/modules/identity/auth-client.ts";
import type { OnboardingAccount } from "../server/get-onboarding-bootstrap.functions.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { SessionActorContext } from "@/shared/presentation/query/session-actor.ts";
import { changeIdentity } from "@/shared/presentation/query/identity-change.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { FailedScreen, PendingScreen } from "@/shared/presentation/status-screen.tsx";
import {
  useAccountDeletionQuery,
  useCancelAccountDeletionMutation,
} from "./account/account-queries.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

const styles = stylex.create({
  frame: {
    display: "flex",
    minHeight: "100svh",
    alignItems: "center",
    justifyContent: "center",
    paddingInline: "1.25rem",
    backgroundColor: colors.background,
    color: colors.foreground,
  },
  stack: {
    display: "flex",
    maxWidth: "28rem",
    flexDirection: "column",
    alignItems: "center",
    gap: "1.25rem",
    textAlign: "center",
  },
  logo: { height: "2.5rem", width: "auto" },
  title: { margin: 0, fontSize: "1.25rem", fontWeight: 700, lineHeight: 1.3 },
  copy: { display: "flex", flexDirection: "column", gap: "0.5rem" },
  actions: { display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "0.75rem" },
});

/**
 * During the grace period a signed-in account sees only its deletion date and the way to
 * cancel (ADR-0030). Cancelling returns the app as it was.
 */
export function AccountDeletionGate({
  children,
  account,
  signOut = async () => {
    const { error } = await authClient.signOut();
    if (error) throw new Error(error.message ?? "sign-out refused");
  },
}: {
  readonly children: ReactNode;
  readonly account?: OnboardingAccount | null;
  readonly signOut?: () => Promise<void>;
}) {
  const { t, locale } = useI18n();
  const queryClient = useQueryClient();
  const actorId = useContext(SessionActorContext);
  const [mountedAt] = useState(Date.now);
  const snapshot = account?.actorId === actorId && account.checkedAt <= mountedAt ? account : null;
  const status = useAccountDeletionQuery(snapshot);
  const cancel = useCancelAccountDeletionMutation();
  const toast = useToast();
  const leave = useMutation({
    mutationFn: () => changeIdentity(queryClient, signOut),
    // Checking the session again unmounts this screen: only the app's toasts outlive it.
    onError: () =>
      toast.show({
        id: "sign-out",
        variant: "destructive",
        title: t("shell.account.signOutFailed"),
      }),
  });

  // A failed refresh cannot grant access, but a known grace period still allows cancellation.
  // An older cached "active" result cannot override a newly scheduled deletion.
  // A subsequent cancellation or status check supersedes the route snapshot.
  const scheduled =
    status.data !== undefined &&
    snapshot?.status.deletion.status === "scheduled" &&
    status.dataUpdatedAt < snapshot.checkedAt;
  const gate = accountDeletionGate(scheduled ? snapshot.status : status.data);
  if (status.isError && gate.kind === "open") {
    return (
      <FailedScreen
        description={t("auth.session.accountCheckFailedDescription")}
        onRetry={() => void status.refetch()}
        retryLabel={t("common.retry")}
        title={t("auth.session.checkFailed")}
      />
    );
  }
  if (status.isPending) return <PendingScreen message={t("onboarding.loading.preparing")} />;

  if (gate.kind === "open") return children;

  const date = getDateTimeFormat(locale, { dateStyle: "long" }).format(gate.scheduledFor);
  return (
    <main {...applyStyles(styles.frame)}>
      <div {...applyStyles(styles.stack)}>
        <Logo {...applyStyles(styles.logo)} />
        <div {...applyStyles(styles.copy)}>
          <h1 {...applyStyles(styles.title)}>{t("accountDeletion.title", { date })}</h1>
          <Body tone="muted">{t("accountDeletion.body")}</Body>
        </div>
        {status.isError ? (
          <RetryAlert
            message={t("settings.deleteStatusError")}
            retry={() => void status.refetch()}
            t={t}
            variant="warning"
          />
        ) : null}
        {cancel.isError ? (
          <Alert role="alert" variant="destructive">
            <AlertDescription>{t("accountDeletion.cancelError")}</AlertDescription>
          </Alert>
        ) : null}
        <div {...applyStyles(styles.actions)}>
          <Button
            aria-busy={cancel.isPending}
            disabled={cancel.isPending}
            onClick={() => cancel.mutate()}
            type="button"
          >
            {t(cancel.isPending ? "accountDeletion.cancelling" : "accountDeletion.cancel")}
          </Button>
          <Button
            disabled={cancel.isPending || leave.isPending}
            onClick={() => leave.mutate()}
            type="button"
            variant="outline"
          >
            {t("accountDeletion.signOut")}
          </Button>
        </div>
      </div>
    </main>
  );
}
