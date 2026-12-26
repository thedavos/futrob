import type { CompetitionRepository } from "@futrob/competitions";
import type {
  ManualCaptureAuthorityPort,
  ManualCaptureEncounter,
  ManualCaptureEncounterReader,
  ManualCapturePlayer,
  ManualCaptureRosterReader,
} from "@futrob/game-data";
import type { ActorContactReader } from "@futrob/identity";
import { RESULT_PERMISSION, type TeamRepresentationPort } from "@futrob/results";
import {
  officialMatchSchedules,
  type EncounterScheduleRepository,
  type OfficialMatchRepository,
} from "@futrob/scheduling";
import type {
  ActorId,
  AuthorizationPort,
  EncounterId,
  OrganizationId,
  Permission,
  TeamId,
} from "@futrob/shared-kernel";
import type {
  CompetitionRosterMembershipRepository,
  PlayerGameAccountRepository,
  PlayerProfileBatchReader,
  TeamRepository,
} from "@futrob/teams";

/** Joins the schedule, the Teams and the competition's result source for game-data. */
export class SchedulingManualCaptureEncounterReader implements ManualCaptureEncounterReader {
  constructor(
    private readonly deps: {
      readonly encounters: Pick<EncounterScheduleRepository, "findById">;
      readonly officialMatches: Pick<OfficialMatchRepository, "listByEncounter">;
      readonly competitions: Pick<CompetitionRepository, "findById">;
      readonly teams: Pick<TeamRepository, "findByIds">;
    },
  ) {}

  async read(
    organizationId: OrganizationId,
    encounterId: EncounterId,
  ): Promise<ManualCaptureEncounter | null> {
    const snapshot = await this.deps.encounters.findById(encounterId);
    if (!snapshot || snapshot.organizationId !== organizationId) return null;
    const [draft, teams, matches] = await Promise.all([
      this.deps.competitions.findById(organizationId, snapshot.competitionId),
      this.deps.teams.findByIds(organizationId, [snapshot.homeTeamId, snapshot.awayTeamId]),
      this.deps.officialMatches.listByEncounter(encounterId),
    ]);
    const home = teams.find((team) => team.id === snapshot.homeTeamId);
    const away = teams.find((team) => team.id === snapshot.awayTeamId);
    if (!draft || !home || !away) return null;
    const { competition } = draft;
    return {
      organizationId,
      competitionId: snapshot.competitionId,
      encounterId,
      home: { teamId: home.id, name: home.name },
      away: { teamId: away.id, name: away.name },
      slots: officialMatchSchedules(snapshot, matches).map(({ slot, scheduledStartAt }) => ({
        officialSlot: slot,
        scheduledStartAt,
      })),
      game: {
        edition: competition.gameEdition,
        platform: competition.platform,
        mode: competition.modality,
      },
      resultSourceIsManual: competition.resultSource === "manual",
      playerStatsEnabled: competition.manualPlayerStatsEnabled,
    };
  }
}

/**
 * The roster of a Team, named by the game account each player declared for it. A manual
 * competition asks nobody for one, so the rest go by the name of their Futrob account.
 */
export class TeamsManualCaptureRosterReader implements ManualCaptureRosterReader {
  constructor(
    private readonly rosters: Pick<CompetitionRosterMembershipRepository, "listByTeam">,
    private readonly accounts: Pick<
      PlayerGameAccountRepository,
      "findByIds" | "listByProfile" | "listByProfiles"
    >,
    private readonly profiles: Pick<PlayerProfileBatchReader, "findByIds">,
    private readonly contacts: ActorContactReader,
  ) {}

