"use client";

import { SoccerBallIcon } from "@phosphor-icons/react";
import { useRef, useState } from "react";
import type { CompetitionCoverDto, ListCompetitionEncountersResponse } from "@futrob/api-contracts";
import {
  applyStyles,
  LoadingIndicator,
  vis,
  Button,
  EmptyState,
  EmptyStateActions,
  EmptyStateCopy,
  EmptyStateDescription,
  EmptyStateIcon,
  EmptyStateTitle,
  Skeleton,
} from "@futrob/ui";
import accessUrl from "@/assets/illustration-permissions.webp";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import type { Translator } from "@/shared/presentation/i18n/translate.ts";
import { PageScaffold, type ScaffoldPageId } from "@/shared/presentation/page-scaffold.tsx";
import { RetryAlert } from "@/shared/presentation/retry-alert.tsx";

import {
  PlayerCalendar,
  PlayerMatchesFrame,
  PlayerCalendarSkeleton,
} from "./player-match-calendar.tsx";
import { EncounterFiltersToolbar } from "./competition-encounters-filters.tsx";
import {
  encounterFilterRounds,
  encounterFilterTeams,
  encounterStatusCounts,
  filterEncounters,
  groupEncountersByRound,
  NO_ENCOUNTER_FILTERS,
  roundsSpanStages,
  searchFromFilters,
  validEncounterFilters,
  type CompetitionEncountersFilters,
} from "./competition-encounters-model.ts";
import { styles } from "./competition-encounters-page.styles.ts";
import { EncounterRounds } from "./competition-encounters-rounds.tsx";
import type { EncounterDetailSearch, EncounterListOrigin } from "./encounter-list-return.ts";
import { isRefusal, useCompetitionEncountersQuery } from "./encounter-queries.ts";
import { getDateTimeFormat } from "@/shared/presentation/intl-formatters.ts";

export type CompetitionEncountersState =
  | { readonly kind: "loading" }
  | { readonly kind: "not_found" }
  | { readonly kind: "error"; readonly retry: () => void }
  | { readonly kind: "ready"; readonly data: ListCompetitionEncountersResponse };

type Scope = { readonly organizationId: string; readonly competitionId: string };

/**
 * Staff read every Encounter under «Enfrentamientos»; a Team member reads the same list
 * under «Partidos», where the server keeps only the Encounters they may open.
 */
type ListPage = {
  readonly cover?: CompetitionCoverDto;
  readonly page?: Extract<ScaffoldPageId, "competition.encounters" | "competitionPlayer.matches">;
  readonly filters?: CompetitionEncountersFilters;
  readonly onFiltersChange?: (next: CompetitionEncountersFilters) => void;
  /** The route showing this list, so a Match Center opened from it can return to it. */
  readonly origin?: EncounterListOrigin;
};

export function CompetitionEncountersRoute(props: Scope & ListPage) {
  const query = useCompetitionEncountersQuery(props.organizationId, props.competitionId);
  const state: CompetitionEncountersState = (() => {
    if (isRefusal(query.error)) return { kind: "not_found" };
    if (query.data) return { kind: "ready", data: query.data };
    if (query.isError) {
      return { kind: "error", retry: () => void query.refetch() };
    }
    return { kind: "loading" };
  })();
  return <CompetitionEncountersPageView {...props} state={state} />;
}

type UnresolvedEncountersState = Exclude<CompetitionEncountersState, { kind: "ready" }>;

export function CompetitionEncountersStatus({
  page = "competition.encounters",
  state,
}: Pick<ListPage, "page"> & { readonly state: UnresolvedEncountersState }) {
  const { t } = useI18n();
  const player = page === "competitionPlayer.matches";
  const status = (
    <>
      <LoadingIndicator label={state.kind === "loading" ? t("encounters.list.loading") : ""} />
      {player && state.kind === "loading" ? (
        <PlayerCalendarSkeleton />
      ) : (
        <EncountersStatusBody state={state} t={t} />
      )}
    </>
  );
  return player ? (
    <PlayerMatchesFrame>{status}</PlayerMatchesFrame>
  ) : (
    <PageScaffold page={page} width="wide">
      {status}
    </PageScaffold>
  );
}

