"use client";

import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ChartLineUpIcon, ArrowUpRightIcon } from "@phosphor-icons/react";
import type {
  StatisticsDataSourceDto,
  TeamPerformanceRankingSnapshotDto,
} from "@futrob/api-contracts";
import { STATISTICS_PERMISSION } from "@futrob/statistics";
import {
  Alert,
  AlertDescription,
  AlertTitle,
  applyStyles,
  Button,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
  PageHeaderTitle,
  TextLink,
  Caption,
} from "@futrob/ui";
import accessUrl from "@/assets/illustration-permissions.webp";
import emptyStandingsUrl from "@/assets/illustration-empty-standings.webp";
import { useOrganizationTeamsQuery } from "@/modules/competitions/presentation/competition-queries.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { LoadingStatus } from "@/shared/presentation/loading-status.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { useCan } from "@/shared/presentation/permissions/index.ts";
import { invalidateEffectiveAccessQueries } from "@/shared/presentation/query/invalidate-effective-access.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { DataSourceNotice } from "../data-source-notice.tsx";
import { Criteria } from "./team-performance-criteria.tsx";
import {
  teamPerformanceRows,
  teamPerformanceSummary,
  type TeamPerformanceNames,
} from "./team-performance-model.ts";
import { styles } from "./team-performance-page.styles.ts";
import { useTeamPerformanceRankingQuery } from "./team-performance-queries.ts";
import { TeamPerformanceSummary } from "./team-performance-summary.tsx";
import { RankingTable } from "./team-performance-table.tsx";
import { TeamPerformanceSkeleton } from "./team-performance-skeleton.tsx";

export type { TeamPerformanceNames } from "./team-performance-model.ts";

type Scope = { readonly organizationId: string; readonly competitionId: string };

export type TeamPerformanceState =
  | { readonly kind: "loading" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "notInPlan" }
  | { readonly kind: "error"; readonly cause: "access" | "load"; readonly retry: () => void }
  | {
      readonly kind: "ready";
      /** Null until the first rebuild after an official result is approved. */
      readonly ranking: TeamPerformanceRankingSnapshotDto | null;
      /** Absent from an older API. */
      readonly dataSource?: StatisticsDataSourceDto;
      /** Set when a background refresh failed and the cached ranking stays on screen. */
      readonly refreshRetry?: () => void;
    };

export function TeamPerformanceRoute(scope: Scope) {
  const queryClient = useQueryClient();
  const access = useCan(scope, STATISTICS_PERMISSION.read);
  const query = useTeamPerformanceRankingQuery(scope, access.allowed);
  const teamsQuery = useOrganizationTeamsQuery(scope.organizationId);

  const state: TeamPerformanceState = (() => {
    // Access is decided before any cached ranking is shown, so a revoked role never sees it.
    if (access.loading) return { kind: "loading" };
    if (access.unavailable) {
      return {
        kind: "error",
        cause: "access",
        retry: () => void invalidateEffectiveAccessQueries(queryClient),
      };
    }
    if (!access.allowed) return { kind: "forbidden" };
    const result = query.data;
    if (result?.kind === "notInPlan") return { kind: "notInPlan" };
    if (result?.kind === "refused") {
      return result.status === 401
        ? { kind: "error", cause: "load", retry: () => void query.refetch() }
        : { kind: "forbidden" };
    }
    if (result) {
      return {
        kind: "ready",
        ranking: result.response.ranking,
        dataSource: result.response.dataSource,
        refreshRetry: query.isRefetchError ? () => void query.refetch() : undefined,
      };
    }
    if (query.isError) return { kind: "error", cause: "load", retry: () => void query.refetch() };
    return { kind: "loading" };
  })();
  // Names follow the latest teams read: after any failure the cached list is not reused.
  const names: TeamPerformanceNames = teamsQuery.isError
    ? { kind: "unavailable" }
    : teamsQuery.data
      ? { kind: "ready", teams: teamsQuery.data.teams }
      : { kind: "loading" };

  return <TeamPerformancePageView {...scope} names={names} state={state} />;
}

