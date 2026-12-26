"use client";

import { LoadMore } from "@/shared/presentation/pagination/load-more.tsx";
import { FilterChoices } from "@/shared/presentation/filters/filter-tabs.tsx";
import { FilterSearch } from "@/shared/presentation/filters/filter-search.tsx";
import type { CompetitionTeamManagementSummaryDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  EmptyState,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateTitle,
  Field,
  typography,
} from "@futrob/ui";
import {
  UsersThreeIcon,
  ArrowUpRightIcon,
  LockSimpleIcon,
  LockSimpleOpenIcon,
} from "@phosphor-icons/react";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { WorkspaceClubCrest } from "@/shared/presentation/club-crest-avatar.tsx";
import { runAction } from "@/shared/presentation/run-action.ts";
import {
  filterCompetitionTeams,
  groupCompetitionTeams,
  summarizeCompetitionTeams,
  type CompetitionTeamsFilter,
  type CompetitionTeamsSummary,
} from "./competition-teams-model.ts";
import type { CompetitionTeamsViewProps } from "./competition-teams-view.tsx";
import { EntryBadge } from "./competition-teams-view-entry.tsx";
import { styles } from "./competition-teams-view-list.styles.ts";
import { TeamListSkeleton } from "./competition-teams-view-skeleton.tsx";

export type TeamListProps = CompetitionTeamsViewProps & {
  readonly query?: string;
  readonly filter?: CompetitionTeamsFilter;
  readonly summary?: CompetitionTeamsSummary;
  readonly onQueryChange?: (query: string) => void;
  readonly onFilterChange?: (filter: CompetitionTeamsFilter) => void;
};

export function TeamList({
  items,
  loadingList,
  onSelectTeam,
  hasMoreTeams,
  hasLoadedMoreTeams,
  loadMoreFailed,
  loadingMoreTeams,
  onLoadMoreTeams,
  query = "",
  filter = "all",
  manualResults = false,
  summary,
  onQueryChange,
  onFilterChange,
}: TeamListProps) {
  const { t } = useI18n();

  if (loadingList) {
    return <TeamListSkeleton />;
  }

  if (items.length === 0) {
    return (
      <div {...applyStyles(styles.emptyWrap)}>
        <EmptyState visual={UsersThreeIcon} className={styles.empty}>
          <EmptyStateCopy>
            <EmptyStateTitle>{t("competition.teams.list.emptyTitle")}</EmptyStateTitle>
            <EmptyStateDescription>
              {t("competition.teams.list.emptyDescription")}
            </EmptyStateDescription>
          </EmptyStateCopy>
        </EmptyState>
      </div>
    );
  }

  const counts = summary ?? summarizeCompetitionTeams(items, manualResults);
  const visibleItems = filterCompetitionTeams(items, query, filter);
  const { attention, others } = groupCompetitionTeams(visibleItems, manualResults);
  const grouped = filter === "all" && attention.length > 0;
  const hasActiveFilters = query.trim().length > 0 || filter !== "all";

  return (
    <>
      {onQueryChange && onFilterChange ? (
        <div role="search" {...applyStyles(styles.toolbar)}>
          <FilterChoices
            label={t("competition.teams.filter.label")}
            value={filter}
            onChange={onFilterChange}
            items={[
              { value: "all", label: t("competition.teams.filter.all"), count: counts.loaded },
              {
                value: "pending",
                label: t("competition.teams.filter.pending"),
                count: counts.pending,
              },
              ...(manualResults
                ? []
                : [
                    {
                      value: "no_club" as const,
                      label: t("competition.teams.filter.noClub"),
                      count: counts.noClub,
                    },
                  ]),
            ]}
          />
          <div {...applyStyles(styles.search)}>
            <Field name="competition-teams-search">
              <FilterSearch
                label={t("competition.teams.search")}
                value={query}
                onValueChange={onQueryChange}
              />
            </Field>
          </div>
        </div>
      ) : null}

      {visibleItems.length === 0 ? (
        <EmptyState visual="filtered">
          <EmptyStateTitle>{t("competition.teams.list.noMatches")}</EmptyStateTitle>
          {hasActiveFilters && onQueryChange && onFilterChange ? (
            <Button
              dense
              onClick={() => {
                onQueryChange("");
                onFilterChange("all");
              }}
              type="button"
              variant="outline"
            >
              {t("competition.teams.list.clearFilters")}
            </Button>
          ) : null}
        </EmptyState>
      ) : (
        <nav aria-label={t("competition.teams.list.navAria")} {...applyStyles(styles.nav)}>
          {grouped ? (
            <>
              <TeamGrid
                title={t("competition.teams.list.attention")}
                items={attention}
                manualResults={manualResults}
                onSelectTeam={onSelectTeam}
              />
              {others.length ? (
                <TeamGrid
                  title={t("competition.teams.list.others")}
                  items={others}
                  manualResults={manualResults}
                  onSelectTeam={onSelectTeam}
                />
              ) : null}
            </>
          ) : (
            <TeamGrid
              items={visibleItems}
              manualResults={manualResults}
              onSelectTeam={onSelectTeam}
            />
          )}
        </nav>
      )}

      {(hasMoreTeams || hasLoadedMoreTeams) && onLoadMoreTeams ? (
        <LoadMore
          label={loadMoreFailed ? t("common.retry") : t("competition.teams.list.loadMore")}
          summary={t("pagination.teams", { count: items.length })}
          loading={loadingMoreTeams}
          finished={!hasMoreTeams}
          onLoad={() => runAction(onLoadMoreTeams)}
        />
      ) : null}
    </>
  );
}

