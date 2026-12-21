"use client";

import { LoadMore } from "@/shared/presentation/pagination/load-more.tsx";
import { useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { Link } from "@tanstack/react-router";

import { PulseIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Button,
  Caption,
  LoadingIndicator,
  EmptyState,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateTitle,
  PageHeader,
  PageHeaderTitle,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@futrob/ui";
import { AccessDeniedState } from "@/shared/presentation/access-denied-state.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { useExpiryRefresh } from "@/shared/presentation/use-expiry-refresh.ts";
import { ActivityTimeline, TimelineSkeleton } from "./player-activity-timeline.tsx";
import { styles as playerStyles } from "./player-activity-timeline.styles.ts";
import {
  InlineConnection,
  useConnectionInterrupted,
} from "@/shared/presentation/connection/connection-scope.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";

import { activityFilters, matchesActivityFilter, type ActivityFilter } from "./activity-filters.ts";
import {
  activityFeedOptions,
  activityConnectionRead,
  useActivityFeedState,
  type ActivityFeedState,
} from "./activity-queries.ts";

const styles = stylex.create({
  main: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    flexDirection: "column",
    gap: "1.5rem",
  },
});

interface PlayerFilters {
  readonly filter: ActivityFilter;
  readonly onFilterIntent?: (filter: ActivityFilter) => void;
  readonly onFilterChange: (filter: ActivityFilter) => void;
}

function FeedBody({
  filter,
  onReset,
  state,
  now = new Date(),
}: {
  readonly filter: ActivityFilter;
  readonly onReset: () => void;
  readonly state: ActivityFeedState;
  readonly now?: Date;
}) {
  const { t } = useI18n();
  const interrupted = useConnectionInterrupted();
  switch (state.status) {
    case "pending":
      if (interrupted) return null;
      return (
        <>
          <LoadingIndicator label={t("activity.competition.loading")} />
          <TimelineSkeleton />
        </>
      );
    case "forbidden":
      return (
        <AccessDeniedState
          description={t("activity.personal.forbidden")}
          exit={{ label: t("notFound.visitor.action"), link: <Link to="/player" /> }}
          title={t("activity.page.forbidden.title")}
        />
      );
    case "error":
      return null;
    case "success": {
      const filtered = filter !== "all";
      const activities = state.activities.filter((entry) =>
        matchesActivityFilter(entry, filter, now),
      );
      if (!activities.length && !state.hasMore && !state.retry && !state.retryRefresh) {
        return (
          <EmptyState visual={filtered ? "filtered" : PulseIcon}>
            <EmptyStateCopy>
              <EmptyStateTitle>
                {t(filtered ? "activity.filter.empty" : "activity.page.empty.title")}
              </EmptyStateTitle>
              {!filtered ? (
                <EmptyStateDescription>{t("activity.personal.empty")}</EmptyStateDescription>
              ) : null}
            </EmptyStateCopy>
            {filtered ? (
              <Button dense variant="outline" onClick={onReset}>
                {t("activity.recent.viewAll")}
              </Button>
            ) : (
              <Button dense role="link" render={<Link to="/player/competitions/explore" />}>
                {t("player.home.cta.exploreCompetitions")}
              </Button>
            )}
          </EmptyState>
        );
      }

      const results = (
        <>
          {activities.length ? (
            <ActivityTimeline activities={activities} now={now} />
          ) : !state.retry && !state.retryRefresh ? (
            <Caption>{t("activity.filter.noLoaded")}</Caption>
          ) : null}
          {state.retry ? (
            <RetryAlert message={t("activity.error")} retry={state.retry} t={t} variant="warning" />
          ) : !state.retryRefresh && (state.hasMore || state.hasLoadedMore) ? (
            <LoadMore
              subtle
              label={t("activity.page.loadMore")}
              loadingLabel={t("activity.page.loadingMore")}
              summary={t("pagination.events", { count: state.activities.length })}
              loading={state.loadingMore}
              finished={!state.hasMore}
              onLoad={state.loadMore}
            />
          ) : null}
        </>
      );
      return <div {...applyStyles(playerStyles.timeline)}>{results}</div>;
    }
  }
}

export function PlayerActivityPageView({
  player,
  state,
  now,
}: {
  readonly player: PlayerFilters;
  readonly state: ActivityFeedState;
  readonly now: Date;
}) {
  const { t } = useI18n();
  const allTab = useRef<HTMLButtonElement>(null);

  const resetToAll = () => {
    player.onFilterChange("all");
    allTab.current?.focus();
  };

  const content = <FeedBody now={now} onReset={resetToAll} filter={player.filter} state={state} />;

  return (
    <main {...applyStyles(styles.main, playerStyles.player)}>
      <Tabs
        variant="pills"
        value={player.filter}
        onValueChange={(value) => {
          const next = activityFilters.find((option) => option === value);
          if (next) player.onFilterChange(next);
        }}
      >
        <PageHeader className={playerStyles.header}>
          <PageHeaderTitle>{t("activity.page.title")}</PageHeaderTitle>
          <TabsList
            moreLabel={t("common.more")}
            aria-label={t("activity.filter.label")}
            className={playerStyles.filters}
          >
            {activityFilters.map((filter) => (
              <TabsTrigger
                ref={filter === "all" ? allTab : undefined}
                key={filter}
                value={filter}
                onFocus={() => player.onFilterIntent?.(filter)}
                onPointerEnter={(event) => {
                  if (event.pointerType === "mouse") player.onFilterIntent?.(filter);
                }}
              >
                {t(`activity.filter.${filter}`)}
              </TabsTrigger>
            ))}
          </TabsList>
        </PageHeader>
        <InlineConnection read={activityConnectionRead(state, t("activity.error"))} />
        {activityFilters.map((filter) => (
          <TabsContent key={filter} value={filter}>
            {filter === player.filter ? content : null}
          </TabsContent>
        ))}
      </Tabs>
    </main>
  );
}

export function PlayerActivityPage(player: Omit<PlayerFilters, "onFilterIntent">) {
  const client = useQueryClient();
  const state = useActivityFeedState({ kind: "mine" }, player.filter === "pending");
  function onFilterIntent(filter: ActivityFilter) {
    const pending = filter === "pending";
    if (pending === (player.filter === "pending") || state.status !== "success") return;
    const options = activityFeedOptions({ kind: "mine" }, pending);
    // Cached feeds already render immediately. Do not refresh paginated results on hover.
    if (!client.getQueryData(options.queryKey)) void client.prefetchInfiniteQuery(options);
  }
  const now = new Date();
  useExpiryRefresh(now, state.status === "success" ? state.activities : undefined);
  return <PlayerActivityPageView now={now} player={{ ...player, onFilterIntent }} state={state} />;
}