export function TeamPerformancePageView({
  competitionId,
  names,
  organizationId,
  state,
}: Scope & { readonly state: TeamPerformanceState; readonly names: TeamPerformanceNames }) {
  const { t } = useI18n();
  const ranking = state.kind === "ready" ? state.ranking : null;
  const headerActions =
    state.kind === "ready" && state.ranking !== null ? (
      <TextLink
        aria-label={t("teamPerformance.standingsLink")}
        className={styles.standings}
        text="label"
        render={
          <Link
            params={{ orgId: organizationId, competitionId }}
            to="/orgs/$orgId/competitions/$competitionId/standings"
          />
        }
      >
        <span {...applyStyles(styles.linkText)}>{t("teamPerformance.standingsLink")}</span>
        <ArrowUpRightIcon aria-hidden size={18} />
      </TextLink>
    ) : undefined;

  return (
    <main {...applyStyles(styles.page)}>
      <header {...applyStyles(styles.header)}>
        <div>
          <PageHeaderTitle>{t("pages.competition.teamPerformance.title")}</PageHeaderTitle>
          {ranking ? (
            <Caption as="p">
              {t("teamPerformance.table.summary", teamPerformanceSummary(ranking))}
            </Caption>
          ) : null}
        </div>
        {headerActions}
      </header>
      <LoadingStatus message={state.kind === "loading" ? t("teamPerformance.loading") : ""} />
      {(() => {
        switch (state.kind) {
          case "loading":
            return <TeamPerformanceSkeleton t={t} />;
          case "error":
            return (
              <RetryAlert
                message={t(
                  state.cause === "access"
                    ? "teamPerformance.accessError"
                    : "teamPerformance.error",
                )}
                retry={state.retry}
                t={t}
              />
            );
          case "forbidden":
            return (
              <EmptyState>
                <EmptyStateIcon>
                  <img alt="" data-outline="none" decoding="async" loading="lazy" src={accessUrl} />
                </EmptyStateIcon>
                <EmptyStateCopy>
                  <EmptyStateTitle>{t("teamPerformance.forbidden.title")}</EmptyStateTitle>
                  <EmptyStateDescription>
                    {t("teamPerformance.forbidden.description")}
                  </EmptyStateDescription>
                </EmptyStateCopy>
                <EmptyStateActions>
                  <Button
                    nativeButton={false}
                    // Navigates; Base UI would otherwise announce the anchor as a button.
                    role="link"
                    render={
                      <Link
                        params={{ orgId: organizationId, competitionId }}
                        to="/orgs/$orgId/competitions/$competitionId"
                      />
                    }
                    variant="outline"
                  >
                    {t("teamPerformance.backToCompetition")}
                  </Button>
                </EmptyStateActions>
              </EmptyState>
            );
          case "notInPlan":
            return (
              <EmptyState>
                <EmptyStateIcon>
                  <img
                    alt=""
                    data-outline="none"
                    decoding="async"
                    loading="lazy"
                    src={emptyStandingsUrl}
                  />
                </EmptyStateIcon>
                <EmptyStateCopy>
                  <EmptyStateTitle>{t("billing.rankingUpsell.title")}</EmptyStateTitle>
                  <EmptyStateDescription>
                    {t("billing.rankingUpsell.description")}
                  </EmptyStateDescription>
                </EmptyStateCopy>
                <EmptyStateActions>
                  <Button
                    nativeButton={false}
                    role="link"
                    render={
                      <Link
                        params={{ orgId: organizationId, competitionId }}
                        to="/orgs/$orgId/competitions/$competitionId/standings"
                      />
                    }
                    variant="outline"
                  >
                    {t("teamPerformance.viewStandings")}
                  </Button>
                  <Button
                    nativeButton={false}
                    role="link"
                    render={
                      <Link params={{ orgId: organizationId }} to="/orgs/$orgId/settings/plan" />
                    }
                    variant="ghost"
                  >
                    {t("billing.upsell.action")}
                  </Button>
                </EmptyStateActions>
              </EmptyState>
            );
          case "ready":
            if (!state.ranking) {
              return (
                <div {...applyStyles(styles.content)}>
                  {state.refreshRetry ? (
                    <RetryAlert
                      message={t("teamPerformance.refreshError")}
                      retry={state.refreshRetry}
                      t={t}
                    />
                  ) : null}
                  <EmptyState visual={ChartLineUpIcon}>
                    <EmptyStateCopy>
                      <EmptyStateTitle>{t("teamPerformance.notBuilt.title")}</EmptyStateTitle>
                      <EmptyStateDescription>
                        {t("teamPerformance.notBuilt.description")}
                      </EmptyStateDescription>
                    </EmptyStateCopy>
                    <EmptyStateActions>
                      <Button
                        dense
                        nativeButton={false}
                        // Navigates; Base UI would otherwise announce the anchor as a button.
                        role="link"
                        render={
                          <Link
                            params={{ orgId: organizationId, competitionId }}
                            to="/orgs/$orgId/competitions/$competitionId/encounters"
                          />
                        }
                        variant="outline"
                      >
                        {t("teamPerformance.notBuilt.action")}
                      </Button>
                    </EmptyStateActions>
                  </EmptyState>
                </div>
              );
            }
            return (
              <RankingContent
                key={competitionId}
                dataSource={state.dataSource}
                names={names}
                ranking={state.ranking}
                refreshRetry={state.refreshRetry}
                t={t}
              />
            );
          default: {
            const exhaustive: never = state;
            return exhaustive;
          }
        }
      })()}
    </main>
  );
}

