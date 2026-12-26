"use client";

import { useState } from "react";
import { RankingUnavailable } from "./competition-rankings-unavailable.tsx";
import type {
  GetCompetitionRankingsResponse,
  RankingKindDto,
  RankingSnapshotDto,
} from "@futrob/api-contracts";
import { competitionRankingTeamIds, type RankingRowFilters } from "@futrob/sdk";
import { STATISTICS_PERMISSION } from "@futrob/statistics";
import {
  applyStyles,
  EmptyState,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateTitle,
  Tabs,
  TabsContent,
  TabsIndicator,
  TabsList,
  TabsTrigger,
} from "@futrob/ui";
import { LoadingStatus } from "@/shared/presentation/loading-status.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import {
  RankingIcon,
  SoccerBallIcon,
  TargetIcon,
  StarIcon,
  MedalIcon,
  HandPalmIcon,
} from "@phosphor-icons/react";
import {
  RankingComparison,
  useRankingComparison,
  type RankingComparisonControls,
} from "./competition-rankings-comparison.tsx";
import { useEffectivePermissions } from "@/shared/presentation/query/use-effective-permissions.ts";
import { styles } from "./competition-rankings-page.styles.ts";
import { useCompetitionRankingsQuery, useRankingNames } from "./competition-rankings-queries.ts";
import { DataSourceNotice } from "../data-source-notice.tsx";
import { RankingPlayerDetail } from "./competition-rankings-player-detail.tsx";
import { RankingHeader, RankingMeta } from "./competition-rankings-summary.tsx";
import {
  RankingTable,
  type RankingFilterControls,
  type RankingSelection,
} from "./competition-rankings-table.tsx";
import { CompetitionRankingsSkeleton } from "./competition-rankings-skeleton.tsx";
import {
  RANKING_KIND_COPY,
  RANKING_KINDS,
  isRankingAvailable,
  rankingFormatters,
  rankingNamesFromSnapshots,
  rankingNamesOf,
  selectRankingSnapshot,
  type RankingFormatters,
  type RankingNamesState,
} from "./competition-rankings-view.ts";
import { useRankingDetailHost, type RankingDetailHost } from "./competition-rankings-viewport.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";

type Scope = { readonly organizationId: string; readonly competitionId: string };

export type CompetitionRankingsState =
  | { readonly kind: "loading" }
  | { readonly kind: "forbidden" }
  | { readonly kind: "not_found" }
  | { readonly kind: "error"; readonly retry: () => void }
  | {
      readonly kind: "ready";
      readonly data: GetCompetitionRankingsResponse;
      readonly names: RankingNamesState;
      /** Set when a refresh failed: the last loaded rankings stay visible. */
      readonly refreshRetry: (() => void) | null;
    };

const RANKINGS_PERMISSIONS = [STATISTICS_PERMISSION.read] as const;

type KindSelection = {
  readonly rankingKind: RankingKindDto;
  readonly onRankingKindChange: (kind: RankingKindDto) => void;
};

export function CompetitionRankingsRoute(props: Scope & KindSelection) {
  const { organizationId, competitionId } = props;
  const access = useEffectivePermissions({ organizationId, competitionId }, RANKINGS_PERMISSIONS);
  const ready = access.capability.status === "ready";
  const canRead = ready && access.allowed.has(STATISTICS_PERMISSION.read);

  const query = useCompetitionRankingsQuery(organizationId, competitionId, canRead);
  const loaded = query.data?.kind === "loaded" ? query.data.data : null;
  const serverNames = loaded ? rankingNamesFromSnapshots(loaded) : null;
  // Fallback for older API payloads without server-resolved names: read each Team's roster.
  const teamIds = loaded && serverNames === null ? competitionRankingTeamIds(loaded) : [];
  const fallbackNames = useRankingNames(
    organizationId,
    competitionId,
    teamIds,
    canRead && serverNames === null,
  );
  const names = serverNames ?? fallbackNames;

  const state: CompetitionRankingsState = (() => {
    if (access.capability.status === "unavailable") {
      return { kind: "error", retry: () => void access.query.refetch() };
    }
    if (access.capability.status === "loading") return { kind: "loading" };
    if (!canRead) return { kind: "forbidden" };
    if (query.data?.kind === "refused") return { kind: query.data.reason };
    if (loaded) {
      return {
        kind: "ready",
        data: loaded,
        names,
        refreshRetry: query.isError ? () => void query.refetch() : null,
      };
    }
    if (query.isError) return { kind: "error", retry: () => void query.refetch() };
    return { kind: "loading" };
  })();

  return <CompetitionRankingsPageView {...props} state={state} />;
}

