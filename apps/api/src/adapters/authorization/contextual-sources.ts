import type {
  CompetitionEntryRepository,
  CompetitionMembershipRepository,
  CompetitionRepository,
} from "@futrob/competitions";
import type {
  AccessGrantRepository,
  MembershipRepository,
  OrganizationRepository,
  PlatformRoleRepository,
} from "@futrob/organizations";
import type { EncounterScheduleSnapshot as EncounterAuthorizationSnapshot } from "@futrob/scheduling";
import type {
  ActorId,
  AuthorizationScope,
  CompetitionId,
  EncounterId,
  OrganizationId,
  TeamId,
} from "@futrob/shared-kernel";
import type {
  CompetitionRosterMembershipRepository,
  PlayerProfileRepository,
  TeamRepository,
} from "@futrob/teams";

export interface EncounterAuthorizationReader {
  findById(encounterId: EncounterId): Promise<EncounterAuthorizationSnapshot | null>;
  findByIds(
    encounterIds: readonly EncounterId[],
  ): Promise<readonly EncounterAuthorizationSnapshot[]>;
}

export type AuthorizationSources = {
  readonly organizations: OrganizationRepository;
  readonly organizationMemberships: MembershipRepository;
  readonly competitionMemberships: CompetitionMembershipRepository;
  readonly competitions: CompetitionRepository;
  readonly entries: CompetitionEntryRepository;
  readonly teams: TeamRepository;
  readonly profiles: PlayerProfileRepository;
  readonly rosters: CompetitionRosterMembershipRepository;
  readonly grants: AccessGrantRepository;
  readonly platformRoles: PlatformRoleRepository;
  readonly encounters?: EncounterAuthorizationReader;
};

export type LayerSources = ReturnType<typeof layerSources>;

/**
 * The reads authorization needs, memoized for one request so scopes that share an
 * organization, competition, profile or Team entry do not repeat the same query.
 *
 * With `siblingTeamIds` (see `siblingTeamsOf`), the first Team or entry asked for loads those of
 * every sibling, and the actor's one roster in the competition answers for all of them, so the
 * reads do not grow with the number of Teams. A Team outside the siblings is read alone.
 */
