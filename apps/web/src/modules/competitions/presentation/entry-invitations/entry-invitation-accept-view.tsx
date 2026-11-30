"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import * as stylex from "@stylexjs/stylex";
import type { EntryInvitationPreviewDto, GamePlatformDto } from "@futrob/api-contracts";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Button,
  Card,
  CardContent,
  ChoiceGroup,
  ChoiceGroupIndicator,
  ChoiceGroupItem,
  Field,
  FieldDescription,
  FieldLabel,
  Input,
  Skeleton,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { CheckCircleIcon, WarningCircleIcon } from "@phosphor-icons/react";
import { CompetitionsClientError } from "../competitions-browser-client.ts";
import {
  entryInvitationErrorText,
  type EntryInvitationErrorCopy,
} from "./entry-invitation-copy.ts";
import { EntryInvitationLoadError } from "./entry-invitation-load-error.tsx";
import { InvitedCompetitionHeader } from "./invited-competition-header.tsx";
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

const styles = stylex.create({
  body: {
    display: "grid",
    gap: "1.5rem",
    padding: {
      default: "1.25rem",
      [media.sm]: "2rem",
    },
  },
  muted: {
    margin: 0,
    color: colors.mutedForeground,
  },
  quote: {
    margin: 0,
    borderInlineStartWidth: 2,
    borderInlineStartStyle: "solid",
    borderInlineStartColor: colors.borderSubtle,
    paddingInlineStart: "0.75rem",
    color: colors.foreground,
  },
  form: {
    display: "grid",
    gap: "1rem",
  },
  actions: {
    display: "flex",
    flexDirection: {
      default: "column",
      [media.sm]: "row",
    },
    gap: "0.5rem",
  },
  fieldset: {
    display: "grid",
    gap: "0.75rem",
    margin: 0,
    borderWidth: 0,
    padding: 0,
  },
  // A `<legend>` is not a grid item, so the fieldset gap never reaches it.
  legend: {
    marginBottom: "0.75rem",
  },
  clubs: {
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [media.sm]: "repeat(2, minmax(0, 1fr))",
    },
  },
  clubIndicator: {
    position: "absolute",
    left: "0.75rem",
    right: "auto",
    top: "50%",
    marginTop: "-0.625rem",
    width: "1.25rem",
    height: "1.25rem",
  },
  clubPill: {
    justifyContent: "center",
    textAlign: "center",
  },
  skeletonLine: {
    height: "1.5rem",
  },
  skeletonBlock: {
    height: "var(--control-height)",
  },
});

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
      return (
        <Card aria-busy="true" aria-label={t("competitions.entryInvitation.loading")}>
          <CardContent className={styles.body}>
            <Skeleton {...applyStyles(styles.skeletonLine)} />
            <Skeleton {...applyStyles(styles.skeletonBlock)} />
            <Skeleton {...applyStyles(styles.skeletonBlock)} />
          </CardContent>
        </Card>
      );
    case "error": {
      const reason = entryInvitationUnavailableReason(state.error?.code ?? null);
      if (reason) {
        return (
          <EntryInvitationUnavailable
            action={
              <Button render={<Link to="/player" />} role="link" variant="outline">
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
  const ids = { legend: useId(), name: useId(), hint: useId() };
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
          <CheckCircleIcon aria-hidden="true" />
          <AlertDescription>
            {t("competitions.entryInvitation.accept.alreadyEntered", { name: existing.teamName })}
          </AlertDescription>
        </Alert>
        <div {...applyStyles(styles.actions)}>
          <Button onClick={() => onOpenCompetition(competition.id)} type="button">
            {t("competitions.entryInvitation.goToCompetition")}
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
      <form noValidate onSubmit={submit} {...applyStyles(styles.form)}>
        {choosing ? (
          <fieldset aria-describedby={ids.hint} {...applyStyles(styles.fieldset)}>
            <legend id={ids.legend} {...applyStyles(typography.label, styles.legend)}>
              {t("competitions.entryInvitation.accept.teamName")}
            </legend>
            <ChoiceGroup
              aria-invalid={error !== null && choice === null ? true : undefined}
              aria-labelledby={ids.legend}
              className={styles.clubs}
              onValueChange={(next: string) => {
                setChoice(next);
                setError(null);
              }}
              value={choice ?? ""}
            >
              {[...clubs, OTHER_NAME].map((value) => (
                <ChoiceGroupItem
                  appearance="pill"
                  className={styles.clubPill}
                  key={value}
                  value={value}
                >
                  <ChoiceGroupIndicator {...applyStyles(styles.clubIndicator)} />
                  {value === OTHER_NAME
                    ? t("competitions.entryInvitation.accept.otherName")
                    : value}
                </ChoiceGroupItem>
              ))}
            </ChoiceGroup>
            {typing ? (
              <Field>
                <FieldLabel htmlFor={ids.name}>
                  {t("competitions.entryInvitation.accept.otherName")}
                </FieldLabel>
                <Input
                  aria-invalid={error !== null && !teamName.trim() ? true : undefined}
                  autoComplete="off"
                  id={ids.name}
                  maxLength={TEAM_NAME_MAX_LENGTH}
                  onChange={(event) => setCustomName(event.target.value)}
                  required
                  value={customName}
                />
              </Field>
            ) : null}
            <p id={ids.hint} {...applyStyles(typography.caption, styles.muted)}>
              {t("competitions.entryInvitation.accept.clubHint")}
            </p>
          </fieldset>
        ) : (
          <Field>
            <FieldLabel htmlFor={ids.name}>
              {t("competitions.entryInvitation.accept.teamName")}
            </FieldLabel>
            <Input
              aria-describedby={ids.hint}
              aria-invalid={error !== null && !teamName.trim() ? true : undefined}
              autoComplete="off"
              id={ids.name}
              maxLength={TEAM_NAME_MAX_LENGTH}
              onChange={(event) => setCustomName(event.target.value)}
              required
              value={customName}
            />
            <FieldDescription id={ids.hint}>
              {t("competitions.entryInvitation.accept.captainHint")}
            </FieldDescription>
          </Field>
        )}
        {error ? (
          <Alert variant="destructive">
            <WarningCircleIcon aria-hidden="true" />
            <AlertDescription>{entryInvitationErrorText(t, error)}</AlertDescription>
          </Alert>
        ) : null}
        <div {...applyStyles(styles.actions)}>
          <Button
            aria-busy={pending === "accept" || undefined}
            disabled={pending !== null}
            type="submit"
          >
            {t(
              pending === "accept"
                ? "competitions.entryInvitation.accept.submitting"
                : "competitions.entryInvitation.accept.submit",
            )}
          </Button>
          {onDecline ? (
            <Button
              aria-busy={pending === "decline" || undefined}
              disabled={pending !== null}
              onClick={() => void run("decline", onDecline)}
              type="button"
              variant="outline"
            >
              {t("competitions.entryInvitation.accept.decline")}
            </Button>
          ) : null}
        </div>
      </form>
    );
  }

  return (
    <Card>
      <CardContent className={styles.body}>
        <InvitedCompetitionHeader competition={competition} platformLabel={platformLabel} />
        {invitation.message ? (
          <blockquote {...applyStyles(typography.body, styles.quote)}>
            {invitation.message}
          </blockquote>
        ) : null}
        {body}
      </CardContent>
    </Card>
  );
}
