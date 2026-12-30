import { useId, useState, type FormEvent } from "react";
import {
  CalendarBlankIcon,
  CreditCardIcon,
  SignOutIcon,
  LockKeyIcon,
  TrashIcon,
  TrophyIcon,
} from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogTrigger,
  AlertTitle,
  applyStyles,
  Body,
  Button,
  Field,
  FieldLabel,
  Input,
  SectionTitle,
  Skeleton,
} from "@futrob/ui";
import type { AccountDeletionBlockerDto } from "@futrob/api-contracts";
import {
  ACCOUNT_DELETION_GRACE_DAYS,
  FutrobApiError,
  accountDeletionAvailability,
  PASSWORD_MAX_LENGTH,
  projectedAccountDeletionDate,
} from "@futrob/sdk";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { ImpactConfirmation } from "@/shared/presentation/impact-confirmation.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { beginIdentityChange } from "@/shared/presentation/query/identity-change.ts";
import type { AccountAuth } from "./account-auth.ts";
import {
  useDeletionAvailabilityQuery,
  useRequestAccountDeletionMutation,
} from "./account-queries.ts";
import { styles } from "./account-delete.styles.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

export function blockerCopy(blocker: AccountDeletionBlockerDto, t: Translator): string {
  if (blocker.kind === "player-subscription") return t("settings.deleteBlockerPlayer");
  return blocker.kind === "sole-organizer"
    ? t("settings.deleteBlockerOrganizer", { organization: blocker.organizationName })
    : t("settings.deleteBlockerCaptain", {
        team: blocker.teamName,
        competition: blocker.competitionName,
      });
}

/**
 * Explains what is deleted and kept, lists the responsibilities to hand over first and
 * schedules the deletion after the password is entered again. Scheduling signs out every
 * session, so the app returns to sign-in, where the grace screen offers to cancel.
 */