function RankingContent({
  dataSource,
  names,
  ranking,
  refreshRetry,
  t,
}: {
  readonly dataSource?: StatisticsDataSourceDto;
  readonly names: TeamPerformanceNames;
  readonly ranking: TeamPerformanceRankingSnapshotDto;
  readonly refreshRetry?: () => void;
  readonly t: Translator;
}) {
  const nameMap = useMemo(
    () => new Map(names.kind === "ready" ? names.teams.map((team) => [team.id, team.name]) : []),
    [names],
  );
  const rows = teamPerformanceRows(ranking, nameMap);
  return (
    <div {...applyStyles(styles.content)}>
      {refreshRetry ? (
        <RetryAlert message={t("teamPerformance.refreshError")} retry={refreshRetry} t={t} />
      ) : null}
      <DataSourceNotice
        // The index needs shots for both efficiency components: without them no team gets one.
        consequence={
          dataSource?.unavailableMetrics.includes("shots")
            ? t("teamPerformance.withoutShots")
            : undefined
        }
        manual={dataSource?.resultSource === "manual"}
        metrics={dataSource?.unavailableMetrics}
      />
      {ranking.projectionComplete ? null : (
        <Alert variant="warning">
          <AlertTitle>{t("teamPerformance.projectionIncomplete.title")}</AlertTitle>
          <AlertDescription>
            {t("teamPerformance.projectionIncomplete.description")}
          </AlertDescription>
        </Alert>
      )}
      {ranking.unmatchedContributions > 0 ? (
        <Alert variant="info">
          <AlertDescription>
            {t("teamPerformance.unmatched", { count: ranking.unmatchedContributions })}
          </AlertDescription>
        </Alert>
      ) : null}
      {names.kind === "unavailable" ? (
        <Alert>
          <AlertDescription>{t("teamPerformance.teamsUnavailable")}</AlertDescription>
        </Alert>
      ) : null}
      {rows.length === 0 ? (
        <EmptyState visual={ChartLineUpIcon}>
          <EmptyStateCopy>
            <EmptyStateTitle>{t("teamPerformance.empty.title")}</EmptyStateTitle>
            <EmptyStateDescription>{t("teamPerformance.empty.description")}</EmptyStateDescription>
          </EmptyStateCopy>
        </EmptyState>
      ) : (
        <RankingTable minimum={ranking.window.minimumEncounters} names={names} rows={rows} t={t} />
      )}
      <Criteria ranking={ranking} t={t}>
        {rows.length > 0 ? (
          <TeamPerformanceSummary nameMap={nameMap} names={names} ranking={ranking} t={t} />
        ) : null}
      </Criteria>
    </div>
  );
}
