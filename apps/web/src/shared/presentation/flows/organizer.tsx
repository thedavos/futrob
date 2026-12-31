import { Link } from "@tanstack/react-router";
import { AccessDeniedState } from "../access-denied-state.tsx";
import { useI18n } from "../i18n/i18n-provider.tsx";
import { CompetitionDisputesPageView } from "@/modules/results/presentation/competition-disputes-page.tsx";
import { NO_DISPUTE_FILTERS } from "@/modules/results/presentation/competition-disputes-filters.ts";
import { OrganizationTeamsPage } from "@/modules/teams/presentation/organization-teams-page.tsx";
import { CompetitionRulesPageView } from "@/modules/competitions/presentation/competition-rules-page.tsx";
import { publishedDraft } from "@/modules/competitions/presentation/competition-rules-fixtures.ts";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { CompetitionExploreListingDto } from "@futrob/api-contracts";
import { OrganizationHomePage } from "@/modules/organizations/presentation/organization-home-page.tsx";
import { OrganizationSettingsPage } from "@/modules/organizations/presentation/organization-settings-page.tsx";
import { OrganizationMembersPage } from "@/modules/organizations/presentation/organization-members-page.tsx";
import { OrganizationPlanRoute } from "@/modules/billing/presentation/organization-plan-page.tsx";
import { CreateCompetitionForm } from "@/modules/competitions/presentation/create-competition-form.tsx";
import { OrganizationCompetitionsPage } from "@/modules/competitions/presentation/organization-competitions-page.tsx";
import {
  CompetitionSetupPage,
  type CompetitionSetupStep,
} from "@/modules/competitions/presentation/competition-setup-page.tsx";
import { CompetitionOverviewView } from "@/modules/competitions/presentation/overview/competition-overview-page.tsx";
import {
  OVERVIEW_NOW,
  overviewCompetition,
  overviewTeams,
  overviewEntries,
  overviewEncounters,
  overviewActivities,
} from "@/modules/competitions/presentation/overview/competition-overview.fixtures.ts";
import { CompetitionEncountersPageView } from "@/modules/results/presentation/competition-encounters-page.tsx";
import { CompetitionSanctionsPageView } from "@/modules/competitions/presentation/sanctions/competition-sanctions-page.tsx";
import { AuditPageView } from "@/modules/organizations/presentation/audit/audit-page.tsx";
import type { AuditFilters } from "@/modules/organizations/presentation/audit/audit-filters.tsx";
import { configureCompetitionsStory } from "@/modules/competitions/presentation/competitions-story-client.ts";
import { queryKeys } from "../query/query-keys.ts";
import { Season } from "./season.tsx";
import { Teams } from "./captain.tsx";
import { create, profiles, useFlow } from "./session.tsx";

