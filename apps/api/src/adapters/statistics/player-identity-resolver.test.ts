import { describe, expect, it, vi } from "vite-plus/test";
import { asCompetitionId, asOrganizationId, asTeamId } from "@futrob/shared-kernel";
import type { PlayerIdentityQuery } from "@futrob/statistics";
import type { CompetitionRosterMembership, PlayerGameAccount } from "@futrob/teams";
import { InMemoryPlayerGameAccountRepository } from "@/adapters/teams/in-memory.repository.ts";
import { InMemoryCompetitionRosterMembershipRepository } from "@/adapters/teams/team-roster.repositories.ts";
import { TeamsPlayerIdentityResolver } from "./player-identity-resolver.ts";

describe("TeamsPlayerIdentityResolver", () => {
  it("uses the roster-pinned account before a global provider-id match", async () => {
    const accounts = repositoryWith([
      account({
        id: "pinned-account",
        identifier: "PlayerOne",
        normalizedIdentifier: "playerone",
        providerExternalPlayerId: null,
      }),
      account({
        id: "provider-account",
        identifier: "OtherName",
        normalizedIdentifier: "othername",
        providerExternalPlayerId: "sharedid",
      }),
    ]);
    const rosters = rosterRepositoryWith([membership({ gameAccountId: "pinned-account" })]);

    await expect(
      resolveOne(new TeamsPlayerIdentityResolver(rosters, accounts), {
        externalPlayerId: "sharedid",
        platform: "playstation",
        gameEdition: "fc26",
        organizationId: "organization-1",
        competitionId: "competition-1",
        teamId: "team-1",
      }),
    ).resolves.toEqual({
      status: "matched",
      playerProfileId: "profile-1",
      gameAccountId: "pinned-account",
    });
  });

  it("prefers provider external player ids over declared identifiers", async () => {
    const accounts = repositoryWith([
      account({
        id: "provider-account",
        playerProfileId: "provider-profile",
        identifier: "OtherName",
        normalizedIdentifier: "othername",
        providerExternalPlayerId: "922546779",
      }),
      account({
        id: "identifier-account",
        playerProfileId: "identifier-profile",
        identifier: "922546779",
        normalizedIdentifier: "922546779",
        providerExternalPlayerId: null,
      }),
    ]);
    const rosters = rosterRepositoryWith([]);

    await expect(
      resolveOne(new TeamsPlayerIdentityResolver(rosters, accounts), {
        externalPlayerId: "922546779",
        platform: "common-gen5",
        gameEdition: "fc26",
      }),
    ).resolves.toEqual({
      status: "matched",
      playerProfileId: "provider-profile",
      gameAccountId: "provider-account",
    });
  });

  it.each([
    { provider: "ps5", platform: "playstation" },
    { provider: "nx", platform: "nintendo-switch-1" },
    { provider: "nx", platform: "nintendo-switch-2" },
    { provider: "common-gen5", platform: "pc" },
  ] as const)("matches a $platform account in EA's $provider matches", async (scenario) => {
    const accounts = repositoryWith([
      account({ platform: scenario.platform, providerExternalPlayerId: "922546779" }),
    ]);

    await expect(
      resolveOne(new TeamsPlayerIdentityResolver(rosterRepositoryWith([]), accounts), {
        externalPlayerId: "922546779",
        platform: scenario.provider,
        gameEdition: "fc26",
      }),
    ).resolves.toEqual({
      status: "matched",
      playerProfileId: "profile-1",
      gameAccountId: "account-1",
    });
  });

  it.each([
    { roster: "pins the account", gameAccountId: "account-1" },
    { roster: "names no account", gameAccountId: null },
  ])("matches EA's numeric player by its name when the roster $roster", async (roster) => {
    const accounts = repositoryWith([
      account({
        identifier: "Vcaliari",
        normalizedIdentifier: "vcaliari",
        providerExternalPlayerId: null,
      }),
    ]);
    const rosters = rosterRepositoryWith([membership({ gameAccountId: roster.gameAccountId })]);

    await expect(
      resolveOne(new TeamsPlayerIdentityResolver(rosters, accounts), {
        externalPlayerId: "922546779",
        displayName: "Vcaliari",
        platform: "common-gen5",
        gameEdition: "fc26",
        organizationId: "organization-1",
        competitionId: "competition-1",
        teamId: "team-1",
      }),
    ).resolves.toEqual({
      status: "matched",
      playerProfileId: "profile-1",
      gameAccountId: "account-1",
    });
  });

  it.each([
    {
      other: "the account with that id",
      linked: [
        account({
          id: "account-2",
          playerProfileId: "profile-2",
          identifier: "Renamed",
          normalizedIdentifier: "renamed",
          providerExternalPlayerId: "922546779",
        }),
      ],
      expected: { status: "matched", playerProfileId: "profile-2", gameAccountId: "account-2" },
    },
    { other: "nobody", linked: [], expected: { status: "unmatched" } },
  ])("gives $other the statistics when the name's account has another EA id", async (scenario) => {
    const accounts = repositoryWith([
      account({
        identifier: "Vcaliari",
        normalizedIdentifier: "vcaliari",
        providerExternalPlayerId: "922546780",
      }),
      ...scenario.linked,
    ]);
    const rosters = rosterRepositoryWith([membership({ gameAccountId: "account-1" })]);

    await expect(
      resolveOne(new TeamsPlayerIdentityResolver(rosters, accounts), {
        externalPlayerId: "922546779",
        displayName: "Vcaliari",
        platform: "common-gen5",
        gameEdition: "fc26",
        organizationId: "organization-1",
        competitionId: "competition-1",
        teamId: "team-1",
      }),
    ).resolves.toEqual(scenario.expected);
  });

  it("resolves a mixed lineup in three reads, each player as it would resolve alone", async () => {
    const accounts = repositoryWith([
      // Pinned on team-1's roster.
      account({ id: "pinned", playerProfileId: "p-pinned", providerExternalPlayerId: "ea-pinned" }),
      // Two team-1 accounts sharing a provider id: ambiguous on the roster.
      account({ id: "twin-a", playerProfileId: "p-twin-a", providerExternalPlayerId: "ea-twin" }),
      account({ id: "twin-b", playerProfileId: "p-twin-b", providerExternalPlayerId: "ea-twin" }),
      // Off the roster, found by provider id.
      account({ id: "global", playerProfileId: "p-global", providerExternalPlayerId: "ea-global" }),
      // Off the roster, found only by its declared identifier.
      account({
        id: "declared",
        playerProfileId: "p-declared",
        identifier: "Declared",
        normalizedIdentifier: "declared",
        providerExternalPlayerId: null,
      }),
      // Global match whose roster pins another account of the same profile.
      account({ id: "old-tag", playerProfileId: "p-moved", providerExternalPlayerId: "ea-moved" }),
      account({
        id: "new-tag",
        playerProfileId: "p-moved",
        normalizedIdentifier: "newtag",
        providerExternalPlayerId: null,
      }),
      // Global match whose roster pins an account of another profile: ambiguous.
      account({ id: "stolen", playerProfileId: "p-stolen", providerExternalPlayerId: "ea-stolen" }),
      account({
        id: "owner",
        playerProfileId: "p-owner",
        normalizedIdentifier: "owner",
        providerExternalPlayerId: null,
      }),
      // Two accounts by provider id across platforms: ambiguous globally.
      account({ id: "ps", platform: "playstation", providerExternalPlayerId: "ea-cross" }),
      account({ id: "xb", platform: "xbox", providerExternalPlayerId: "ea-cross" }),
    ]);
    const rosters = rosterRepositoryWith([
      membership({ id: "m-pinned", playerProfileId: "p-pinned", gameAccountId: "pinned" }),
      membership({ id: "m-twin-a", playerProfileId: "p-twin-a", gameAccountId: "twin-a" }),
      membership({ id: "m-twin-b", playerProfileId: "p-twin-b", gameAccountId: "twin-b" }),
      membership({
        id: "m-moved",
        playerProfileId: "p-moved",
        teamId: asTeamId("team-2"),
        gameAccountId: "new-tag",
      }),
      membership({
        id: "m-stolen",
        playerProfileId: "p-stolen",
        teamId: asTeamId("team-2"),
        gameAccountId: "owner",
      }),
      // Another competition's roster never pins an account here.
      membership({
        id: "m-elsewhere",
        competitionId: asCompetitionId("competition-2"),
        playerProfileId: "p-global",
        gameAccountId: "declared",
      }),
    ]);
    const scoped = (externalPlayerId: string, teamId?: string): PlayerIdentityQuery => ({
      externalPlayerId,
      displayName: "",
      platform: "common-gen5",
      gameEdition: "FC 26",
      organizationId: "organization-1",
      competitionId: "competition-1",
      teamId,
    });
    const queries: PlayerIdentityQuery[] = [
      scoped("ea-pinned", "team-1"),
      scoped("ea-twin", "team-1"),
      scoped("ea-global", "team-1"),
      scoped("DECLARED", "team-1"),
      scoped("ea-moved", "team-2"),
      scoped("ea-moved"),
      scoped("ea-stolen", "team-2"),
      scoped("ea-stolen", "team-1"),
      scoped("ea-cross", "team-1"),
      scoped("ea-unknown", "team-1"),
      {
        externalPlayerId: "ea-global",
        displayName: "",
        platform: "playstation",
        gameEdition: "fc26",
      },
      {
        externalPlayerId: "ea-pinned",
        displayName: "",
        platform: "unsupported",
        gameEdition: "fc26",
      },
    ];
    const resolver = new TeamsPlayerIdentityResolver(rosters, accounts);
    const alone = [];
    for (const query of queries) alone.push(await resolveOne(resolver, query));
    expect(alone).toEqual([
      { status: "matched", playerProfileId: "p-pinned", gameAccountId: "pinned" },
      { status: "ambiguous" },
      { status: "matched", playerProfileId: "p-global", gameAccountId: "global" },
      { status: "matched", playerProfileId: "p-declared", gameAccountId: "declared" },
      { status: "matched", playerProfileId: "p-moved", gameAccountId: "new-tag" },
      { status: "matched", playerProfileId: "p-moved", gameAccountId: "new-tag" },
      { status: "ambiguous" },
      // Not on team-1's roster: its team-2 pin does not apply.
      { status: "matched", playerProfileId: "p-stolen", gameAccountId: "stolen" },
      { status: "ambiguous" },
      { status: "unmatched" },
      { status: "matched", playerProfileId: "p-global", gameAccountId: "global" },
      { status: "unmatched" },
    ]);

    const rosterReads = vi.spyOn(rosters, "listByCompetitions");
    const accountReads = vi.spyOn(accounts, "findByIds");
    const correlationReads = vi.spyOn(accounts, "findByCorrelations");
    await expect(resolver.resolveMany(queries)).resolves.toEqual(alone);
    expect(
      [rosterReads, accountReads, correlationReads].map((read) => read.mock.calls.length),
    ).toEqual([1, 1, 1]);
  });
});

