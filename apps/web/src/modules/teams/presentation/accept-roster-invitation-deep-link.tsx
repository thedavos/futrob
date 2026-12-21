"use client";

import { useRef } from "react";
import * as stylex from "@stylexjs/stylex";
import { applyStyles, Button, typography } from "@futrob/ui";

import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { SupportErrorAlert } from "@/shared/presentation/support-error-alert.tsx";
import { useRetryAfterCountdown } from "@/shared/presentation/use-retry-after-countdown.ts";
import {
  localizeRosterInvitationAcceptFailure,
  type RosterInvitationAcceptFailure,
} from "./accept-roster-invitation-once.ts";

const styles = stylex.create({
  pending: {
    color: colors.mutedForeground,
  },
  errorStack: {
    display: "grid",
    gap: "1rem",
  },
});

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

  return localizedError ? (
    <div {...applyStyles(styles.errorStack)}>
      <SupportErrorAlert
        error={{ ...localizedError, retryAfterSeconds: retry.remainingSeconds || undefined }}
      />
      {onRetry ? (
        <Button dense disabled={retrying || retry.blocked} onClick={onRetry} type="button">
          {retrying
            ? t("invitations.accept.submitting")
            : retry.blocked
              ? t("invitations.accept.retryIn", { seconds: retry.remainingSeconds })
              : t("invitations.accept.retryAction")}
        </Button>
      ) : null}
    </div>
  ) : (
    <p role="status" {...applyStyles(typography.body, styles.pending)}>
      {t("rosterInvitations.accept.deepLinkProcessing")}
    </p>
  );
}