const organizationId = "org-story";
const scope = { organizationId, competitionId: "competition-1" };
const home = profiles.Organizer.home;
export function Organizer({ path }: { path: string }) {
  const { league, profile } = useFlow();
  const [step, setStep] = useState<CompetitionSetupStep>("information");
  const { t } = useI18n();
  if (league.denied)
    return (
      <AccessDeniedState
        exit={{ label: t("player.backToWorkspace"), link: <Link to="/player" /> }}
      />
    );
  if (path === home || path === "/orgs")
    return <OrganizationHomePage organizationId={organizationId} />;
  if (path === home + "/teams") return <OrganizationTeams />;
  if (path.endsWith("/disputes")) return <Disputes />;
  if (path.endsWith("/rules"))
    return (
      <CompetitionRulesPageView
        {...scope}
        state={{ kind: "ready", draft: publishedDraft, canEdit: false }}
      />
    );
  if (path === create) return <CreateCompetitionForm organizationId={organizationId} />;
  if (path.endsWith("/setup"))
    return (
      <CompetitionSetupPage
        organizationId={organizationId}
        competitionId={path.split("/")[4]!}
        currentStep={step}
        onStepChange={setStep}
      />
    );
  if (path.endsWith("/settings"))
    return <OrganizationSettingsPage organizationId={organizationId} />;
  if (path.endsWith("/plan"))
    return <OrganizationPlanRoute organizationId={organizationId} name={league.organization} />;
  if (path.endsWith("/members"))
    return (
      <OrganizationMembersPage
        organizationId={organizationId}
        organizationName={league.organization}
      />
    );
  if (path.endsWith("/audit")) return <Audit />;
  if (path.endsWith("/competitions"))
    return (
      <OrganizationCompetitionsPage
        organizationId={organizationId}
        organizationName={league.organization}
      />
    );
  if (path.endsWith("/teams") || path === "/entries") return <Teams />;
  if (path.endsWith("/sanctions")) return <Sanctions />;
  if (path.endsWith("/encounters") || path.endsWith("/matches"))
    return (
      <CompetitionEncountersPageView
        {...scope}
        page={profile === "Organizer" ? "competition.encounters" : "competitionPlayer.matches"}
        state={{ kind: "ready", data: overviewEncounters }}
      />
    );
  if (path === "/schedule" || /\/(fixture|stats|team-performance|rankings)$/.test(path))
    return <Season path={path} />;
  return <Overview />;
}

function OrganizationTeams() {
  const [search, onSearchChange] = useState({});
  return (
    <OrganizationTeamsPage
      organizationId={organizationId}
      search={search}
      onSearchChange={onSearchChange}
    />
  );
}

function Disputes() {
  const [filters, onFiltersChange] = useState(NO_DISPUTE_FILTERS);
  const { league } = useFlow();
  return (
    <CompetitionDisputesPageView
      {...scope}
      filters={filters}
      onFiltersChange={onFiltersChange}
      state={{
        kind: "ready",
        data: {
          competition: { id: scope.competitionId, name: league.name, timeZone: "America/Lima" },
          disputes:
            league.decision === "official"
              ? []
              : [
                  {
                    encounterId: "dispute-1",
                    status: "disputed",
                    home: { teamId: "team-home", name: "Cuervos FC" },
                    away: { teamId: "team-away", name: "Maderas FC" },
                    scheduledStartAt: league.kickoff,
                    since: "2026-09-17T04:00:00.000Z",
                    dispute: {
                      id: "dispute-1",
                      status: "open",
                      openedByTeamId: "team-away",
                      openedAt: "2026-09-17T04:00:00.000Z",
                      reviewStartedAt: null,
                    },
                  },
                ],
        },
      }}
    />
  );
}

function Overview() {
  const { league: l, update, go, profile } = useFlow();
  const client = useQueryClient();
  const [listing, setListing] = useState<CompetitionExploreListingDto>("listed");
  const competition = {
    ...overviewCompetition,
    id: scope.competitionId,
    organizationId,
    name: l.name || overviewCompetition.name,
    status: l.stage === "new" ? ("draft" as const) : l.stage,
  };
  const manage = profile === "Organizer";
  return (
    <CompetitionOverviewView
      {...scope}
      now={OVERVIEW_NOW}
      organizationSlug="liga-norte"
      competition={{ status: "ready", data: competition }}
      activities={{
        status: "ready",
        data: { activities: [...overviewActivities], nextCursor: null },
      }}
      entries={{ status: "ready", data: overviewEntries }}
      teams={{ status: "ready", data: overviewTeams }}
      encounters={{ status: "ready", data: overviewEncounters }}
      exploreListing={
        manage ? { value: listing, saving: false, failed: false, onChange: setListing } : null
      }
      lifecycle={
        manage
          ? {
              name: competition.name,
              status: competition.status,
              unofficialEncounters: overviewEncounters.encounters.filter(
                (row) => row.status !== "official",
              ).length,
              pending: false,
              run: async ({ action }) => {
                if (action === "delete_draft") {
                  go(home);
                  return;
                }
                const [stage, auditAction] = (
                  {
                    pause: ["paused", "competitions.paused"],
                    resume: ["published", "competitions.resumed"],
                    finish: ["finished", "competitions.finished"],
                    archive: ["archived", "competitions.archived"],
                  } as const
                )[action];
                update({ stage }, { action: auditAction, reason: competition.name });
                configureCompetitionsStory({
                  organizationCompetitions: { competitions: [{ ...competition, status: stage }] },
                });
                await client.invalidateQueries({
                  queryKey: queryKeys.competitions.byOrganization(organizationId),
                });
              },
            }
          : null
      }
    />
  );
}

