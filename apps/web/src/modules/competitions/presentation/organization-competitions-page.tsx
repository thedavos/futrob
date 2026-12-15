"use client";

import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { MagnifyingGlassIcon, PlusIcon } from "@phosphor-icons/react";
import type { CompetitionStatusDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  EmptyState,
  EmptyStateActions,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
  InputWithIcon,
  PageHeader,
  PageHeaderActions,
  PageHeaderDescription,
  PageHeaderTitle,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@futrob/ui";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import noCompetitionsUrl from "@/assets/illustration-no-matches.webp";
import { AccessDeniedState } from "@/shared/presentation/access-denied-state.tsx";
import {
  FilterBar,
  FilterBarField,
  type FilterBarChip,
} from "@/shared/presentation/filters/filter-bar.tsx";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { getNumberFormat } from "@/shared/presentation/intl-formatters.ts";
import { useCan } from "@/shared/presentation/permissions/index.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";
import { useOrganizationCompetitionsQuery } from "./competition-queries.ts";
import { CompetitionsClientError } from "./competitions-browser-client.ts";
import { CompetitionsCollection } from "./organization-competitions-collection.tsx";
import { styles } from "./organization-competitions-page.styles.ts";
import {
  activeCompetitionTab,
  COMPETITION_STATUS_TABS,
  matchesCompetitionQuery,
  matchesCompetitionTab,
  normalizeCompetitionsSearch,
  type CompetitionStatusTab,
  type OrganizationCompetitionsSearch,
} from "./organization-competitions-search.ts";
import {
  OrganizationCompetitionsLoadingStatus,
  OrganizationCompetitionsSkeleton,
} from "./organization-competitions-skeleton.tsx";

export function OrganizationCompetitionsPage({
  organizationId,
  search,
  onSearchChange,
  status = null,
  onStatusChange,
}: {
  readonly organizationId: string;
  /** Filter state read from the URL (`tab`, `status`, `q`). */
  readonly search?: OrganizationCompetitionsSearch;
  /** Writes updated filters to the URL (`replace: true, resetScroll: false`). */
  readonly onSearchChange?: (next: OrganizationCompetitionsSearch) => void;
  /** Legacy status filter prop; prefer `search` + `onSearchChange`. */
  readonly status?: CompetitionStatusDto | null;
  readonly onStatusChange?: (status: CompetitionStatusDto | null) => void;
}) {
  const { locale, t } = useI18n();
  const [localSearch, setLocalSearch] = useState<OrganizationCompetitionsSearch>({});
  const effectiveSearch: OrganizationCompetitionsSearch =
    search !== undefined
      ? search
      : onStatusChange !== undefined
        ? { ...localSearch, status: status ?? undefined }
        : localSearch;

  function updateSearch(patch: Partial<OrganizationCompetitionsSearch>) {
    const next = normalizeCompetitionsSearch({ ...effectiveSearch, ...patch });
    if (onSearchChange) {
      onSearchChange(next);
      return;
    }
    setLocalSearch(next);
    if (onStatusChange && "status" in patch) {
      onStatusChange(next.status ?? null);
    }
  }

  function clearFilters() {
    if (onSearchChange) {
      onSearchChange({});
      return;
    }
    setLocalSearch({});
    onStatusChange?.(null);
  }

  const competitionsQuery = useOrganizationCompetitionsQuery(organizationId);
  const create = useCan({ organizationId }, COMPETITION_PERMISSION.update);
  const canCreate = create.allowed;

  const isForbidden =
    competitionsQuery.isError &&
    competitionsQuery.error instanceof CompetitionsClientError &&
    (competitionsQuery.error.status === 401 || competitionsQuery.error.status === 403);
  const isInitialError = competitionsQuery.isError && !competitionsQuery.data && !isForbidden;
  const isRefreshError =
    competitionsQuery.isError && Boolean(competitionsQuery.data) && !isForbidden;

  const all = competitionsQuery.data?.competitions ?? [];
  const tab = activeCompetitionTab(effectiveSearch);
  const exactStatus = effectiveSearch.status ?? null;
  const queryText = effectiveSearch.q ?? "";

  const competitions = all.filter((competition) => {
    if (exactStatus !== null && competition.status !== exactStatus) return false;
    if (exactStatus === null && !matchesCompetitionTab(competition.status, tab)) return false;
    return matchesCompetitionQuery(competition, queryText);
  });

  const hasActiveFilters = tab !== "all" || exactStatus !== null || queryText.trim().length > 0;
  const showHeaderCta = canCreate && all.length > 0;
  const showControls = all.length > 0 && !isForbidden && !isInitialError;
  const numberFormat = getNumberFormat(locale);

  return (
    <main {...applyStyles(styles.main)}>
      <OrganizationCompetitionsLoadingStatus active={competitionsQuery.isPending} />

      <PageHeader>
        <PageHeaderTitle>{t("org.competitions.title")}</PageHeaderTitle>
        <PageHeaderDescription>{t("org.competitions.description")}</PageHeaderDescription>
        {showHeaderCta ? (
          <PageHeaderActions>
            <Button
              render={
                <Link params={{ orgId: organizationId }} to="/orgs/$orgId/competitions/new" />
              }
            >
              <PlusIcon aria-hidden="true" />
              {t("org.home.createCompetition")}
            </Button>
          </PageHeaderActions>
        ) : null}
      </PageHeader>

      <div {...applyStyles(styles.body)}>
        {isForbidden ? (
          <AccessDeniedState
            description={t("org.competitions.forbidden.description")}
            exit={{
              label: t("common.backToOrganization"),
              link: <Link params={{ orgId: organizationId }} to="/orgs/$orgId" />,
            }}
            title={t("org.competitions.forbidden.title")}
          />
        ) : isInitialError ? (
          <RetryAlert
            message={t("org.competitions.loadFailed")}
            retry={() => void competitionsQuery.refetch()}
            t={t}
          />
        ) : (
          <>
            {isRefreshError ? (
              <RetryAlert
                message={t("org.competitions.loadFailed")}
                retry={() => void competitionsQuery.refetch()}
                t={t}
                variant="warning"
              />
            ) : null}

            {showControls ? (
              <CompetitionsToolbar
                exactStatus={exactStatus}
                onClear={clearFilters}
                onQueryChange={(q) => updateSearch({ q })}
                onRemoveExactStatus={() => updateSearch({ status: undefined })}
                onTabChange={(nextTab) =>
                  updateSearch({ tab: nextTab === "all" ? undefined : nextTab, status: undefined })
                }
                query={queryText}
                t={t}
                tab={tab}
              />
            ) : null}

            <div aria-busy={competitionsQuery.isPending || undefined}>
              {competitionsQuery.isPending ? (
                <OrganizationCompetitionsSkeleton />
              ) : all.length === 0 ? (
                <EmptyState>
                  <EmptyStateIcon>
                    <img
                      alt=""
                      data-outline="none"
                      decoding="async"
                      loading="lazy"
                      src={noCompetitionsUrl}
                    />
                  </EmptyStateIcon>
                  <EmptyStateTitle>{t("org.competitions.empty.title")}</EmptyStateTitle>
                  <EmptyStateDescription>
                    {t("org.competitions.empty.description")}
                  </EmptyStateDescription>
                  {canCreate ? (
                    <EmptyStateActions>
                      <Button
                        render={
                          <Link
                            params={{ orgId: organizationId }}
                            to="/orgs/$orgId/competitions/new"
                          />
                        }
                      >
                        {t("org.competitions.new")}
                      </Button>
                    </EmptyStateActions>
                  ) : null}
                </EmptyState>
              ) : competitions.length === 0 && hasActiveFilters ? (
                <EmptyState>
                  <EmptyStateIcon>
                    <img
                      alt=""
                      data-outline="none"
                      decoding="async"
                      loading="lazy"
                      src={noCompetitionsUrl}
                    />
                  </EmptyStateIcon>
                  <EmptyStateTitle>
                    {queryText.trim().length > 0
                      ? t("org.competitions.filteredEmpty.searchTitle")
                      : t("org.competitions.filteredEmpty.title")}
                  </EmptyStateTitle>
                  <EmptyStateDescription>
                    {queryText.trim().length > 0
                      ? t("org.competitions.filteredEmpty.searchDescription")
                      : t("org.competitions.filteredEmpty.description")}
                  </EmptyStateDescription>
                  <EmptyStateActions>
                    <Button onClick={clearFilters} variant="outline">
                      {t("filters.clear")}
                    </Button>
                  </EmptyStateActions>
                </EmptyState>
              ) : (
                <CompetitionsCollection
                  competitions={competitions}
                  locale={locale}
                  numberFormat={numberFormat}
                  t={t}
                />
              )}
            </div>
          </>
        )}
      </div>
    </main>
  );
}

function CompetitionsToolbar({
  tab,
  exactStatus,
  query,
  onTabChange,
  onQueryChange,
  onRemoveExactStatus,
  onClear,
  t,
}: {
  readonly tab: CompetitionStatusTab;
  readonly exactStatus: CompetitionStatusDto | null;
  readonly query: string;
  readonly onTabChange: (tab: CompetitionStatusTab) => void;
  readonly onQueryChange: (q: string) => void;
  readonly onRemoveExactStatus: () => void;
  readonly onClear: () => void;
  readonly t: Translator;
}) {
  const chips: FilterBarChip[] = [];
  if (exactStatus !== null) {
    chips.push({
      id: "status",
      name: t("org.competitions.filter.status"),
      value: t(`competitionRules.status.${exactStatus}`),
      onRemove: onRemoveExactStatus,
    });
  } else if (tab !== "all") {
    chips.push({
      id: "tab",
      name: t("org.competitions.filter.status"),
      value: t(`org.competitions.tabs.${tab}`),
      onRemove: () => onTabChange("all"),
    });
  }
  if (query.trim().length > 0) {
    chips.push({
      id: "query",
      name: t("org.competitions.search.chip"),
      value: query.trim(),
      onRemove: () => onQueryChange(""),
    });
  }

  return (
    <div {...applyStyles(styles.controls)}>
      <Tabs
        onValueChange={(value) => {
          const next = COMPETITION_STATUS_TABS.find((option) => option === value);
          if (next) onTabChange(next);
        }}
        value={exactStatus !== null && exactStatus !== "draft" ? "all" : tab}
        variant="pills"
      >
        <TabsList aria-label={t("org.competitions.tabs.label")} className={styles.tabsList}>
          {COMPETITION_STATUS_TABS.map((option) => (
            <TabsTrigger className={styles.tabsTrigger} key={option} value={option}>
              {t(`org.competitions.tabs.${option}`)}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <FilterBar chips={chips} label={t("org.competitions.filter.label")} onClear={onClear}>
        <FilterBarField>
          <InputWithIcon
            aria-label={t("org.competitions.search.label")}
            dense
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder={t("org.competitions.search.placeholder")}
            startIcon={MagnifyingGlassIcon}
            type="search"
            value={query}
          />
        </FilterBarField>
      </FilterBar>
    </div>
  );
}
