"use client";

import { ChartBarIcon } from "@phosphor-icons/react";
import { PlayerStatsReady } from "./player-competition-stats-ready.tsx";
import type { GetMyStatisticsResponse, PlayerPersonalStatsDto } from "@futrob/api-contracts";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  LoadingIndicator,
  EmptyState,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateTitle,
  Skeleton,
} from "@futrob/ui";
import { media } from "@futrob/ui/styles/media.stylex";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { PageScaffold, type PageBreadcrumbItem } from "@/shared/presentation/page-scaffold.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { useMyStatisticsQuery } from "./statistics-queries.ts";

const styles = stylex.create({
  stack: {
    display: "flex",
    flexDirection: "column",
    gap: "2rem",
    minWidth: 0,
  },
  loading: {
    display: "flex",
    flexDirection: "column",
    gap: "1rem",
  },
  loadingSummary: { height: { default: "11rem", [media.lg]: "7rem" } },
  loadingRow: { height: "3rem" },
});

type RefreshFailure = { readonly retry: () => void };

export type PlayerCompetitionStatsView =
  | { readonly kind: "loading" }
  | { readonly kind: "error"; readonly retry: () => void }
  | { readonly kind: "empty"; readonly refreshFailed: RefreshFailure | null }
  | {
      readonly kind: "ready";
      readonly stats: PlayerPersonalStatsDto;
      readonly refreshFailed: RefreshFailure | null;
    };

function playerCompetitionStatsView(input: {
  readonly data: GetMyStatisticsResponse | undefined;
  readonly isError: boolean;
  readonly refetch: () => Promise<void>;
}): PlayerCompetitionStatsView {
  const retry = () => {
    void input.refetch();
  };
  const refreshFailed = input.isError ? { retry } : null;
  const statistics = input.data?.statistics;
  if (input.data && statistics) {
    return { kind: "ready", stats: statistics, refreshFailed };
  }
  if (input.data) {
    return { kind: "empty", refreshFailed };
  }
  if (input.isError) {
    return { kind: "error", retry };
  }
  return { kind: "loading" };
}

export function PlayerCompetitionStatsPage({
  competitionId,
  breadcrumb,
}: {
  readonly competitionId: string;
  readonly breadcrumb?: readonly PageBreadcrumbItem[];
}) {
  const query = useMyStatisticsQuery({ competitionId });
  return (
    <PlayerCompetitionStatsPageView
      key={competitionId}
      breadcrumb={breadcrumb}
      view={playerCompetitionStatsView({
        data: query.data,
        isError: query.isError,
        refetch: async () => {
          await query.refetch();
        },
      })}
    />
  );
}

export function PlayerCompetitionStatsPageView({
  view,
  breadcrumb,
}: {
  readonly breadcrumb?: readonly PageBreadcrumbItem[];
  readonly view: PlayerCompetitionStatsView;
}) {
  const { t } = useI18n();
  if (view.kind === "ready")
    return (
      <PlayerStatsReady breadcrumb={breadcrumb} key={view.stats.playerProfileId} view={view} />
    );
  return (
    <PageScaffold breadcrumb={breadcrumb} page="competitionPlayer.stats">
      <PlayerCompetitionStatsBody t={t} view={view} />
    </PageScaffold>
  );
}

function PlayerCompetitionStatsBody({
  t,
  view,
}: {
  readonly t: Translator;
  readonly view: Exclude<PlayerCompetitionStatsView, { kind: "ready" }>;
}) {
  switch (view.kind) {
    case "loading":
      return <StatsLoading t={t} />;
    case "error":
      return <RetryAlert message={t("player.statistics.error")} retry={view.retry} t={t} />;
    case "empty":
      return (
        <div {...applyStyles(styles.stack)}>
          {view.refreshFailed ? (
            <RetryAlert
              message={t("player.competitionStats.refreshFailed")}
              retry={view.refreshFailed.retry}
              t={t}
              variant="warning"
            />
          ) : null}
          <OfficialStatsEmpty t={t} />
        </div>
      );
    default: {
      const exhaustive: never = view;
      return exhaustive;
    }
  }
}

function OfficialStatsEmpty({ t }: { readonly t: Translator }) {
  return (
    <EmptyState visual={ChartBarIcon}>
      <EmptyStateCopy>
        <EmptyStateTitle>{t("player.competitionStats.emptyTitle")}</EmptyStateTitle>
        <EmptyStateDescription>
          {t("player.competitionStats.emptyDescription")}
        </EmptyStateDescription>
      </EmptyStateCopy>
    </EmptyState>
  );
}

function StatsLoading({ t }: { readonly t: Translator }) {
  return (
    <section
      aria-busy="true"
      aria-label={t("player.statistics.loading")}
      {...applyStyles(styles.loading)}
    >
      <LoadingIndicator label={t("player.statistics.loading")} />
      <Skeleton {...applyStyles(styles.loadingSummary)} />
      <Skeleton {...applyStyles(styles.loadingRow)} />
      <Skeleton {...applyStyles(styles.loadingRow)} />
      <Skeleton {...applyStyles(styles.loadingRow)} />
      <Skeleton {...applyStyles(styles.loadingRow)} />
    </section>
  );
}
