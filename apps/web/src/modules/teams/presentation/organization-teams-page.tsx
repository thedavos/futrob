"use client";

import { OrganizationTeamsToolbar } from "./organization-teams-toolbar.tsx";
import { useQueries } from "@tanstack/react-query";
import { Alert, AlertDescription, applyStyles, Button, Caption, PageHeaderTitle } from "@futrob/ui";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { TEAM_PERMISSION } from "@futrob/teams";
import {
  CompetitionsClientError,
  listCompetitionParticipants,
} from "@/modules/competitions/presentation/competitions-browser-client.ts";
import {
  useOrganizationCompetitionsQuery,
  useOrganizationTeamsQuery,
} from "@/modules/competitions/presentation/competition-queries.ts";
import { useI18n } from "@/shared/presentation/i18n/i18n-provider.tsx";
import { useCapabilities } from "@/shared/presentation/permissions/index.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import {
  buildTeamParticipationIndex,
  filterOrganizationTeams,
  getParticipationFilterReadiness,
  groupOrganizationTeams,
  type TeamsSearch,
  type CompetitionParticipantsResult,
  type CompetitionsListState,
  type OrganizationTeamsFilter,
} from "./organization-teams-model.ts";
import {
  OrganizationTeamsEmpty,
  OrganizationTeamsError,
  OrganizationTeamsFilterLoading,
  OrganizationTeamsFilterUnavailable,
  OrganizationTeamsForbidden,
  OrganizationTeamsLoading,
  OrganizationTeamsNoMatches,
} from "./organization-teams-states.tsx";
import { OrganizationTeamsDirectory } from "./organization-teams-directory.tsx";
import { pageStyles as styles } from "./organization-teams.styles.ts";

const CAPABILITIES = {
  readTeams: TEAM_PERMISSION.read,
  createCompetition: COMPETITION_PERMISSION.update,
} as const;

function isForbidden(error: Error | null): boolean {
  return error instanceof CompetitionsClientError && error.status === 403;
}

/**
 * Operational directory of the organization's teams (`teams.listByOrganization`, which returns
 * every team without pagination). Competitions come from the existing participant reads and
 * only add context: their absence never hides a team.
 */
