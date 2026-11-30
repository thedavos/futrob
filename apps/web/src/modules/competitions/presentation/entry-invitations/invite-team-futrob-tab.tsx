"use client";

import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import * as stylex from "@stylexjs/stylex";
import type { EntryInviteeCandidateDto, GamePlatformDto } from "@futrob/api-contracts";
import {
  Alert,
  AlertDescription,
  applyStyles,
  Button,
  DialogClose,
  Field,
  FieldDescription,
  FieldLabel,
  InputWithIcon,
  Textarea,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import {
  ArrowRightIcon,
  CheckCircleIcon,
  EnvelopeSimpleIcon,
  MagnifyingGlassIcon,
  WarningCircleIcon,
  XIcon,
} from "@phosphor-icons/react";
import {
  InviteeCandidateCard,
  InviteeSearchResults,
  type InviteeSearchState,
} from "./invite-team-candidate.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { CompetitionsClientError } from "../competitions-browser-client.ts";
import {
  entryInvitationErrorText,
  type EntryInvitationErrorCopy,
} from "./entry-invitation-copy.ts";

export const ENTRY_INVITEE_SEARCH_MIN_LENGTH = 3;
export const ENTRY_INVITATION_MESSAGE_MAX_LENGTH = 280;

export interface InviteTeamCaptainInput {
  readonly inviteeActorId: string;
  readonly inviteeLabel: string;
  readonly message: string | null;
}

const styles = stylex.create({
  body: {
    display: "grid",
    gap: "1.25rem",
  },
  muted: {
    margin: 0,
    color: colors.mutedForeground,
  },
  labelRow: {
    display: "flex",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: "0.5rem",
  },
  footer: {
    display: "flex",
    flexDirection: {
      default: "column-reverse",
      [media.sm]: "row",
    },
    alignItems: {
      default: "stretch",
      [media.sm]: "center",
    },
    gap: "0.75rem",
    borderTopWidth: 1,
    borderTopStyle: "solid",
    borderTopColor: colors.borderSubtle,
    paddingTop: "1rem",
  },
  footerStatus: {
    flexGrow: 1,
    margin: 0,
    color: colors.mutedForeground,
  },
  footerActions: {
    display: "flex",
    flexDirection: {
      default: "column-reverse",
      [media.sm]: "row",
    },
    gap: "0.5rem",
  },
});

/**
 * «Equipo en Futrob»: find a player by gamertag and invite them to bring a team. The
 * player becomes the team's captain when they accept.
 */
export function InviteTeamFutrobTab({
  organizationId,
  competitionId,
  platformLabel,
  searchPlayers,
  onInvite,
}: {
  readonly organizationId: string;
  readonly competitionId: string;
  readonly platformLabel: (platform: GamePlatformDto) => string;
  readonly searchPlayers: (query: string) => Promise<readonly EntryInviteeCandidateDto[]>;
  readonly onInvite: (input: InviteTeamCaptainInput) => Promise<void>;
}) {
  const { t } = useI18n();
  const ids = {
    search: useId(),
    searchHint: useId(),
    message: useId(),
    messageHint: useId(),
    results: useId(),
  };
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messageField = useRef<HTMLTextAreaElement>(null);
  const [selected, setSelected] = useState<EntryInviteeCandidateDto | null>(null);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<EntryInvitationErrorCopy | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const canSearch = debouncedQuery.length >= ENTRY_INVITEE_SEARCH_MIN_LENGTH;
  const playersQuery = useQuery({
    queryKey: queryKeys.competitions.entryInviteeSearch(
      organizationId,
      competitionId,
      debouncedQuery,
    ),
    queryFn: () => searchPlayers(debouncedQuery),
    enabled: canSearch,
  });
  const search: InviteeSearchState = !canSearch
    ? { kind: "idle" }
    : playersQuery.isError
      ? { kind: "error" }
      : playersQuery.isSuccess
        ? { kind: "ready", players: playersQuery.data }
        : { kind: "loading" };

  function changeQuery(value: string) {
    setQuery(value);
    setSentTo(null);
    if (searchTimer.current !== null) clearTimeout(searchTimer.current);
    const trimmed = value.trim();
    if (trimmed.length < ENTRY_INVITEE_SEARCH_MIN_LENGTH) {
      setDebouncedQuery("");
      return;
    }
    searchTimer.current = setTimeout(() => {
      setDebouncedQuery(trimmed);
    }, 300);
  }

  async function send() {
    if (!selected || sending) return;
    setSending(true);
    setError(null);
    try {
      await onInvite({
        inviteeActorId: selected.actorId,
        inviteeLabel: selected.gamertag,
        message: message.trim() || null,
      });
      setSentTo(selected.gamertag);
      setSelected(null);
      setMessage("");
      setQuery("");
      setDebouncedQuery("");
      if (searchTimer.current !== null) clearTimeout(searchTimer.current);
    } catch (caught) {
      setError({
        kind: "request",
        error: caught instanceof CompetitionsClientError ? caught : null,
        fallback: "competitions.entryInvitation.futrob.failed",
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <div {...applyStyles(styles.body)}>
      {sentTo ? (
        <Alert variant="success">
          <CheckCircleIcon aria-hidden="true" />
          <AlertDescription>
            {t("competitions.entryInvitation.futrob.sent", { name: sentTo })}
          </AlertDescription>
        </Alert>
      ) : null}
      {selected ? (
        <InviteeCandidateCard
          action={
            <Button
              aria-label={t("competitions.entryInvitation.futrob.changePlayer")}
              onClick={() => {
                setSelected(null);
                setError(null);
              }}
              type="button"
              variant="ghost"
            >
              {t("competitions.entryInvitation.futrob.change")}
            </Button>
          }
          candidate={selected}
          platformLabel={platformLabel}
          selected
        />
      ) : (
        <Field>
          <FieldLabel htmlFor={ids.search}>
            {t("competitions.entryInvitation.futrob.search")}
          </FieldLabel>
          <InputWithIcon
            aria-controls={ids.results}
            aria-describedby={ids.searchHint}
            autoComplete="off"
            endAction={
              query ? (
                <Button
                  aria-label={t("competitions.entryInvitation.futrob.clearSearch")}
                  onClick={() => changeQuery("")}
                  size="icon"
                  type="button"
                  variant="ghost"
                >
                  <XIcon aria-hidden="true" />
                </Button>
              ) : undefined
            }
            id={ids.search}
            onChange={(event) => changeQuery(event.target.value)}
            placeholder={t("competitions.entryInvitation.futrob.searchPlaceholder")}
            startIcon={MagnifyingGlassIcon}
            type="search"
            value={query}
          />
          <FieldDescription id={ids.searchHint}>
            Busca por gamertag a un jugador registrado en Futrob. Escribe al menos{" "}
            {ENTRY_INVITEE_SEARCH_MIN_LENGTH} caracteres.
          </FieldDescription>
        </Field>
      )}
      {selected ? null : (
        <InviteeSearchResults
          id={ids.results}
          onSelect={(candidate) => {
            // The picked result unmounts; without a target the dialog takes focus back.
            flushSync(() => {
              setSelected(candidate);
              setError(null);
            });
            messageField.current?.focus();
          }}
          platformLabel={platformLabel}
          state={search}
        />
      )}
      {selected ? (
        <Field>
          <div {...applyStyles(styles.labelRow)}>
            <FieldLabel htmlFor={ids.message}>
              {t("competitions.entryInvitation.futrob.message")}
            </FieldLabel>
            <span {...applyStyles(typography.caption, styles.muted)}>
              {t("competitions.entryInvitation.futrob.optional")}
            </span>
          </div>
          <Textarea
            aria-describedby={ids.messageHint}
            id={ids.message}
            maxLength={ENTRY_INVITATION_MESSAGE_MAX_LENGTH}
            onChange={(event) => setMessage(event.target.value)}
            ref={messageField}
            placeholder={t("competitions.entryInvitation.futrob.messagePlaceholder")}
            rows={3}
            value={message}
          />
          <FieldDescription id={ids.messageHint}>
            {t("competitions.entryInvitation.futrob.characters", {
              count: message.length,
              max: ENTRY_INVITATION_MESSAGE_MAX_LENGTH,
            })}
          </FieldDescription>
        </Field>
      ) : null}
      <Alert>
        <EnvelopeSimpleIcon aria-hidden="true" />
        <AlertDescription>{t("competitions.entryInvitation.futrob.notice")}</AlertDescription>
      </Alert>
      {error ? (
        <Alert variant="destructive">
          <WarningCircleIcon aria-hidden="true" />
          <AlertDescription>{entryInvitationErrorText(t, error)}</AlertDescription>
        </Alert>
      ) : null}
      <div {...applyStyles(styles.footer)}>
        <p aria-live="polite" {...applyStyles(typography.caption, styles.footerStatus)}>
          {t(
            selected
              ? "competitions.entryInvitation.futrob.selectedOne"
              : "competitions.entryInvitation.futrob.selectedNone",
          )}
        </p>
        <div {...applyStyles(styles.footerActions)}>
          <DialogClose render={<Button type="button" variant="outline" />}>
            {t("competitions.entryInvitation.link.cancel")}
          </DialogClose>
          <Button
            aria-busy={sending || undefined}
            disabled={!selected || sending}
            onClick={() => void send()}
            type="button"
          >
            {t(
              sending
                ? "competitions.entryInvitation.futrob.sending"
                : "competitions.entryInvitation.futrob.send",
            )}
            <ArrowRightIcon aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
