"use client";

import { useId, type ComponentProps } from "react";
import { Link } from "@tanstack/react-router";
import { ClockIcon, ScalesIcon } from "@phosphor-icons/react";
import type { CompetitionDisputeDto, ListCompetitionDisputesResponse } from "@futrob/api-contracts";
import {
  applyStyles,
  Badge,
  Button,
  Caption,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
  Skeleton,
  Text,
  vis,
  type Icon,
} from "@futrob/ui";
import disputeUrl from "@/assets/illustration-dispute.webp";
import accessUrl from "@/assets/illustration-permissions.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { PageScaffold } from "@/shared/presentation/page-scaffold.tsx";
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
import { DisputeFilterBar, teamName } from "./competition-disputes-filter-bar.tsx";
import { DISPUTE_REVIEW_ANCHOR } from "./dispute-review-anchor.ts";
import { isRefusal, useCompetitionDisputesQuery } from "./encounter-queries.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

export type CompetitionDisputesState =
  | { readonly kind: "loading" }
  | { readonly kind: "not_found" }
  | { readonly kind: "error"; readonly retry: () => void }
  | { readonly kind: "ready"; readonly data: ListCompetitionDisputesResponse };

const STATUS = {
  disputed: { variant: "destructive", icon: ScalesIcon },
  organizer_review: { variant: "warning", icon: ClockIcon },
} as const satisfies Record<
  CompetitionDisputeDto["status"],
  { readonly variant: ComponentProps<typeof Badge>["variant"]; readonly icon: Icon }
>;

type Scope = { readonly organizationId: string; readonly competitionId: string };

/** Filters validated by the route (`competitionDisputesSearchSchema`); the URL holds them. */
type FilterProps = {
  readonly filters: CompetitionDisputesFilters;
  readonly onFiltersChange: (next: CompetitionDisputesFilters) => void;
};

/** Operator queue. Each row opens the Encounter's existing review section. */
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
    <PageScaffold page="competition.disputes">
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
              <EmptyState>
                <EmptyStateIcon>
                  <img
                    alt=""
                    data-outline="none"
                    decoding="async"
                    loading="lazy"
                    src={disputeUrl}
                  />
                </EmptyStateIcon>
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
    </PageScaffold>
  );
}

const SKELETON_ROWS = [0, 1] as const;

