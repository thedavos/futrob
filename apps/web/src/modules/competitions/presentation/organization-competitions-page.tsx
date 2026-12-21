"use client";

import { FilterSearch } from "@/shared/presentation/filters/filter-search.tsx";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  PlusIcon,
  ArrowCounterClockwiseIcon,
  TrophyIcon,
  ArrowsDownUpIcon,
  FunnelSimpleIcon,
} from "@phosphor-icons/react";
import type { CompetitionStatusDto } from "@futrob/api-contracts";
import {
  applyStyles,
  Button,
  EmptyState,
  EmptyStateCopy,
  EmptyStateActions,
  EmptyStateDescription,
  EmptyStateTitle,
  Caption,
  PageHeaderTitle,
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@futrob/ui";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { AccessDeniedState } from "@/shared/presentation/access-denied-state.tsx";
import { CreateCompetitionButton } from "@/modules/organizations/presentation/create-competition-button.tsx";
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
  COMPETITION_STATUSES,
  groupCompetitions,
  normalizeCompetitionsSearch,
  type CompetitionGroup,
  type OrganizationCompetitionsSearch,
} from "./organization-competitions-search.ts";
import {
  OrganizationCompetitionsLoadingStatus,
  OrganizationCompetitionsSkeleton,
} from "./organization-competitions-skeleton.tsx";

export function OrganizationCompetitionsPage({
  organizationId,
  organizationName,
  search,
  onSearchChange,
  status = null,
  onStatusChange,
}: {
  readonly organizationId: string;
  readonly organizationName?: string;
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
    if ("q" in patch || "status" in patch || "tab" in patch) next.collapsed = undefined;
    if (onSearchChange) {
      onSearchChange(next);
      return;
    }
    setLocalSearch(next);
    if (onStatusChange && "status" in patch) {
      onStatusChange(next.status ?? null);
    }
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

  const groups = groupCompetitions(all, effectiveSearch, locale);
  const hasActiveFilters = tab !== "all" || exactStatus !== null || queryText.trim().length > 0;
  const collapsed: CompetitionGroup[] =
    effectiveSearch.collapsed ?? (!hasActiveFilters && groups.length > 1 ? ["finished"] : []);
  const showHeaderCta = canCreate && all.length > 0 && !isForbidden;
  const showControls = all.length > 0 && !isForbidden && !isInitialError;
  const numberFormat = getNumberFormat(locale);

  return (
    <main {...applyStyles(styles.main)}>
      <header {...applyStyles(styles.header)}>
        <div {...applyStyles(styles.heading)}>
          <PageHeaderTitle>{t("org.competitions.title")}</PageHeaderTitle>
          <Caption as="p">{organizationName ?? t("org.competitions.description")}</Caption>
        </div>
        {showHeaderCta ? <CreateCompetitionButton compact organizationId={organizationId} /> : null}
      </header>
      <OrganizationCompetitionsLoadingStatus active={competitionsQuery.isPending} />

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
              <CompetitionsToolbar search={effectiveSearch} update={updateSearch} t={t} />
            ) : null}

            <div aria-busy={competitionsQuery.isPending || undefined}>
              {competitionsQuery.isPending ? (
                <OrganizationCompetitionsSkeleton />
              ) : all.length === 0 ? (
                <EmptyState visual={TrophyIcon}>
                  <EmptyStateCopy>
                    <EmptyStateTitle>{t("org.competitions.empty.title")}</EmptyStateTitle>
                    <EmptyStateDescription>
                      {t("org.competitions.empty.description")}
                    </EmptyStateDescription>
                  </EmptyStateCopy>
                  {canCreate ? (
                    <EmptyStateActions>
                      <Button
                        dense
                        render={
                          <Link
                            params={{ orgId: organizationId }}
                            to="/orgs/$orgId/competitions/new"
                          />
                        }
                      >
                        <PlusIcon size={16} aria-hidden />
                        {t("org.competitions.new")}
                      </Button>
                    </EmptyStateActions>
                  ) : null}
                </EmptyState>
              ) : groups.length === 0 && hasActiveFilters ? (
                <EmptyState visual="filtered">
                  <EmptyStateCopy>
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
                  </EmptyStateCopy>
                  <EmptyStateActions>
                    <Button
                      dense
                      onClick={() =>
                        updateSearch({ q: undefined, tab: undefined, status: undefined })
                      }
                      variant="outline"
                    >
                      <ArrowCounterClockwiseIcon size={16} aria-hidden />
                      {t("filters.clear")}
                    </Button>
                  </EmptyStateActions>
                </EmptyState>
              ) : (
                <CompetitionsCollection
                  groups={groups}
                  collapsed={collapsed}
                  onToggle={(group) =>
                    updateSearch({
                      collapsed: collapsed.includes(group)
                        ? collapsed.filter((id) => id !== group)
                        : [...collapsed, group],
                    })
                  }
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
  search,
  update,
  t,
}: {
  readonly search: OrganizationCompetitionsSearch;
  readonly update: (patch: Partial<OrganizationCompetitionsSearch>) => void;
  readonly t: Translator;
}) {
  const tab = activeCompetitionTab(search);
  const current =
    search.status ?? (tab === "drafts" ? "draft" : tab === "finished" ? "completed" : tab);
  const statuses = [
    { value: "all", label: t("org.competitions.filter.allStatuses") },
    { value: "active", label: t("org.competitions.tabs.active") },
    { value: "completed", label: t("org.competitions.group.completed") },
    ...COMPETITION_STATUSES.map((value) => ({ value, label: t(`org.home.status.${value}`) })),
  ];
  const orders = (["recent", "name", "teams"] as const).map((value) => ({
    value,
    label: t(`org.competitions.sort.${value}`),
  }));
  return (
    <form
      aria-label={t("org.competitions.filter.label")}
      onSubmit={(e) => e.preventDefault()}
      {...applyStyles(styles.controls)}
    >
      <div {...applyStyles(styles.search)}>
        <FilterSearch
          maxLength={120}
          label={t("org.competitions.search.label")}
          placeholder={t("org.competitions.search.placeholder")}
          value={search.q ?? ""}
          onValueChange={(q) => update({ q: q || undefined })}
        />
      </div>
      <Select
        items={statuses}
        value={current}
        onValueChange={(value) => {
          const status = COMPETITION_STATUSES.find((option) => option === value);
          update({
            status,
            tab: value === "active" ? "active" : value === "completed" ? "finished" : undefined,
          });
        }}
      >
        <SelectTrigger
          dense
          aria-label={t("org.competitions.filter.status")}
          className={styles.trigger}
        >
          <FunnelSimpleIcon aria-hidden size={16} {...applyStyles(styles.controlIcon)} />
          <SelectValue {...applyStyles(styles.value)} />
        </SelectTrigger>
        <SelectContent>
          {statuses.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        items={orders}
        value={search.sort ?? "recent"}
        onValueChange={(value) =>
          update({ sort: value === "name" || value === "teams" ? value : undefined })
        }
      >
        <SelectTrigger
          dense
          aria-label={t("org.competitions.sort.label")}
          className={styles.trigger}
        >
          <ArrowsDownUpIcon aria-hidden size={16} {...applyStyles(styles.controlIcon)} />
          <SelectValue {...applyStyles(styles.value)} />
        </SelectTrigger>
        <SelectContent align="end">
          {orders.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </form>
  );
}
