"use client";

import { useId, useState, type FormEvent } from "react";
import {
  ArrowClockwiseIcon,
  ArrowRightIcon,
  CircleNotchIcon,
  EnvelopeSimpleIcon,
  ShieldWarningIcon,
  TrashIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  accountDeletionBlockerSchema,
  type ConfirmPublicAccountDeletionResponse,
  type InitiatePublicAccountDeletionRequest,
  type InitiatePublicAccountDeletionResponse,
} from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  applyStyles,
  Button,
  Field,
  FieldLabel,
  Input,
  typography,
} from "@futrob/ui";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { LEGAL_HREFS } from "@/shared/presentation/legal/legal-hrefs.ts";
import { StadiumPage } from "@/shared/presentation/stadium-page.tsx";
import { blockerCopy } from "./account/account-delete-section.tsx";
import { styles } from "./public-account-deletion-page.styles.ts";

export interface PublicAccountDeletionClient {
  readonly initiate: (
    input: InitiatePublicAccountDeletionRequest,
  ) => Promise<InitiatePublicAccountDeletionResponse>;
  readonly confirm: (token: string) => Promise<ConfirmPublicAccountDeletionResponse>;
}

const defaultClient: PublicAccountDeletionClient = {
  initiate: (input) => browserSdkClient().identity.initiatePublicAccountDeletion(input),
  confirm: (token) => browserSdkClient().identity.confirmPublicAccountDeletion({ token }),
};

function renderErrorMessage(error: Error | null, t: ReturnType<typeof useI18n>["t"]): string {
  if (error instanceof FutrobApiError) {
    if (error.status === 429) {
      return error.retryAfterSeconds
        ? t("publicAccountDeletion.rateLimited", { seconds: error.retryAfterSeconds })
        : t("publicAccountDeletion.rateLimitedGeneric");
    }
    if (error.status === 503) {
      return t("publicAccountDeletion.unavailable");
    }
  }
  return t("publicAccountDeletion.error");
}