  async listPlayers(
    input: Parameters<ManualCaptureRosterReader["listPlayers"]>[0],
  ): Promise<readonly ManualCapturePlayer[]> {
    const memberships = await this.rosters.listByTeam(
      input.organizationId,
      input.competitionId,
      input.teamId,
    );
    const pinnedIds = memberships.flatMap((member) => member.gameAccountId ?? []);
    const unpinned = memberships
      .filter((member) => member.gameAccountId === null)
      .map((member) => member.playerProfileId);
    const [pinned, declared] = await Promise.all([
      pinnedIds.length > 0 ? this.accounts.findByIds(pinnedIds) : [],
      unpinned.length > 0 ? this.accountsOf(unpinned) : [],
    ]);
    const nameByAccount = new Map(pinned.map((account) => [account.id, account.identifier]));
    const nameByProfile = new Map<string, string>();
    for (const account of declared) {
      if (!nameByProfile.has(account.playerProfileId)) {
        nameByProfile.set(account.playerProfileId, account.identifier);
      }
    }
    const players = memberships.map(({ playerProfileId, gameAccountId }) => ({
      playerProfileId,
      displayName:
        (gameAccountId === null
          ? nameByProfile.get(playerProfileId)
          : nameByAccount.get(gameAccountId)) ?? null,
    }));
    const accountNames = await this.accountNamesOf(
      players.flatMap((player) => (player.displayName === null ? player.playerProfileId : [])),
    );
    return players.map((player) => ({
      ...player,
      displayName: player.displayName ?? accountNames.get(player.playerProfileId) ?? null,
    }));
  }

  /** Futrob account names by player profile. The contact's email never leaves this method. */
  private async accountNamesOf(
    profileIds: readonly string[],
  ): Promise<ReadonlyMap<string, string>> {
    if (profileIds.length === 0) return new Map();
    const profiles = await this.profiles.findByIds(profileIds);
    const contacts = await this.contacts.listByActorIds(profiles.map(({ actorId }) => actorId));
    const nameByActor = new Map(
      contacts.flatMap(({ actorId, displayName, email }) => {
        const name = displayName.trim();
        // Rivals read this list: an account named after its own address stays unnamed.
        const isAddress = name.toLowerCase() === email.trim().toLowerCase();
        return name === "" || isAddress ? [] : [[actorId, name] as const];
      }),
    );
    return new Map(
      profiles.flatMap(({ id, actorId }) => {
        const name = nameByActor.get(actorId);
        return name === undefined ? [] : [[id, name] as const];
      }),
    );
  }

  private async accountsOf(profileIds: readonly string[]) {
    if (this.accounts.listByProfiles) return this.accounts.listByProfiles(profileIds);
    const lists = await Promise.all(profileIds.map((id) => this.accounts.listByProfile(id)));
    return lists.flat();
  }
}

/** Captures need the same authority as the selection commands that will use them. */
export class ResultsManualCaptureAuthority implements ManualCaptureAuthorityPort {
  constructor(
    private readonly authorization: Pick<AuthorizationPort, "decide">,
    private readonly representation: TeamRepresentationPort,
  ) {}

  async canCapture({
    actorId,
    encounter,
    actingTeamId,
  }: Parameters<ManualCaptureAuthorityPort["canCapture"]>[0]): Promise<boolean> {
    if (actingTeamId === null) {
      return this.allows(actorId, RESULT_PERMISSION.resultApprove, encounter);
    }
    if (actingTeamId !== encounter.home.teamId && actingTeamId !== encounter.away.teamId) {
      return false;
    }
    const represents = await this.representation.findRepresentation({
      actorId,
      organizationId: encounter.organizationId,
      competitionId: encounter.competitionId,
      teamId: actingTeamId,
    });
    return (
      represents !== null &&
      this.allows(actorId, RESULT_PERMISSION.officialSelectionPropose, encounter, actingTeamId)
    );
  }

  async canRead({
    actorId,
    encounter,
  }: Parameters<ManualCaptureAuthorityPort["canRead"]>[0]): Promise<boolean> {
    return (
      (await this.allows(actorId, RESULT_PERMISSION.officialSelectionPropose, encounter)) ||
      this.allows(actorId, RESULT_PERMISSION.resultApprove, encounter)
    );
  }

  private async allows(
    actorId: ActorId,
    permission: Permission,
    encounter: ManualCaptureEncounter,
    teamId?: TeamId,
  ): Promise<boolean> {
    const decision = await this.authorization.decide({
      actorId,
      permission,
      scope: {
        organizationId: encounter.organizationId,
        competitionId: encounter.competitionId,
        encounterId: encounter.encounterId,
        ...(teamId && { teamId }),
      },
    });
    return decision.allowed;
  }
}