export function DeleteAccountSection({
  auth,
  active,
}: {
  readonly auth: AccountAuth;
  readonly active: boolean;
}) {
  const { t, locale } = useI18n();
  const status = useDeletionAvailabilityQuery(active);
  if (!active) return null;
  const format = getDateTimeFormat(locale, { dateStyle: "long" });
  const availability = status.isSuccess ? accountDeletionAvailability(status.data) : null;
  return (
    <div {...applyStyles(styles.panel, styles.density)}>
      {status.isPending ? (
        <div aria-busy="true" aria-label={t("settings.deleteLoading")} role="status">
          <Skeleton {...applyStyles(styles.skeleton)} />
        </div>
      ) : status.isError ? (
        <Alert variant="destructive">
          <AlertDescription>
            {t("settings.deleteStatusError")}
            <Button
              dense
              disabled={status.isFetching}
              onClick={() => void status.refetch()}
              type="button"
              variant="outline"
              className={styles.retry}
            >
              {t("account.retry")}
            </Button>
          </AlertDescription>
        </Alert>
      ) : availability?.kind === "scheduled" ? (
        <Body role="status">
          {t("settings.deleteScheduled", { date: format.format(availability.scheduledFor) })}
        </Body>
      ) : availability?.kind === "blocked" ? (
        <Alert variant="warning">
          <AlertTitle>{t("settings.deleteBlockedTitle")}</AlertTitle>
          <AlertDescription>
            <ul {...applyStyles(styles.blockers)}>
              {availability.blockers.map((blocker) => (
                <li
                  key={
                    blocker.kind === "player-subscription"
                      ? blocker.kind
                      : blocker.kind === "sole-organizer"
                        ? blocker.organizationId
                        : blocker.competitionId + ":" + blocker.teamId
                  }
                >
                  {blockerCopy(blocker, t)}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : (
        <div {...applyStyles(styles.hero)}>
          <Pitch />
          <SectionTitle as="h3" className={styles.title}>
            {t("settings.deleteGraceTitle", { days: ACCOUNT_DELETION_GRACE_DAYS })}
          </SectionTitle>
          <Body tone="muted" className={styles.intro}>
            {t("settings.deleteIntro")}
          </Body>
        </div>
      )}
      <div {...applyStyles(styles.row)}>
        <span {...applyStyles(styles.symbol)}>
          <TrashIcon aria-hidden size={21} />
        </span>
        <div>
          <SectionTitle as="h3" className={styles.label}>
            {t("settings.deleteRemovedTitle")}
          </SectionTitle>
          <Body tone="muted" className={styles.description}>
            {t("settings.deleteRemoved")}
          </Body>
        </div>
      </div>
      <div {...applyStyles(styles.row, styles.divider)}>
        <span {...applyStyles(styles.symbol)}>
          <TrophyIcon aria-hidden size={21} />
        </span>
        <div>
          <SectionTitle as="h3" className={styles.label}>
            {t("settings.deleteKeptTitle")}
          </SectionTitle>
          <Body tone="muted" className={styles.description}>
            {t("settings.deleteKept")}
          </Body>
        </div>
      </div>
      {availability?.kind === "available" ? <ConfirmDeletion auth={auth} format={format} /> : null}
    </div>
  );
}

function Pitch() {
  const id = useId();
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 200 214"
      fill="none"
      {...applyStyles(styles.pitch)}
    >
      <defs>
        <pattern id={id} width="34" height="10" patternUnits="userSpaceOnUse">
          <rect width="17" height="10" fill="currentColor" opacity=".033" />
        </pattern>
      </defs>
      <rect x="16" y="8" width="152" height="200" rx="4" fill={`url(#${id})`} />
      <g opacity=".22" stroke="currentColor" strokeWidth="1.2">
        <rect x="16" y="8" width="152" height="200" rx="4" />
        <path d="M16 108H168M54 8V39H130V8M54 208V177H130V208" />
        <circle cx="92" cy="108" r="31" />
      </g>
      <g fill="currentColor">
        <circle cx="92" cy="108" r="3" />
        <circle cx="59" cy="130" r="4" />
        <circle cx="117" cy="76" r="4" opacity=".65" />
      </g>
      <path
        d="M59 130Q116 148 117 85m-5 7 5-8 5 8"
        stroke="currentColor"
        opacity=".68"
        strokeDasharray="4 4"
      />
    </svg>
  );
}

type DeleteFailure = "wrong-password" | "blocked" | "failed";

const DELETE_FAILURE_COPY = {
  "wrong-password": "settings.deleteWrongPassword",
  blocked: "settings.deleteBlocked",
  failed: "settings.deleteError",
} as const satisfies Record<DeleteFailure, string>;

function deleteFailure(error: Error): DeleteFailure {
  if (!(error instanceof FutrobApiError)) return "failed";
  if (error.code === "identity.reauthentication_failed") return "wrong-password";
  if (error.code === "identity.account_deletion_blocked") return "blocked";
  return "failed";
}

function ConfirmDeletion({
  auth,
  format,
}: {
  readonly auth: AccountAuth;
  readonly format: Intl.DateTimeFormat;
}) {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const request = useRequestAccountDeletionMutation();
  const failure = request.isError ? deleteFailure(request.error) : null;
  // Shown before confirming; the API answers with the real date once it is scheduled.
  const projected = format.format(projectedAccountDeletionDate(new Date()));

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!password || request.isPending) return;
    // Scheduling the deletion ends every session on the server, this tab's included.
    const transition = beginIdentityChange(queryClient);
    // Settled even if this dialog unmounts first, so the change never stays pending.
    void request.mutateAsync(password).then(
      async () => {
        // Clear the local cookie too.
        await auth.signOut().catch(() => undefined);
        transition.finish();
      },
      (error: Error) => {
        const failure = deleteFailure(error);
        // Refused before anything ended; any other failure may have ended the sessions.
        transition.finish({ changed: failure === "failed" });
        if (failure === "blocked") {
          setPassword("");
          setOpen(false);
        }
      },
    );
  }

  return (
    <>
      {failure === "blocked" ? (
        <Alert variant="warning">
          <AlertDescription>{t(DELETE_FAILURE_COPY.blocked)}</AlertDescription>
        </Alert>
      ) : null}
      <div {...applyStyles(styles.actions, styles.divider)}>
        <div {...applyStyles(styles.hint)}>
          <LockKeyIcon aria-hidden size={17} {...applyStyles(styles.lock)} />
          <Body tone="muted" className={styles.hintText}>
            {t("settings.deleteRowHint")}
          </Body>
        </div>
        <AlertDialog
          open={open}
          onOpenChange={(next) => {
            if (request.isPending) return;
            setOpen(next);
            if (!next) {
              setPassword("");
              request.reset();
            }
          }}
        >
          <AlertDialogTrigger
            render={
              <Button
                dense
                destructiveTrigger
                className={styles.button}
                type="button"
                variant="destructive"
              />
            }
          >
            <TrashIcon aria-hidden size={16} />
            {t("settings.deleteStart")}
          </AlertDialogTrigger>
          <AlertDialogContent layout="impact">
            <ImpactConfirmation
              icon={TrashIcon}
              title={t("settings.deleteConfirmTitle")}
              tone="danger"
              facts={[
                [CreditCardIcon, t("settings.deleteStoreNotice")],
                [SignOutIcon, t("settings.deleteSessions")],
                [CalendarBlankIcon, t("settings.deleteConfirmDescription", { date: projected })],
              ]}
              notice={t("settings.deleteCanCancel")}
              pending={request.isPending}
              onSubmit={submit}
              actions={
                <>
                  <AlertDialogCancel
                    disabled={request.isPending}
                    render={
                      <Button dense className={styles.button} type="button" variant="outline" />
                    }
                  >
                    {t("settings.deleteKeep")}
                  </AlertDialogCancel>
                  <Button
                    dense
                    className={styles.button}
                    aria-busy={request.isPending}
                    disabled={request.isPending || !password}
                    type="submit"
                    variant="destructive"
                  >
                    {t(request.isPending ? "settings.deleting" : "settings.deleteConfirm")}
                  </Button>
                </>
              }
            >
              <Field invalid={failure === "wrong-password"}>
                <FieldLabel>{t("settings.deletePassword")}</FieldLabel>
                <Input
                  aria-required="true"
                  aria-describedby={failure ? "settings-delete-error" : undefined}
                  aria-invalid={failure === "wrong-password"}
                  autoComplete="current-password"
                  disabled={request.isPending}
                  id="settings-delete-password"
                  maxLength={PASSWORD_MAX_LENGTH}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    request.reset();
                  }}
                  type="password"
                  value={password}
                />
              </Field>
              {failure && failure !== "blocked" ? (
                <Alert id="settings-delete-error" role="alert" variant="destructive">
                  <AlertDescription>{t(DELETE_FAILURE_COPY[failure])}</AlertDescription>
                </Alert>
              ) : null}
            </ImpactConfirmation>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </>
  );
}
