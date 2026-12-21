"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { EntryInvitationPreviewDto, GamePlatformDto } from "@futrob/api-contracts";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Button,
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
  ChoiceGroup,
  ChoiceGroupIndicator,
  ChoiceGroupItem,
  Field,
  FieldLabel,
  Input,
  typography,
} from "@futrob/ui";
import { TeamShield } from "@/shared/presentation/competition-team-shield.tsx";
import {
  ArrowRightIcon,
  EnvelopeSimpleIcon,
  PencilSimpleIcon,
  ShieldStarIcon,
} from "@phosphor-icons/react";
import { CompetitionsClientError } from "../competitions-browser-client.ts";
import {
  entryInvitationErrorText,
  type EntryInvitationErrorCopy,
} from "./entry-invitation-copy.ts";
import { EntryInvitationLoadError } from "./entry-invitation-load-error.tsx";
import { EntryInvitationCard, EntryInvitationLoading } from "./entry-invitation-card.tsx";
import { styles } from "./entry-invitation.styles.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import {
  EntryInvitationUnavailable,
  entryInvitationUnavailableReason,
} from "./entry-invitation-unavailable.tsx";

export type EntryInvitationPreviewState =
  | { readonly kind: "loading" }
  | { readonly kind: "error"; readonly error: CompetitionsClientError | null }
  | { readonly kind: "ready"; readonly preview: EntryInvitationPreviewDto };

const TEAM_NAME_MAX_LENGTH = 120;
/** `ChoiceGroup` value for typing a name instead of using a declared club. */
const OTHER_NAME = "__other__";

/**
 * What an invited player sees: the competition, the organizer's message and the name of
 * the team they bring. Pure view; the caller owns the server state and navigation.
 */
export function EntryInvitationAcceptView({
  state,
  platformLabel,
  onAccept,
  onDecline,
  onOpenCompetition,
  onRetry,
}: {
  readonly state: EntryInvitationPreviewState;
  readonly platformLabel: (platform: GamePlatformDto) => string;
  readonly onAccept: (teamName: string) => Promise<void>;
  /** Only a directed invitation can be declined. */
  readonly onDecline?: () => Promise<void>;
  readonly onOpenCompetition: (competitionId: string) => void;
  /** Loads the invitation again after a failure that may pass. */
  readonly onRetry: () => void;
}) {
  const { t } = useI18n();
  switch (state.kind) {
    case "loading":
      return <EntryInvitationLoading />;
    case "error": {
      const reason = entryInvitationUnavailableReason(state.error?.code ?? null);
      if (reason) {
        return (
          <EntryInvitationUnavailable
            action={
              <Button dense render={<Link to="/player" />} role="link" variant="outline">
                {t("competitions.entryInvitation.goToPlayer")}
              </Button>
            }
            reason={reason}
          />
        );
      }
      return <EntryInvitationLoadError error={state.error} onRetry={onRetry} />;
    }
    case "ready":
      return (
        <ReadyInvitation
          key={state.preview.invitation.id}
          onAccept={onAccept}
          onDecline={state.preview.invitation.channel === "directed" ? onDecline : undefined}
          onOpenCompetition={onOpenCompetition}
          platformLabel={platformLabel}
          preview={state.preview}
        />
      );
    default: {
      const exhaustive: never = state;
      return exhaustive;
    }
  }
}

