"use client";

import type { ListCompetitionDisputesResponse } from "@futrob/api-contracts";
import {
  applyStyles,
  LoadingIndicator,
  Button,
  Caption,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
  Skeleton,
  PageHeaderTitle,
} from "@futrob/ui";
import { ScalesIcon, ClockIcon } from "@phosphor-icons/react";
import { DisputeFocus } from "./competition-disputes-focus.tsx";
import accessUrl from "@/assets/illustration-permissions.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";

import { timeZoneCity } from "@/shared/presentation/time-zone-options.ts";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";

import { styles } from "./competition-disputes-page.styles.ts";
import {
  disputeTeams,
  filterDisputes,
  hasDisputeFilters,
  NO_DISPUTE_FILTERS,
  validDisputeFilters,
  type CompetitionDisputesFilters,
} from "./competition-disputes-filters.ts";
import { DisputeFilterBar } from "./competition-disputes-filter-bar.tsx";
import { isRefusal, useCompetitionDisputesQuery } from "./encounter-queries.ts";

export type CompetitionDisputesState =
  | { readonly kind: "loading" }
  | { readonly kind: "not_found" }
  | { readonly kind: "error"; readonly retry: () => void }
  | { readonly kind: "ready"; readonly data: ListCompetitionDisputesResponse };

type Scope = { readonly organizationId: string; readonly competitionId: string };

/** Filters validated by the route (`competitionDisputesSearchSchema`); the URL holds them. */
type FilterProps = {
  readonly filters: CompetitionDisputesFilters;
  readonly onFiltersChange: (next: CompetitionDisputesFilters) => void;
};

/** Operator queue. Only the focused case links to the Encounter review. */
export function CompetitionDisputesRoute({
  filters,
  onFiltersChange,
  ...scope
}: Scope & FilterProps) {
  const query = useCompetitionDisputesQuery(scope.organizationId, scope.competitionId);
  const state: CompetitionDisputesState = (() => {
    if (query.data) return { kind: "ready", data: query.data };
    if (query.isError) {
      return isRefusal(query.error)
        ? { kind: "not_found" }
        : { kind: "error", retry: () => void query.refetch() };
    }
    return { kind: "loading" };
  })();
  return (
    <CompetitionDisputesPageView
      {...scope}
      filters={filters}
      onFiltersChange={onFiltersChange}
      state={state}
    />
  );
}

export function CompetitionDisputesPageView({
  competitionId,
  organizationId,
  state,
  filters,
  onFiltersChange,
}: Scope & FilterProps & { readonly state: CompetitionDisputesState }) {
  const { locale, t } = useI18n();
  return (
    <main {...applyStyles(styles.main)}>
      <header {...applyStyles(styles.header)}>
        <div>
          <PageHeaderTitle>{t("pages.competition.disputes.title")}</PageHeaderTitle>
          {state.kind === "ready" ? (
            <Caption as="p">
              {state.data.competition.name} ·{" "}
              {t("disputes.list.pending", { count: state.data.disputes.length })}
            </Caption>
          ) : null}
        </div>
        {state.kind === "ready" && state.data.disputes.length ? (
          <Caption className={styles.line} title={state.data.competition.timeZone}>
            <ClockIcon aria-hidden size={15} />
            {t("disputes.list.timeZone", { zone: timeZoneCity(state.data.competition.timeZone) })}
          </Caption>
        ) : null}
      </header>
      {(() => {
        switch (state.kind) {
          case "loading":
            return <DisputeListSkeleton t={t} />;
          case "error":
            return <RetryAlert message={t("disputes.list.error")} retry={state.retry} t={t} />;
          case "not_found":
            return (
              <EmptyState>
                <EmptyStateIcon>
                  <img alt="" data-outline="none" decoding="async" loading="lazy" src={accessUrl} />
                </EmptyStateIcon>
                <EmptyStateCopy>
                  <EmptyStateTitle>{t("disputes.list.notFound.title")}</EmptyStateTitle>
                  <EmptyStateDescription>
                    {t("disputes.list.notFound.description")}
                  </EmptyStateDescription>
                </EmptyStateCopy>
              </EmptyState>
            );
          case "ready":
            return state.data.disputes.length === 0 ? (
              <EmptyState visual={ScalesIcon}>
                <EmptyStateCopy>
                  <EmptyStateTitle>{t("disputes.list.empty.title")}</EmptyStateTitle>
                  <EmptyStateDescription>
                    {t("disputes.list.empty.description")}
                  </EmptyStateDescription>
                </EmptyStateCopy>
              </EmptyState>
            ) : (
              <DisputeQueue
                competitionId={competitionId}
                data={state.data}
                filters={filters}
                locale={locale}
                onFiltersChange={onFiltersChange}
                organizationId={organizationId}
                t={t}
              />
            );
          default: {
            const exhaustive: never = state;
            return exhaustive;
          }
        }
      })()}
    </main>
  );
}