export function OrganizationTeamsPage({
  organizationId,
  organizationName,
  search,
  onSearchChange,
}: {
  readonly organizationId: string;
  readonly organizationName?: string;
  readonly search: TeamsSearch;
  readonly onSearchChange: (search: TeamsSearch) => void;
}) {
  const { t } = useI18n();
  const {
    q: query = "",
    status: requestedStatus = "all",
    competition: competitionFilter = "all",
  } = search;
  function applyFilters(next: OrganizationTeamsFilter) {
    onSearchChange({
      q: next.query || undefined,
      status: next.status === "all" ? undefined : next.status,
      competition: next.competitionId === "all" ? undefined : next.competitionId,
    });
  }

  const caps = useCapabilities({ organizationId }, CAPABILITIES);
  const denied = !caps.loading && !caps.unavailable && !caps.readTeams;
  const canCreateCompetition = !caps.loading && !caps.unavailable && caps.createCompetition;

  const teamsQuery = useOrganizationTeamsQuery(organizationId);
  const teams = teamsQuery.data?.teams ?? [];
  const competitionsQuery = useOrganizationCompetitionsQuery(organizationId, {
    include: "participants",
  });
  // A 403 is authoritative: cached competitions from before the refusal must not be shown.
  const competitionsForbidden = isForbidden(competitionsQuery.error);
  const competitions = competitionsForbidden ? [] : (competitionsQuery.data?.competitions ?? []);
  const competitionsKnown = !competitionsForbidden && competitionsQuery.data !== undefined;
  const competitionsState: CompetitionsListState = competitionsForbidden
    ? "forbidden"
    : competitionsQuery.isPending
      ? "loading"
      : competitionsQuery.isError
        ? "error"
        : "ready";

  const embeddedParticipants = competitionsForbidden
    ? undefined
    : competitionsQuery.data?.participantsByCompetition;
  const hasEmbeddedParticipants = embeddedParticipants !== undefined;
  const embeddedByCompetitionId = hasEmbeddedParticipants
    ? new Map(embeddedParticipants.map((entry) => [entry.competitionId, entry]))
    : null;

  const showParticipation = teamsQuery.isSuccess && teams.length > 0 && !hasEmbeddedParticipants;
  const participantQueries = useQueries({
    queries: competitions.map((competition) => ({
      queryKey: queryKeys.competitions.participants(organizationId, competition.id),
      queryFn: () => listCompetitionParticipants(organizationId, competition.id),
      enabled: showParticipation,
    })),
  });

  const participantResults: CompetitionParticipantsResult[] = hasEmbeddedParticipants
    ? competitions.map((competition): CompetitionParticipantsResult => {
        const embedded = embeddedByCompetitionId?.get(competition.id);
        if (!embedded || embedded.status === "forbidden") return { kind: "forbidden" };
        return { kind: "data", participants: embedded.participants };
      })
    : participantQueries.map((result) =>
        isForbidden(result.error)
          ? { kind: "forbidden" }
          : result.isSuccess
            ? { kind: "data", participants: result.data.participants }
            : result.isError
              ? { kind: "error" }
              : { kind: "loading" },
      );
  const index = buildTeamParticipationIndex(
    competitions,
    participantResults,
    competitionsState === "ready",
  );
  const participationLoading =
    competitionsState === "loading" ||
    participantResults.some((result) => result.kind === "loading");
  const participationRefused =
    competitionsForbidden || participantResults.some((result) => result.kind === "forbidden");
  const participationFailed =
    competitionsState === "error" || participantResults.some((result) => result.kind === "error");

  function retryParticipation() {
    if (competitionsQuery.isError) void competitionsQuery.refetch();
    for (const result of participantQueries) {
      if (result.isError) void result.refetch();
    }
  }

  function clearAllFilters() {
    applyFilters({ query: "", status: "all", competitionId: "all" });
  }

  function header(count?: string) {
    return (
      <header {...applyStyles(styles.header)}>
        <div {...applyStyles(styles.identity)}>
          <PageHeaderTitle>{t("pages.organization.teams.title")}</PageHeaderTitle>
          <Caption as="p">{organizationName ?? t("org.teams.directory.title")}</Caption>
        </div>
        {count ? (
          <Caption role="status" aria-live="polite">
            {count}
          </Caption>
        ) : null}
      </header>
    );
  }

  if (denied || isForbidden(teamsQuery.error)) {
    return (
      <main {...applyStyles(styles.main)}>
        {header()}
        <OrganizationTeamsForbidden organizationId={organizationId} />
      </main>
    );
  }

  if (caps.loading || teamsQuery.isPending) {
    return (
      <main {...applyStyles(styles.main)}>
        {header()}
        <OrganizationTeamsLoading />
      </main>
    );
  }

  if (!teamsQuery.data) {
    return (
      <main {...applyStyles(styles.main)}>
        {header()}
        <OrganizationTeamsError
          onRetry={() => {
            void teamsQuery.refetch();
          }}
        />
      </main>
    );
  }

  if (teams.length === 0) {
    return (
      <main {...applyStyles(styles.main)}>
        {header()}
        <OrganizationTeamsEmpty
          organizationId={organizationId}
          showCreateCompetition={
            competitionsKnown && competitions.length === 0 && canCreateCompetition
          }
        />
      </main>
    );
  }

  // Keep a deep-linked competition ID intact until the competitions list is known.
  const effectiveCompetition = !competitionsKnown
    ? competitionFilter
    : competitionFilter === "all" ||
        competitions.some((competition) => competition.id === competitionFilter)
      ? competitionFilter
      : "all";
  const statusFilter =
    effectiveCompetition !== "all" && requestedStatus === "none" ? "all" : requestedStatus;
  const activeFilter: OrganizationTeamsFilter = {
    query,
    status: statusFilter,
    competitionId: effectiveCompetition,
  };
  const filterReadiness = getParticipationFilterReadiness(
    activeFilter,
    competitions,
    participantResults,
    competitionsState,
  );
  const visible = filterOrganizationTeams(teams, activeFilter, index);
  const hasSearch = query.trim().length > 0;
  const hasFacetFilter = statusFilter !== "all" || effectiveCompetition !== "all";
  const filtering = hasSearch || hasFacetFilter;

  const complete = effectiveCompetition === "all" ? index.complete : filterReadiness === "ready";
  const { groups, pendingEntries } = groupOrganizationTeams(
    visible,
    index,
    effectiveCompetition,
    complete,
  );
  const collapsed = search.collapsed ?? (!filtering && groups.length > 1 ? ["none"] : []);
  const countLabel =
    filterReadiness === "loading"
      ? t("org.teams.filterLoadingCount")
      : filterReadiness !== "ready"
        ? t("org.teams.filterUnavailableCount")
        : filtering
          ? t("org.teams.countFiltered", { shown: visible.length, total: teams.length })
          : t("org.teams.count", { count: teams.length });

  const showFilterUnavailable =
    visible.length === 0 && (filterReadiness === "error" || filterReadiness === "forbidden");

  return (
    <main {...applyStyles(styles.main)}>
      {header(countLabel)}
      {teamsQuery.isError ? (
        <Alert variant="warning">
          <AlertDescription>{t("org.teams.refreshFailed")}</AlertDescription>
        </Alert>
      ) : null}
      {participationRefused &&
      !participationFailed &&
      !participationLoading &&
      !showFilterUnavailable ? (
        <Alert variant="warning">
          <AlertDescription>{t("org.teams.partialForbidden")}</AlertDescription>
        </Alert>
      ) : null}
      {participationFailed && !participationLoading && !showFilterUnavailable ? (
        <div {...applyStyles(styles.feedback)}>
          <Alert variant="warning">
            <AlertDescription>{t("org.teams.partial")}</AlertDescription>
          </Alert>
          <Button onClick={retryParticipation} type="button" variant="outline">
            {t("common.retry")}
          </Button>
        </div>
      ) : null}
      <OrganizationTeamsToolbar
        activeFilter={activeFilter}
        applyFilters={applyFilters}
        competitions={competitions}
        complete={index.complete}
        showFilters={competitions.length > 0 || hasFacetFilter}
      />
      {visible.length === 0 && filterReadiness === "loading" ? (
        <OrganizationTeamsFilterLoading />
      ) : showFilterUnavailable ? (
        <OrganizationTeamsFilterUnavailable
          kind={filterReadiness}
          onClear={clearAllFilters}
          onRetry={filterReadiness === "error" ? retryParticipation : undefined}
        />
      ) : visible.length === 0 ? (
        <OrganizationTeamsNoMatches
          hasFacetFilter={hasFacetFilter}
          onClear={clearAllFilters}
          query={query}
        />
      ) : (
        <OrganizationTeamsDirectory
          organizationId={organizationId}
          groups={groups}
          pendingEntries={pendingEntries}
          loading={participationLoading && !complete}
          expanded={search.expanded}
          onExpand={(id) => onSearchChange({ ...search, expanded: id })}
          collapsed={collapsed}
          onToggle={(group) =>
            onSearchChange({
              ...search,
              collapsed: collapsed.includes(group)
                ? collapsed.filter((key) => key !== group)
                : [...collapsed, group],
            })
          }
        />
      )}
    </main>
  );
}