async function resolveOne(
  resolver: TeamsPlayerIdentityResolver,
  query: Omit<PlayerIdentityQuery, "displayName"> & { readonly displayName?: string },
) {
  const [resolution] = await resolver.resolveMany([{ displayName: "", ...query }]);
  return resolution;
}

function repositoryWith(rows: readonly PlayerGameAccount[]) {
  const repository = new InMemoryPlayerGameAccountRepository();
  for (const row of rows) repository.rows.set(row.id, row);
  return repository;
}

function rosterRepositoryWith(rows: readonly CompetitionRosterMembership[]) {
  const repository = new InMemoryCompetitionRosterMembershipRepository();
  for (const row of rows) repository.rows.set(row.id, row);
  return repository;
}

function account(overrides: Partial<PlayerGameAccount> = {}): PlayerGameAccount {
  return {
    id: "account-1",
    playerProfileId: "profile-1",
    identifier: "PlayerOne",
    normalizedIdentifier: "playerone",
    providerExternalPlayerId: "provider-player-1",
    platform: "playstation",
    gameEdition: "FC 26",
    createdAt: new Date("2026-08-01T00:00:00.000Z"),
    ...overrides,
  };
}

function membership(
  overrides: Partial<CompetitionRosterMembership> = {},
): CompetitionRosterMembership {
  return {
    id: "membership-1",
    organizationId: asOrganizationId("organization-1"),
    competitionId: asCompetitionId("competition-1"),
    teamId: asTeamId("team-1"),
    playerProfileId: "profile-1",
    gameAccountId: "account-1",
    role: "player",
    createdAt: new Date("2026-08-01T00:00:00.000Z"),
    ...overrides,
  };
}
