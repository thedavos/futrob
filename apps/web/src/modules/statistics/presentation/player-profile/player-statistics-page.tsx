"use client";

import { PlayerComparisonPreview } from "./player-comparison-preview.tsx";
import { PlayerComparison } from "./player-comparison.tsx";
import { PlayerPlanCard, usePlayerPlan } from "@/modules/billing/presentation/player-plan-card.tsx";
import { lazy, Suspense } from "react";
import {
  GameControllerIcon,
  ChartBarIcon,
  ShieldPlusIcon,
  ArrowRightIcon,
} from "@phosphor-icons/react";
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
  type Icon,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateTitle,
  PageHeader,
  TextLink,
  PageHeaderTitle,
  LoadingIndicator,
} from "@futrob/ui";

import { ChartSectionFallback } from "./player-profile-skeleton.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { useWorkspaceSelectedClubId } from "@/shared/presentation/shell/use-workspace-selection.tsx";
import { playerDataScope, usePlayerStatisticsProfile } from "../statistics-queries.ts";
import { PlayerProfileSummary, type PlayerStatsIdentity } from "./player-profile-identity.tsx";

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
    containerType: "inline-size",
    display: "flex",
    flexDirection: "column",
    gap: "1rem",
  },
  header: {
    display: "grid",
    alignItems: "center",
    marginBottom: 0,
    columnGap: { default: "0.375rem", "@container (min-width: 44rem)": "1rem" },
    rowGap: 0,
    gridTemplateColumns: {
      default: "minmax(0,1fr) auto",
      "@container (min-width: 44rem)": "auto minmax(0,1fr) auto auto",
    },
  },
  title: { gridColumn: { default: "1 / -1", "@container (min-width: 24rem)": "1" } },
  sample: {
    gridColumn: {
      default: "1 / -1",
      "@container (min-width: 24rem)": "1",
      "@container (min-width: 44rem)": "2",
    },
    gridRow: { default: "2", "@container (min-width: 44rem)": "1" },
  },
  filter: {
    maxWidth: { default: "9.25rem", "@container (min-width: 30rem)": "16rem" },
    gridRow: { default: "3", "@container (min-width: 24rem)": "1" },
    gridColumn: {
      default: "1",
      "@container (min-width: 24rem)": "2",
      "@container (min-width: 44rem)": "3",
    },
    justifySelf: { default: "start", "@container (min-width: 24rem)": "end" },
    marginTop: { default: "0.5rem", "@container (min-width: 24rem)": 0 },
  },
  action: {
    minWidth: 0,
    marginTop: { default: "0.5rem", "@container (min-width: 24rem)": 0 },
    justifySelf: "end",
    textAlign: "end",
    maxWidth: {
      default: "7rem",
      "@container (min-width: 19rem)": "9.25rem",
      "@container (min-width: 44rem)": "17rem",
    },
    gridColumn: { default: "2", "@container (min-width: 44rem)": "4" },
    gridRow: {
      default: "3",
      "@container (min-width: 24rem)": "2",
      "@container (min-width: 44rem)": "1",
    },
  },
  loading: {
    containerType: { default: "inline-size", "@container (min-width: 44rem)": "normal" },
    width: { default: "3.5rem", "@container (min-width: 44rem)": "auto" },
  },
  link: {
    display: "inline-flex",
    alignItems: "center",
    minHeight: "var(--control-height-touch)",
    gap: "0.375rem",
    fontSize: "var(--text-xs)",
    fontWeight: 600,
  },
});

interface StatisticsView {
  readonly showPlusFirst?: boolean;
  readonly onPeriodChange: (next: PlayerStatisticsCalendarRange) => void;
  readonly period: PlayerStatisticsCalendarRange;
}
interface StatisticsIdentity {
  readonly externalClubId?: string;
  readonly identity?: PlayerStatsIdentity;
  readonly scope?: string;
}
export function PlayerStatisticsPage({
  externalClubId,
  identity,
  scope,
  ...view
}: StatisticsView & StatisticsIdentity) {
  if (externalClubId === undefined) return <PlayerStatisticsFromWorkspace {...view} />;
  return (
    <PlayerStatisticsPageLoaded
      key={JSON.stringify([scope, externalClubId])}
      identity={identity}
      scope={scope}
      externalClubId={externalClubId}
      {...view}
      profileReady
    />
  );
}
function PlayerStatisticsFromWorkspace(view: StatisticsView) {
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
      {...view}
      profileReady={selectedClub.profileReady}
    />
  );
}