function InitiateDeletionView({ client }: { readonly client: PublicAccountDeletionClient }) {
  const { t, locale } = useI18n();
  const emailId = useId();
  const [email, setEmail] = useState("");
  const mutation = useMutation({
    networkMode: "always",
    mutationFn: (input: InitiatePublicAccountDeletionRequest) => client.initiate(input),
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = email.trim();
    if (!trimmed || mutation.isPending) return;
    mutation.mutate({ email: trimmed, locale });
  }

  if (mutation.isSuccess) {
    return (
      <StadiumPage
        illustration={
          <div {...applyStyles(styles.badge, styles.badgeDone)}>
            <EnvelopeSimpleIcon aria-hidden size={32} />
          </div>
        }
        title={t("publicAccountDeletion.acceptedTitle")}
        description={t("publicAccountDeletion.acceptedDescription")}
        messageRole="status"
      >
        <div {...applyStyles(styles.actions)}>
          <Button render={<Link to="/" />} role="link" className={styles.touchAction}>
            {t("publicAccountDeletion.backHome")} <ArrowRightIcon aria-hidden size={17} />
          </Button>
          <Button
            variant="ghost"
            render={<Link to={LEGAL_HREFS.privacy} />}
            role="link"
            className={styles.touchAction}
          >
            {t("publicAccountDeletion.backPrivacy")}
          </Button>
        </div>
      </StadiumPage>
    );
  }

  return (
    <StadiumPage
      illustration={
        <div {...applyStyles(styles.badge)}>
          <TrashIcon aria-hidden size={30} />
        </div>
      }
      title={t("publicAccountDeletion.title")}
      description={t("publicAccountDeletion.description")}
    >
      <div {...applyStyles(styles.content)}>
        <form onSubmit={handleSubmit} {...applyStyles(styles.form)}>
          <Field>
            <FieldLabel htmlFor={emailId}>{t("publicAccountDeletion.emailLabel")}</FieldLabel>
            <Input
              id={emailId}
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder={t("publicAccountDeletion.emailPlaceholder")}
              value={email}
              disabled={mutation.isPending}
              onChange={(event) => setEmail(event.target.value)}
            />
          </Field>
          {mutation.isError ? (
            <p role="alert" {...applyStyles(typography.body, styles.error)}>
              <WarningCircleIcon aria-hidden size={17} {...applyStyles(styles.warningIcon)} />
              {renderErrorMessage(mutation.error, t)}
            </p>
          ) : null}
          <div {...applyStyles(styles.actions)}>
            <Button
              type="submit"
              aria-busy={mutation.isPending}
              disabled={mutation.isPending || !email.trim()}
              className={styles.touchAction}
            >
              {mutation.isPending ? (
                <CircleNotchIcon aria-hidden size={17} {...applyStyles(styles.spinner)} />
              ) : null}
              {t(
                mutation.isPending
                  ? "publicAccountDeletion.submitting"
                  : "publicAccountDeletion.submit",
              )}
            </Button>
            <Button
              variant="ghost"
              render={<Link to={LEGAL_HREFS.privacy} />}
              role="link"
              disabled={mutation.isPending}
              className={styles.touchAction}
            >
              {t("publicAccountDeletion.backPrivacy")}
            </Button>
          </div>
        </form>
      </div>
    </StadiumPage>
  );
}

/** Email scanners prefetch GET links. Deletion schedules only on explicit POST confirmation. */
function ConfirmDeletionView({
  token,
  client,
}: {
  readonly token: string;
  readonly client: PublicAccountDeletionClient;
}) {
  const { t, locale } = useI18n();
  const mutation = useMutation({
    networkMode: "always",
    mutationFn: (rawToken: string) => client.confirm(rawToken),
  });

  if (mutation.isSuccess && mutation.data.deletion.status === "scheduled") {
    const formatted = getDateTimeFormat(locale, { dateStyle: "long" }).format(
      new Date(mutation.data.deletion.scheduledFor),
    );
    return (
      <StadiumPage
        illustration={
          <div {...applyStyles(styles.badge, styles.badgeDone)}>
            <TrashIcon aria-hidden size={30} />
          </div>
        }
        title={t("publicAccountDeletion.scheduledTitle")}
        description={t("publicAccountDeletion.scheduledDescription", { date: formatted })}
        messageRole="status"
      >
        <div {...applyStyles(styles.actions)}>
          <Button render={<Link to="/" />} role="link" className={styles.touchAction}>
            {t("publicAccountDeletion.backHome")} <ArrowRightIcon aria-hidden size={17} />
          </Button>
          <Button
            variant="ghost"
            render={<Link to="/login" />}
            role="link"
            className={styles.touchAction}
          >
            {t("publicAccountDeletion.signIn")}
          </Button>
        </div>
      </StadiumPage>
    );
  }

  const apiError = mutation.error instanceof FutrobApiError ? mutation.error : null;
  const isInvalidToken =
    apiError !== null &&
    (apiError.code === "identity.account_deletion_token_invalid" || apiError.status === 400);
  const isAlreadyDeleted = apiError !== null && apiError.code === "identity.account_deleted";
  const parsedBlockers =
    apiError?.code === "identity.account_deletion_blocked"
      ? accountDeletionBlockerSchema.array().safeParse(apiError.details?.blockers)
      : null;
  const blockers = parsedBlockers?.success ? parsedBlockers.data : null;

  if (isInvalidToken || isAlreadyDeleted) {
    return (
      <StadiumPage
        illustration={
          <div {...applyStyles(styles.badge, styles.badgeWarning)}>
            <ShieldWarningIcon aria-hidden size={32} />
          </div>
        }
        title={t(
          isAlreadyDeleted
            ? "publicAccountDeletion.deletedTitle"
            : "publicAccountDeletion.invalidTitle",
        )}
        description={t(
          isAlreadyDeleted
            ? "publicAccountDeletion.deletedDescription"
            : "publicAccountDeletion.invalidDescription",
        )}
        messageRole="alert"
      >
        <div {...applyStyles(styles.actions)}>
          {isAlreadyDeleted ? (
            <Button render={<Link to="/" />} role="link" className={styles.touchAction}>
              {t("publicAccountDeletion.backHome")} <ArrowRightIcon aria-hidden size={17} />
            </Button>
          ) : (
            <Button
              render={<Link to={LEGAL_HREFS.publicAccountDeletion} />}
              role="link"
              className={styles.touchAction}
            >
              {t("publicAccountDeletion.requestNewLink")} <ArrowRightIcon aria-hidden size={17} />
            </Button>
          )}
        </div>
      </StadiumPage>
    );
  }

  return (
    <StadiumPage
      illustration={
        <div {...applyStyles(styles.badge, styles.badgeDanger)}>
          <TrashIcon aria-hidden size={30} />
        </div>
      }
      title={t("publicAccountDeletion.confirmTitle")}
      description={
        t("publicAccountDeletion.confirmDescription") + " " + t("settings.deleteStoreNotice")
      }
    >
      <div {...applyStyles(styles.content)}>
        {blockers && blockers.length > 0 ? (
          <Alert variant="warning">
            <AlertTitle>{t("publicAccountDeletion.blockedTitle")}</AlertTitle>
            <AlertDescription>
              <p>{t("publicAccountDeletion.blockedDescription")}</p>
              <ul {...applyStyles(styles.blockers)}>
                {blockers.map((blocker) => (
                  <li
                    key={
                      blocker.kind === "player-subscription"
                        ? blocker.kind
                        : blocker.kind === "sole-organizer"
                          ? blocker.organizationId
                          : `${blocker.competitionId}:${blocker.teamId}`
                    }
                  >
                    {blockerCopy(blocker, t)}
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : mutation.isError ? (
          <p role="alert" {...applyStyles(typography.body, styles.error)}>
            <WarningCircleIcon aria-hidden size={17} {...applyStyles(styles.warningIcon)} />
            {renderErrorMessage(mutation.error, t)}
          </p>
        ) : null}

        <div {...applyStyles(styles.actions)}>
          {blockers && blockers.length > 0 ? (
            <Button render={<Link to="/login" />} role="link" className={styles.touchAction}>
              {t("publicAccountDeletion.signIn")} <ArrowRightIcon aria-hidden size={17} />
            </Button>
          ) : (
            <Button
              type="button"
              variant="destructive"
              aria-busy={mutation.isPending}
              disabled={mutation.isPending}
              onClick={() => mutation.mutate(token)}
              className={styles.touchAction}
            >
              {mutation.isPending ? (
                <CircleNotchIcon aria-hidden size={17} {...applyStyles(styles.spinner)} />
              ) : mutation.isError ? (
                <ArrowClockwiseIcon aria-hidden size={17} />
              ) : null}
              {t(
                mutation.isPending
                  ? "publicAccountDeletion.confirming"
                  : mutation.isError
                    ? "common.retry"
                    : "publicAccountDeletion.confirmAction",
              )}
            </Button>
          )}
          <Button
            variant="ghost"
            render={<Link to="/" />}
            role="link"
            disabled={mutation.isPending}
            className={styles.touchAction}
          >
            {t("publicAccountDeletion.backHome")}
          </Button>
        </div>
      </div>
    </StadiumPage>
  );
}

/** Public signed-out account deletion page linked from `/privacy` (ADR-0030 / LEGAL-01). */
export function PublicAccountDeletionPage({
  token,
  client = defaultClient,
}: {
  readonly token: string | null;
  readonly client?: PublicAccountDeletionClient;
}) {
  if (token) return <ConfirmDeletionView key={token} token={token} client={client} />;
  return <InitiateDeletionView client={client} />;
}