export function CompetitionRankingsPageView({
  competitionId,
  organizationId,
  rankingKind,
  onRankingKindChange,
  state,
}: Scope & KindSelection & { readonly state: CompetitionRankingsState }) {
  const { locale, t } = useI18n();
  const formatters = rankingFormatters(
    locale,
    state.kind === "ready" ? state.data.dataSource : undefined,
  );
  const isLoading = state.kind === "loading";
  const loadingMessage = isLoading ? t("competition.rankings.loading") : "";

  return (
    <main {...applyStyles(styles.content)}>
      <RankingHeader
        snapshot={
          state.kind === "ready" && isRankingAvailable(state.data, rankingKind)
            ? selectRankingSnapshot(state.data, rankingKind)
            : null
        }
        formatters={formatters}
        t={t}
      />
      <LoadingStatus message={loadingMessage} />
      <div aria-busy={isLoading || undefined} {...applyStyles(styles.content)}>
        {(() => {
          switch (state.kind) {
            case "loading":
              return <CompetitionRankingsSkeleton rankingKind={rankingKind} t={t} />;
            case "error":
              return (
                <RetryAlert message={t("competition.rankings.error")} retry={state.retry} t={t} />
              );
            case "forbidden":
            case "not_found":
              return (
                <RankingUnavailable
                  reason={state.kind}
                  organizationId={organizationId}
                  competitionId={competitionId}
                  t={t}
                />
              );
            case "ready":
              return (
                <>
                  {state.refreshRetry ? (
                    <RetryAlert
                      message={t("competition.rankings.refreshError")}
                      retry={state.refreshRetry}
                      t={t}
                    />
                  ) : null}
                  <DataSourceNotice
                    manual={state.data.dataSource?.resultSource === "manual"}
                    metrics={state.data.dataSource?.unavailableMetrics}
                  />
                  {state.data.rankings.length === 0 ? (
                    <RankingEmptyState variant="notComputed" t={t} />
                  ) : (
                    <RankingTabs
                      key={competitionId}
                      data={state.data}
                      formatters={formatters}
                      names={state.names}
                      onRankingKindChange={onRankingKindChange}
                      rankingKind={rankingKind}
                      t={t}
                    />
                  )}
                </>
              );
            default: {
              const exhaustive: never = state;
              return exhaustive;
            }
          }
        })()}
      </div>
    </main>
  );
}

const icons = {
  scorer: SoccerBallIcon,
  assister: TargetIcon,
  rating: StarIcon,
  mvp: MedalIcon,
  goalkeeper: HandPalmIcon,
};
function RankingTabs({
  data,
  formatters,
  names,
  onRankingKindChange,
  rankingKind,
  t,
}: KindSelection & {
  readonly data: GetCompetitionRankingsResponse;
  readonly formatters: RankingFormatters;
  readonly names: RankingNamesState;
  readonly t: Translator;
}) {
  // Selection and filters outlive a tab change: the detail compares one player across kinds.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filters, setFilters] = useState<RankingRowFilters>({ query: "", teamId: null });
  const host = useRankingDetailHost();
  const comparison = useRankingComparison(data, rankingKind);
  const selection: RankingSelection = {
    selectedId:
      selectedId &&
      data.rankings.some((snapshot) =>
        snapshot.rows.some((row) => row.playerProfileId === selectedId),
      )
        ? selectedId
        : null,
    onSelect: setSelectedId,
  };
  const filterControls: RankingFilterControls = {
    filters,
    onFiltersChange: setFilters,
    teams: [...rankingNamesOf(names).teams]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, t.locale)),
  };
  return (
    <>
      <Tabs
        className={styles.tabs}
        onValueChange={(value) => {
          const next = RANKING_KINDS.find((kind) => kind === value);
          if (next) onRankingKindChange(next);
        }}
        value={rankingKind}
      >
        <TabsList
          moreLabel={t("common.more")}
          aria-label={t("competition.rankings.kinds")}
          className={styles.tabList}
        >
          {RANKING_KINDS.map((kind) => {
            const Icon = icons[kind];
            return (
              <TabsTrigger className={styles.tab} key={kind} value={kind}>
                <Icon aria-hidden size={16} {...applyStyles(styles.tabIcon)} />
                {t(RANKING_KIND_COPY[kind].tab)}
              </TabsTrigger>
            );
          })}
          <TabsIndicator />
        </TabsList>
        {RANKING_KINDS.map((kind) => (
          <TabsContent className={styles.panel} key={kind} value={kind}>
            <KindPanel
              comparison={comparison}
              data={data}
              filterControls={filterControls}
              formatters={formatters}
              host={host}
              kind={kind}
              names={names}
              selection={selection}
              snapshot={isRankingAvailable(data, kind) ? selectRankingSnapshot(data, kind) : null}
              t={t}
            />
          </TabsContent>
        ))}
      </Tabs>
      {host === "aside" ? null : (
        <RankingPlayerDetail
          data={data}
          formatters={formatters}
          host={host}
          kind={rankingKind}
          names={names}
          onClose={() => setSelectedId(null)}
          selectedId={selectedId}
          t={t}
        />
      )}
    </>
  );
}

