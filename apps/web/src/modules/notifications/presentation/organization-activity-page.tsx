"use client";

import { useRef } from "react";
import { Link } from "@tanstack/react-router";
import { media } from "@futrob/ui/styles/media.stylex";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { activityFilters, matchesActivityFilter, type ActivityFilter } from "./activity-filters.ts";
import type { ActivityEntryDto } from "@futrob/api-contracts";
import { LockSimpleIcon, PulseIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import {
  applyStyles,
  Button,
  Caption,
  Card,
  CardContent,
  EmptyState,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
  PageHeader,
  PageHeaderDescription,
  PageHeaderTitle,
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@futrob/ui";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { FutrobApiError } from "@futrob/sdk";
import { ActivityFeedList, ActivityFeedSkeleton } from "./activity-feed-list.tsx";
import { useActivityFeedQuery } from "./activity-queries.ts";
import type { ActivityFeedSource } from "./activity-sources.ts";

const styles = stylex.create({
  main: {
    display: "flex",
    width: "100%",
    minWidth: 0,
    flexDirection: "column",
    gap: "1.5rem",
  },
  content: {
    display: "flex",
    flexDirection: "column",
    gap: "1rem",
    padding: "1.25rem",
  },
  footer: {
    display: "flex",
    justifyContent: "center",
  },
  tabs: {
    display: { default: "inline-flex", [media.maxSm]: "grid" },
    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
    width: { default: "fit-content", [media.maxSm]: "100%" },
    height: "auto",
  },
  trigger: { minWidth: "var(--control-height-touch)", minHeight: "var(--control-height-touch)" },
});

interface PlayerFilters {
  readonly filter: ActivityFilter;
  readonly onFilterChange: (filter: ActivityFilter) => void;
}

export type OrganizationActivityPageState =
  | { readonly status: "pending" }
  | { readonly status: "forbidden" }
  | { readonly status: "error"; readonly retry: () => void }
  | {
      readonly status: "success";
      readonly activities: readonly ActivityEntryDto[];
      readonly hasMore: boolean;
      readonly loadingMore: boolean;
      readonly retry?: () => void;
      readonly loadMore: () => void;
    };

function FeedBody({
  filter,
  onReset,
  state,
  now = new Date(),
}: {
  readonly filter?: ActivityFilter;
  readonly onReset: () => void;
  readonly state: OrganizationActivityPageState;
  readonly now?: Date;
}) {
  const { t } = useI18n();
  switch (state.status) {
    case "pending":
      return (
        <Card>
          <CardContent className={styles.content}>
            <ActivityFeedSkeleton rows={8} />
          </CardContent>
        </Card>
      );
    case "forbidden":
      return (
        <EmptyState>
          <EmptyStateIcon>
            <LockSimpleIcon aria-hidden />
          </EmptyStateIcon>
          <EmptyStateCopy>
            <EmptyStateTitle>{t("activity.page.forbidden.title")}</EmptyStateTitle>
            <EmptyStateDescription>
              {t(filter ? "activity.personal.forbidden" : "activity.page.forbidden.description")}
            </EmptyStateDescription>
          </EmptyStateCopy>
          {filter ? (
            <Button role="link" render={<Link to="/player" />}>
              {t("notFound.visitor.action")}
            </Button>
          ) : null}
        </EmptyState>
      );
    case "error":
      return <RetryAlert message={t("activity.error")} retry={state.retry} t={t} />;
    case "success": {
      const filtered = filter && filter !== "all";
      const activities = filtered
        ? state.activities.filter((entry) => matchesActivityFilter(entry, filter, now))
        : state.activities;
      if (!activities.length && !state.hasMore && !state.retry) {
        return (
          <EmptyState>
            <EmptyStateIcon>
              <PulseIcon aria-hidden />
            </EmptyStateIcon>
            <EmptyStateCopy>
              <EmptyStateTitle>
                {t(filtered ? "activity.filter.empty" : "activity.page.empty.title")}
              </EmptyStateTitle>
              {!filtered ? (
                <EmptyStateDescription>
                  {t(filter ? "activity.personal.empty" : "activity.page.empty.description")}
                </EmptyStateDescription>
              ) : null}
            </EmptyStateCopy>
            {filtered ? (
              <Button variant="outline" onClick={onReset}>
                {t("activity.recent.viewAll")}
              </Button>
            ) : filter ? (
              <Button role="link" render={<Link to="/player/competitions/explore" />}>
                {t("player.home.cta.exploreCompetitions")}
              </Button>
            ) : null}
          </EmptyState>
        );
      }
      return (
        <Card>
          <CardContent className={styles.content}>
            {activities.length ? (
              <ActivityFeedList
                label={t("activity.page.title")}
                activities={activities}
                grouped={Boolean(filter)}
                now={now}
              />
            ) : !state.retry ? (
              <Caption>{t("activity.filter.noLoaded")}</Caption>
            ) : null}
            {state.retry ? (
              <RetryAlert
                message={t("activity.error")}
                retry={state.retry}
                t={t}
                variant="warning"
              />
            ) : state.hasMore ? (
              <div {...applyStyles(styles.footer)}>
                <Button
                  aria-busy={state.loadingMore || undefined}
                  disabled={state.loadingMore}
                  onClick={state.loadMore}
                  variant="outline"
                >
                  {state.loadingMore ? t("activity.page.loadingMore") : t("activity.page.loadMore")}
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      );
    }
  }
}

export function OrganizationActivityPageView({
  player,
  state,
  now = new Date(),
}: {
  readonly player?: PlayerFilters;
  readonly state: OrganizationActivityPageState;
  readonly now?: Date;
}) {
  const { t } = useI18n();
  const allTab = useRef<HTMLButtonElement>(null);
  const content = (
    <FeedBody
      filter={player?.filter}
      onReset={() => {
        player?.onFilterChange("all");
        allTab.current?.focus();
      }}
      now={now}
      state={state}
    />
  );
  return (
    <main {...applyStyles(styles.main)}>
      <PageHeader>
        <PageHeaderTitle>{t("activity.page.title")}</PageHeaderTitle>
        <PageHeaderDescription>
          {t(player ? "activity.personal.description" : "activity.page.description")}
        </PageHeaderDescription>
      </PageHeader>
      {player ? (
        <Tabs variant="pills" value={player.filter} onValueChange={player.onFilterChange}>
          <TabsList aria-label={t("activity.filter.label")} className={styles.tabs}>
            {activityFilters.map((filter) => (
              <TabsTrigger
                ref={filter === "all" ? allTab : undefined}
                key={filter}
                value={filter}
                className={styles.trigger}
              >
                {t(`activity.filter.${filter}`)}
              </TabsTrigger>
            ))}
          </TabsList>
          {activityFilters.map((filter) => (
            <TabsContent key={filter} value={filter}>
              {filter === player.filter ? content : null}
            </TabsContent>
          ))}
        </Tabs>
      ) : (
        content
      )}
    </main>
  );
}

function ActivityPage({
  source,
  player,
}: {
  readonly source: ActivityFeedSource;
  readonly player?: PlayerFilters;
}) {
  const query = useActivityFeedQuery(source, player?.filter === "pending");
  let state: OrganizationActivityPageState;
  if (query.isPending) {
    state = { status: "pending" };
  } else if (query.error instanceof FutrobApiError && [401, 403].includes(query.error.status)) {
    state = { status: "forbidden" };
  } else if (!query.data) {
    state = { status: "error", retry: () => void query.refetch() };
  } else {
    state = {
      status: "success",
      retry: query.isError
        ? () => void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())
        : undefined,
      activities: query.data.pages.flatMap((page) => page.activities),
      hasMore: query.hasNextPage,
      loadingMore: query.isFetchingNextPage,
      loadMore: () => void query.fetchNextPage(),
    };
  }
  return <OrganizationActivityPageView player={player} state={state} />;
}

export function OrganizationActivityPage({ organizationId }: { readonly organizationId: string }) {
  return <ActivityPage source={{ kind: "organization", organizationId }} />;
}

export function PlayerActivityPage(player: PlayerFilters) {
  return <ActivityPage player={player} source={{ kind: "mine" }} />;
}
