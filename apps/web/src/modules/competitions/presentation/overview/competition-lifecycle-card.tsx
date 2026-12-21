"use client";

import { useId, useState, useRef, type RefObject } from "react";
import type { CompetitionStatusDto } from "@futrob/api-contracts";
import { availableLifecycleActions, type CompetitionLifecycleAction } from "@futrob/competitions";
import * as stylex from "@stylexjs/stylex";
import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  applyStyles,
  Button,
  Caption,
  Field,
  FieldDescription,
  FieldLabel,
  Textarea,
  vis,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { organizationCompetitionStatusLabel } from "@/modules/organizations/presentation/organization-home-copy.ts";
import { ImpactConfirmation } from "@/shared/presentation/impact-confirmation.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  CompetitionsClientError,
  type CompetitionLifecycleCommand,
} from "../competitions-browser-client.ts";
import {
  PauseCircleIcon,
  PlayCircleIcon,
  FlagIcon,
  ArchiveIcon,
  TrashIcon,
  TrophyIcon,
  GlobeIcon,
  TicketIcon,
  ProhibitIcon,
  EyeSlashIcon,
  ShieldCheckIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";

const REASON_MAX_LENGTH = 500;

const styles = stylex.create({
  body: { display: "flex", flexDirection: "column", gap: "0.625rem" },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    gap: "0.5rem",
  },
  error: {
    color: colors.danger,
  },
});

/** What the organizer can do with the competition's lifecycle; absent without `competitions.publish`. */
export interface CompetitionLifecycleControl {
  readonly name: string;
  readonly status: CompetitionStatusDto;
  /** Encounters still without an official result; `null` while they load or failed to load. */
  readonly unofficialEncounters: number | null;
  readonly pending: boolean;
  readonly run: (command: CompetitionLifecycleCommand) => Promise<void>;
}

const ACTION_LABEL = {
  pause: "competition.overview.lifecycle.pause",
  resume: "competition.overview.lifecycle.resume",
  finish: "competition.overview.lifecycle.finish",
  archive: "competition.overview.lifecycle.archive",
  delete_draft: "competition.overview.lifecycle.deleteDraft",
} as const satisfies Record<CompetitionLifecycleAction, string>;

const CONFIRMATION = {
  pause: {
    icon: PauseCircleIcon,
    tone: "primary",
    title: "competition.overview.lifecycle.pauseTitle",
    facts: [
      [ProhibitIcon, "competition.overview.lifecycle.pauseDescription"],
      [GlobeIcon, "competition.overview.lifecycle.visible"],
      [TicketIcon, "competition.overview.lifecycle.keepSlot"],
    ],
    notice: "competition.overview.lifecycle.canResume",
  },
  finish: {
    icon: FlagIcon,
    tone: "warning",
    title: "competition.overview.lifecycle.finishTitle",
    facts: [
      [GlobeIcon, "competition.overview.lifecycle.finishDescription"],
      [TicketIcon, "competition.overview.lifecycle.freeSlot"],
    ],
    notice: "competition.overview.lifecycle.cannotResume",
  },
  archive: {
    icon: ArchiveIcon,
    tone: "warning",
    title: "competition.overview.lifecycle.archiveTitle",
    facts: [
      [EyeSlashIcon, "competition.overview.lifecycle.archiveDescription"],
      [ShieldCheckIcon, "competition.overview.lifecycle.keepHistory"],
    ],
    notice: "competition.overview.lifecycle.cannotUnarchive",
  },
  delete_draft: {
    icon: TrashIcon,
    tone: "danger",
    title: "competition.overview.lifecycle.deleteTitle",
    facts: [
      [UsersThreeIcon, "competition.overview.lifecycle.deleteDescription"],
      [TicketIcon, "competition.overview.lifecycle.freeSlot"],
      [ShieldCheckIcon, "competition.overview.lifecycle.keepAudit"],
    ],
    notice: "competition.overview.lifecycle.cannotRecover",
  },
} as const;

export type ConfirmedAction = keyof typeof CONFIRMATION;

const STATE_COPY = {
  draft: "competition.overview.lifecycle.state.draft",
  registration: "competition.overview.lifecycle.state.registration",
  published: "competition.overview.lifecycle.state.published",
  paused: "competition.overview.lifecycle.state.paused",
  finished: "competition.overview.lifecycle.state.finished",
  archived: "competition.overview.lifecycle.state.archived",
} as const satisfies Record<CompetitionStatusDto, string>;

function failureText(cause: unknown, t: Translator): string {
  return cause instanceof CompetitionsClientError ? t.error(cause.code) : t("errors.fallback");
}

/**
 * Pause, resume, finish, archive or delete a draft. Each destructive or quota-changing step is
 * confirmed with its effect on the plan slot and on the public portal.
 */
