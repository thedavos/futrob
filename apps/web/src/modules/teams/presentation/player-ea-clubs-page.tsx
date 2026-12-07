"use client";

import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Badge,
  Button,
  EmptyState,
  EmptyStateActions,
  EmptyStateDescription,
  EmptyStateTitle,
  PageHeader,
  PageHeaderActions,
  PageHeaderDescription,
  PageHeaderTitle,
  Skeleton,
  typography,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import { Link } from "@tanstack/react-router";
import { asEaSearchPlatform, gamePlatformForEaSearchLogo } from "@futrob/api-contracts";
import type { PlayerExternalClubAssociationDto } from "@futrob/api-contracts";
import { ClubCrestAvatar } from "@/shared/presentation/club-crest-avatar.tsx";
import { PlatformLogo } from "@/shared/presentation/platform-logo.tsx";
import { EaLogo } from "@/shared/presentation/ea-logo.tsx";
import {
  eaPlatformLabel,
  formatProviderGameEdition,
} from "@/modules/game-data/presentation/ea-club-search-meta.ts";
import type { Locale } from "@/shared/presentation/i18n/catalogs.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { LoadingStatus } from "@/shared/presentation/loading-status.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { useMyPlayerProfileQuery } from "./player-queries.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

const styles = stylex.create({
  main: {
    width: "100%",
  },
  body: {
    marginTop: "1rem",
    display: "flex",
    flexDirection: "column",
    gap: "2rem",
  },
  card: {
    display: "flex",
    flexDirection: {
      default: "column",
      [media.sm]: "row",
    },
    alignItems: {
      default: null,
      [media.sm]: "flex-start",
    },
    gap: {
      default: "1.5rem",
      [media.sm]: "2rem",
    },
    borderRadius: "var(--corner-xl)",
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: colors.borderSubtle,
    backgroundColor: colors.surface,
    padding: {
      default: "1.5rem",
      [media.sm]: "2rem",
    },
  },
  avatar: {
    width: "5rem",
    height: "5rem",
    flexShrink: 0,
  },
  avatarSkeleton: {
    width: "5rem",
    height: "5rem",
    flexShrink: 0,
    borderRadius: "var(--corner-full)",
  },
  fallback: {
    fontSize: "1.125rem",
    lineHeight: "1.75rem",
  },
  details: {
    display: "grid",
    minWidth: 0,
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: "0%",
    gap: "1.25rem",
  },
  identity: {
    display: "flex",
    flexDirection: "column",
    gap: "0.5rem",
  },
  name: {
    minWidth: 0,
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontSize: "1.25rem",
    lineHeight: 1.375,
    fontWeight: 600,
  },
  meta: {
    color: colors.mutedForeground,
  },
  chips: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "0.75rem",
  },
  chipIcon: {
    width: "0.875rem",
    height: "0.875rem",
  },
  stack: {
    display: "flex",
    flexDirection: "column",
    gap: "2rem",
  },
  nameBone: {
    width: "10rem",
    maxWidth: "100%",
    height: "1.75rem",
  },
  metaBone: {
    width: "14rem",
    maxWidth: "100%",
    height: "1rem",
  },
  chipBone: {
    width: "5.5rem",
    height: "1.5rem",
    borderRadius: "var(--corner-full)",
  },
  chipBoneShort: {
    width: "4rem",
    height: "1.5rem",
    borderRadius: "var(--corner-full)",
  },
});

const chipIcon = applyStyles(styles.chipIcon);