function DisputeListSkeleton({ t }: { readonly t: Translator }) {
  const label = t("disputes.list.loading");
  return (
    <section
      aria-busy="true"
      aria-labelledby="competition-disputes"
      {...applyStyles(styles.section)}
    >
      <span aria-label={label} role="status" {...applyStyles(vis.srOnly)}>
        {label}
      </span>
      <div {...applyStyles(styles.sectionHead)}>
        <h2 id="competition-disputes" {...applyStyles(vis.srOnly)}>
          {t("disputes.list.label")}
        </h2>
        <Skeleton {...applyStyles(styles.captionBone)} />
      </div>
      <ol aria-hidden="true" {...applyStyles(styles.list)}>
        {SKELETON_ROWS.map((index) => (
          <li key={index}>
            <div {...applyStyles(styles.row)}>
              <div data-slot="dispute-skeleton-status" {...applyStyles(styles.rowMeta)}>
                <Skeleton {...applyStyles(styles.badgeBone)} />
                <Skeleton {...applyStyles(styles.waitBone)} />
              </div>
              <div {...applyStyles(styles.matchup)}>
                <Skeleton {...applyStyles(styles.homeBone)} />
                <Skeleton {...applyStyles(styles.vsBone)} />
                <Skeleton {...applyStyles(styles.awayBone)} />
              </div>
              <div {...applyStyles(styles.rowMeta)}>
                <Skeleton {...applyStyles(styles.kickoffBone)} />
              </div>
            </div>
          </li>
        ))}
      </ol>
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
  const shown = filterDisputes(data.disputes, applied);

  return (
    <div {...applyStyles(styles.section)}>
      <DisputeFilterBar applied={applied} onFiltersChange={onFiltersChange} t={t} teams={teams} />
      {shown.length > 0 ? (
        <DisputeList {...scope} data={{ ...data, disputes: [...shown] }} locale={locale} t={t} />
      ) : (
        <EmptyState>
          <EmptyStateIcon>
            <img alt="" data-outline="none" decoding="async" loading="lazy" src={disputeUrl} />
          </EmptyStateIcon>
          <EmptyStateCopy>
            <EmptyStateTitle>{t("disputes.list.filteredEmpty.title")}</EmptyStateTitle>
            <EmptyStateDescription>
              {t("disputes.list.filteredEmpty.description")}
            </EmptyStateDescription>
          </EmptyStateCopy>
          {hasDisputeFilters(applied) ? (
            <EmptyStateActions>
              <Button
                onClick={() => onFiltersChange(NO_DISPUTE_FILTERS)}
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

function DisputeList({
  competitionId,
  data,
  locale,
  organizationId,
  t,
}: Scope & {
  readonly data: ListCompetitionDisputesResponse;
  readonly locale: string;
  readonly t: Translator;
}) {
  const when = getDateTimeFormat(locale, {
    timeZone: data.competition.timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <section aria-labelledby="competition-disputes" {...applyStyles(styles.section)}>
      <div {...applyStyles(styles.sectionHead)}>
        <h2 id="competition-disputes" {...applyStyles(vis.srOnly)}>
          {t("disputes.list.label")}
        </h2>
        <Caption as="p">{t("disputes.list.timeZone", { zone: data.competition.timeZone })}</Caption>
      </div>
      <ol {...applyStyles(styles.list)}>
        {data.disputes.map((dispute) => (
          <li key={dispute.encounterId}>
            <DisputeRow
              competitionId={competitionId}
              dispute={dispute}
              organizationId={organizationId}
              t={t}
              when={when}
            />
          </li>
        ))}
      </ol>
    </section>
  );
}

function DisputeRow({
  competitionId,
  dispute,
  organizationId,
  t,
  when,
}: Scope & {
  readonly dispute: CompetitionDisputeDto;
  readonly t: Translator;
  readonly when: Intl.DateTimeFormat;
}) {
  const { variant, icon: StatusIcon } = STATUS[dispute.status];
  const detailsId = useId();
  const home = teamName(dispute.home.name, t);
  const away = teamName(dispute.away.name, t);
  return (
    <Link
      aria-describedby={`${detailsId}-status ${detailsId}-when`}
      aria-label={t("disputes.list.open", { home, away })}
      hash={DISPUTE_REVIEW_ANCHOR}
      params={{ orgId: organizationId, competitionId, encounterId: dispute.encounterId }}
      to="/orgs/$orgId/competitions/$competitionId/encounters/$encounterId"
      {...applyStyles(styles.row)}
    >
      <div id={`${detailsId}-status`} {...applyStyles(styles.rowMeta)}>
        <Badge variant={variant}>
          <StatusIcon aria-hidden="true" />
          {t(`disputes.list.status.${dispute.status}`)}
        </Badge>
        <Caption as="span">
          {t("disputes.list.waiting", { since: when.format(new Date(dispute.since)) })}
        </Caption>
      </div>
      <div {...applyStyles(styles.matchup)}>
        <Text tone="default" weight="semibold" className={styles.home}>
          {home}
        </Text>
        <span aria-hidden="true" {...applyStyles(styles.vs)}>
          {t("encounter.vs")}
        </span>
        <Text tone="default" weight="semibold" className={styles.away}>
          {away}
        </Text>
      </div>
      <div id={`${detailsId}-when`} {...applyStyles(styles.rowMeta)}>
        <Text tone="default" weight="medium">
          <time dateTime={dispute.scheduledStartAt}>
            {t("disputes.list.kickoff", { when: when.format(new Date(dispute.scheduledStartAt)) })}
          </time>
        </Text>
      </div>
    </Link>
  );
}
