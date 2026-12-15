"use client";

import { useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { media } from "@futrob/ui/styles/media.stylex";
import { PulseIcon } from "@phosphor-icons/react";
import * as stylex from "@stylexjs/stylex";
import type { ActivityEntryDto } from "@futrob/api-contracts";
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
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@futrob/ui";
import { FutrobApiError } from "@futrob/sdk";
import { AccessDeniedState } from "@/shared/presentation/access-denied-state.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { ActivityFeedList, ActivityFeedSkeleton } from "./activity-feed-list.tsx";
import {
  activityFilters,
  matchesActivityFilter,
  matchesOrganizationActivityFilter,
  organizationActivityFilters,
  type ActivityFilter,
  type OrganizationActivityFilter,
} from "./activity-filters.ts";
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

interface OrganizationFilters {
  readonly organizationId?: string;
  readonly filter: OrganizationActivityFilter;
  readonly onFilterChange: (filter: OrganizationActivityFilter) => void;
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

type SpaceConfig =
  | { readonly kind: "player"; readonly filters: PlayerFilters }
  | { readonly kind: "organization"; readonly filters: OrganizationFilters };

function FeedBody({
  space,
  onReset,
  state,
  now = new Date(),
}: {
  readonly space: SpaceConfig;
  readonly onReset: () => void;
  readonly state: OrganizationActivityPageState;
  readonly now?: Date;
}) {
  const { t } = useI18n();
  const isPlayer = space.kind === "player";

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
        <AccessDeniedState
          description={t(
            isPlayer ? "activity.personal.forbidden" : "activity.page.forbidden.description",
          )}
          exit={
            isPlayer
              ? {
                  label: t("notFound.visitor.action"),
                  link: <Link to="/player" />,
                }
              : space.filters.organizationId
                ? {
                    label: t("common.backToOrganization"),
                    link: (
                      <Link params={{ orgId: space.filters.organizationId }} to="/orgs/$orgId" />
                    ),
                  }
                : {
                    label: t("notFound.visitor.action"),
                    link: <Link to="/orgs" />,
                  }
          }
          title={t("activity.page.forbidden.title")}
        />
      );
    case "error":
      return <RetryAlert message={t("activity.error")} retry={state.retry} t={t} />;
    case "success": {
      const filtered = space.filters.filter !== "all";
      const activities = filtered
        ? state.activities.filter((entry) =>
            space.kind === "player"
              ? matchesActivityFilter(entry, space.filters.filter, now)
              : matchesOrganizationActivityFilter(entry, space.filters.filter, now),
          )
        : state.activities;
      const isActionEmpty = !isPlayer && space.filters.filter === "action";

      if (!activities.length && !state.hasMore && !state.retry) {
        return (
          <EmptyState>
            <EmptyStateIcon>
              <PulseIcon aria-hidden />
            </EmptyStateIcon>
            <EmptyStateCopy>
              <EmptyStateTitle>
                {t(
                  isActionEmpty
                    ? "activity.org.filter.emptyAction"
                    : filtered
                      ? "activity.filter.empty"
                      : "activity.page.empty.title",
                )}
              </EmptyStateTitle>
              {isActionEmpty ? (
                <EmptyStateDescription>
                  {t("activity.org.filter.emptyActionDescription")}
                </EmptyStateDescription>
              ) : !filtered ? (
                <EmptyStateDescription>
                  {t(isPlayer ? "activity.personal.empty" : "activity.page.empty.description")}
                </EmptyStateDescription>
              ) : null}
            </EmptyStateCopy>
            {filtered ? (
              <Button variant="outline" onClick={onReset}>
                {t("activity.recent.viewAll")}
              </Button>
            ) : isPlayer ? (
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
                grouped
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
  organization,
  state,
  now = new Date(),
}: {
  readonly player?: PlayerFilters;
  readonly organization?: OrganizationFilters;
  readonly state: OrganizationActivityPageState;
  readonly now?: Date;
}) {
  const { t } = useI18n();
  const [localOrgFilter, setLocalOrgFilter] = useState<OrganizationActivityFilter>("all");
  const allTab = useRef<HTMLButtonElement>(null);

  const space: SpaceConfig = player
    ? { kind: "player", filters: player }
    : {
        kind: "organization",
        filters: organization ?? { filter: localOrgFilter, onFilterChange: setLocalOrgFilter },
      };

  const resetToAll = () => {
    if (space.kind === "player") {
      space.filters.onFilterChange("all");
    } else {
      space.filters.onFilterChange("all");
    }
    allTab.current?.focus();
  };

  const content = <FeedBody now={now} onReset={resetToAll} space={space} state={state} />;

  return (
    <main {...applyStyles(styles.main)}>
      <PageHeader>
        <PageHeaderTitle>{t("activity.page.title")}</PageHeaderTitle>
        <PageHeaderDescription>
          {t(
            space.kind === "player" ? "activity.personal.description" : "activity.page.description",
          )}
        </PageHeaderDescription>
      </PageHeader>
      {space.kind === "player" ? (
        <Tabs
          variant="pills"
          value={space.filters.filter}
          onValueChange={(value) => {
            const next = activityFilters.find((option) => option === value);
            if (next) space.filters.onFilterChange(next);
          }}
        >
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
              {filter === space.filters.filter ? content : null}
            </TabsContent>
          ))}
        </Tabs>
      ) : (
        <Tabs
          variant="pills"
          value={space.filters.filter}
          onValueChange={(value) => {
            const next = organizationActivityFilters.find((option) => option === value);
            if (next) space.filters.onFilterChange(next);
          }}
        >
          <TabsList aria-label={t("activity.filter.label")} className={styles.tabs}>
            {organizationActivityFilters.map((filter) => (
              <TabsTrigger
                ref={filter === "all" ? allTab : undefined}
                key={filter}
                value={filter}
                className={styles.trigger}
              >
                {t(`activity.org.filter.${filter}`)}
              </TabsTrigger>
            ))}
          </TabsList>
          {organizationActivityFilters.map((filter) => (
            <TabsContent key={filter} value={filter}>
              {filter === space.filters.filter ? content : null}
            </TabsContent>
          ))}
        </Tabs>
      )}
    </main>
  );
}

function ActivityPage({
  source,
  player,
  organization,
}: {
  readonly source: ActivityFeedSource;
  readonly player?: PlayerFilters;
  readonly organization?: OrganizationFilters;
}) {
  const onlyPending = player ? player.filter === "pending" : organization?.filter === "action";
  const query = useActivityFeedQuery(source, onlyPending);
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
  return <OrganizationActivityPageView organization={organization} player={player} state={state} />;
}

export function OrganizationActivityPage({
  organizationId,
  filter,
  onFilterChange,
}: {
  readonly organizationId: string;
  readonly filter?: OrganizationActivityFilter;
  readonly onFilterChange?: (filter: OrganizationActivityFilter) => void;
}) {
  const [localFilter, setLocalFilter] = useState<OrganizationActivityFilter>("all");
  const activeFilter = filter ?? localFilter;
  const handleFilterChange = onFilterChange ?? setLocalFilter;

  return (
    <ActivityPage
      organization={{
        organizationId,
        filter: activeFilter,
        onFilterChange: handleFilterChange,
      }}
      source={{ kind: "organization", organizationId }}
    />
  );
}

export function PlayerActivityPage(player: PlayerFilters) {
  return <ActivityPage player={player} source={{ kind: "mine" }} />;
}