export function CompetitionLifecycleCard({
  control,
  onConfirm,
}: {
  readonly onConfirm: (action: ConfirmedAction) => void;
  readonly control: CompetitionLifecycleControl;
}) {
  const { t } = useI18n();
  const titleId = useId();
  const [failure, setFailure] = useState<string | null>(null);
  const actions = availableLifecycleActions(control.status);

  async function resume() {
    setFailure(null);
    try {
      await control.run({ action: "resume" });
    } catch (cause) {
      setFailure(failureText(cause, t));
    }
  }

  return (
    <section aria-labelledby={titleId} {...applyStyles(styles.body)}>
      <h2 {...applyStyles(vis.srOnly)} id={titleId}>
        {t("competition.overview.lifecycle.title")}
      </h2>
      <Caption as="p">{t(STATE_COPY[control.status])}</Caption>
      {actions.length > 0 ? (
        <div {...applyStyles(styles.actions)}>
          {actions.map((action) => {
            const Icon = action === "resume" ? PlayCircleIcon : CONFIRMATION[action].icon;
            return (
              <Button
                dense
                disabled={control.pending}
                key={action}
                variant={
                  action === "delete_draft"
                    ? "destructive"
                    : action === "finish"
                      ? "outline"
                      : "secondary"
                }
                destructiveTrigger={action === "delete_draft"}
                aria-haspopup={action === "resume" ? undefined : "dialog"}
                onClick={() => (action === "resume" ? void resume() : onConfirm(action))}
              >
                <Icon aria-hidden />
                {t(ACTION_LABEL[action])}
              </Button>
            );
          })}
        </div>
      ) : null}
      {failure ? (
        <Caption as="p" role="alert" {...applyStyles(styles.error)}>
          {failure}
        </Caption>
      ) : null}
    </section>
  );
}

export function LifecycleConfirmDialog({
  action,
  control,
  onClose,
  finalFocus,
}: {
  readonly action: ConfirmedAction | null;
  readonly control: CompetitionLifecycleControl;
  readonly onClose: () => void;
  readonly finalFocus?: RefObject<HTMLElement | null>;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <AlertDialog
      open={action !== null}
      onOpenChange={(open) => {
        if (!open && !control.pending) onClose();
      }}
    >
      <AlertDialogContent layout="impact" finalFocus={finalFocus} initialFocus={cancel}>
        {action ? (
          <LifecycleConfirmForm
            key={action}
            action={action}
            control={control}
            onClose={onClose}
            cancel={cancel}
          />
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}

function LifecycleConfirmForm({
  action,
  control,
  cancel,
  onClose,
}: {
  readonly action: ConfirmedAction;
  readonly control: CompetitionLifecycleControl;
  readonly cancel: RefObject<HTMLButtonElement | null>;
  readonly onClose: () => void;
}) {
  const { t } = useI18n();
  const reasonId = useId();
  const [reason, setReason] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  /** The count the server answered when it asked for a confirmation. */
  const [serverUnofficial, setServerUnofficial] = useState<number | null>(null);
  const copy = CONFIRMATION[action];
  const unofficial =
    action === "finish" ? (serverUnofficial ?? control.unofficialEncounters ?? 0) : 0;

  async function submit() {
    if (pending) return;
    setFailure(null);
    setPending(true);
    const command: CompetitionLifecycleCommand =
      action === "finish"
        ? {
            action,
            // Confirms only a count the dialog has shown. With the count still loading or
            // failed, the server answers with its own count, which the next submit confirms.
            confirmUnofficialEncounters: unofficial > 0,
            reason: reason.trim() || null,
          }
        : { action };
    try {
      await control.run(command);
      onClose();
    } catch (cause) {
      if (
        cause instanceof CompetitionsClientError &&
        cause.code === "competitions.finish_confirmation_required"
      )
        setServerUnofficial(cause.details.unofficialEncounters ?? 1);
      setFailure(failureText(cause, t));
    } finally {
      setPending(false);
    }
  }

  return (
    <ImpactConfirmation
      icon={copy.icon}
      title={t(copy.title)}
      context={[
        TrophyIcon,
        `${control.name} · ${organizationCompetitionStatusLabel(control.status, t)}`,
      ]}
      tone={copy.tone}
      facts={copy.facts.map(([Icon, key]) => [Icon, t(key)] as const)}
      notice={
        unofficial > 0
          ? `${t("competition.overview.lifecycle.finishUnofficial", { count: unofficial })} ${t(copy.notice)}`
          : t(copy.notice)
      }
      pending={pending}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      actions={
        <>
          <AlertDialogCancel
            ref={cancel}
            disabled={pending}
            render={<Button dense variant="outline" />}
          >
            {t("common.cancel")}
          </AlertDialogCancel>
          <Button
            dense
            disabled={pending}
            type="submit"
            variant={action === "delete_draft" ? "destructive" : "default"}
          >
            {pending ? t("competition.overview.lifecycle.pending") : t(ACTION_LABEL[action])}
          </Button>
        </>
      }
    >
      {failure ? (
        <Alert variant="destructive">
          <AlertDescription>{failure}</AlertDescription>
        </Alert>
      ) : null}
      {action === "finish" ? (
        <Field disabled={pending}>
          <FieldLabel htmlFor={reasonId}>
            {t("competition.overview.lifecycle.finishReason")}
          </FieldLabel>
          <Textarea
            id={reasonId}
            maxLength={REASON_MAX_LENGTH}
            onChange={(event) => setReason(event.target.value)}
            rows={2}
            value={reason}
          />
          <FieldDescription>
            {t("competition.overview.lifecycle.finishReasonHint")}
          </FieldDescription>
        </Field>
      ) : null}
    </ImpactConfirmation>
  );
}