export function PlayerEaClubsPage() {
  const { locale, t } = useI18n();
  const profileQuery = useMyPlayerProfileQuery();
  const clubs = profileQuery.data?.externalClubs ?? [];
  const loading = profileQuery.isPending;
  const showEmpty = !loading && !profileQuery.isError && clubs.length === 0;

  return (
    <main {...applyStyles(styles.main)}>
      <PageHeader>
        <PageHeaderTitle>{t("player.eaClubs.title")}</PageHeaderTitle>
        <PageHeaderDescription>{t("player.eaClubs.description")}</PageHeaderDescription>
        <PageHeaderActions>
          <Button render={<Link to="/player/game-accounts" />} variant="secondary">
            {t("player.eaClubs.manageInGameData")}
          </Button>
        </PageHeaderActions>
      </PageHeader>

      <LoadingStatus message={loading ? t("player.eaClubs.loading") : ""} />

      <div {...applyStyles(styles.body)}>
        {profileQuery.isError ? (
          <RetryAlert
            message={t("player.eaClubs.error")}
            retry={() => {
              void profileQuery.refetch();
            }}
            t={t}
          />
        ) : null}

        {loading ? (
          <div aria-busy="true" {...applyStyles(styles.stack)}>
            <AssociatedClubsSkeleton />
          </div>
        ) : showEmpty ? (
          <EmptyState>
            <EmptyStateTitle>{t("player.eaClubs.empty.title")}</EmptyStateTitle>
            <EmptyStateDescription>{t("player.eaClubs.empty.description")}</EmptyStateDescription>
            <EmptyStateActions>
              <Button render={<Link to="/player/game-accounts" />}>
                {t("player.eaClubs.manageInGameData")}
              </Button>
              <Button render={<Link to="/player" />} variant="secondary">
                {t("player.eaClubs.goToPersonalSpace")}
              </Button>
            </EmptyStateActions>
          </EmptyState>
        ) : clubs.length > 0 ? (
          <div {...applyStyles(styles.stack)}>
            {clubs.map((club) => (
              <AssociatedClub club={club} key={club.externalClubId} locale={locale} t={t} />
            ))}
          </div>
        ) : null}
      </div>
    </main>
  );
}

const SKELETON_CARD_COUNT = 3;

function AssociatedClubsSkeleton() {
  return (
    <>
      {Array.from({ length: SKELETON_CARD_COUNT }, (_, index) => (
        <AssociatedClubSkeleton key={index} />
      ))}
    </>
  );
}

function AssociatedClubSkeleton() {
  return (
    <div {...applyStyles(styles.card)}>
      <Skeleton className={styles.avatarSkeleton} />
      <div {...applyStyles(styles.details)}>
        <div {...applyStyles(styles.identity)}>
          <Skeleton className={styles.nameBone} />
          <Skeleton className={styles.metaBone} />
        </div>
        <div {...applyStyles(styles.chips)}>
          <Skeleton className={styles.chipBone} />
          <Skeleton className={styles.chipBoneShort} />
        </div>
      </div>
    </div>
  );
}

function AssociatedClub({
  club,
  locale,
  t,
}: {
  readonly club: PlayerExternalClubAssociationDto;
  readonly locale: Locale;
  readonly t: Translator;
}) {
  const eaPlatform = asEaSearchPlatform(club.platform);

  return (
    <section aria-label={club.externalClubName} {...applyStyles(styles.card)}>
      <ClubCrestAvatar
        className={styles.avatar}
        fallbackClassName={styles.fallback}
        framed={!club.imageUrl}
        imageUrl={club.imageUrl}
        name={club.externalClubName}
      />

      <div {...applyStyles(styles.details)}>
        <div {...applyStyles(styles.identity)}>
          <h2 {...applyStyles(styles.name)}>{club.externalClubName}</h2>
          <p {...applyStyles(typography.caption, styles.meta)}>
            {t("player.gameData.clubs.meta", { id: club.externalClubId })}
            {club.associatedAt
              ? ` · ${t("player.eaClubs.associatedOn", {
                  date: formatAssociatedDate(club.associatedAt, locale),
                })}`
              : null}
          </p>
        </div>

        <div {...applyStyles(styles.chips)}>
          <Badge variant="outline">
            {eaPlatform ? (
              <PlatformLogo
                className={chipIcon.className}
                platform={gamePlatformForEaSearchLogo(eaPlatform)}
                style={chipIcon.style}
              />
            ) : null}
            {eaPlatformLabel(club.platform)}
          </Badge>
          <Badge variant="outline">
            <EaLogo className={chipIcon.className} style={chipIcon.style} />
            {formatProviderGameEdition(club.gameEdition)}
          </Badge>
        </div>
      </div>
    </section>
  );
}

function formatAssociatedDate(iso: string, locale: Locale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return getDateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}
