"use client";

import { useRef } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Button,
  Logo,
  PageHeader,
  PageHeaderDescription,
  PageHeaderTitle,
  typography,
} from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { SupportErrorAlert } from "@/shared/presentation/support-error-alert.tsx";
import { useRetryAfterCountdown } from "@/shared/presentation/use-retry-after-countdown.ts";
import {
  localizeRosterInvitationAcceptFailure,
  type RosterInvitationAcceptFailure,
} from "./accept-roster-invitation-once.ts";

const styles = stylex.create({
  main: {
    marginInline: "auto",
    width: "100%",
    maxWidth: "36rem",
    paddingInline: {
      default: "1.25rem",
      [media.sm]: "2rem",
    },
    paddingBlock: "2.5rem",
  },
  brand: {
    marginBottom: "2.5rem",
    display: "flex",
    alignItems: "center",
    gap: "0.625rem",
  },
  logo: {
    height: "2rem",
    width: "auto",
  },
  wordmark: {
    fontWeight: 600,
    letterSpacing: "0.025em",
  },
  pending: {
    color: colors.mutedForeground,
  },
  errorStack: {
    display: "grid",
    gap: "1rem",
  },
});

const logo = applyStyles(styles.logo);

export function AcceptRosterInvitationDeepLink({
  error,
  onRetry,
  retrying = false,
}: Readonly<{
  error: RosterInvitationAcceptFailure | null;
  onRetry?: () => void;
  retrying?: boolean;
}>) {
  const { t } = useI18n();
  const retry = useRetryAfterCountdown();
  const startedForError = useRef<RosterInvitationAcceptFailure | null>(null);
  if (error?.retryAfterSeconds && error !== startedForError.current) {
    startedForError.current = error;
    retry.start(error.retryAfterSeconds);
  }
  const localizedError = error ? localizeRosterInvitationAcceptFailure(error, t) : null;

  return (
    <main {...applyStyles(styles.main)}>
      <header {...applyStyles(styles.brand)}>
        <Logo className={logo.className} style={logo.style} />
        <span {...applyStyles(styles.wordmark)}>Futrob</span>
      </header>
      <PageHeader>
        <PageHeaderTitle>{t("rosterInvitations.accept.title")}</PageHeaderTitle>
        <PageHeaderDescription>
          {error
            ? t("rosterInvitations.accept.deepLinkFailed")
            : t("rosterInvitations.accept.deepLinkPending")}
        </PageHeaderDescription>
      </PageHeader>
      {localizedError ? (
        <div {...applyStyles(styles.errorStack)}>
          <SupportErrorAlert
            error={{ ...localizedError, retryAfterSeconds: retry.remainingSeconds || undefined }}
          />
          {onRetry ? (
            <Button disabled={retrying || retry.blocked} onClick={onRetry} type="button">
              {retrying
                ? t("invitations.accept.submitting")
                : retry.blocked
                  ? t("invitations.accept.retryIn", { seconds: retry.remainingSeconds })
                  : t("invitations.accept.retryAction")}
            </Button>
          ) : null}
        </div>
      ) : (
        <p {...applyStyles(typography.subtitle, styles.pending)}>
          {t("rosterInvitations.accept.deepLinkProcessing")}
        </p>
      )}
    </main>
  );
}