function KindPanel({
  comparison,
  data,
  filterControls,
  formatters,
  host,
  kind,
  names,
  selection,
  snapshot,
  t,
}: {
  readonly data: GetCompetitionRankingsResponse;
  readonly comparison: RankingComparisonControls;
  readonly filterControls: RankingFilterControls;
  readonly formatters: RankingFormatters;
  readonly host: RankingDetailHost;
  readonly kind: RankingKindDto;
  readonly names: RankingNamesState;
  readonly selection: RankingSelection;
  readonly snapshot: RankingSnapshotDto | null;
  readonly t: Translator;
}) {
  const rows = snapshot?.rows.length ?? 0;
  // On wide screens the detail stays beside any kind while a player is selected: an empty or
  // not yet computed kind still shows where the player stands in the others.
  const aside =
    host === "aside" && selection.selectedId !== null ? (
      <RankingPlayerDetail
        data={data}
        formatters={formatters}
        host="aside"
        kind={kind}
        names={names}
        onClose={() => selection.onSelect(null)}
        selectedId={selection.selectedId}
        t={t}
      />
    ) : null;
  const main = (() => {
    if (!isRankingAvailable(data, kind)) return <RankingEmptyState variant="notMeasured" t={t} />;
    if (!snapshot) return <RankingEmptyState variant="notComputed" t={t} />;
    if (rows === 0) return <RankingEmptyState variant="empty" t={t} />;
    return (
      <RankingTable
        comparison={comparison && comparison.players.size > 2 ? comparison : null}
        key={kind}
        filterControls={filterControls}
        formatters={formatters}
        kind={kind}
        names={names}
        selection={selection}
        snapshot={snapshot}
        t={t}
      />
    );
  })();
  return (
    <>
      {snapshot && rows > 0 && comparison ? (
        <RankingComparison
          comparison={comparison}
          data={data}
          kind={kind}
          formatters={formatters}
          names={names}
          t={t}
        />
      ) : null}
      {snapshot ? (
        <RankingMeta formatters={formatters} snapshot={snapshot} names={names} t={t} />
      ) : null}
      {aside ? (
        <div {...applyStyles(styles.workspace)}>
          <div {...applyStyles(styles.workspaceMain)}>{main}</div>
          {aside}
        </div>
      ) : (
        main
      )}
    </>
  );
}

function RankingEmptyState({
  t,
  variant,
}: {
  readonly t: Translator;
  readonly variant: "empty" | "notComputed" | "notMeasured";
}) {
  return (
    <EmptyState visual={RankingIcon}>
      <EmptyStateCopy>
        <EmptyStateTitle>{t(`competition.rankings.${variant}.title`)}</EmptyStateTitle>
        <EmptyStateDescription>
          {t(`competition.rankings.${variant}.description`)}
        </EmptyStateDescription>
      </EmptyStateCopy>
    </EmptyState>
  );
}