export function layerSources(
  deps: AuthorizationSources,
  snapshots: ReadonlyMap<EncounterId, EncounterAuthorizationSnapshot> | null,
  siblingTeamIds: readonly TeamId[] | null,
) {
  const siblings = new Set(siblingTeamIds);
  const siblingTeams = once(
    async (organizationId: OrganizationId) =>
      new Map(
        (await deps.teams.findByIds(organizationId, [...siblings])).map(
          (team) => [team.id, team] as const,
        ),
      ),
  );
  /** Every status: a rejected or pending entry still shapes the role. Null when not listable. */
  const siblingEntries = once(
    async (
      organizationId: OrganizationId,
      competitionId: Parameters<CompetitionEntryRepository["findByCompetitionAndTeam"]>[1],
    ) => {
      const entries = await deps.entries.listByCompetitionAndTeams?.(
        organizationId,
        competitionId,
        [...siblings],
      );
      return entries ? new Map(entries.map((entry) => [entry.teamId, entry] as const)) : null;
    },
  );
  /** A profile has at most one roster per competition (unique index). */
  const rosterInCompetition = once(
    (...args: Parameters<CompetitionRosterMembershipRepository["findByPlayerAndCompetition"]>) =>
      deps.rosters.findByPlayerAndCompetition(...args),
  );
  const rostersOfProfile = once(
    (...args: Parameters<CompetitionRosterMembershipRepository["listByPlayerProfile"]>) =>
      deps.rosters.listByPlayerProfile(...args),
  );
  return {
    superuser: once((actorId: ActorId) => deps.platformRoles.findSuperuser(actorId)),
    organization: once((organizationId: OrganizationId) =>
      deps.organizations.getById(organizationId),
    ),
    organizationMembership: once((organizationId: OrganizationId, actorId: ActorId) =>
      deps.organizationMemberships.findByOrgAndActor(organizationId, actorId),
    ),
    competition: once(
      (
        organizationId: OrganizationId,
        competitionId: Parameters<CompetitionRepository["findById"]>[1],
      ) => deps.competitions.findById(organizationId, competitionId),
    ),
    competitionMembership: once(
      (
        competitionId: Parameters<CompetitionMembershipRepository["findByCompetitionAndActor"]>[0],
        actorId: ActorId,
      ) => deps.competitionMemberships.findByCompetitionAndActor(competitionId, actorId),
    ),
    encounter: once(
      async (encounterId: EncounterId): Promise<EncounterAuthorizationSnapshot | null> =>
        snapshots
          ? (snapshots.get(encounterId) ?? null)
          : ((await deps.encounters?.findById(encounterId)) ?? null),
    ),
    team: once(async (organizationId: OrganizationId, teamId: TeamId) =>
      siblings.has(teamId)
        ? ((await siblingTeams(organizationId)).get(teamId) ?? null)
        : deps.teams.findById(organizationId, teamId),
    ),
    entry: once(
      async (
        ...[organizationId, competitionId, teamId]: Parameters<
          CompetitionEntryRepository["findByCompetitionAndTeam"]
        >
      ) => {
        const entries = siblings.has(teamId)
          ? await siblingEntries(organizationId, competitionId)
          : null;
        return entries
          ? (entries.get(teamId) ?? null)
          : deps.entries.findByCompetitionAndTeam(organizationId, competitionId, teamId);
      },
    ),
    profile: once((actorId: ActorId) => deps.profiles.findByActor(actorId)),
    rosterOnTeam: once(
      async (
        ...[teamId, playerProfileId, competitionId]: Parameters<
          CompetitionRosterMembershipRepository["findByTeamPlayerCompetition"]
        >
      ) => {
        if (!siblings.has(teamId))
          return deps.rosters.findByTeamPlayerCompetition(teamId, playerProfileId, competitionId);
        const roster = await rosterInCompetition(playerProfileId, competitionId);
        return roster?.teamId === teamId ? roster : null;
      },
    ),
    /** Holds every roster the scope can match: siblings share the one of their competition. */
    rostersInScope: async (playerProfileId: string, competitionId: CompetitionId | undefined) => {
      if (siblings.size === 0 || !competitionId) return rostersOfProfile(playerProfileId);
      const roster = await rosterInCompetition(playerProfileId, competitionId);
      return roster ? [roster] : [];
    },
  };
}

/**
 * The Teams of a batch that asks about several of one competition, or null when the scopes name
 * at most one Team or do not all share organization and competition: then each Team is read alone.
 */
export function siblingTeamsOf(scopes: readonly AuthorizationScope[]): readonly TeamId[] | null {
  const [first] = scopes;
  if (!first?.organizationId || !first.competitionId) return null;
  const sameCompetition = scopes.every(
    (scope) =>
      scope.organizationId === first.organizationId && scope.competitionId === first.competitionId,
  );
  const teamIds = [...new Set(scopes.flatMap((scope) => (scope.teamId ? [scope.teamId] : [])))];
  return sameCompetition && teamIds.length > 1 ? teamIds : null;
}

/**
 * Starts together every read a scope implies on its own, so resolving its layers in
 * precedence order then finds them loaded. Only the roster reads wait, for the profile.
 */
export async function startScopeReads(
  sources: LayerSources,
  actorId: ActorId,
  scope: AuthorizationScope,
): Promise<void> {
  const { organizationId, competitionId, teamId, encounterId } = scope;
  await Promise.all([
    sources.superuser(actorId),
    organizationId && sources.organization(organizationId),
    organizationId && sources.organizationMembership(organizationId, actorId),
    organizationId && competitionId && sources.competition(organizationId, competitionId),
    organizationId && competitionId && sources.competitionMembership(competitionId, actorId),
    encounterId && sources.encounter(encounterId),
    organizationId && teamId && sources.team(organizationId, teamId),
    organizationId &&
      competitionId &&
      teamId &&
      sources.entry(organizationId, competitionId, teamId),
    (competitionId || teamId || encounterId) && sources.profile(actorId),
  ]);
}

function once<Args extends readonly string[], Result>(
  load: (...args: Args) => Promise<Result>,
): (...args: Args) => Promise<Result> {
  const loaded = new Map<string, Promise<Result>>();
  return (...args) => {
    const key = args.join("\u0000");
    const hit = loaded.get(key);
    if (hit) return hit;
    const next = load(...args);
    loaded.set(key, next);
    return next;
  };
}
