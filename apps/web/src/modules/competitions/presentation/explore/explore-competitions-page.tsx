"use client";

import { PageHeading } from "@/shared/presentation/page-heading.tsx";
import { LoadMore } from "@/shared/presentation/pagination/load-more.tsx";
import { Link } from "@tanstack/react-router";
import { applyStyles, vis, LoadingIndicator } from "@futrob/ui";
import {
  useExploreCompetitionsInfiniteQuery,
  useMyAccessibleCompetitionsQuery,
} from "@/modules/competitions/presentation/competition-queries.ts";
import { useMyMembershipsQuery } from "@/modules/organizations/presentation/organization-queries.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { ExploreCompetitionCard } from "./explore-competition-card.tsx";
import { ExploreCompetitionsEmpty } from "./explore-competitions-empty.tsx";
import { styles } from "./explore-competitions-page.styles.ts";
import { ExploreCompetitionsSkeleton } from "./explore-competitions-skeleton.tsx";
import { ExploreCompetitionsToolbar } from "./explore-competitions-toolbar.tsx";
import {
  clearedExploreSearch,
  exploreQueryFromSearch,
  hasActiveExploreFilters,
  type ExploreCompetitionsSearch,
} from "./explore-search.ts";
import { exploreViewerRelation } from "./explore-viewer-relation.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { isHttpRefusalError } from "@/shared/presentation/query/scoped-placeholder-data.ts";

export function PlayerCompetitionsExplorePage({
  search,
  onSearchChange,
}: {
  readonly search: ExploreCompetitionsSearch;
  readonly onSearchChange: (next: ExploreCompetitionsSearch) => void;
}) {
  const { t } = useI18n();
  const query = useExploreCompetitionsInfiniteQuery(exploreQueryFromSearch(search));
  const membershipsQuery = useMyMembershipsQuery();
  const accessibleQuery = useMyAccessibleCompetitionsQuery();
  const refused = isHttpRefusalError(query.error);
  const items = refused ? [] : (query.data?.pages.flatMap((page) => page.items) ?? []);
  const total = refused ? undefined : query.data?.pages[0]?.total;
  const nextCursor = refused ? null : (query.data?.pages.at(-1)?.nextCursor ?? null);
  const showSkeleton = !refused && query.isPending && query.data === undefined;
  const moreFailed = query.isFetchNextPageError && items.length > 0;
  const showError = query.isError && !moreFailed;
  const showEmpty = !refused && !query.isPlaceholderData && query.isSuccess && items.length === 0;
  const memberships = isHttpRefusalError(membershipsQuery.error)
    ? []
    : (membershipsQuery.data?.memberships ?? []);
  const accessibleCompetitionIds = isHttpRefusalError(accessibleQuery.error)
    ? []
    : (accessibleQuery.data?.competitions.map((item) => item.competition.id) ?? []);

  return (
    <main {...applyStyles(styles.main)}>
      <div {...applyStyles(styles.header)}>
        <PageHeading
          title={t("player.competitions.explore.title")}
          breadcrumb={[
            {
              label: t("player.competitions.explore.breadcrumb.competitions"),
              link: <Link to="/player/competitions" />,
            },
            { label: t("player.competitions.explore.breadcrumb.explore") },
          ]}
        />
        <span role="status" {...applyStyles(vis.srOnly)}>
          {total !== undefined && !query.isPlaceholderData
            ? t("player.competitions.explore.count", { count: total })
            : null}
        </span>
      </div>

      <div {...applyStyles(styles.body)}>
        <ExploreCompetitionsToolbar
          onSearchChange={onSearchChange}
          search={search}
          t={t}
          total={query.isPlaceholderData ? undefined : total}
        />
        {query.isPlaceholderData ? <LoadingIndicator label={t("player.home.updating")} /> : null}
        {showSkeleton ? <ExploreCompetitionsSkeleton /> : null}
        {showError ? (
          <RetryAlert
            message={t("player.competitions.explore.error")}
            retry={() =>
              void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())
            }
            t={t}
          />
        ) : null}
        {showEmpty ? (
          <ExploreCompetitionsEmpty
            filtered={hasActiveExploreFilters(search)}
            onClear={() => onSearchChange(clearedExploreSearch(search))}
          />
        ) : null}
        {items.length > 0 ? (
          <>
            <div
              aria-busy={query.isPlaceholderData || undefined}
              data-placeholder={query.isPlaceholderData ? "true" : undefined}
              {...applyStyles(styles.grid, query.isPlaceholderData && styles.gridDimmed)}
            >
              {items.map((item) => (
                <ExploreCompetitionCard
                  item={item}
                  key={item.competition.id}
                  relation={exploreViewerRelation({
                    organizationId: item.organization.id,
                    competitionId: item.competition.id,
                    memberships,
                    accessibleCompetitionIds,
                  })}
                />
              ))}
            </div>
            {moreFailed ? (
              <RetryAlert
                variant="warning"
                message={t("pagination.error")}
                retry={() => void query.fetchNextPage()}
                t={t}
              />
            ) : !query.isPlaceholderData &&
              total !== undefined &&
              (nextCursor || (query.data?.pages.length ?? 0) > 1) ? (
              <LoadMore
                label={t("player.competitions.explore.more")}
                summary={t("pagination.competitions", {
                  count: items.length,
                  total,
                })}
                progress={{ value: items.length, total }}
                loading={query.isFetchingNextPage}
                finished={!nextCursor}
                onLoad={() => void query.fetchNextPage()}
              />
            ) : null}
          </>
        ) : null}
      </div>
    </main>
  );
}