function PlayerStatisticsPageLoaded({
  externalClubId,
  identity,
  scope,
  onPeriodChange,
  showPlusFirst,
  period,
  profileReady,
}: StatisticsView & StatisticsIdentity & { readonly profileReady: boolean }) {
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

  const plusPanel = (
    <PlayerPlanCard
      preview={<PlayerComparisonPreview />}
      plan={plan}
      hasComparison={insights?.status === "ready"}
    >
      {insights ? (
        <PlayerComparison
          insights={insights}
          periodFilter={
            <PlayerProfilePeriodFilter
              dateFormat={dateFormat}
              onApply={onPeriodChange}
              range={period}
              t={t}
              label={t("plus.expand")}
            />
          }
        />
      ) : null}
      {comparisonFailure ? (
        <RetryAlert
          message={t("plus.comparisonError")}
          variant="warning"
          retry={() => void comparisonFailure.refetch()}
          t={t}
        />
      ) : null}
    </PlayerPlanCard>
  );

  return (
    <main {...applyStyles(styles.main)}>
      <PageHeader className={styles.header}>
        <PageHeaderTitle className={styles.title}>{t("player.statistics.title")}</PageHeaderTitle>
        <Caption className={styles.sample}>{t("player.statistics.window")}</Caption>
        <div {...applyStyles(styles.filter)}>
          <PlayerProfilePeriodFilter
            dateFormat={dateFormat}
            onApply={onPeriodChange}
            range={period}
            t={t}
          />
        </div>
        <div {...applyStyles(styles.action, profileQuery.isPending && styles.loading)}>
          {profileQuery.isPending ? (
            <LoadingIndicator compact label={t("player.statistics.loading")} />
          ) : profileQuery.isPlaceholderData ? (
            <LoadingIndicator label={t("player.statistics.updating")} />
          ) : readyProfile || insights?.status === "partial" ? (
            <TextLink
              render={<Link to="/player/matches" search={matchSearch} />}
              className={styles.link}
            >
              {t("player.statistics.viewMatches")} <ArrowRightIcon size={17} aria-hidden />
            </TextLink>
          ) : null}
        </div>
      </PageHeader>
      {showPlusFirst ? plusPanel : null}
      <PlayerProfileSummary
        pending={profileQuery.isPending}
        profile={readyProfile}
        identity={identity}
        t={t}
        numberFormat={numberFormat}
        percentFormat={percentFormat}
      />
      {profileQuery.isPending ? <ChartSectionFallback t={t} /> : null}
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
          actionHref="/player/game-accounts"
          actionLabel={t("shell.workspace.addClub")}
          description={t("player.statistics.needsClub.description")}
          icon={ShieldPlusIcon}
          title={t("player.statistics.needsClub.title")}
        />
      ) : null}
      {data?.status === "needs_game_account" ? (
        <ProfileEmpty
          actionHref="/player/game-accounts"
          actionLabel={t("player.gameData.review")}
          description={t("player.statistics.needsGameAccount.description")}
          icon={GameControllerIcon}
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
          icon={ChartBarIcon}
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
      {!showPlusFirst ? plusPanel : null}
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
    <>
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
    </>
  );
}

function ProfileEmpty({
  actionHref,
  matchSearch,
  actionLabel,
  description,
  icon,
  title,
}: {
  readonly matchSearch?: PlayerStatisticsCalendarRange & { readonly club?: string };
  readonly actionHref: "/player/game-accounts" | "/player/matches";
  readonly actionLabel: string;
  readonly description: string;
  readonly icon: Icon;
  readonly title: string;
}) {
  return (
    <EmptyState visual={icon}>
      <EmptyStateCopy>
        <EmptyStateTitle>{title}</EmptyStateTitle>
        <EmptyStateDescription>{description}</EmptyStateDescription>
      </EmptyStateCopy>
      <EmptyStateActions>
        <Button
          dense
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