export function CompetitionEncountersPageView({
  competitionId,
  cover,
  filters,
  onFiltersChange,
  organizationId,
  origin = "encounters",
  page = "competition.encounters",
  state,
}: Scope & ListPage & { readonly state: CompetitionEncountersState }) {
  const { locale, t } = useI18n();
  const [localFilters, setLocalFilters] = useState<CompetitionEncountersFilters>(
    filters ?? NO_ENCOUNTER_FILTERS,
  );
  const chosenFilters = filters ?? localFilters;
  const setFilters = onFiltersChange ?? setLocalFilters;
  const player = page === "competitionPlayer.matches";
  if (state.kind !== "ready") return <CompetitionEncountersStatus page={page} state={state} />;
  const content =
    state.data.encounters.length === 0 ? (
      <EmptyState visual={SoccerBallIcon}>
        <EmptyStateCopy>
          <EmptyStateTitle>{t("encounters.list.empty.title")}</EmptyStateTitle>
          <EmptyStateDescription>{t("encounters.list.empty.description")}</EmptyStateDescription>
        </EmptyStateCopy>
      </EmptyState>
    ) : (
      <EncounterList
        competitionId={competitionId}
        data={state.data}
        filters={chosenFilters}
        locale={locale}
        onFiltersChange={(next) => setFilters({ ...next, cursor: undefined })}
        organizationId={organizationId}
        origin={origin}
        player={player}
        t={t}
      />
    );
  if (player) {
    return (
      <PlayerMatchesFrame competition={state.data.competition} cover={cover}>
        {content}
      </PlayerMatchesFrame>
    );
  }
  if (state.data.encounters.length) return <main {...applyStyles(styles.main)}>{content}</main>;
  return (
    <PageScaffold page={page} width="wide">
      {content}
    </PageScaffold>
  );
}

function EncountersStatusBody({
  state,
  t,
}: {
  readonly state: UnresolvedEncountersState;
  readonly t: Translator;
}) {
  switch (state.kind) {
    case "loading":
      return <EncountersListSkeleton t={t} />;
    case "error":
      return <RetryAlert message={t("encounters.list.error")} retry={state.retry} t={t} />;
    case "not_found":
      return (
        <EmptyState>
          <EmptyStateIcon>
            <img alt="" data-outline="none" decoding="async" loading="lazy" src={accessUrl} />
          </EmptyStateIcon>
          <EmptyStateCopy>
            <EmptyStateTitle>{t("encounters.list.notFound.title")}</EmptyStateTitle>
            <EmptyStateDescription>
              {t("encounters.list.notFound.description")}
            </EmptyStateDescription>
          </EmptyStateCopy>
        </EmptyState>
      );
    default: {
      const exhaustive: never = state;
      return exhaustive;
    }
  }
}

function EncountersListSkeleton({ t }: { readonly t: Translator }) {
  return (
    <section
      aria-busy="true"
      aria-label={t("encounters.list.loading")}
      {...applyStyles(styles.section)}
    >
      <div aria-hidden="true" {...applyStyles(styles.metrics)}>
        {[1, 2, 3, 4].map((id) => (
          <Skeleton key={id} {...applyStyles(styles.skeletonMetric)} />
        ))}
      </div>
      <Skeleton {...applyStyles(styles.track)} />
      <div aria-hidden="true">
        <Skeleton {...applyStyles(styles.skeletonHeading)} />
        {[1, 2, 3, 4].map((id) => (
          <div data-slot="encounter-skeleton-row" key={id} {...applyStyles(styles.skeletonRow)}>
            <Skeleton {...applyStyles(styles.skeletonTime)} />
            <Skeleton {...applyStyles(styles.skeletonTeams)} />
            <Skeleton {...applyStyles(styles.skeletonTime)} />
          </div>
        ))}
        {[1, 2, 3].map((id) => (
          <Skeleton key={id} {...applyStyles(styles.skeletonHeading)} />
        ))}
      </div>
    </section>
  );
}