function DisputeListSkeleton({ t }: { readonly t: Translator }) {
  return (
    <section aria-busy="true" {...applyStyles(styles.section)}>
      <LoadingIndicator label={t("disputes.list.loading")} />
      <div aria-hidden="true" {...applyStyles(styles.header)}>
        <Skeleton {...applyStyles(styles.headerBone)} />
        <Skeleton {...applyStyles(styles.headerBone)} />
      </div>
      <Skeleton {...applyStyles(styles.focusBone)} />
      <Skeleton {...applyStyles(styles.bone)} />
      {[0, 1, 2].map((index) => (
        <Skeleton key={index} {...applyStyles(styles.rowBone)} />
      ))}
    </section>
  );
}

/** The queue with its URL filters; a filter that matches nothing says so and offers a way out. */
function DisputeQueue({
  data,
  filters,
  onFiltersChange,
  locale,
  t,
  ...scope
}: Scope &
  FilterProps & {
    readonly data: ListCompetitionDisputesResponse;
    readonly locale: string;
    readonly t: Translator;
  }) {
  const teams = disputeTeams(data.disputes, locale);
  const applied = validDisputeFilters(filters, teams);
  const byTeam = filterDisputes(data.disputes, { ...applied, status: null });
  const visible = applied.status ? byTeam.filter((item) => item.status === applied.status) : byTeam;
  const disputed = byTeam.filter((item) => item.status === "disputed").length;
  const changeFilters = (next: CompetitionDisputesFilters) =>
    onFiltersChange({ ...next, order: filters.order });
  return (
    <div {...applyStyles(styles.section)}>
      <DisputeFilterBar
        applied={applied}
        onFiltersChange={changeFilters}
        t={t}
        teams={teams}
        counts={{ disputed, organizer_review: byTeam.length - disputed }}
      />
      {visible.length ? (
        <DisputeFocus
          {...scope}
          cases={visible}
          timeZone={data.competition.timeZone}
          focus={filters.focus}
          newest={filters.order === "newest"}
          onSelect={(focus) => onFiltersChange({ ...applied, order: filters.order, focus })}
          onSort={() =>
            onFiltersChange({ ...applied, order: filters.order ? undefined : "newest" })
          }
        />
      ) : (
        <EmptyState visual="filtered">
          <EmptyStateCopy>
            <EmptyStateTitle>{t("disputes.list.filteredEmpty.title")}</EmptyStateTitle>
            <EmptyStateDescription>
              {t("disputes.list.filteredEmpty.description")}
            </EmptyStateDescription>
          </EmptyStateCopy>
          {hasDisputeFilters(applied) ? (
            <EmptyStateActions>
              <Button
                dense
                onClick={() => changeFilters(NO_DISPUTE_FILTERS)}
                type="button"
                variant="outline"
              >
                {t("filters.clear")}
              </Button>
            </EmptyStateActions>
          ) : null}
        </EmptyState>
      )}
    </div>
  );
}
