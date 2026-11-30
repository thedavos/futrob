"use client";

import type { ReactNode } from "react";
import * as stylex from "@stylexjs/stylex";
import type { EntryInviteeCandidateDto, GamePlatformDto } from "@futrob/api-contracts";
import { applyStyles, Badge, Skeleton, typography } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { CheckCircleIcon } from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";

export type InviteeSearchState =
  | { readonly kind: "idle" }
  | { readonly kind: "loading" }
  | { readonly kind: "ready"; readonly players: readonly EntryInviteeCandidateDto[] }
  | { readonly kind: "error" };

const styles = stylex.create({
  // Keeps the `aria-controls` target without adding an empty grid row (and a doubled gap).
  idle: {
    display: "contents",
  },
  results: {
    display: "grid",
    gap: "0.5rem",
    margin: 0,
    padding: 0,
    listStyleType: "none",
  },
  candidate: {
    display: "flex",
    width: "100%",
    minHeight: "4rem",
    alignItems: "center",
    gap: "0.75rem",
    borderRadius: "var(--corner-lg)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: {
      default: colors.borderSubtle,
      ":focus-visible": colors.ring,
    },
    backgroundColor: {
      default: colors.background,
      ":hover": colors.muted,
      ":disabled": colors.muted,
    },
    paddingInline: "0.75rem",
    paddingBlock: "0.625rem",
    textAlign: "start",
    color: {
      default: colors.foreground,
      ":disabled": colors.textDisabled,
    },
    cursor: {
      default: "pointer",
      ":disabled": "not-allowed",
    },
    outlineWidth: 0,
    outlineStyle: "none",
    boxShadow: {
      default: null,
      ":focus-visible": "0 0 0 2px color-mix(in oklab, var(--ring) 25%, transparent)",
    },
  },
  selected: {
    borderColor: colors.primary,
    backgroundColor: colors.accent,
    cursor: "default",
  },
  crest: {
    width: "2.5rem",
    height: "2.5rem",
  },
  crestFallback: {
    fontSize: "0.75rem",
    lineHeight: "1rem",
  },
  identity: {
    display: "grid",
    minWidth: 0,
    flexGrow: 1,
    gap: "0.125rem",
  },
  name: {
    overflow: "hidden",
    fontWeight: 600,
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  meta: {
    color: colors.mutedForeground,
  },
  check: {
    width: "1.5rem",
    height: "1.5rem",
    flexShrink: 0,
    color: colors.primary,
  },
  muted: {
    margin: 0,
    color: colors.mutedForeground,
  },
});

const crest = applyStyles(styles.crest);
const crestFallback = applyStyles(styles.crestFallback);

export function InviteeSearchResults({
  id,
  state,
  platformLabel,
  onSelect,
}: {
  readonly id: string;
  readonly state: InviteeSearchState;
  readonly platformLabel: (platform: GamePlatformDto) => string;
  readonly onSelect: (candidate: EntryInviteeCandidateDto) => void;
}) {
  const { t } = useI18n();
  switch (state.kind) {
    case "idle":
      return <div id={id} {...applyStyles(styles.idle)} />;
    case "loading":
      return (
        <div
          aria-busy="true"
          aria-label={t("competitions.entryInvitation.candidate.searching")}
          id={id}
          role="status"
        >
          <Skeleton {...applyStyles(styles.candidate)} />
        </div>
      );
    case "error":
      return (
        <p id={id} role="alert" {...applyStyles(typography.caption, styles.muted)}>
          {t("competitions.entryInvitation.candidate.searchFailed")}
        </p>
      );
    case "ready":
      if (state.players.length === 0) {
        return (
          <p id={id} role="status" {...applyStyles(typography.caption, styles.muted)}>
            {t("competitions.entryInvitation.candidate.noMatch")}
          </p>
        );
      }
      return (
        <ul
          aria-label={t("competitions.entryInvitation.candidate.results")}
          id={id}
          {...applyStyles(styles.results)}
        >
          {state.players.map((candidate) => (
            <li key={candidate.actorId}>
              <InviteeCandidateCard
                candidate={candidate}
                onSelect={() => onSelect(candidate)}
                platformLabel={platformLabel}
              />
            </li>
          ))}
        </ul>
      );
    default: {
      const exhaustive: never = state;
      return exhaustive;
    }
  }
}

function unavailableReason(t: Translator, candidate: EntryInviteeCandidateDto): string | null {
  if (candidate.inCompetition) return t("competitions.entryInvitation.candidate.inCompetition");
  if (candidate.invitationPending) return t("competitions.entryInvitation.candidate.pending");
  return null;
}

export function InviteeCandidateCard({
  candidate,
  platformLabel,
  selected = false,
  onSelect,
  action,
}: {
  readonly candidate: EntryInviteeCandidateDto;
  readonly platformLabel: (platform: GamePlatformDto) => string;
  readonly selected?: boolean;
  readonly onSelect?: () => void;
  /** Control shown at the end of a selected (non-interactive) card, e.g. to change the pick. */
  readonly action?: ReactNode;
}) {
  const { t } = useI18n();
  const title = candidate.club?.name ?? candidate.gamertag;
  const unavailable = unavailableReason(t, candidate);
  const content = (
    <>
      <ClubCrestAvatar
        className={crest.className}
        fallbackClassName={crestFallback.className}
        framed={!candidate.club?.imageUrl}
        imageUrl={candidate.club?.imageUrl ?? null}
        name={title}
        style={crest.style}
      />
      <span {...applyStyles(styles.identity)}>
        <span {...applyStyles(styles.name)}>{title}</span>
        <span {...applyStyles(typography.caption, styles.meta)}>
          {candidate.club
            ? t("competitions.entryInvitation.candidate.captain", { gamertag: candidate.gamertag })
            : t("competitions.entryInvitation.candidate.noClub")}
        </span>
        <span {...applyStyles(typography.caption, styles.meta)}>
          {platformLabel(candidate.platform)} · {candidate.gameEdition}
        </span>
      </span>
      {unavailable ? <Badge variant="neutral">{unavailable}</Badge> : null}
      {selected ? <CheckCircleIcon aria-hidden="true" {...applyStyles(styles.check)} /> : null}
      {selected ? action : null}
    </>
  );
  if (!onSelect) {
    return (
      <div
        aria-label={`Seleccionado: ${title}`}
        role="group"
        {...applyStyles(styles.candidate, selected && styles.selected)}
      >
        {content}
      </div>
    );
  }
  return (
    <button
      disabled={unavailable !== null}
      onClick={onSelect}
      type="button"
      {...applyStyles(styles.candidate)}
    >
      {content}
    </button>
  );
}
