"use client";

import { ArrowRightIcon, CaretRightIcon, PlusIcon } from "@phosphor-icons/react";
import { applyStyles, Button, Heading, typography } from "@futrob/ui";
import {
  asEaSearchPlatform,
  gamePlatformForEaSearchLogo,
  type PlayerExternalClubAssociationDto as Club,
} from "@futrob/api-contracts";
import { eaPlatformLabel } from "@/modules/game-data/presentation/ea-club-search-meta.ts";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";
import { PlatformLogo } from "@/shared/presentation/platform-logo.tsx";
import { useClubFeedback } from "./club-association-feedback.tsx";
import { styles } from "./player-game-accounts-page.styles.ts";

export function ClubIdentity({
  club,
  featured = false,
}: {
  readonly club: Club;
  readonly featured?: boolean;
}) {
  const { t, locale } = useI18n();
  const recent = useClubFeedback()?.recentId === club.externalClubId;
  const date = club.associatedAt ? new Date(club.associatedAt) : null;
  const platform = asEaSearchPlatform(club.platform);
  return (
    <>
      <ClubCrestAvatar
        className={[styles.crest, featured && styles.featuredCrest]}
        name={club.externalClubName}
        imageUrl={club.imageUrl}
      />
      <span {...applyStyles(styles.copy)}>
        <strong {...applyStyles(featured ? typography.heading : typography.body, styles.name)}>
          {club.externalClubName}
        </strong>
        <span {...applyStyles(typography.caption, styles.meta, featured && styles.bright)}>
          {t("player.gameData.clubs.meta", { id: club.externalClubId })}
          {platform ? (
            <span
              role="img"
              aria-label={eaPlatformLabel(platform)}
              title={eaPlatformLabel(platform)}
              {...applyStyles(styles.mark)}
            >
              <PlatformLogo
                width={15}
                height={15}
                platform={gamePlatformForEaSearchLogo(platform)}
              />
            </span>
          ) : (
            <span>{eaPlatformLabel(club.platform)}</span>
          )}
          {date && !Number.isNaN(date.getTime()) ? (
            <span>
              {t("player.gameData.clubs.associatedOn", {
                date: getDateTimeFormat(locale, {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                }).format(date),
              })}
            </span>
          ) : null}
          {recent ? (
            <strong {...applyStyles(styles.active)}>{t("player.gameData.clubs.new")}</strong>
          ) : null}
        </span>
      </span>
    </>
  );
}

// Reveal a new row inside a long list without moving the page or changing focus.
function revealClub(row: HTMLLIElement | null) {
  const list = row?.parentElement;
  if (!row || !list) return;
  const bounds = list.getBoundingClientRect();
  const item = row.getBoundingClientRect();
  if (item.bottom > bounds.bottom) list.scrollTop += item.bottom - bounds.bottom;
  else if (item.top < bounds.top) list.scrollTop += item.top - bounds.top;
}

export function OtherClubs({
  clubs,
  onSelect,
  onAdd,
}: {
  readonly clubs: readonly Club[];
  readonly onSelect: (club: Club) => void;
  readonly onAdd: () => void;
}) {
  const { t } = useI18n();
  const recentId = useClubFeedback()?.recentId;
  return (
    <section>
      <div {...applyStyles(styles.sectionHeader)}>
        <Heading as="h2" className={typography.title}>
          {t(clubs.length ? "player.gameData.clubs.other" : "player.gameData.clubs.title")}
        </Heading>
        {clubs.length ? (
          <Button type="button" variant="link" className={styles.add} onClick={onAdd}>
            <PlusIcon aria-hidden size={16} />
            {t("shell.workspace.addClub")}
          </Button>
        ) : null}
      </div>
      {clubs.length ? (
        <ul {...applyStyles(styles.panel, styles.list)}>
          {clubs.map((club, index) => (
            <li
              ref={club.externalClubId === recentId ? revealClub : undefined}
              key={club.externalClubId}
              {...applyStyles(index > 0 && styles.divider)}
            >
              <button type="button" {...applyStyles(styles.row)} onClick={() => onSelect(club)}>
                <ClubIdentity club={club} />
                <span {...applyStyles(typography.caption, styles.choose)}>
                  <span {...applyStyles(styles.compactLabel)}>
                    {t("player.gameData.clubs.use")}
                  </span>
                  <ArrowRightIcon aria-hidden size={15} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <button type="button" {...applyStyles(styles.panel, styles.row)} onClick={onAdd}>
          <span {...applyStyles(styles.circle)}>
            <PlusIcon aria-hidden size={20} />
          </span>
          <span {...applyStyles(styles.copy)}>
            <strong>{t("player.gameData.clubs.associate")}</strong>
            <span {...applyStyles(typography.caption, styles.meta)}>
              {t("player.gameData.clubs.search")}
            </span>
          </span>
          <CaretRightIcon aria-hidden size={16} />
        </button>
      )}
    </section>
  );
}
