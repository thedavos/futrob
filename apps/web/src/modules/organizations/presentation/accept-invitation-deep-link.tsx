"use client";

import { useRef, useState } from "react";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Button,
  Caption,
  Logo,
  PageHeader,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  useEmailVerificationNotice,
  VerificationBanner,
} from "@/modules/identity/presentation/email-verification.tsx";
import { SupportErrorAlert } from "@/shared/presentation/support-error-alert.tsx";
import { useRetryAfterCountdown } from "@/shared/presentation/use-retry-after-countdown.ts";
import {
  localizeInvitationAcceptFailure,
  type InvitationAcceptFailure,
} from "./accept-invitation-once.ts";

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
    height: 32,
    width: "auto",
  },
  wordmark: {
    fontWeight: 600,
    letterSpacing: "0.025em",
  },
  errorStack: {
    display: "grid",
    gap: "1rem",
  },
});

const logo = applyStyles(styles.logo);

export function AcceptInvitationDeepLink({
  error,
  onRetry,
  retrying = false,
}: Readonly<{
  error: InvitationAcceptFailure | null;
  onRetry?: () => void;
  retrying?: boolean;
}>) {
  const { t } = useI18n();
  return (
    <main {...applyStyles(styles.main)}>
      <header {...applyStyles(styles.brand)}>
        <Logo className={logo.className} style={logo.style} />
        <span {...applyStyles(styles.wordmark)}>Futrob</span>
      </header>
      <PageHeader>
        <PageHeaderTitle>{t("invitations.accept.title")}</PageHeaderTitle>
        <PageHeaderDescription>
          {error ? t("invitations.accept.deepLinkFailed") : t("invitations.accept.deepLinkPending")}
        </PageHeaderDescription>
      </PageHeader>
      {error ? (
        <InvitationFailure error={error} onRetry={onRetry} retrying={retrying} />
      ) : (
        <Caption>{t("invitations.accept.oneMoment")}</Caption>
      )}
    </main>
  );
}

function InvitationFailure({
  error,
  onRetry,
  retrying,
}: Readonly<{
  error: InvitationAcceptFailure;
  onRetry?: () => void;
  retrying: boolean;
}>) {
  const { t } = useI18n();
  const { verification, refetchSession } = useEmailVerificationNotice();
  const [refreshing, setRefreshing] = useState(false);
  const notice =
    error.kind === "catalog" && error.messageKey === "invitations.accept.error.invalid"
      ? verification
      : undefined;
  const retry = useRetryAfterCountdown();
  const startedForError = useRef<InvitationAcceptFailure | null>(null);
  if (error.retryAfterSeconds && error !== startedForError.current) {
    startedForError.current = error;
    retry.start(error.retryAfterSeconds);
  }
  const localizedError = localizeInvitationAcceptFailure(error, t);

  async function retryInvitation() {
    if (notice) {
      setRefreshing(true);
      try {
        await refetchSession();
      } catch {
        // The accept endpoint still checks the current account if the session refresh fails.
      } finally {
        setRefreshing(false);
      }
    }
    onRetry?.();
  }
  return (
    <div {...applyStyles(styles.errorStack)}>
      <SupportErrorAlert
        error={{
          ...localizedError,
          message: notice ? t("invitations.accept.verifyAndRetry") : localizedError.message,
          retryAfterSeconds: retry.remainingSeconds || undefined,
        }}
      />
      {notice ? <VerificationBanner verification={notice} /> : null}
      {onRetry ? (
        <Button
          disabled={refreshing || retrying || retry.blocked}
          onClick={() => void retryInvitation()}
          type="button"
        >
          {refreshing || retrying
            ? t("invitations.accept.submitting")
            : retry.blocked
              ? t("invitations.accept.retryIn", { seconds: retry.remainingSeconds })
              : t("invitations.accept.retryAction")}
        </Button>
      ) : null}
    </div>
  );
}
