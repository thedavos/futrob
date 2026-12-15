"use client";

import { PlayerComparison } from "./player-comparison.tsx";
import { PlayerPlanCard, usePlayerPlan } from "@/modules/billing/presentation/player-plan-card.tsx";
import { lazy, Suspense } from "react";
import { ArrowRightIcon } from "@phosphor-icons/react";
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
  TextLink,
  PageHeaderTitle,
  Skeleton,
} from "@futrob/ui";

import { ProfileKpiGroup } from "@/shared/presentation/stats/profile-kpi.tsx";
import { profileLayout } from "./player-profile-layout.ts";
import clubFinderUrl from "@/assets/club-finder.svg";
import gamepadUrl from "@/assets/gamepad.svg";
import myStatsUrl from "@/assets/illustration-my-stats.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { useWorkspaceSelectedClubId } from "@/shared/presentation/shell/use-workspace-selection.tsx";
import { playerDataScope, usePlayerStatisticsProfile } from "../statistics-queries.ts";
import { PlayerProfileIdentity, type PlayerStatsIdentity } from "./player-profile-identity.tsx";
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
    justifyContent: "space-between",
    marginBottom: "0.75rem",
  },
  sample: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    columnGap: "1rem",
    marginBottom: "1rem",
    minHeight: "var(--control-height-touch)",
  },
  link: {
    display: "inline-flex",
    alignItems: "center",
    minHeight: "var(--control-height-touch)",
    gap: "0.375rem",
  },
  identitySkeleton: { height: "3.5rem", width: "min(16rem, 100%)" },
  filter: { marginInlineStart: "auto", maxWidth: "100%" },
  ready: {
    display: "flex",
    flexDirection: "column",
    gap: "2rem",
  },
  skeletonStat: { height: "6.75rem", borderRadius: "var(--corner-lg)" },
  skeletonChart: { height: "25rem", borderRadius: "var(--corner-lg)" },
  skeletonAttributes: { height: "27rem", borderRadius: "var(--corner-lg)" },
});