function TeamGrid({
  title,
  items,
  manualResults = false,
  onSelectTeam,
}: Pick<TeamListProps, "items" | "manualResults" | "onSelectTeam"> & { readonly title?: string }) {
  return (
    <div {...applyStyles(styles.group)}>
      {title ? (
        <h2 {...applyStyles(typography.subtitle, styles.heading)}>
          {title}
          <span {...applyStyles(typography.caption, styles.meta)}>{items.length}</span>
        </h2>
      ) : null}
      <div {...applyStyles(styles.grid)}>
        {items.map((item) => (
          <TeamTile
            key={item.team.id}
            item={item}
            manualResults={manualResults}
            onSelectTeam={onSelectTeam}
          />
        ))}
      </div>
    </div>
  );
}

function TeamTile({
  item,
  manualResults,
  onSelectTeam,
}: {
  readonly item: CompetitionTeamManagementSummaryDto;
  readonly manualResults: boolean;
  readonly onSelectTeam: TeamListProps["onSelectTeam"];
}) {
  const { t } = useI18n();
  const { team, roster, entry, externalClub } = item;
  const rejected = entry.status === "rejected";
  const open = !rejected && roster.state === "open";
  const Lock = open ? LockSimpleOpenIcon : LockSimpleIcon;
  const percent =
    roster.maxSize > 0 ? Math.min(100, (roster.memberCount / roster.maxSize) * 100) : 0;
  return (
    <button type="button" {...applyStyles(styles.item)} onClick={() => onSelectTeam(team.id)}>
      <span {...applyStyles(styles.row)}>
        <EntryBadge status={entry.status} />
        <ArrowUpRightIcon aria-hidden="true" size={16} {...applyStyles(styles.meta)} />
      </span>
      <span {...applyStyles(styles.identity)}>
        <WorkspaceClubCrest className={styles.crest} name={team.name} imageUrl={null} />
        <span {...applyStyles(styles.copy)}>
          <span title={team.name} {...applyStyles(typography.subtitle, styles.name)}>
            {team.name}
          </span>
          {manualResults ? null : (
            <span
              {...applyStyles(
                typography.caption,
                styles.meta,
                !externalClub && !rejected && styles.warningMeta,
              )}
            >
              {externalClub
                ? t("competition.teams.list.linked")
                : t("competition.teams.list.noClubBadge")}
            </span>
          )}
        </span>
      </span>
      <span {...applyStyles(styles.capacity)}>
        <span {...applyStyles(styles.row)}>
          <span {...applyStyles(typography.caption, styles.state)}>
            <Lock aria-hidden="true" size={15} />
            {rejected
              ? t("competition.teams.list.readOnly")
              : open
                ? t("competition.teams.list.rosterOpen")
                : t("competition.teams.list.rosterClosed")}
          </span>
          <span {...applyStyles(typography.label, styles.count)}>
            {roster.memberCount}/{roster.maxSize}
          </span>
        </span>
        <span aria-hidden="true" {...applyStyles(styles.track)}>
          <span {...applyStyles(styles.fill(percent), rejected && styles.inactive)} />
        </span>
      </span>
    </button>
  );
}