function ReadyInvitation({
  preview,
  platformLabel,
  onAccept,
  onDecline,
  onOpenCompetition,
}: {
  readonly preview: EntryInvitationPreviewDto;
  readonly platformLabel: (platform: GamePlatformDto) => string;
  readonly onAccept: (teamName: string) => Promise<void>;
  readonly onDecline?: () => Promise<void>;
  readonly onOpenCompetition: (competitionId: string) => void;
}) {
  const { t } = useI18n();
  const ids = { legend: useId(), name: useId(), hint: useId(), error: useId() };
  const nameInput = useRef<HTMLInputElement>(null);
  const firstClub = useRef<HTMLElement>(null);
  const { competition, invitation, existing } = preview;
  const clubs = preview.suggestedTeamNames;
  // With several declared clubs the player picks one (or another name); none is preselected.
  const choosing = clubs.length > 1;
  const [choice, setChoice] = useState<string | null>(null);
  const [customName, setCustomName] = useState(clubs.length === 1 ? (clubs[0] ?? "") : "");
  const typing = !choosing || choice === OTHER_NAME;
  const teamName = typing ? customName : (choice ?? "");
  const [pending, setPending] = useState<"accept" | "decline" | null>(null);
  const [error, setError] = useState<EntryInvitationErrorCopy | null>(null);
  const [declined, setDeclined] = useState(false);

  const invalidChoice = error?.kind === "message" && !typing;
  const invalidName = error?.kind === "message" && typing;

  async function run(kind: "accept" | "decline", action: () => Promise<void>) {
    setPending(kind);
    setError(null);
    try {
      await action();
      if (kind === "decline") setDeclined(true);
    } catch (caught) {
      setError({
        kind: "request",
        error: caught instanceof CompetitionsClientError ? caught : null,
        fallback: "competitions.entryInvitation.accept.failed",
      });
    } finally {
      setPending(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = teamName.trim();
    if (!name) {
      (typing ? nameInput : firstClub).current?.focus();
      setError({
        kind: "message",
        key:
          choosing && choice === null
            ? "competitions.entryInvitation.accept.chooseClub"
            : "competitions.entryInvitation.accept.nameRequired",
      });
      return;
    }
    void run("accept", () => onAccept(name));
  }

  let body: ReactNode;
  if (existing) {
    body = (
      <>
        <Alert variant="success">
          <AlertDescription>
            {t("competitions.entryInvitation.accept.alreadyEntered", { name: existing.teamName })}
          </AlertDescription>
        </Alert>
        <div {...applyStyles(styles.actions)}>
          <Button dense onClick={() => onOpenCompetition(competition.id)} type="button">
            {t("competitions.entryInvitation.goToTeam")}
          </Button>
        </div>
      </>
    );
  } else if (declined) {
    body = (
      <p role="status" {...applyStyles(typography.body, styles.muted)}>
        {t("competitions.entryInvitation.accept.declined")}
      </p>
    );
  } else {
    body = (
      <form noValidate onSubmit={submit} {...applyStyles(styles.stack, styles.form)}>
        <div {...applyStyles(styles.stack)}>
          <h2 {...applyStyles(typography.title)}>
            {t("competitions.entryInvitation.accept.title")}
          </h2>
          <p id={ids.hint} {...applyStyles(typography.body, styles.muted)}>
            {choosing
              ? t("competitions.entryInvitation.accept.clubHint")
              : t("competitions.entryInvitation.accept.captainHint")}
          </p>
        </div>
        {choosing && (
          <fieldset aria-describedby={ids.hint} {...applyStyles(styles.fieldset)}>
            <legend id={ids.legend} {...applyStyles(typography.label, styles.legend)}>
              {t("competitions.entryInvitation.accept.teamName")}
            </legend>
            <ChoiceGroup
              disabled={pending !== null}
              aria-invalid={invalidChoice || undefined}
              aria-describedby={invalidChoice ? ids.error : undefined}
              aria-labelledby={ids.legend}
              className={styles.clubs}
              onValueChange={(next: string) => {
                setChoice(next);
                setError(null);
              }}
              value={choice ?? ""}
            >
              {[...clubs, OTHER_NAME].map((value, index) => (
                <ChoiceGroupItem
                  ref={index === 0 ? firstClub : undefined}
                  appearance="pill"
                  className={styles.option}
                  key={value}
                  value={value}
                >
                  <span {...applyStyles(styles.emblem)}>
                    {value === OTHER_NAME ? (
                      <PencilSimpleIcon size={18} aria-hidden />
                    ) : (
                      <TeamShield name={value} />
                    )}
                  </span>
                  <span {...applyStyles(typography.label)}>
                    {value === OTHER_NAME
                      ? t("competitions.entryInvitation.accept.otherName")
                      : value}
                  </span>
                  <span aria-hidden {...applyStyles(styles.circle)}>
                    <ChoiceGroupIndicator className={styles.indicator} />
                  </span>
                </ChoiceGroupItem>
              ))}
            </ChoiceGroup>
          </fieldset>
        )}
        {typing && (
          <Field>
            <FieldLabel>
              {t(
                choosing
                  ? "competitions.entryInvitation.accept.otherName"
                  : "competitions.entryInvitation.accept.teamName",
              )}
            </FieldLabel>
            <Input
              ref={nameInput}
              aria-describedby={invalidName ? `${ids.error} ${ids.hint}` : ids.hint}
              aria-invalid={invalidName || undefined}
              autoComplete="off"
              disabled={pending !== null}
              id={ids.name}
              maxLength={TEAM_NAME_MAX_LENGTH}
              onChange={(event) => {
                setCustomName(event.target.value);
                setError(null);
              }}
              required
              value={customName}
            />
          </Field>
        )}
        <TeamPreview name={teamName.trim()} />
        {error ? (
          <Alert variant="destructive">
            <AlertDescription id={ids.error}>{entryInvitationErrorText(t, error)}</AlertDescription>
          </Alert>
        ) : null}
        <div {...applyStyles(styles.actions)}>
          <Button
            dense
            className={styles.accept}
            aria-busy={pending === "accept" || undefined}
            disabled={pending !== null}
            type="submit"
          >
            {t(
              pending === "accept"
                ? "competitions.entryInvitation.accept.submitting"
                : "competitions.entryInvitation.accept.submit",
            )}
            <ArrowRightIcon aria-hidden size={16} />
          </Button>
          {onDecline ? (
            <DeclineInvitation
              disabled={pending !== null}
              pending={pending === "decline"}
              onConfirm={() => void run("decline", onDecline)}
            />
          ) : null}
        </div>
      </form>
    );
  }

  return (
    <EntryInvitationCard
      competition={competition}
      platformLabel={platformLabel}
      invitation={existing || declined ? undefined : invitation}
    >
      {body}
    </EntryInvitationCard>
  );
}

function TeamPreview({ name }: { readonly name: string }) {
  const { t } = useI18n();
  return (
    <div {...applyStyles(styles.preview)}>
      <span {...applyStyles(styles.emblem)}>
        {name ? <TeamShield name={name} /> : <ShieldStarIcon size={26} aria-hidden />}
      </span>
      <div>
        <p {...applyStyles(typography.caption, styles.muted)}>
          {t("competitions.entryInvitation.accept.preview")}
        </p>
        <output {...applyStyles(typography.label)} aria-live="polite">
          {name || t("competitions.entryInvitation.accept.unnamed")}
        </output>
      </div>
      <div {...applyStyles(styles.role)}>
        <p {...applyStyles(typography.caption, styles.muted)}>{t("captain.team.role")}</p>
        <p {...applyStyles(typography.label)}>{t("roster.role.captain")}</p>
      </div>
    </div>
  );
}

function DeclineInvitation({
  disabled,
  pending,
  onConfirm,
}: {
  readonly disabled: boolean;
  readonly pending: boolean;
  readonly onConfirm: () => void;
}) {
  const { t } = useI18n();
  return (
    <AlertDialog>
      <AlertDialogTrigger
        disabled={disabled}
        render={<Button dense aria-busy={pending || undefined} variant="ghost" type="button" />}
      >
        {t("competitions.entryInvitation.accept.decline")}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader icon={<EnvelopeSimpleIcon size={21} />} tone="danger">
          <AlertDialogTitle>
            {t("competitions.entryInvitation.accept.declineTitle")}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("competitions.entryInvitation.accept.declineDescription")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel render={<Button dense variant="ghost" />}>
            {t("common.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction render={<Button dense variant="destructive" />} onClick={onConfirm}>
            {t("competitions.entryInvitation.accept.confirmDecline")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
