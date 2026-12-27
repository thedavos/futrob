import type { Competition } from "@futrob/competitions";
import type { ExternalClub, GameDataProviderKey, GetExternalClubInput } from "@futrob/game-data";
import type {
  ActiveEncounterPlacement,
  EncounterScheduleSnapshot,
  SeriesResolutionMode,
} from "@futrob/scheduling";
import type { CompetitionId, EncounterId, OrganizationId, TeamId } from "@futrob/shared-kernel";
import type { ExternalClubConnection, Team } from "@futrob/teams";

export type EncounterSide = {
  readonly teamId: TeamId;
  readonly name: string;
  readonly externalClub: ExternalClub | null;
};

export type EncounterSummary = {
  readonly encounterId: EncounterId;
  readonly competition: {
    readonly id: CompetitionId;
    readonly organizationId: OrganizationId;
    readonly name: string;
    readonly timeZone: string;
  };
  readonly round: {
    readonly number: number;
    readonly total: number | null;
  } | null;
  /** Null when the Encounter is not in an active fixture plan. */
  readonly resolutionMode: SeriesResolutionMode | null;
  readonly scheduledStartAt: Date;
  readonly officialMatchCount: 1 | 2;
  readonly home: EncounterSide;
  readonly away: EncounterSide;
};

export type EncounterSummaryDependencies = {
  readonly competitions: {
    findById(
      organizationId: OrganizationId,
      competitionId: CompetitionId,
    ): Promise<{ readonly competition: Competition } | null>;
  };
  readonly teams: {
    findByIds(organizationId: OrganizationId, teamIds: readonly TeamId[]): Promise<readonly Team[]>;
  };
  readonly connections: {
    findByTeams(
      organizationId: OrganizationId,
      teamIds: readonly TeamId[],
    ): Promise<ReadonlyMap<TeamId, ExternalClubConnection>>;
  };
  /** Non-blocking persisted provider metadata lookup; null falls back to connection name + null crest. */
  readonly readCachedExternalClub: (
    providerKey: GameDataProviderKey,
    input: GetExternalClubInput,
  ) => Promise<ExternalClub | null>;
  readonly fixturePlans: {
    findActiveEncounterPlacement(input: {
      readonly organizationId: OrganizationId;
      readonly competitionId: CompetitionId;
      readonly encounterId: EncounterId;
    }): Promise<ActiveEncounterPlacement | null>;
  };
};

/** Names both Teams and places the Encounter in its competition; null when a Team is gone. */
export async function summarizeEncounter(
  deps: EncounterSummaryDependencies,
  snapshot: EncounterScheduleSnapshot,
): Promise<EncounterSummary | null> {
  const [draft, teams, placement] = await Promise.all([
    deps.competitions.findById(snapshot.organizationId, snapshot.competitionId),
    deps.teams.findByIds(snapshot.organizationId, [snapshot.homeTeamId, snapshot.awayTeamId]),
    deps.fixturePlans.findActiveEncounterPlacement({
      organizationId: snapshot.organizationId,
      competitionId: snapshot.competitionId,
      encounterId: snapshot.encounterId,
    }),
  ]);
  const teamsById = new Map(teams.map((team) => [team.id, team]));
  const homeTeam = teamsById.get(snapshot.homeTeamId);
  const awayTeam = teamsById.get(snapshot.awayTeamId);
  if (!homeTeam || !awayTeam) return null;

  const connections = await deps.connections.findByTeams(snapshot.organizationId, [
    homeTeam.id,
    awayTeam.id,
  ]);
  const [home, away] = await Promise.all([
    side(deps, homeTeam, connections.get(homeTeam.id)),
    side(deps, awayTeam, connections.get(awayTeam.id)),
  ]);

  return {
    encounterId: snapshot.encounterId,
    competition: {
      id: snapshot.competitionId,
      organizationId: snapshot.organizationId,
      name: draft?.competition.name ?? snapshot.competitionId,
      timeZone: draft?.competition.timeZone ?? "UTC",
    },
    round: placement ? { number: placement.roundNumber, total: placement.totalRounds } : null,
    resolutionMode: placement?.resolutionMode ?? null,
    scheduledStartAt: snapshot.scheduledStartAt,
    officialMatchCount: snapshot.officialMatchCount,
    home,
    away,
  };
}

async function side(
  deps: EncounterSummaryDependencies,
  team: Team,
  connection: ExternalClubConnection | undefined,
): Promise<EncounterSide> {
  return {
    teamId: team.id,
    name: team.name,
    externalClub: connection ? await clubFromConnection(deps, connection) : null,
  };
}

async function clubFromConnection(
  deps: EncounterSummaryDependencies,
  connection: ExternalClubConnection,
): Promise<ExternalClub> {
  const fallback: ExternalClub = {
    providerKey: connection.providerKey,
    externalClubId: connection.externalClubId,
    name: connection.externalClubName,
    platform: connection.platform,
    gameEdition: connection.gameEdition,
    imageUrl: null,
    crestAssetId: connection.crestAssetId,
  };
  const persisted = await deps.readCachedExternalClub(connection.providerKey, {
    externalClubId: connection.externalClubId,
    platform: connection.platform,
    gameEdition: connection.gameEdition,
  });
  if (!persisted) return fallback;
  return {
    ...persisted,
    name: persisted.name || fallback.name,
    imageUrl: persisted.imageUrl,
  };
}
