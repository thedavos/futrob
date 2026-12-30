import type { CompetitionRosterMembership } from "../domain/entities/competition-roster-membership.ts";
import type { CompetitionRosterState } from "../domain/entities/competition-roster-state.ts";
import type { PlayerGameAccount } from "../domain/entities/player-game-account.ts";
import type { PlayerProfile } from "../domain/entities/player-profile.ts";
import type { Team } from "../domain/entities/team.ts";
import { GameAccountConflict } from "../domain/errors/team.errors.ts";
import type { CompetitionRosterMembershipRepository } from "../domain/ports/competition-roster-membership.repository.ts";
import type { CompetitionRosterStateRepository } from "../domain/ports/competition-roster-state.repository.ts";
import type { PlayerGameAccountRepository } from "../domain/ports/player-game-account.repository.ts";
import type { PlayerProfileRepository } from "../domain/ports/player-profile.repository.ts";
import type { RosterCapacityPort } from "../domain/ports/roster-capacity.port.ts";
import type {
  RosterMutationPort,
  RosterMutationScope,
} from "../domain/ports/roster-mutation.port.ts";
import type { TeamRepository } from "../domain/ports/team.repository.ts";

/** In-memory Team ports shared by the use-case tests of this package. */
export class Teams implements TeamRepository {
  rows: Team[] = [];
  async findById(organizationId: Team["organizationId"], teamId: Team["id"]) {
    return (
      this.rows.find((row) => row.id === teamId && row.organizationId === organizationId) ?? null
    );
  }
  async findByIds(organizationId: Team["organizationId"], teamIds: readonly Team["id"][]) {
    const wanted = new Set(teamIds);
    return this.rows.filter((row) => row.organizationId === organizationId && wanted.has(row.id));
  }
  async findByCreationKey(creationKey: string) {
    return this.rows.find((row) => row.creationKey === creationKey) ?? null;
  }
  async save(team: Team) {
    this.rows.push(team);
    return team;
  }
}

export class Rosters implements CompetitionRosterMembershipRepository {
  rows: CompetitionRosterMembership[] = [];
  async findById(id: string) {
    return this.rows.find((row) => row.id === id) ?? null;
  }
  async findByIds(ids: readonly string[]) {
    const wanted = new Set(ids);
    return this.rows.filter((row) => wanted.has(row.id));
  }
  async findByIdInScope(
    organizationId: CompetitionRosterMembership["organizationId"],
    competitionId: CompetitionRosterMembership["competitionId"],
    teamId: CompetitionRosterMembership["teamId"],
    id: string,
  ) {
    return (
      this.rows.find(
        (row) =>
          row.id === id &&
          row.organizationId === organizationId &&
          row.competitionId === competitionId &&
          row.teamId === teamId,
      ) ?? null
    );
  }
  async findByPlayerAndCompetition(
    playerProfileId: string,
    competitionId: CompetitionRosterMembership["competitionId"],
  ) {
    return (
      this.rows.find(
        (row) => row.playerProfileId === playerProfileId && row.competitionId === competitionId,
      ) ?? null
    );
  }
  async findByTeamPlayerCompetition(
    teamId: CompetitionRosterMembership["teamId"],
    playerProfileId: string,
    competitionId: CompetitionRosterMembership["competitionId"],
  ) {
    return (
      this.rows.find(
        (row) =>
          row.teamId === teamId &&
          row.playerProfileId === playerProfileId &&
          row.competitionId === competitionId,
      ) ?? null
    );
  }
  async listByPlayerProfile(playerProfileId: string) {
    return this.rows.filter((row) => row.playerProfileId === playerProfileId);
  }
  async listByCompetitionAndPlayers(
    organizationId: CompetitionRosterMembership["organizationId"],
    competitionId: CompetitionRosterMembership["competitionId"],
    playerProfileIds: readonly string[],
  ) {
    const wanted = new Set(playerProfileIds);
    return this.rows.filter(
      (row) =>
        row.organizationId === organizationId &&
        row.competitionId === competitionId &&
        wanted.has(row.playerProfileId),
    );
  }
  async listByTeam(
    organizationId: CompetitionRosterMembership["organizationId"],
    competitionId: CompetitionRosterMembership["competitionId"],
    teamId: CompetitionRosterMembership["teamId"],
  ) {
    return this.rows.filter(
      (row) =>
        row.organizationId === organizationId &&
        row.competitionId === competitionId &&
        row.teamId === teamId,
    );
  }
  async removeByTeam(
    organizationId: CompetitionRosterMembership["organizationId"],
    competitionId: CompetitionRosterMembership["competitionId"],
    teamId: CompetitionRosterMembership["teamId"],
  ) {
    const removed = await this.listByTeam(organizationId, competitionId, teamId);
    this.rows = this.rows.filter((row) => !removed.includes(row));
  }
  async add(membership: CompetitionRosterMembership) {
    const existing = await this.findByPlayerAndCompetition(
      membership.playerProfileId,
      membership.competitionId,
    );
    if (existing && existing.teamId !== membership.teamId) return null;
    if (existing) return existing;
    this.rows.push(membership);
    return membership;
  }
  async update(membership: CompetitionRosterMembership) {
    const index = this.rows.findIndex((row) => row.id === membership.id);
    if (index >= 0) this.rows[index] = membership;
    return membership;
  }
}

