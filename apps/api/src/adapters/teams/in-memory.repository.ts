import {
  GameAccountConflict,
  type PlayerExternalClubAssociation,
  type PlayerExternalClubAssociationRepository,
  type PlayerGameAccount,
  type PlayerGameAccountRepository,
  type PlayerProfile,
  type PlayerProfileRepository,
} from "@futrob/teams";
import { compareByTime, TIME_SORT_DIRECTION, type ActorId } from "@futrob/shared-kernel";

export class InMemoryPlayerProfileRepository implements PlayerProfileRepository {
  readonly rows = new Map<string, PlayerProfile>();

  async findById(playerProfileId: string): Promise<PlayerProfile | null> {
    return this.rows.get(playerProfileId) ?? null;
  }

  async findByActor(actorId: ActorId): Promise<PlayerProfile | null> {
    return [...this.rows.values()].find((row) => row.actorId === actorId) ?? null;
  }

  async saveIfAbsent(profile: PlayerProfile): Promise<PlayerProfile> {
    const existing = await this.findByActor(profile.actorId);
    if (existing) return existing;
    this.rows.set(profile.id, profile);
    return profile;
  }
}

export class InMemoryPlayerExternalClubAssociationRepository implements PlayerExternalClubAssociationRepository {
  readonly rows = new Map<string, PlayerExternalClubAssociation>();

  private key(association: PlayerExternalClubAssociation) {
    return `${association.playerProfileId}:${association.providerKey}:${association.externalClubId}`;
  }

  async listByPlayerProfile(
    playerProfileId: string,
  ): Promise<readonly PlayerExternalClubAssociation[]> {
    return [...this.rows.values()]
      .filter((row) => row.playerProfileId === playerProfileId)
      .sort(compareByTime((item) => item.associatedAt, TIME_SORT_DIRECTION.desc));
  }

  async upsertForPlayerProfile(
    association: PlayerExternalClubAssociation,
  ): Promise<PlayerExternalClubAssociation> {
    const key = this.key(association);
    const existing = this.rows.get(key);
    const next: PlayerExternalClubAssociation = existing
      ? { ...association, associatedAt: existing.associatedAt }
      : association;
    this.rows.set(key, next);
    return next;
  }
}

export class InMemoryPlayerGameAccountRepository implements PlayerGameAccountRepository {
  readonly rows = new Map<string, PlayerGameAccount>();

  async findById(id: string): Promise<PlayerGameAccount | null> {
    return this.rows.get(id) ?? null;
  }

  async findByIds(ids: readonly string[]): Promise<readonly PlayerGameAccount[]> {
    const unique = [...new Set(ids)];
    return unique.flatMap((id) => {
      const account = this.rows.get(id);
      return account ? [account] : [];
    });
  }

  async listByProfile(playerProfileId: string): Promise<PlayerGameAccount[]> {
    return [...this.rows.values()].filter((row) => row.playerProfileId === playerProfileId);
  }

  async findByNormalizedIdentifier(normalizedIdentifier: string): Promise<PlayerGameAccount[]> {
    return [...this.rows.values()].filter(
      (row) => row.normalizedIdentifier === normalizedIdentifier,
    );
  }

  async saveIfAbsent(account: PlayerGameAccount): Promise<PlayerGameAccount> {
    const existing = [...this.rows.values()].find(
      (row) =>
        row.playerProfileId === account.playerProfileId &&
        row.normalizedIdentifier === account.normalizedIdentifier &&
        row.platform === account.platform &&
        row.gameEdition === account.gameEdition,
    );
    if (existing) return existing;
    this.rows.set(account.id, account);
    return account;
  }

  async updateDeclaredIdentity(account: PlayerGameAccount): Promise<PlayerGameAccount | null> {
    if (!this.rows.has(account.id)) return null;
    const clash = [...this.rows.values()].find(
      (row) =>
        row.id !== account.id &&
        row.playerProfileId === account.playerProfileId &&
        row.normalizedIdentifier === account.normalizedIdentifier &&
        row.platform === account.platform &&
        row.gameEdition === account.gameEdition,
    );
    if (clash) {
      throw new GameAccountConflict({
        code: "teams.game_account_conflict",
        message: "Game account already exists",
      });
    }
    this.rows.set(account.id, account);
    return account;
  }

  async setProviderExternalPlayerId(input: {
    readonly accountId: string;
    readonly providerExternalPlayerId: string;
  }): Promise<PlayerGameAccount | null> {
    const account = this.rows.get(input.accountId);
    if (!account) return null;
    const updated = { ...account, providerExternalPlayerId: input.providerExternalPlayerId };
    this.rows.set(updated.id, updated);
    return updated;
  }

  async findByCorrelation(input: {
    readonly platform: PlayerGameAccount["platform"];
    readonly gameEdition: string;
    readonly providerExternalPlayerId?: string;
    readonly normalizedIdentifier?: string;
  }): Promise<PlayerGameAccount[]> {
    return [...this.rows.values()].filter(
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