export function PlayerStatisticsPage({
  externalClubId: clubIdProp,
  identity,
  scope,
  onPeriodChange,
  period,
}: {
  readonly externalClubId?: string;
  readonly identity?: PlayerStatsIdentity;
  readonly scope?: string;
  readonly onPeriodChange: (next: PlayerStatisticsCalendarRange) => void;
  readonly period: PlayerStatisticsCalendarRange;
}) {
  if (clubIdProp !== undefined) {
    return (
      <PlayerStatisticsPageLoaded
        key={JSON.stringify([scope, clubIdProp])}
        identity={identity}
        scope={scope}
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
  const { player, externalClubId } = selectedClub;
  const club = player?.externalClubs.find((c) => c.externalClubId === externalClubId);
  const scope = player?.gameAccounts.length ? playerDataScope(player) : undefined;
  const identity = club
    ? {
        clubName: club.externalClubName,
        imageUrl: club.imageUrl,
        identifier: player?.gameAccounts[0]?.identifier,
      }
    : undefined;
  return (
    <PlayerStatisticsPageLoaded
      key={JSON.stringify([scope, externalClubId])}
      identity={identity}
      scope={scope}
      externalClubId={externalClubId}
      onPeriodChange={onPeriodChange}
      period={period}
      profileReady={selectedClub.profileReady}
    />
  );
}

function PlayerStatisticsPageLoaded({
  externalClubId,
  identity,
  scope,
  onPeriodChange,
  period,
  profileReady,
}: {
  readonly externalClubId: string | undefined;
  readonly identity?: PlayerStatsIdentity;
  readonly scope?: string;
  readonly onPeriodChange: (next: PlayerStatisticsCalendarRange) => void;
  readonly period: PlayerStatisticsCalendarRange;
  readonly profileReady: boolean;
}) {
  const { t, locale } = useI18n();
  const plan = usePlayerPlan();
  const active = plan.isSuccess && plan.data.active;
  const { profileQuery, data, insights, comparisonFailure } = usePlayerStatisticsProfile(
    gameProfileQueryFromRange({ externalClubId, range: period }),
    profileReady,
    active,
    scope,
  );
  const matchSearch = { club: externalClubId, ...period };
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
    data?.status === "ready" && data.profile.sampleSize > 0 ? data.profile : null;

  return (
    <main {...applyStyles(styles.main)}>
      <PageHeader>
        <PageHeaderTitle>{t("player.statistics.title")}</PageHeaderTitle>
      </PageHeader>
      <div {...applyStyles(styles.identityRow)}>
        {profileQuery.isPending && !identity ? (
          <Skeleton className={styles.identitySkeleton} />
        ) : (
          <PlayerProfileIdentity profile={readyProfile} identity={identity} t={t} />
        )}
        <div {...applyStyles(styles.filter)}>
          <PlayerProfilePeriodFilter
            dateFormat={dateFormat}
            onApply={onPeriodChange}
            range={period}
            t={t}
          />
        </div>
      </div>
      <div {...applyStyles(styles.sample)}>
        <Caption>{t("player.statistics.window")}</Caption>
        {profileQuery.isPending ? (
          <Caption role="status">{t("player.statistics.loading")}</Caption>
        ) : null}
        {profileQuery.isPlaceholderData ? (
          <span role="status">{t("player.statistics.updating")}</span>
        ) : readyProfile || insights?.status === "partial" ? (
          <TextLink
            render={<Link to="/player/matches" search={matchSearch} />}
            className={styles.link}
          >
            {t("player.statistics.viewMatches")} <ArrowRightIcon size={17} aria-hidden />
          </TextLink>
        ) : null}
      </div>
      {profileQuery.isPending ? <ProfileLoading t={t} /> : null}
      {profileQuery.isError ? (
        <RetryAlert
          message={data ? t("player.competitionStats.refreshFailed") : t("player.statistics.error")}
          variant={data ? "warning" : "destructive"}
          retry={() => void profileQuery.refetch()}
          t={t}
        />
      ) : null}
      {data?.status === "needs_club" ? (
        <ProfileEmpty
          actionHref="/player/ea-clubs"
          actionLabel={t("shell.workspace.addClub")}
          description={t("player.statistics.needsClub.description")}
          illustrationSrc={clubFinderUrl}
          title={t("player.statistics.needsClub.title")}
        />
      ) : null}
      {data?.status === "needs_game_account" ? (
        <ProfileEmpty
          actionHref="/player/game-accounts"
          actionLabel={t("player.gameData.review")}
          description={t("player.statistics.needsGameAccount.description")}
          illustrationSrc={gamepadUrl}
          title={t("player.statistics.needsGameAccount.title")}
        />
      ) : null}
      {data?.status === "ready" &&
      data.profile.sampleSize === 0 &&
      insights?.status !== "partial" ? (
        <ProfileEmpty
          actionHref="/player/matches"
          matchSearch={matchSearch}
          actionLabel={t("player.statistics.viewMatches")}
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
      {insights ? <PlayerComparison insights={insights} /> : null}
      {comparisonFailure ? (
        <RetryAlert
          message={t("plus.comparisonError")}
          variant="warning"
          retry={() => void comparisonFailure.refetch()}
          t={t}
        />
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

/**
 * Holds the charts' height while Recharts (lazy, kept out of the initial bundle by
 * `bundle:budget`) downloads, so the attributes below never jump.
 */
function ChartSectionFallback({ t }: { readonly t: Translator }) {
  return (
    <>
      <div
        aria-busy="true"
        aria-label={t("player.statistics.loading")}
        role="group"
        {...applyStyles(profileLayout.charts)}
      >
        <Skeleton className={styles.skeletonChart} />
        <Skeleton className={styles.skeletonChart} />
      </div>
      <Skeleton className={styles.skeletonAttributes} />
    </>
  );
}

function ProfileLoading({ t }: { readonly t: Translator }) {
  return (
    <section
      aria-busy="true"
      aria-label={t("player.statistics.loading")}
      {...applyStyles(styles.ready)}
    >
      <ProfileKpiGroup>
        <Skeleton className={styles.skeletonStat} />
        <Skeleton className={styles.skeletonStat} />
        <Skeleton className={styles.skeletonStat} />
        <Skeleton className={styles.skeletonStat} />
      </ProfileKpiGroup>
      <ChartSectionFallback t={t} />
    </section>
  );
}

function ProfileEmpty({
  actionHref,
  matchSearch,
  actionLabel,
  description,
  illustrationSrc,
  title,
}: {
  readonly matchSearch?: PlayerStatisticsCalendarRange & { readonly club?: string };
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
        <Button
          render={
            actionHref === "/player/matches" ? (
              <Link to="/player/matches" search={matchSearch} />
            ) : (
              <Link to={actionHref} />
            )
          }
          role="link"
        >
          {actionLabel}
        </Button>
      </EmptyStateActions>
    </EmptyState>
  );
}
