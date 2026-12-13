"use client";

import { PlayerComparison } from "./player-comparison.tsx";
import { PlayerPlanCard, usePlayerPlan } from "@/modules/billing/presentation/player-plan-card.tsx";
import { lazy, Suspense } from "react";
import { Link } from "@tanstack/react-router";
import type { PlayerGameProfileDto } from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Alert,
  AlertDescription,
  Button,
  Caption,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
  PageHeader,
  PageHeaderDescription,
  PageHeaderTitle,
  Skeleton,
} from "@futrob/ui";
import { colors } from "@futrob/ui/styles/tokens.stylex";
import { media } from "@futrob/ui/styles/media.stylex";
import clubFinderUrl from "@/assets/club-finder.svg";
import gamepadUrl from "@/assets/gamepad.svg";
import myStatsUrl from "@/assets/illustration-my-stats.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { useWorkspaceSelectedClubId } from "@/shared/presentation/shell/use-workspace-selection.tsx";
import { useMyGameProfileQuery } from "../statistics-queries.ts";
import { PlayerProfileIdentity } from "./player-profile-identity.tsx";
import { PlayerProfileKpis } from "./player-profile-kpis.tsx";
import { PlayerProfilePeriodFilter } from "./player-profile-period-filter.tsx";
import {
  gameProfileQueryFromRange,
  type PlayerStatisticsCalendarRange,
} from "./player-statistics-period.ts";
import { getDateTimeFormat, getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";

const PlayerProfileCharts = lazy(() =>
  import("./player-profile-charts.tsx").then((module) => ({
    default: module.PlayerProfileCharts,
  })),
);

const styles = stylex.create({
  main: {
    width: "100%",
  },
  identityRow: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: "1rem",
    marginBottom: "2rem",
  },
  ready: {
    display: "flex",
    flexDirection: "column",
    gap: "2rem",
  },
  loading: {
    display: "flex",
    flexDirection: "column",
    gap: "1rem",
  },
  loadingGrid: {
    display: "grid",
    gap: "1rem",
    gridTemplateColumns: {
      default: "minmax(0, 1fr)",
      [media.sm]: "repeat(2, minmax(0, 1fr))",
      [media.lg]: "repeat(4, minmax(0, 1fr))",
    },
  },
  skeletonStat: {
    height: "6.5rem",
  },
  skeletonChart: {
    height: "18rem",
  },
  muted: {
    color: colors.mutedForeground,
  },
});

export function PlayerStatisticsPage({
  externalClubId: clubIdProp,
  onPeriodChange,
  period,
}: {
  readonly externalClubId?: string;
  readonly onPeriodChange: (next: PlayerStatisticsCalendarRange) => void;
  readonly period: PlayerStatisticsCalendarRange;
}) {
  if (clubIdProp !== undefined) {
    return (
      <PlayerStatisticsPageLoaded
        externalClubId={clubIdProp}
        onPeriodChange={onPeriodChange}
        period={period}
        profileReady
      />
    );
  }
  return <PlayerStatisticsFromWorkspace onPeriodChange={onPeriodChange} period={period} />;
}

function PlayerStatisticsFromWorkspace({
  onPeriodChange,
  period,
}: {
  readonly onPeriodChange: (next: PlayerStatisticsCalendarRange) => void;
  readonly period: PlayerStatisticsCalendarRange;
}) {
  const selectedClub = useWorkspaceSelectedClubId();
  return (
    <PlayerStatisticsPageLoaded
      externalClubId={selectedClub.externalClubId}
      onPeriodChange={onPeriodChange}
      period={period}
      profileReady={selectedClub.profileReady}
    />
  );
}

