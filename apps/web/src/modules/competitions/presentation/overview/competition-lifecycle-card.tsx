"use client";

import { useId, useState } from "react";
import type { CompetitionStatusDto } from "@futrob/api-contracts";
import { availableLifecycleActions, type CompetitionLifecycleAction } from "@futrob/competitions";
import * as stylex from "@stylexjs/stylex";
import {
  Alert,
  AlertDescription,
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  applyStyles,
  Button,
  Caption,
  Field,
  FieldDescription,
  FieldLabel,
  Textarea,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  CompetitionsClientError,
  type CompetitionLifecycleCommand,
} from "../competitions-browser-client.ts";
import { OverviewCard } from "./competition-overview-card.tsx";

const REASON_MAX_LENGTH = 500;

const styles = stylex.create({
  actions: {
    display: "flex",
    flexWrap: "wrap",
    gap: "0.5rem",
  },
  dialogFields: {
    display: "grid",
    gap: "1rem",
    paddingBlock: "1rem",
  },
  error: {
    color: colors.danger,
  },
});

/** What the organizer can do with the competition's lifecycle; absent without `competitions.publish`. */
export interface CompetitionLifecycleControl {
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
    title: "competition.overview.lifecycle.pauseTitle",
    description: "competition.overview.lifecycle.pauseDescription",
  },
  finish: {
    title: "competition.overview.lifecycle.finishTitle",
    description: "competition.overview.lifecycle.finishDescription",
  },
  archive: {
    title: "competition.overview.lifecycle.archiveTitle",
    description: "competition.overview.lifecycle.archiveDescription",
  },
  delete_draft: {
    title: "competition.overview.lifecycle.deleteTitle",
    description: "competition.overview.lifecycle.deleteDescription",
  },
} as const;

type ConfirmedAction = keyof typeof CONFIRMATION;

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
}: {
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
    <OverviewCard title={t("competition.overview.lifecycle.title")} titleId={titleId}>
      <Caption as="p">{t(STATE_COPY[control.status])}</Caption>
      {actions.length > 0 ? (
        <div {...applyStyles(styles.actions)}>
          {actions.map((action) =>
            action === "resume" ? (
              <Button
                disabled={control.pending}
                key={action}
                onClick={() => void resume()}
                variant="outline"
              >
                {t(ACTION_LABEL.resume)}
              </Button>
            ) : (
              <LifecycleConfirmDialog
                action={action}
                control={control}
                key={action}
                label={t(ACTION_LABEL[action])}
              />
            ),
          )}
        </div>
      ) : null}
      {failure ? (
        <Caption as="p" role="alert" {...applyStyles(styles.error)}>
          {failure}
        </Caption>
      ) : null}
    </OverviewCard>
  );
}

function LifecycleConfirmDialog({
  action,
  control,
  label,
}: {
  readonly action: ConfirmedAction;
  readonly control: CompetitionLifecycleControl;
  readonly label: string;
}) {
  const [open, setOpen] = useState(false);
  const destructive = action === "delete_draft";
  return (
    <AlertDialog onOpenChange={setOpen} open={open}>
      <AlertDialogTrigger
        render={
          <Button
            disabled={control.pending}
            variant={destructive ? "destructive" : action === "finish" ? "default" : "outline"}
          />
        }
      >
        {label}
      </AlertDialogTrigger>
      <AlertDialogContent>
        {/* Remounted on every opening, so a previous reason or failure never lingers. */}
        {open ? (
          <LifecycleConfirmForm
            action={action}
            control={control}
            label={label}
            onClose={() => setOpen(false)}
          />
        ) : null}
      </AlertDialogContent>
    </AlertDialog>
  );
}

function LifecycleConfirmForm({
  action,
  control,
  label,
  onClose,
}: {
  readonly action: ConfirmedAction;
  readonly control: CompetitionLifecycleControl;
  readonly label: string;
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
    <form
      aria-busy={pending}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <AlertDialogHeader>
        <AlertDialogTitle>{t(copy.title)}</AlertDialogTitle>
        <AlertDialogDescription>{t(copy.description)}</AlertDialogDescription>
      </AlertDialogHeader>
      {failure || unofficial > 0 || action === "finish" ? (
        <div {...applyStyles(styles.dialogFields)}>
          {failure ? (
            <Alert variant="destructive">
              <AlertDescription>{failure}</AlertDescription>
            </Alert>
          ) : null}
          {unofficial > 0 ? (
            <Alert variant="warning">
              <AlertDescription>
                {t("competition.overview.lifecycle.finishUnofficial", { count: unofficial })}
              </AlertDescription>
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
                rows={3}
                value={reason}
              />
              <FieldDescription>
                {t("competition.overview.lifecycle.finishReasonHint")}
              </FieldDescription>
            </Field>
          ) : null}
        </div>
      ) : null}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={pending} render={<Button variant="ghost" />}>
          {t("common.cancel")}
        </AlertDialogCancel>
        <Button
          disabled={pending}
          type="submit"
          variant={action === "delete_draft" ? "destructive" : "default"}
        >
          {pending ? t("competition.overview.lifecycle.pending") : label}
        </Button>
      </AlertDialogFooter>
    </form>
  );
}