function Audit() {
  const { league } = useFlow();
  const [filters, onFilter] = useState<AuditFilters>({});
  const [grouped, onGroupChange] = useState(false);
  const entries = league.log
    .map(({ action, reason }, i) => ({
      id: String(i),
      actorId: "actor-story",
      actorName: league.player,
      organizationId,
      competitionId: scope.competitionId,
      requestId: null,
      reason,
      action,
      occurredAt: "2026-11-10T14:00:00.000Z",
      object: {
        type: "competition" as const,
        id: scope.competitionId,
        label: league.name,
        href: home + "/competitions/competition-1",
      },
    }))
    .reverse()
    .filter(
      (row) =>
        (!filters.action || row.action === filters.action) &&
        (!filters.actorId || filters.actorId === row.actorId) &&
        (!filters.from || row.occurredAt >= filters.from) &&
        (!filters.to || row.occurredAt <= filters.to),
    );
  return (
    <AuditPageView
      organizationId={organizationId}
      presentation={{ name: league.organization, grouped, onGroupChange }}
      actorOptions={[{ id: "actor-story", label: league.player }]}
      competitionOptions={[{ id: scope.competitionId, label: league.name }]}
      filters={filters}
      onFilter={onFilter}
      page={1}
      canPrevious={false}
      onNext={() => undefined}
      onPrevious={() => undefined}
      state={{ kind: "ready", data: { entries, nextCursor: null } }}
    />
  );
}

function Sanctions() {
  const {
    league: { sanctions, detail },
    update,
  } = useFlow();
  const recorded = "2026-11-10T14:00:00.000Z";
  return (
    <CompetitionSanctionsPageView
      {...scope}
      state={{ kind: "ready", data: { sanctions } }}
      commands={{
        impose: async (input) => {
          const { target } = input;
          const row = {
            id: String(sanctions.length + 1),
            competitionId: scope.competitionId,
            targetType: target.type,
            teamId: target.type === "team" ? target.teamId : detail.team.id,
            playerProfileId: target.type === "player" ? target.playerProfileId : null,
            teamName: detail.team.name,
            playerName:
              target.type === "player"
                ? (detail.members.find(
                    (row) => row.membership.playerProfileId === target.playerProfileId,
                  )?.presentation.displayName ?? null)
                : null,
            type: input.type,
            reason: input.reason,
            pointsDeducted: input.pointsDeducted ?? null,
            suspensionMatches: input.suspensionMatches ?? null,
            encounterId: input.encounterId ?? null,
            revocation: null,
            imposedAt: recorded,
            imposedByActorId: "actor-story",
            requestId: "story",
          };
          update(
            { sanctions: [row, ...sanctions] },
            { action: "sanctions.imposed", reason: input.reason },
          );
        },
        revoke: async (id, reason) =>
          update(
            {
              sanctions: sanctions.map((row) =>
                row.id === id
                  ? {
                      ...row,
                      revocation: {
                        actorId: "actor-story",
                        revokedAt: recorded,
                        reason,
                        requestId: "story",
                      },
                    }
                  : row,
              ),
            },
            { action: "sanctions.revoked", reason },
          ),
      }}
    />
  );
}
