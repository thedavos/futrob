"use client";

import { useState } from "react";
import type { ResolvePostAuthDestinationResponse } from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import { Alert, AlertDescription, AlertTitle, applyStyles, Button } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react";
import { ActionNotice } from "@/shared/presentation/action-notice.tsx";
import { authClient } from "@/modules/identity/auth-client.ts";
import {
  toPostAuthRouteTarget,
  type PostAuthRouteTarget,
} from "@/modules/identity/presentation/navigate-after-auth.ts";
import { organizationsBrowserClient } from "@/modules/organizations/presentation/organizations-browser-client.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";

/** Where every account verification link lands (see apps/auth `EMAIL_VERIFICATION_CALLBACK`). */
export const EMAIL_VERIFICATION_PATH = "/verify-email";

const styles = stylex.create({
  stack: { display: "flex", flexDirection: "column", gap: "1.5rem" },
  noticeFrame: { paddingInline: "1.5rem", paddingTop: "1rem" },
  link: {
    fontWeight: 500,
    color: colors.foreground,
    textUnderlineOffset: "4px",
    textDecorationLine: { default: "none", ":hover": "underline" },
  },
});

export type ResendState = "idle" | "sending" | "sent" | "rate-limited" | "failed";

/** Asks apps/auth for another link for the signed-in account. */
export function useResendVerification(
  email: string | undefined,
  refetchSession: () => Promise<void>,
) {
  const [state, setState] = useState<ResendState>("idle");
  async function resend() {
    if (email === undefined) return;
    setState("sending");
    try {
      const result = await authClient.sendVerificationEmail({
        email,
        callbackURL: EMAIL_VERIFICATION_PATH,
      });
      if (result.error === null) {
        setState("sent");
      } else if (result.error.code === "EMAIL_ALREADY_VERIFIED") {
        // Verified in another tab: the fresh session hides the notice.
        await refetchSession();
        setState("idle");
      } else {
        setState(result.error.status === 429 ? "rate-limited" : "failed");
      }
    } catch {
      setState("failed");
    }
  }
  return { state, resend };
}

const RESEND_FEEDBACK = {
  sent: "emailVerification.resend.sent",
  "rate-limited": "emailVerification.resend.rateLimited",
  failed: "emailVerification.resend.failed",
} as const;

/**
 * Persistent notice in the signed-in shell while the account's email is not verified (AUTH-02).
 * It never blocks: onboarding and the product stay open.
 */
export function useEmailVerificationNotice() {
  const { t } = useI18n();
  const session = authClient.useSession();
  const user = session.data?.user;
  const { state, resend } = useResendVerification(user?.email, async () => {
    await session.refetch();
  });

  const feedback = state === "idle" || state === "sending" ? null : t(RESEND_FEEDBACK[state]);
  return {
    name: user?.name,
    refetchSession: session.refetch,
    verification:
      user && !user.emailVerified
        ? { email: user.email, feedback, sending: state === "sending", resend }
        : undefined,
  };
}

export function EmailVerificationNotice() {
  const { verification } = useEmailVerificationNotice();
  if (!verification) return null;
  return (
    <div {...applyStyles(styles.noticeFrame)}>
      <VerificationBanner verification={verification} />
    </div>
  );
}

export type Verification = NonNullable<
  ReturnType<typeof useEmailVerificationNotice>["verification"]
>;

export function VerificationBanner({ verification }: { readonly verification: Verification }) {
  const { t } = useI18n();
  const { email, feedback, sending, resend } = verification;
  return (
    <ActionNotice
      tone="warning"
      icon={EnvelopeSimpleIcon}
      title={t("emailVerification.notice.title")}
      description={feedback ?? t("emailVerification.notice.body", { email })}
      compactDescription={feedback === null ? email : undefined}
      action={t(sending ? "emailVerification.resend.sending" : "emailVerification.notice.resend")}
      button={{ "aria-busy": sending, disabled: sending, onClick: () => void resend() }}
    />
  );
}

type ContinueTarget = PostAuthRouteTarget | { readonly to: "/login" };

function ContinueLink({ label, target }: Readonly<{ label: string; target: ContinueTarget }>) {
  const link = applyStyles(styles.link);
  if (target.to === "/orgs/$orgId") {
    return (
      <Link className={link.className} params={target.params} style={link.style} to={target.to}>
        {label}
      </Link>
    );
  }
  return (
    <Link className={link.className} style={link.style} to={target.to}>
      {label}
    </Link>
  );
}

