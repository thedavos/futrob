import type {
  PlayerIdentityQuery,
  PlayerIdentityResolution,
  PlayerIdentityResolverPort,
} from "@futrob/statistics";
import {
  normalizeGameAccountIdentifier,
  type CompetitionRosterBatchReader,
  type CompetitionRosterMembership,
  type PlayerGameAccount,
  type PlayerGameAccountBatchReader,
  type PlayerGameAccountRepository,
} from "@futrob/teams";
import { asCompetitionId, type GamePlatform } from "@futrob/shared-kernel";

const PLATFORM_CANDIDATES = new Map<string, readonly GamePlatform[]>([
  ["playstation", ["playstation"]],
  ["xbox", ["xbox"]],
  ["pc", ["pc"]],
  ["nintendo-switch-1", ["nintendo-switch-1"]],
  ["nintendo-switch-2", ["nintendo-switch-2"]],
  // EA's own keys: the pools of a generation, and the consoles that search on their own.
  ["common-gen5", ["playstation", "xbox", "pc"]],
  ["common-gen4", ["playstation", "xbox"]],
  ["ps5", ["playstation"]],
  ["nx", ["nintendo-switch-1", "nintendo-switch-2"]],
]);

interface Correlation {
  readonly query: PlayerIdentityQuery;
  readonly platforms: readonly GamePlatform[];
  readonly editions: readonly string[];
  /** The provider's name for the player and its id: EA sends a numeric id, other sources a name. */
  readonly normalizedIdentifiers: readonly string[];
}

/**
 * Resolves provider players to player profiles, in this order: an account pinned on the
 * Team's roster in the competition, then any account by provider id, then any account by
 * normalized identifier: the provider's name for the player, or its id. Two candidates at the
 * same step are ambiguous. A global match that the player's roster pins to another account of the
 * same profile takes that account; one of another profile is ambiguous.
 *
 * All players of a result are resolved with three reads (#403): the competition rosters, their
 * accounts, and one correlation lookup for the players the rosters did not match.
 */
export class TeamsPlayerIdentityResolver implements PlayerIdentityResolverPort {
  constructor(
    private readonly rosters: CompetitionRosterBatchReader,
    private readonly accounts: Pick<PlayerGameAccountRepository, "findByIds"> &
      PlayerGameAccountBatchReader,
  ) {}

  async resolveMany(
    queries: readonly PlayerIdentityQuery[],
  ): Promise<readonly PlayerIdentityResolution[]> {
    if (queries.length === 0) return [];
    const correlations = queries.map((query): Correlation => ({
      query,
      platforms: PLATFORM_CANDIDATES.get(query.platform) ?? [],
      editions: gameEditionCandidates(query.gameEdition),
      normalizedIdentifiers: [
        ...new Set([query.displayName, query.externalPlayerId].map(normalizeGameAccountIdentifier)),
      ].filter((identifier) => identifier !== ""),
    }));
    const competitionIds = [
      ...new Set(
        queries.flatMap((query) =>
          query.competitionId === undefined ? [] : [query.competitionId],
        ),
      ),
    ].map(asCompetitionId);
    const rosters = new RosterIndex(
      competitionIds.length === 0 ? [] : await this.rosters.listByCompetitions(competitionIds),
    );
    const accountIds = rosters.accountIds();
    const accountById = new Map(
      (accountIds.length === 0 ? [] : await this.accounts.findByIds(accountIds)).map(
        (account) => [account.id, account] as const,
      ),
    );

    const resolutions = correlations.map((correlation) =>
      resolveOnRoster(correlation, rosters, accountById),
    );
    const unmatched = correlations.filter((_, index) => resolutions[index]?.status === "unmatched");
    if (unmatched.length === 0) return resolutions;

    const candidates = await this.accounts.findByCorrelations({
      platforms: [...new Set(unmatched.flatMap((correlation) => correlation.platforms))],
      gameEditions: [...new Set(unmatched.flatMap((correlation) => correlation.editions))],
      providerExternalPlayerIds: unmatched.map(({ query }) => query.externalPlayerId),
      normalizedIdentifiers: unmatched.flatMap((correlation) => correlation.normalizedIdentifiers),
    });
    return correlations.map((correlation, index) => {
      const onRoster = resolutions[index]!;
      if (onRoster.status !== "unmatched") return onRoster;
      return resolveGlobally(correlation, candidates, rosters, accountById);
    });
  }
}

/** Roster memberships of the queried competitions, indexed the ways the resolver reads them. */
class RosterIndex {
  private readonly byTeam = new Map<string, CompetitionRosterMembership[]>();
  private readonly byPlayer = new Map<string, CompetitionRosterMembership>();