function PlayerStatisticsPageLoaded({
  externalClubId,
  onPeriodChange,
  period,
  profileReady,
}: {
  readonly externalClubId: string | undefined;
  readonly onPeriodChange: (next: PlayerStatisticsCalendarRange) => void;
  readonly period: PlayerStatisticsCalendarRange;
  readonly profileReady: boolean;
}) {
  const { t, locale } = useI18n();
  const query = gameProfileQueryFromRange({ externalClubId, range: period });
  const plan = usePlayerPlan();
  const profileQuery = useMyGameProfileQuery(query, profileReady);
  const numberFormat = getNumberFormat(locale === "en" ? "en-GB" : "es-ES", {
    maximumFractionDigits: 2,
  });
  const percentFormat = getNumberFormat(locale === "en" ? "en-GB" : "es-ES", {
    style: "percent",
    maximumFractionDigits: 0,
  });
  const dateFormat = getDateTimeFormat(locale === "en" ? "en-GB" : "es-ES", {
    day: "numeric",
    month: "short",
  });
  const readyProfile =
    profileQuery.data?.status === "ready" && profileQuery.data.profile.sampleSize > 0
      ? profileQuery.data.profile
      : null;

  return (
    <main {...applyStyles(styles.main)}>
      <PageHeader>
        <PageHeaderTitle>{t("player.statistics.title")}</PageHeaderTitle>
        {readyProfile ? null : (
          <PageHeaderDescription>{t("player.statistics.description")}</PageHeaderDescription>
        )}
      </PageHeader>
      <div {...applyStyles(styles.identityRow)}>
        {readyProfile ? <PlayerProfileIdentity profile={readyProfile} t={t} /> : null}
        <PlayerProfilePeriodFilter
          dateFormat={dateFormat}
          onApply={onPeriodChange}
          range={period}
          t={t}
        />
      </div>
      {profileQuery.isPending ? <ProfileLoading t={t} /> : null}
      {profileQuery.isError ? (
        <RetryAlert
          message={t("player.statistics.error")}
          retry={() => void profileQuery.refetch()}
          t={t}
        />
      ) : null}
      {profileQuery.data?.status === "needs_club" ? (
        <ProfileEmpty
          actionHref="/player/ea-clubs"
          actionLabel={t("shell.workspace.addClub")}
          description={t("player.statistics.needsClub.description")}
          illustrationSrc={clubFinderUrl}
          title={t("player.statistics.needsClub.title")}
        />
      ) : null}
      {profileQuery.data?.status === "needs_game_account" ? (
        <ProfileEmpty
          actionHref="/player/game-accounts"
          actionLabel={t("player.gameData.review")}
          description={t("player.statistics.needsGameAccount.description")}
          illustrationSrc={gamepadUrl}
          title={t("player.statistics.needsGameAccount.title")}
        />
      ) : null}
      {profileQuery.data?.status === "ready" && profileQuery.data.profile.sampleSize === 0 ? (
        <ProfileEmpty
          actionHref="/player/matches"
          actionLabel={t("player.nav.matches")}
          description={t("player.statistics.emptyDescription")}
          illustrationSrc={myStatsUrl}
          title={t("player.statistics.emptyTitle")}
        />
      ) : null}
      {readyProfile ? (
        <ProfileReady
          dateFormat={dateFormat}
          numberFormat={numberFormat}
          percentFormat={percentFormat}
          profile={readyProfile}
          t={t}
        />
      ) : null}
      {plan.isSuccess &&
      plan.data.active &&
      profileQuery.data?.status === "ready" &&
      profileQuery.data.insights &&
      !profileQuery.isError ? (
        <PlayerComparison insights={profileQuery.data.insights} />
      ) : null}
      <PlayerPlanCard plan={plan} />
    </main>
  );
}

function ProfileReady({
  dateFormat,
  numberFormat,
  percentFormat,
  profile,
  t,
}: {
  readonly dateFormat: Intl.DateTimeFormat;
  readonly numberFormat: Intl.NumberFormat;
  readonly percentFormat: Intl.NumberFormat;
  readonly profile: PlayerGameProfileDto;
  readonly t: Translator;
}) {
  const hasPartial = Object.values(profile.summary.partial).some(Boolean);

  return (
    <div {...applyStyles(styles.ready)}>
      <PlayerProfileKpis
        numberFormat={numberFormat}
        percentFormat={percentFormat}
        profile={profile}
        t={t}
      />
      {hasPartial ? (
        <Alert>
          <AlertDescription>{t("player.partialData.description")}</AlertDescription>
        </Alert>
      ) : null}
      <Suspense fallback={<ChartSectionFallback t={t} />}>
        <PlayerProfileCharts
          dateFormat={dateFormat}
          numberFormat={numberFormat}
          percentFormat={percentFormat}
          profile={profile}
          t={t}
        />
      </Suspense>
    </div>
  );
}

function ChartSectionFallback({ t }: { readonly t: Translator }) {
  return (
    <Skeleton aria-label={t("player.statistics.loading")} {...applyStyles(styles.skeletonChart)} />
  );
}

function ProfileLoading({ t }: { readonly t: Translator }) {
  return (
    <section
      aria-busy="true"
      aria-label={t("player.statistics.loading")}
      {...applyStyles(styles.loading)}
    >
      <Caption {...applyStyles(styles.muted)}>{t("player.statistics.loading")}</Caption>
      <div {...applyStyles(styles.loadingGrid)}>
        <Skeleton {...applyStyles(styles.skeletonStat)} />
        <Skeleton {...applyStyles(styles.skeletonStat)} />
        <Skeleton {...applyStyles(styles.skeletonStat)} />
        <Skeleton {...applyStyles(styles.skeletonStat)} />
      </div>
      <Skeleton {...applyStyles(styles.skeletonChart)} />
    </section>
  );
}

function ProfileEmpty({
  actionHref,
  actionLabel,
  description,
  illustrationSrc,
  title,
}: {
  readonly actionHref: "/player/ea-clubs" | "/player/game-accounts" | "/player/matches";
  readonly actionLabel: string;
  readonly description: string;
  readonly illustrationSrc: string;
  readonly title: string;
}) {
  return (
    <EmptyState>
      <EmptyStateIcon>
        <img alt="" data-outline="none" decoding="async" loading="lazy" src={illustrationSrc} />
      </EmptyStateIcon>
      <EmptyStateCopy>
        <EmptyStateTitle>{title}</EmptyStateTitle>
        <EmptyStateDescription>{description}</EmptyStateDescription>
      </EmptyStateCopy>
      <EmptyStateActions>
        <Button render={<Link to={actionHref} />} role="link">
          {actionLabel}
        </Button>
      </EmptyStateActions>
    </EmptyState>
  );
}