export class RosterStates implements CompetitionRosterStateRepository {
  rows = new Map<string, CompetitionRosterState>();
  key(state: CompetitionRosterState) {
    return `${state.organizationId}:${state.competitionId}:${state.teamId}`;
  }
  async get(
    organizationId: CompetitionRosterState["organizationId"],
    competitionId: CompetitionRosterState["competitionId"],
    teamId: CompetitionRosterState["teamId"],
  ) {
    return (
      this.rows.get(this.key({ organizationId, competitionId, teamId, lockedAt: null })) ?? null
    );
  }
  async save(state: CompetitionRosterState) {
    this.rows.set(this.key(state), state);
    return state;
  }
}

export class Capacity implements RosterCapacityPort {
  constructor(private readonly maxSize = 11) {}
  async getMaxRosterSize() {
    return this.maxSize;
  }
}

export class Profiles implements PlayerProfileRepository {
  rows: PlayerProfile[] = [];
  async findById(playerProfileId: string) {
    return this.rows.find((row) => row.id === playerProfileId) ?? null;
  }
  async findByActor(actorId: PlayerProfile["actorId"]) {
    return this.rows.find((row) => row.actorId === actorId) ?? null;
  }
  async saveIfAbsent(profile: PlayerProfile) {
    const existing = await this.findByActor(profile.actorId);
    if (existing) return existing;
    this.rows.push(profile);
    return profile;
  }
}

export class Accounts implements PlayerGameAccountRepository {
  rows: PlayerGameAccount[] = [];
  async findById(id: string) {
    return this.rows.find((row) => row.id === id) ?? null;
  }
  async findByIds(ids: readonly string[]) {
    const wanted = new Set(ids);
    return this.rows.filter((row) => wanted.has(row.id));
  }
  async listByProfile(playerProfileId: string) {
    return this.rows.filter((row) => row.playerProfileId === playerProfileId);
  }
  async findByNormalizedIdentifier(normalizedIdentifier: string) {
    return this.rows.filter((row) => row.normalizedIdentifier === normalizedIdentifier);
  }
  async saveIfAbsent(account: PlayerGameAccount) {
    const existing = this.rows.find(
      (row) =>
        row.playerProfileId === account.playerProfileId &&
        row.normalizedIdentifier === account.normalizedIdentifier &&
        row.platform === account.platform &&
        row.gameEdition === account.gameEdition,
    );
    if (existing) return existing;
    this.rows.push(account);
    return account;
  }
  async updateDeclaredIdentity(account: PlayerGameAccount) {
    const existing = this.rows.find(
      (row) =>
        row.id !== account.id &&
        row.playerProfileId === account.playerProfileId &&
        row.normalizedIdentifier === account.normalizedIdentifier &&
        row.platform === account.platform &&
        row.gameEdition === account.gameEdition,
    );
    if (existing) {
      throw new GameAccountConflict({
        code: "teams.game_account_conflict",
        message: "Game account already exists",
      });
    }
    const index = this.rows.findIndex((row) => row.id === account.id);
    if (index < 0) return null;
    this.rows[index] = account;
    return account;
  }
  async setProviderExternalPlayerId(input: {
    readonly accountId: string;
    readonly providerExternalPlayerId: string;
  }) {
    const index = this.rows.findIndex((row) => row.id === input.accountId);
    if (index < 0) return null;
    const updated = {
      ...this.rows[index],
      providerExternalPlayerId: input.providerExternalPlayerId,
    };
    this.rows[index] = updated;
    return updated;
  }
  async findByCorrelation(input: {
    readonly platform: PlayerGameAccount["platform"];
    readonly gameEdition: string;
    readonly providerExternalPlayerId?: string;
    readonly normalizedIdentifier?: string;
  }) {
    return this.rows.filter(
      (row) =>
        row.platform === input.platform &&
        row.gameEdition === input.gameEdition &&
        ((input.providerExternalPlayerId !== undefined &&
          row.providerExternalPlayerId === input.providerExternalPlayerId) ||
          (input.normalizedIdentifier !== undefined &&
            row.normalizedIdentifier === input.normalizedIdentifier)),
    );
  }
}

export class SerialRosterMutations implements RosterMutationPort {
  private tail = Promise.resolve();

  async runExclusive<T>(_scope: RosterMutationScope, operation: () => Promise<T>): Promise<T> {
    const previous = this.tail;
    let release: () => void = () => undefined;
    this.tail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await operation();
    } finally {
      release();
    }
  }
}