  constructor(private readonly memberships: readonly CompetitionRosterMembership[]) {
    for (const membership of memberships) {
      const team = key(membership.organizationId, membership.competitionId, membership.teamId);
      const list = this.byTeam.get(team) ?? [];
      list.push(membership);
      this.byTeam.set(team, list);
      // A player has at most one roster per competition (unique in Postgres).
      this.byPlayer.set(key(membership.playerProfileId, membership.competitionId), membership);
    }
  }

  accountIds(): string[] {
    return [
      ...new Set(
        this.memberships.flatMap((membership) =>
          membership.gameAccountId === null ? [] : [membership.gameAccountId],
        ),
      ),
    ];
  }

  ofTeam(organizationId: string, competitionId: string, teamId: string) {
    return this.byTeam.get(key(organizationId, competitionId, teamId)) ?? [];
  }

  ofPlayer(playerProfileId: string, competitionId: string, teamId: string | undefined) {
    const membership = this.byPlayer.get(key(playerProfileId, competitionId)) ?? null;
    if (teamId !== undefined && membership?.teamId !== teamId) return null;
    return membership;
  }
}

/** The player's name does not count for an account already linked to another provider id. */
function matchesIdentifier(
  account: PlayerGameAccount,
  { query, normalizedIdentifiers }: Correlation,
): boolean {
  if (!normalizedIdentifiers.includes(account.normalizedIdentifier)) return false;
  return (
    account.providerExternalPlayerId === null ||
    account.providerExternalPlayerId === query.externalPlayerId ||
    account.normalizedIdentifier === normalizeGameAccountIdentifier(query.externalPlayerId)
  );
}

function resolveOnRoster(
  correlation: Correlation,
  rosters: RosterIndex,
  accountById: ReadonlyMap<string, PlayerGameAccount>,
): PlayerIdentityResolution {
  const { query, platforms, editions } = correlation;
  if (
    query.organizationId === undefined ||
    query.competitionId === undefined ||
    query.teamId === undefined
  ) {
    return { status: "unmatched" };
  }
  const accountIds = new Set(
    rosters
      .ofTeam(query.organizationId, query.competitionId, query.teamId)
      .flatMap((membership) =>
        membership.gameAccountId === null ? [] : [membership.gameAccountId],
      ),
  );
  return resolveMatches(
    [...accountIds].flatMap((accountId) => {
      const account = accountById.get(accountId);
      return account &&
        platforms.includes(account.platform) &&
        editions.includes(account.gameEdition) &&
        (account.providerExternalPlayerId === query.externalPlayerId ||
          matchesIdentifier(account, correlation))
        ? [account]
        : [];
    }),
  );
}

function resolveGlobally(
  correlation: Correlation,
  candidates: readonly PlayerGameAccount[],
  rosters: RosterIndex,
  accountById: ReadonlyMap<string, PlayerGameAccount>,
): PlayerIdentityResolution {
  const { query, platforms, editions } = correlation;
  const eligible = candidates.filter(
    (account) => platforms.includes(account.platform) && editions.includes(account.gameEdition),
  );
  let global = resolveMatches(
    eligible.filter((account) => account.providerExternalPlayerId === query.externalPlayerId),
  );
  if (global.status === "unmatched") {
    global = resolveMatches(eligible.filter((account) => matchesIdentifier(account, correlation)));
  }
  if (global.status !== "matched" || query.competitionId === undefined) return global;

  const membership = rosters.ofPlayer(global.playerProfileId, query.competitionId, query.teamId);
  if (
    membership?.gameAccountId === null ||
    membership?.gameAccountId === undefined ||
    membership.gameAccountId === global.gameAccountId
  ) {
    return global;
  }
  const pinnedAccount = accountById.get(membership.gameAccountId);
  if (!pinnedAccount) return global;
  if (pinnedAccount.playerProfileId !== global.playerProfileId) return { status: "ambiguous" };
  return resolveMatches([pinnedAccount]);
}

function resolveMatches(matches: readonly PlayerGameAccount[]): PlayerIdentityResolution {
  const unique = [...new Map(matches.map((match) => [match.id, match])).values()];
  if (unique.length === 0) return { status: "unmatched" };
  if (unique.length > 1) return { status: "ambiguous" };
  const match = unique[0]!;
  return {
    status: "matched",
    playerProfileId: match.playerProfileId,
    gameAccountId: match.id,
  };
}

function key(...parts: readonly string[]): string {
  return parts.join("\u0000");
}

function gameEditionCandidates(gameEdition: string): string[] {
  const trimmed = gameEdition.trim();
  const compact = trimmed.replace(/\s+/g, "");
  const match = /^fc(\d+)$/i.exec(compact);
  if (!match?.[1]) {
    return [...new Set([trimmed, trimmed.toLocaleLowerCase("en-US")])];
  }
  const number = match[1];
  return [...new Set([trimmed, `fc${number}`, `FC${number}`, `FC ${number}`, `fc ${number}`])];
}