function EncounterList({
  competitionId,
  data,
  filters: chosenFilters,
  locale,
  onFiltersChange,
  organizationId,
  origin,
  player,
  t,
}: Scope & {
  readonly data: ListCompetitionEncountersResponse;
  readonly filters: CompetitionEncountersFilters;
  readonly locale: string;
  readonly onFiltersChange: (next: CompetitionEncountersFilters) => void;
  readonly origin: EncounterListOrigin;
  readonly player: boolean;
  readonly t: Translator;
}) {
  const statusGroupRef = useRef<HTMLDivElement>(null);
  const timeZone = data.competition.timeZone;
  const teams = encounterFilterTeams(data.encounters, locale);
  const rounds = encounterFilterRounds(data.encounters);
  const filters = validEncounterFilters(chosenFilters, teams, rounds);
  const counts = encounterStatusCounts(data.encounters, filters);
  const filtered = filterEncounters(data.encounters, filters);
  const groups = groupEncountersByRound(filtered, timeZone);
  const withStage = roundsSpanStages(rounds);
  const returnSearch: EncounterDetailSearch = { ...searchFromFilters(filters), from: origin };

  const timeFormat = getDateTimeFormat(locale, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  });
  const shortDateFormat = getDateTimeFormat(locale, {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const rangeDateFormat = getDateTimeFormat(locale, {
    timeZone,
    day: "numeric",
    month: "short",
  });

  const resetFilters = () => {
    onFiltersChange({ ...NO_ENCOUNTER_FILTERS, order: filters.order });
    const firstRadio = statusGroupRef.current?.querySelector<HTMLElement>('[role="radio"]');
    firstRadio?.focus();
  };

  return (
    <section aria-label={t("encounters.list.label")} {...applyStyles(styles.section)}>
      {player && <h2 {...applyStyles(vis.srOnly)}>{t("encounters.list.label")}</h2>}

      <EncounterFiltersToolbar
        player={player}
        competitionName={data.competition.name}
        total={data.encounters.length}
        counts={counts}
        filteredCount={filtered.length}
        filters={filters}
        onFiltersChange={(next) => onFiltersChange({ ...next, openRounds: undefined })}
        onReset={resetFilters}
        roundCount={groups.length}
        rounds={rounds}
        statusGroupRef={statusGroupRef}
        t={t}
        teams={teams}
      />

      {filtered.length === 0 ? (
        <EmptyState visual="filtered">
          <EmptyStateCopy>
            <EmptyStateTitle>{t("encounters.list.filtered.title")}</EmptyStateTitle>
            <EmptyStateDescription>
              {t("encounters.list.filtered.description")}
            </EmptyStateDescription>
          </EmptyStateCopy>
          <EmptyStateActions>
            <Button dense onClick={resetFilters} variant="outline">
              {t("encounters.list.filters.reset")}
            </Button>
          </EmptyStateActions>
        </EmptyState>
      ) : player ? (
        <PlayerCalendar
          competitionId={competitionId}
          organizationId={organizationId}
          encounters={filtered}
          returnSearch={returnSearch}
          shortDateFormat={shortDateFormat}
          timeFormat={timeFormat}
          withStage={withStage}
        />
      ) : (
        <EncounterRounds
          competitionId={competitionId}
          organizationId={organizationId}
          groups={groups}
          filters={filters}
          onFiltersChange={onFiltersChange}
          dateFormat={rangeDateFormat}
          returnSearch={returnSearch}
          timeFormat={timeFormat}
          timeZone={timeZone}
          withStage={withStage}
        />
      )}
    </section>
  );
}
