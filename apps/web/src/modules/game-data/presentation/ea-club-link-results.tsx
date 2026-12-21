"use client";

import * as stylex from "@stylexjs/stylex";
import { CheckCircleIcon, CircleIcon } from "@phosphor-icons/react";
import { applyStyles } from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import type { ExternalClubDto } from "@futrob/api-contracts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { ClubSearchResultList } from "./club-search-result-item.tsx";

type SelectedClub = {
  readonly externalClubId: string;
  readonly platform: string;
  readonly gameEdition: string;
  readonly name: string;
  readonly imageUrl: string | null;
};

type EaClubLinkResultsProps = {
  readonly clubs: readonly ExternalClubDto[] | null;
  readonly selected: SelectedClub | null;
  readonly statusId: string;
  readonly disabled?: boolean;
  readonly layout?: "cards" | "rows";
  readonly onSelectClub: (club: ExternalClubDto) => void;
};

export function EaClubLinkResults({
  clubs,
  selected,
  statusId,
  disabled = false,
  layout = "rows",
  onSelectClub,
}: EaClubLinkResultsProps) {
  const { t } = useI18n();

  if (clubs && layout === "cards") {
    return (
      <ul
        aria-describedby={statusId}
        aria-label={t("onboarding.club.results.aria")}
        {...applyStyles(styles.choices)}
      >
        {clubs.map((club) => {
          const pressed = selected?.externalClubId === club.externalClubId;
          return (
            <li key={club.externalClubId} {...applyStyles(styles.item)}>
              <button
                type="button"
                disabled={disabled}
                aria-pressed={pressed}
                onClick={() => onSelectClub(club)}
                {...applyStyles(styles.card, pressed && styles.selected)}
              >
                <span {...applyStyles(styles.mark)}>
                  {pressed ? (
                    <CheckCircleIcon weight="fill" aria-hidden="true" size={16} />
                  ) : (
                    <CircleIcon aria-hidden="true" size={16} />
                  )}
                </span>
                <ClubCrestAvatar
                  name={club.name}
                  imageUrl={club.imageUrl}
                  className={styles.crest}
                />
                <strong {...applyStyles(styles.name)}>{club.name}</strong>
                <span {...applyStyles(styles.id)}>ID {club.externalClubId}</span>
              </button>
            </li>
          );
        })}
      </ul>
    );
  }

  if (clubs) {
    return (
      <ClubSearchResultList
        aria-describedby={statusId}
        aria-label={t("onboarding.club.results.aria")}
        clubs={clubs}
        disabled={disabled}
        onSelect={(club) => {
          const match = clubs.find((item) => item.externalClubId === club.externalClubId);
          if (match) onSelectClub(match);
        }}
        selectedExternalClubId={selected?.externalClubId}
      />
    );
  }

  if (!selected) return null;

  return (
    <ClubSearchResultList clubs={[selected]} selectedExternalClubId={selected.externalClubId} />
  );
}

const styles = stylex.create({
  choices: {
    display: "flex",
    justifyContent: "center",
    gap: { default: "0.375rem", [media.md]: "0.625rem" },
    listStyle: "none",
    padding: 0,
    margin: 0,
  },
  item: { display: "flex", minWidth: 0, flex: "1 1 0", maxWidth: "12rem" },
  card: {
    position: "relative",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: "0.375rem",
    minWidth: 0,
    width: "100%",
    paddingBlock: "1.375rem 0.875rem",
    paddingInline: { default: "0.25rem", [media.md]: "0.75rem" },
    borderStyle: "solid",
    borderWidth: 1,
    borderRadius: "var(--corner-lg)",
    borderColor: { default: colors.borderSubtle, ":hover": colors.borderStrong },
    backgroundColor: { default: colors.muted, ":hover": colors.accent },
    backgroundImage:
      "repeating-linear-gradient(65deg, transparent 0 16px, color-mix(in oklab, var(--foreground) 3%, transparent) 16px 32px)",
    color: colors.foreground,
    cursor: { default: "pointer", ":disabled": "not-allowed" },
    outlineOffset: 2,
    outlineStyle: { default: "none", ":focus-visible": "solid" },
    outlineWidth: 2,
    outlineColor: colors.ring,
    textAlign: "center",
    overflowWrap: "anywhere",
    transitionProperty: "background-color, border-color, color",
    transitionDuration: "var(--duration-normal)",
  },
  selected: {
    borderColor: { default: colors.primary, ":hover": colors.primary },
    backgroundColor: {
      default: "color-mix(in oklab, var(--primary) 9%, var(--surface))",
      ":hover": "color-mix(in oklab, var(--primary) 9%, var(--surface))",
    },
    color: colors.primary,
  },
  mark: { position: "absolute", top: "0.375rem", insetInlineEnd: "0.375rem", display: "flex" },
  crest: {
    width: { default: "2.875rem", [media.md]: "4.25rem" },
    height: { default: "2.875rem", [media.md]: "4.25rem" },
    marginBottom: "0.375rem",
  },
  name: {
    fontSize: "var(--text-sm)",
    lineHeight: "1.125rem",
    fontWeight: 600,
    flexGrow: 1,
    maxWidth: "100%",
  },
  id: {
    fontSize: "var(--text-xs)",
    lineHeight: "1rem",
    fontVariantNumeric: "tabular-nums",
    color: colors.mutedForeground,
    maxWidth: "100%",
  },
});