function PostVerificationAction({
  label,
  sessionPending,
  signedIn,
  destinationQuery,
}: Readonly<{
  label: string;
  sessionPending: boolean;
  signedIn: boolean;
  destinationQuery: {
    readonly isPending: boolean;
    readonly isFetching: boolean;
    readonly isFetchedAfterMount: boolean;
    readonly isError: boolean;
    readonly data: ResolvePostAuthDestinationResponse | undefined;
  };
}>) {
  const { t } = useI18n();
  // Returning with a stale destination waits for the new one; later refreshes keep the link.
  const awaitingDestination =
    destinationQuery.isPending ||
    (destinationQuery.isFetching && !destinationQuery.isFetchedAfterMount);
  if (sessionPending || (signedIn && awaitingDestination)) {
    return <p role="status">{t("auth.session.checking")}</p>;
  }
  const target: ContinueTarget = !signedIn
    ? { to: "/login" }
    : destinationQuery.data && !destinationQuery.isError
      ? toPostAuthRouteTarget(destinationQuery.data.destination)
      : { to: "/onboarding" };
  return <ContinueLink label={label} target={target} />;
}

/**
 * Landing page of a verification link. `error` is the code apps/auth adds for a used, expired
 * or invalid link; then the page offers another link while the account still needs one.
 */
export function VerifyEmailResult({ error }: Readonly<{ error: string | undefined }>) {
  const { t } = useI18n();
  const session = authClient.useSession();
  const user = session.data?.user;
  const isVerifiedOutcome = error === undefined || Boolean(user?.emailVerified);
  const { state, resend } = useResendVerification(user?.email, async () => {
    await session.refetch();
  });
  const destinationQuery = useQuery({
    queryKey: queryKeys.organizations.postAuthDestination(user?.id ?? user?.email),
    queryFn: () => organizationsBrowserClient.resolvePostAuthDestination(),
    enabled: !session.isPending && user != null && isVerifiedOutcome,
    retry: false,
  });

  if (error === undefined) {
    return (
      <div {...applyStyles(styles.stack)}>
        <Alert variant="success">
          <AlertTitle>{t("emailVerification.landing.verifiedTitle")}</AlertTitle>
          <AlertDescription>{t("emailVerification.landing.verifiedBody")}</AlertDescription>
        </Alert>
        <PostVerificationAction
          destinationQuery={destinationQuery}
          label={t("emailVerification.landing.continue")}
          sessionPending={session.isPending}
          signedIn={user != null}
        />
      </div>
    );
  }

  if (session.isPending) {
    return <p role="status">{t("auth.session.checking")}</p>;
  }

  if (user?.emailVerified) {
    return (
      <div {...applyStyles(styles.stack)}>
        <Alert variant="success">
          <AlertTitle>{t("emailVerification.landing.alreadyTitle")}</AlertTitle>
          <AlertDescription>{t("emailVerification.landing.alreadyBody")}</AlertDescription>
        </Alert>
        <PostVerificationAction
          destinationQuery={destinationQuery}
          label={t("emailVerification.landing.continue")}
          sessionPending={false}
          signedIn
        />
      </div>
    );
  }

  const link = applyStyles(styles.link);
  const feedback = state === "idle" || state === "sending" ? null : t(RESEND_FEEDBACK[state]);
  return (
    <div {...applyStyles(styles.stack)}>
      <Alert variant="destructive">
        <AlertTitle>{t("emailVerification.landing.deadTitle")}</AlertTitle>
        <AlertDescription>{t("emailVerification.landing.deadBody")}</AlertDescription>
      </Alert>
      {user == null ? (
        <Link className={link.className} style={link.style} to="/login">
          {t("emailVerification.landing.signIn")}
        </Link>
      ) : (
        <>
          <Button
            aria-busy={state === "sending"}
            disabled={state === "sending" || state === "sent"}
            onClick={() => void resend()}
            type="button"
          >
            {t(
              state === "sending"
                ? "emailVerification.resend.sending"
                : "emailVerification.resend.action",
            )}
          </Button>
          {feedback === null ? null : <p role="status">{feedback}</p>}
        </>
      )}
    </div>
  );
}
