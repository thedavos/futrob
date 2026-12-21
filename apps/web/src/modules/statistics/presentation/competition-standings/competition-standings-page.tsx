"use client";

import { RankingIcon, SealCheckIcon, SoccerBallIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import type { CompetitionStandingSnapshotDto } from "@futrob/api-contracts";
import { standingsTeamNamesFromSnapshot } from "@futrob/sdk";
import {
  applyStyles,
  LoadingIndicator,
  Caption,
  PageHeaderTitle,
  Button,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
  Skeleton,
} from "@futrob/ui";
import accessUrl from "@/assets/illustration-permissions.webp";
import notFoundUrl from "@/assets/illustration-sports-venue.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { InlineConnection } from "@/shared/presentation/connection/connection-scope.tsx";
import { PageScaffold } from "@/shared/presentation/page-scaffold.tsx";
import {
  standingsSummary,
  standingsAreEmpty,
  teamNamesFrom,
  type TeamNames,
} from "./competition-standings-model.ts";
import {
  isRefusal,
  useCompetitionStandings,
  useStandingsTeamNames,
} from "./competition-standings-queries.ts";
import { CompetitionStandingsSummary, StandingsLeader } from "./competition-standings-summary.tsx";
import { CompetitionStandingsTable } from "./competition-standings-table.tsx";
import { styles } from "./competition-standings.styles.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";

/** Each state is distinct: no approved results is not a failure, and a refusal is not empty. */
export type CompetitionStandingsState =
  | { readonly kind: "loading" }
  | { readonly kind: "paused" }
  | { readonly kind: "access_error"; readonly retry: () => void }
  | { readonly kind: "forbidden" }
  | { readonly kind: "not_found" }
  | { readonly kind: "error"; readonly retry: () => void }
  | {
      readonly kind: "empty";
      /** The last refresh failed; the empty result is the last known one, not a confirmed current one. */
      readonly refreshFailed: boolean;
      /** Results are approved from Encounters; only actors who can read them get the way there. */
      readonly canViewEncounters: boolean;
      readonly retry: () => void;
    }
  | {
      readonly kind: "ready";
      readonly snapshot: CompetitionStandingSnapshotDto;
      readonly names: TeamNames;
      /** Actors who can read encounters get a contextual header action to jump there. */
      readonly canViewEncounters: boolean;
      /** The last refresh failed; the table is the last good read, not a confirmed current one. */
      readonly refreshFailed: boolean;
      readonly namesRefreshFailed: boolean;
      readonly retry: () => void;
      readonly retryNames: () => void;
    };

export function CompetitionStandingsRoute({
  competitionId,
  organizationId,
}: {
  readonly competitionId: string;
  readonly organizationId: string;
}) {
  const { access, allowed, canViewEncounters, standings } = useCompetitionStandings(
    organizationId,
    competitionId,
  );
  // A refusal is the query's stored value, so no later error can bring older data back.
  const standingsValue = standings.data;
  const refusal = isRefusal(standingsValue) ? standingsValue : undefined;
  const snapshot =
    standingsValue && !isRefusal(standingsValue) ? standingsValue.standings : undefined;
  const serverTeamNames = standingsTeamNamesFromSnapshot(snapshot ?? null);
  const teams = useStandingsTeamNames(
    organizationId,
    competitionId,
    !standingsAreEmpty(snapshot ?? null) && serverTeamNames === null,
  );
  const teamsValue = teams.data && !isRefusal(teams.data) ? teams.data : undefined;

  const state: CompetitionStandingsState = (() => {
    if (access.capability.status === "unavailable") {
      return { kind: "access_error", retry: () => void access.query.refetch() };
    }
    if (access.capability.status === "loading")
      return { kind: access.query.isPaused ? "paused" : "loading" };
    if (!allowed) return { kind: "forbidden" };
    if (refusal?.refused === "permission") return { kind: "forbidden" };
    if (refusal?.refused === "not_found") return { kind: "not_found" };
    if (refusal) return { kind: "access_error", retry: () => void standings.refetch() };
    if (standingsValue) {
      if (!snapshot || standingsAreEmpty(snapshot)) {
        return {
          kind: "empty",
          refreshFailed: standings.isError,
          canViewEncounters,
          retry: () => void standings.refetch(),
        };
      }
      return {
        kind: "ready",
        snapshot,
        names: serverTeamNames
          ? { kind: "ready", byId: serverTeamNames }
          : teamsValue
            ? { kind: "ready", byId: teamNamesFrom(teamsValue.teams) }
            : teams.isError || teams.data
              ? { kind: "unavailable" }
              : { kind: "loading" },
        canViewEncounters,
        refreshFailed: standings.isError,
        namesRefreshFailed: serverTeamNames === null && Boolean(teamsValue) && teams.isError,
        retry: () => void standings.refetch(),
        retryNames: () => void (serverTeamNames ? standings.refetch() : teams.refetch()),
      };
    }
    if (standings.isError) return { kind: "error", retry: () => void standings.refetch() };
    return { kind: standings.isPaused ? "paused" : "loading" };
  })();

  return (
    <CompetitionStandingsPageView
      competitionId={competitionId}
      organizationId={organizationId}
      state={state}
      updatedAt={standings.dataUpdatedAt}
      fetching={standings.isFetching}
    />
  );
}

export function CompetitionStandingsPageView({
  competitionId,
  organizationId,
  state,
  updatedAt,
  fetching,
}: {
  readonly updatedAt?: number;
  readonly fetching?: boolean;
  readonly competitionId: string;
  readonly organizationId: string;
  readonly state: CompetitionStandingsState;
}) {
  const { t } = useI18n();
  const current = state.kind === "ready" || state.kind === "empty";
  const failure =
    state.kind === "error"
      ? { message: t("standings.error"), retry: state.retry }
      : current && state.refreshFailed
        ? { message: t("standings.refreshError"), retry: state.retry }
        : undefined;
  const read = { updatedAt: current ? updatedAt : undefined, fetching, failure };
  if (state.kind === "ready") {
    const summary = standingsSummary(state.snapshot);
    return (
      <main {...applyStyles(styles.stack, styles.page)}>
        <header {...applyStyles(styles.metaBar, styles.pageHeader)}>
          <div>
            <PageHeaderTitle>{t("pages.competition.standings.title")}</PageHeaderTitle>
            <div {...applyStyles(styles.meta)}>
              <span {...applyStyles(styles.official)}>
                <SealCheckIcon size={16} aria-hidden />
                {t("standings.officialBadge")}
              </span>
              <Caption as="span">
                {t("standings.summary.counts", {
                  teams: summary.teamCount,
                  results: summary.computedResults,
                })}
              </Caption>
            </div>
          </div>
          {state.canViewEncounters && (
            <Button
              dense
              className={styles.link}
              render={
                <Link
                  params={{ orgId: organizationId, competitionId }}
                  to="/orgs/$orgId/competitions/$competitionId/encounters"
                />
              }
              aria-label={t("standings.empty.action")}
              title={t("standings.empty.action")}
              role="link"
              variant="outline"
            >
              <SoccerBallIcon size={18} aria-hidden />
              <span {...applyStyles(styles.linkText)}>{t("standings.empty.action")}</span>
            </Button>
          )}
        </header>
        <InlineConnection read={read} />
        {state.names.kind === "unavailable" || state.namesRefreshFailed ? (
          <RetryAlert
            message={
              state.names.kind === "unavailable"
                ? t("standings.teamNames.error")
                : t("standings.teamNames.refreshError")
            }
            retry={state.retryNames}
            t={t}
          />
        ) : null}

        <StandingsLeader names={state.names} snapshot={state.snapshot} summary={summary} t={t} />
        <CompetitionStandingsTable names={state.names} snapshot={state.snapshot} t={t} />
        <CompetitionStandingsSummary names={state.names} summary={summary} t={t} />
      </main>
    );
  }
  return (
    <PageScaffold page="competition.standings" width="wide" connectionRead={read}>
      {(() => {
        switch (state.kind) {
          case "paused":
            return (
              <EmptyState visual={RankingIcon}>
                <EmptyStateCopy>
                  <EmptyStateTitle>{t("standings.paused")}</EmptyStateTitle>
                </EmptyStateCopy>
              </EmptyState>
            );
          case "loading":
            return (
              <div
                aria-busy="true"
                aria-label={t("standings.loading")}
                {...applyStyles(styles.stack)}
              >
                <LoadingIndicator label={t("standings.loading")} />
                <Skeleton className={styles.skeletonHero} />
                <div {...applyStyles(styles.skeletonList)}>
                  <Skeleton className={styles.skeleton} />
                  <Skeleton className={styles.skeleton} />
                  <Skeleton className={styles.skeleton} />
                </div>
              </div>
            );
          case "access_error":
            return <RetryAlert message={t("standings.accessError")} retry={state.retry} t={t} />;
          case "error":
            return null;
          case "forbidden":
            return (
              <EmptyState>
                <EmptyStateIcon>
                  <img alt="" data-outline="none" decoding="async" loading="lazy" src={accessUrl} />
                </EmptyStateIcon>
                <EmptyStateCopy>
                  <EmptyStateTitle>{t("standings.forbidden.title")}</EmptyStateTitle>
                  <EmptyStateDescription>
                    {t("standings.forbidden.description")}
                  </EmptyStateDescription>
                </EmptyStateCopy>
                <EmptyStateActions>
                  <Button
                    render={<Link params={{ orgId: organizationId }} to="/orgs/$orgId" />}
                    role="link"
                    variant="outline"
                  >
                    {t("standings.forbidden.back")}
                  </Button>
                </EmptyStateActions>
              </EmptyState>
            );
          case "not_found":
            return (
              <EmptyState>
                <EmptyStateIcon>
                  <img
                    alt=""
                    data-outline="none"
                    decoding="async"
                    loading="lazy"
                    src={notFoundUrl}
                  />
                </EmptyStateIcon>
                <EmptyStateCopy>
                  <EmptyStateTitle>{t("standings.notFound.title")}</EmptyStateTitle>
                  <EmptyStateDescription>
                    {t("standings.notFound.description")}
                  </EmptyStateDescription>
                </EmptyStateCopy>
                <EmptyStateActions>
                  <Button
                    render={
                      <Link params={{ orgId: organizationId }} to="/orgs/$orgId/competitions" />
                    }
                    role="link"
                    variant="outline"
                  >
                    {t("standings.notFound.action")}
                  </Button>
                </EmptyStateActions>
              </EmptyState>
            );
          case "empty":
            return (
              <div {...applyStyles(styles.stack)}>
                <EmptyState visual={RankingIcon}>
                  <EmptyStateCopy>
                    <EmptyStateTitle>{t("standings.empty.title")}</EmptyStateTitle>
                    <EmptyStateDescription>
                      {t("standings.empty.description")}
                    </EmptyStateDescription>
                  </EmptyStateCopy>
                  {state.canViewEncounters ? (
                    <EmptyStateActions>
                      <Button
                        dense
                        render={
                          <Link
                            params={{ orgId: organizationId, competitionId }}
                            to="/orgs/$orgId/competitions/$competitionId/encounters"
                          />
                        }
                        role="link"
                      >
                        {t("standings.empty.action")}
                      </Button>
                    </EmptyStateActions>
                  ) : null}
                </EmptyState>
              </div>
            );
          default: {
            const exhaustive: never = state;
            return exhaustive;
          }
        }
      })()}
    </PageScaffold>
  );
}
