import {
  asActorId,
  asCompetitionId,
  asTeamId,
  asOrganizationId,
  type TeamId,
} from "@futrob/shared-kernel";
import type {
  CompetitionRosterBatchReader,
  CompetitionRosterMembershipRepository,
  CompetitionRosterState,
  CompetitionRosterStateBatchReader,
  CompetitionRosterStateRepository,
  ExternalClubConnectionRepository,
  ExternalClubCrestRepository,
  PlayerGameAccountRepository,
  PlayerProfile,
  PlayerProfileBatchReader,
  PlayerProfileRepository,
  RosterInvitation,
  RosterInvitationRepository,
} from "@futrob/teams";
import { afterAll, describe, expect, it, vi } from "vite-plus/test";
import { asPgPool } from "@/adapters/persistence/pg-test-double.ts";
import {
  createIsolatedSchema,
  insertTenant,
  type IsolatedSchema,
  migrateIsolatedSchema,
} from "@/testing/isolated-schema.ts";
import { InMemoryTeamRepository } from "./team.repositories.ts";
import { seedActors } from "@/testing/seed-actors.ts";
import {
  InMemoryPlayerExternalClubAssociationRepository,
  InMemoryPlayerGameAccountRepository,
  InMemoryPlayerProfileRepository,
} from "./in-memory.repository.ts";
import {
  PostgresPlayerExternalClubAssociationRepository,
  PostgresPlayerGameAccountRepository,
  PostgresPlayerProfileRepository,
} from "./postgres.repository.ts";
import {
  InMemoryExternalClubConnectionRepository,
  PostgresExternalClubConnectionRepository,
} from "./external-club-connection.repository.ts";
import { InMemoryRosterInvitationRepository } from "./roster-invitation.in-memory.repository.ts";
import { PostgresRosterInvitationRepository } from "./roster-invitation.repository.ts";
import {
  InMemoryCompetitionRosterStateRepository,
  PostgresCompetitionRosterStateRepository,
} from "./roster-state.repository.ts";
import {
  InMemoryCompetitionRosterMembershipRepository,
  PostgresCompetitionRosterMembershipRepository,
} from "./team-roster.repositories.ts";

const createdAt = new Date("2026-07-31T12:00:00.000Z");

describe("teams persistence adapters", () => {
  it("keeps profiles, accounts, and club associations idempotent in memory", async () => {
    const profiles = new InMemoryPlayerProfileRepository();
    const accounts = new InMemoryPlayerGameAccountRepository();
    const associations = new InMemoryPlayerExternalClubAssociationRepository();
    const profile = { id: "profile-1", actorId: asActorId("actor-1"), createdAt };
    expect((await profiles.saveIfAbsent(profile)).id).toBe("profile-1");
    expect((await profiles.saveIfAbsent({ ...profile, id: "profile-2" })).id).toBe("profile-1");
    expect(await profiles.findById("profile-1")).toMatchObject({ id: "profile-1" });

    const account = {
      id: "account-1",
      playerProfileId: profile.id,
      identifier: "Gamer23",
      normalizedIdentifier: "gamer23",
      providerExternalPlayerId: null,
      platform: "playstation" as const,
      gameEdition: "FC 26",
      createdAt,
    };
    expect((await accounts.saveIfAbsent(account)).id).toBe("account-1");
    expect((await accounts.saveIfAbsent({ ...account, id: "account-2" })).id).toBe("account-1");
    const linked = await accounts.setProviderExternalPlayerId({
      accountId: account.id,
      providerExternalPlayerId: "provider-player-23",
    });
    expect(linked).toEqual({
      ...account,
      providerExternalPlayerId: "provider-player-23",
    });
    expect(await accounts.findById(account.id)).toEqual(linked);
    expect(
      await accounts.findByCorrelation({
        platform: account.platform,
        gameEdition: account.gameEdition,
        providerExternalPlayerId: "provider-player-23",
        normalizedIdentifier: account.normalizedIdentifier,
      }),
    ).toEqual([linked]);

    const renamed = {
      ...account,
      identifier: "Davos282",
      normalizedIdentifier: "davos282",
      platform: "xbox" as const,
      providerExternalPlayerId: null,
    };
    expect(await accounts.updateDeclaredIdentity(renamed)).toEqual(renamed);
    expect(await accounts.findById(account.id)).toEqual(renamed);

    const association = {
      playerProfileId: profile.id,
      providerKey: "ea-clubs" as const,
      externalClubId: "club-9",
      externalClubName: "Night Owls",
      platform: "common-gen5",
      gameEdition: "fc26",
      imageUrl: "https://example.com/crests/l9.png",
      associatedAt: createdAt,
    };
    expect((await associations.upsertForPlayerProfile(association)).externalClubId).toBe("club-9");
    expect(
      (
        await associations.upsertForPlayerProfile({
          ...association,
          externalClubId: "club-10",
          externalClubName: "Day Owls",
          imageUrl: null,
          associatedAt: new Date("2026-07-31T12:00:01.000Z"),
        })
      ).externalClubId,
    ).toBe("club-10");
    expect(await associations.listByPlayerProfile(profile.id)).toEqual([
      expect.objectContaining({ externalClubId: "club-10", imageUrl: null }),
      expect.objectContaining({ externalClubId: "club-9", imageUrl: association.imageUrl }),
    ]);
    expect(
      await associations.upsertForPlayerProfile({
        ...association,
        externalClubName: "Night Owls Renamed",
        imageUrl: "https://example.com/crests/l9b.png",
        associatedAt: new Date("2026-07-31T12:00:05.000Z"),
      }),
    ).toMatchObject({
      externalClubId: "club-9",
      externalClubName: "Night Owls Renamed",
      associatedAt: createdAt,
    });
  });

  it("rehydrates rows returned by Postgres upserts", async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce({
        rows: [{ id: "profile-1", actor_id: "actor-1", created_at: createdAt }],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: "account-1",
            player_profile_id: "profile-1",
            identifier: "Gamer23",
            normalized_identifier: "gamer23",
            provider_external_player_id: null,
            platform: "playstation",
            game_edition: "FC 26",
            created_at: createdAt,
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            player_profile_id: "profile-1",
            provider_key: "ea-clubs",
            external_club_id: "club-9",
            external_club_name: "Night Owls",
            platform: "common-gen5",
            game_edition: "fc26",
            image_url: "https://example.com/crests/l9.png",
            associated_at: createdAt,
          },
        ],
      });
    const pool = asPgPool({
      connect: async () => {
        throw new Error("connect not used");
      },
      query,
    });
    const profile = await new PostgresPlayerProfileRepository(pool).saveIfAbsent({
      id: "profile-new",
      actorId: asActorId("actor-1"),
      createdAt,
    });
    const account = await new PostgresPlayerGameAccountRepository(pool).saveIfAbsent({
      id: "account-new",
      playerProfileId: profile.id,
      identifier: "Gamer23",
      normalizedIdentifier: "gamer23",
      providerExternalPlayerId: null,
      platform: "playstation",
      gameEdition: "FC 26",
      createdAt,
    });
    const association = await new PostgresPlayerExternalClubAssociationRepository(
      pool,
    ).upsertForPlayerProfile({
      playerProfileId: profile.id,
      providerKey: "ea-clubs",
      externalClubId: "club-new",
      externalClubName: "Ghost Name",
      platform: "ps5",
      gameEdition: "fc26",
      imageUrl: null,
      associatedAt: createdAt,
    });
    expect(profile.actorId).toBe("actor-1");
    expect(account).toMatchObject({ id: "account-1", identifier: "Gamer23" });
    expect(association).toMatchObject({
      externalClubId: "club-9",
      externalClubName: "Night Owls",
      imageUrl: "https://example.com/crests/l9.png",
    });
    expect(query).toHaveBeenCalledTimes(3);
  });

  it("updates and finds a Postgres account by id and provider correlation", async () => {
    const row = {
      id: "account-1",
      player_profile_id: "profile-1",
      identifier: "Gamer23",
      normalized_identifier: "gamer23",
      provider_external_player_id: "provider-player-23",
      platform: "playstation",
      game_edition: "FC 26",
      created_at: createdAt,
    };
    const query = vi
      .fn()
      .mockResolvedValueOnce({ rows: [row] })
      .mockResolvedValueOnce({ rows: [row] })
      .mockResolvedValueOnce({ rows: [row] });
    const repository = new PostgresPlayerGameAccountRepository(
      asPgPool({
        connect: async () => {
          throw new Error("connect not used");
        },
        query,
      }),
    );

    const linked = await repository.setProviderExternalPlayerId({
      accountId: row.id,
      providerExternalPlayerId: row.provider_external_player_id,
    });
    const found = await repository.findById(row.id);
    const matches = await repository.findByCorrelation({
      platform: "playstation",
      gameEdition: "FC 26",
      providerExternalPlayerId: row.provider_external_player_id,
    });

    expect(linked?.providerExternalPlayerId).toBe(row.provider_external_player_id);
    expect(found).toEqual(linked);
    expect(matches).toEqual([linked]);
    expect(query.mock.calls[1]?.[1]).toEqual([row.id]);
    expect(query.mock.calls[2]?.[1]).toEqual([
      "playstation",
      "FC 26",
      row.provider_external_player_id,
    ]);
  });

  it("updates declared identity of a postgres game account", async () => {
    const row = {
      id: "account-1",
      player_profile_id: "profile-1",
      identifier: "Davos282",
      normalized_identifier: "davos282",
      provider_external_player_id: null,
      platform: "xbox",
      game_edition: "FC 26",
      created_at: createdAt,
    };
    const query = vi.fn().mockResolvedValueOnce({ rows: [row] });
    const repository = new PostgresPlayerGameAccountRepository(
      asPgPool({
        connect: async () => {
          throw new Error("connect not used");
        },
        query,
      }),
    );

    const updated = await repository.updateDeclaredIdentity({
      id: row.id,
      playerProfileId: row.player_profile_id,
      identifier: row.identifier,
      normalizedIdentifier: row.normalized_identifier,
      providerExternalPlayerId: null,
      platform: "xbox",
      gameEdition: row.game_edition,
      createdAt,
    });

    expect(updated).toMatchObject({
      id: "account-1",
      identifier: "Davos282",
      platform: "xbox",
      providerExternalPlayerId: null,
    });
    expect(query.mock.calls[0]?.[1]).toEqual([
      row.id,
      row.identifier,
      row.normalized_identifier,
      "xbox",
      row.game_edition,
      null,
    ]);
  });
});

const databaseUrl = process.env.TEST_DATABASE_URL;
const schemas: IsolatedSchema[] = [];

afterAll(async () => {
  for (const schema of schemas.splice(0)) await schema.drop();
});

async function postgresAccounts(): Promise<PlayerGameAccountRepository> {
  if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
  const schema = await createIsolatedSchema(databaseUrl, "teams_correlation");
  schemas.push(schema);
  await migrateIsolatedSchema(schema.pool);
  await seedActors(schema.pool, "actor-1", "actor-2");
  const profiles = new PostgresPlayerProfileRepository(schema.pool);
  await profiles.saveIfAbsent({ id: "profile-1", actorId: asActorId("actor-1"), createdAt });
  await profiles.saveIfAbsent({ id: "profile-2", actorId: asActorId("actor-2"), createdAt });
  return new PostgresPlayerGameAccountRepository(schema.pool);
}

const correlationCases: Array<[string, () => Promise<PlayerGameAccountRepository>]> = [
  ["in-memory", async () => new InMemoryPlayerGameAccountRepository()],
];
if (databaseUrl) correlationCases.push(["Postgres", postgresAccounts]);

describe.each(correlationCases)("%s findByCorrelation", (_name, createRepository) => {
  it("returns each matching account once for either or both identifiers", async () => {
    const accounts = await createRepository();
    const base = { platform: "playstation" as const, gameEdition: "fc26", createdAt };
    const linked = await accounts.saveIfAbsent({
      ...base,
      id: "account-linked",
      playerProfileId: "profile-1",
      identifier: "Gamer23",
      normalizedIdentifier: "gamer23",
      providerExternalPlayerId: "provider-23",
    });
    const declared = await accounts.saveIfAbsent({
      ...base,
      id: "account-declared",
      playerProfileId: "profile-2",
      identifier: "Provider23",
      normalizedIdentifier: "provider23",
      providerExternalPlayerId: null,
    });
    await accounts.saveIfAbsent({
      ...base,
      id: "account-other-edition",
      playerProfileId: "profile-1",
      identifier: "Gamer23",
      normalizedIdentifier: "gamer23",
      providerExternalPlayerId: "provider-23",
      gameEdition: "fc25",
    });
    const find = async (identifiers: {
      providerExternalPlayerId?: string;
      normalizedIdentifier?: string;
    }) =>
      (await accounts.findByCorrelation({ ...base, ...identifiers }))
        .map((account) => account.id)
        .sort();

    expect(await find({ providerExternalPlayerId: "provider-23" })).toEqual([linked.id]);
    expect(await find({ normalizedIdentifier: "gamer23" })).toEqual([linked.id]);
    expect(
      await find({ providerExternalPlayerId: "provider-23", normalizedIdentifier: "gamer23" }),
    ).toEqual([linked.id]);
    expect(
      await find({ providerExternalPlayerId: "provider-23", normalizedIdentifier: "provider23" }),
    ).toEqual([declared.id, linked.id].sort());
    expect(await find({})).toEqual([]);
  });
});

type ClubConnections = ExternalClubConnectionRepository & ExternalClubCrestRepository;

async function postgresConnections(): Promise<ClubConnections> {
  if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
  const schema = await createIsolatedSchema(databaseUrl, "teams_crest");
  schemas.push(schema);
  await migrateIsolatedSchema(schema.pool);
  await insertTenant(schema.pool, "org-crest", "competition-crest");
  for (const teamId of ["team-a", "team-b"]) {
    await schema.pool.query(
      `INSERT INTO teams (id, organization_id, name, created_at, created_by_actor_id)
       VALUES ($1, 'org-crest', $1, $2, 'tenant-organizer')`,
      [teamId, createdAt],
    );
  }
  return new PostgresExternalClubConnectionRepository(schema.pool);
}

const crestCases: Array<[string, () => Promise<ClubConnections>]> = [
  [
    "in-memory",
    async () => {
      const teams = new InMemoryTeamRepository();
      for (const name of ["team-a", "team-b"]) {
        const id = asTeamId(name);
        teams.rows.set(id, {
          id,
          organizationId: asOrganizationId("org-crest"),
          name,
          createdAt,
          createdByActorId: asActorId("tenant-organizer"),
          creationKey: null,
        });
      }
      return new InMemoryExternalClubConnectionRepository(teams);
    },
  ],
];
if (databaseUrl) crestCases.push(["Postgres", postgresConnections]);

describe.each(crestCases)("%s external club crest", (_name, createRepository) => {
  const teamId = asTeamId("team-a");
  const clubA = {
    teamId,
    providerKey: "ea-clubs" as const,
    externalClubId: "111",
    externalClubName: "Club A",
    gameEdition: "FC 26",
    platform: "common-gen5",
  };
  const clubB = { ...clubA, externalClubId: "222", externalClubName: "Club B" };
  const at = (minute: number) => new Date(Date.UTC(2026, 11, 10, 12, minute));
  const answered = (crestAssetId: string | null) => ({ kind: "answered" as const, crestAssetId });

  /** The lookup the batch would make now for `team`, as listed for its current save. */
  async function requestFor(connections: ClubConnections, team = teamId) {
    const due = await connections.listDueForCrestCheck({
      providerKeys: ["ea-clubs", "manual"],
      checkedBefore: at(59),
      limit: 10,
    });
    const request = due.find((club) => club.teamId === team);
    if (!request) throw new Error(`no crest lookup due for ${team}`);
    return request;
  }

  it("only reads the requested team's connection in its own organization", async () => {
    const connections = await createRepository();
    const other = asTeamId("team-b");
    await connections.upsert(clubA);
    await connections.upsert({ ...clubB, teamId: other });
    await connections.recordCrestCheck({
      club: await requestFor(connections),
      answer: answered("111"),
      checkedAt: at(1),
    });
    const org = asOrganizationId("org-crest");
    const batch = await connections.findByTeams(org, [teamId, teamId]);
    expect([...batch.keys()]).toEqual([teamId]);
    expect(batch.get(teamId)?.crestAssetId).toBe("111");
    expect((await connections.findByTeams(org, [])).size).toBe(0);
    expect((await connections.findByTeams(asOrganizationId("another"), [teamId, other])).size).toBe(
      0,
    );
  });

  it("stores a crest only for the save still connected, clearing it on switching club", async () => {
    const connections = await createRepository();
    expect((await connections.upsert(clubA)).crestAssetId).toBeNull();
    const firstSave = await requestFor(connections);
    expect(
      await connections.recordCrestCheck({
        club: firstSave,
        answer: answered("111"),
        checkedAt: at(1),
      }),
    ).toBe(true);
    expect((await connections.findByTeam(teamId))?.crestAssetId).toBe("111");

    // Saving the same club again (a rename) keeps the verified crest, and an answer for the
    // earlier save no longer counts.
    expect((await connections.upsert({ ...clubA, externalClubName: "A" })).crestAssetId).toBe(
      "111",
    );
    expect(
      await connections.recordCrestCheck({
        club: firstSave,
        answer: answered("999"),
        checkedAt: at(2),
      }),
    ).toBe(false);
    expect((await connections.findByTeam(teamId))?.crestAssetId).toBe("111");
    const renamed = await requestFor(connections);

    // Switching club clears it in the same write, and a late answer for club A changes nothing.
    expect((await connections.upsert(clubB)).crestAssetId).toBeNull();
    expect(
      await connections.recordCrestCheck({
        club: renamed,
        answer: answered("111"),
        checkedAt: at(2),
      }),
    ).toBe(false);
    const switched = await requestFor(connections);
    for (const changed of [
      { ...switched, gameEdition: "FC 27" },
      { ...switched, platform: "pc" },
      { ...switched, providerKey: "manual" as const },
    ]) {
      expect(
        await connections.recordCrestCheck({
          club: changed,
          answer: answered("9"),
          checkedAt: at(2),
        }),
      ).toBe(false);
    }
    expect((await connections.findByTeam(teamId))?.crestAssetId).toBeNull();

    expect(
      await connections.recordCrestCheck({
        club: switched,
        answer: answered("222"),
        checkedAt: at(3),
      }),
    ).toBe(true);
    expect((await connections.findByTeam(teamId))?.crestAssetId).toBe("222");
  });

  it("keeps the crest and the lookup due when the provider fails, and ignores older answers", async () => {
    const connections = await createRepository();
    await connections.upsert(clubA);
    await connections.recordCrestCheck({
      club: await requestFor(connections),
      answer: answered("111"),
      checkedAt: at(5),
    });
    await connections.upsert({ ...clubA, externalClubName: "A" });
    const again = await requestFor(connections);
    const due = (checkedBefore: Date) =>
      connections.listDueForCrestCheck({ providerKeys: ["ea-clubs"], checkedBefore, limit: 10 });

    expect(
      await connections.recordCrestCheck({
        club: again,
        answer: { kind: "unavailable" },
        checkedAt: at(6),
      }),
    ).toBe(true);
    expect((await connections.findByTeam(teamId))?.crestAssetId).toBe("111");
    // The failed lookup left the save unanswered: due again once the recheck is due.
    expect(await due(at(6))).toEqual([]);
    expect((await due(at(7))).map((club) => club.teamId)).toEqual(["team-a"]);
    expect(
      await connections.recordCrestCheck({ club: again, answer: answered(null), checkedAt: at(4) }),
    ).toBe(false);
    expect((await connections.findByTeam(teamId))?.crestAssetId).toBe("111");

    // An answer settles it: a verified crest is not due again until the next save.
    expect(
      await connections.recordCrestCheck({
        club: again,
        answer: answered("112"),
        checkedAt: at(8),
      }),
    ).toBe(true);
    expect((await connections.findByTeam(teamId))?.crestAssetId).toBe("112");
    expect(await due(at(59))).toEqual([]);
  });

  it("lists connections that are due, never-checked first", async () => {
    const connections = await createRepository();
    const other = { ...clubB, teamId: asTeamId("team-b") };
    await connections.upsert(clubA);
    await connections.upsert(other);
    await connections.recordCrestCheck({
      club: await requestFor(connections),
      answer: answered(null),
      checkedAt: at(10),
    });
    const due = (checkedBefore: Date, limit = 10) =>
      connections.listDueForCrestCheck({ providerKeys: ["ea-clubs"], checkedBefore, limit });

    expect((await due(at(5))).map((club) => club.teamId)).toEqual(["team-b"]);
    expect((await due(at(11))).map((club) => club.teamId)).toEqual(["team-b", "team-a"]);
    expect(await due(at(11), 1)).toEqual([
      {
        teamId: "team-b",
        providerKey: "ea-clubs",
        externalClubId: "222",
        gameEdition: "FC 26",
        platform: "common-gen5",
        revision: expect.any(Number),
      },
    ]);
    expect(
      await connections.listDueForCrestCheck({
        providerKeys: ["manual"],
        checkedBefore: at(11),
        limit: 10,
      }),
    ).toEqual([]);

    await connections.recordCrestCheck({
      club: await requestFor(connections, other.teamId),
      answer: answered("222"),
      checkedAt: at(11),
    });
    expect((await due(at(59))).map((club) => club.teamId)).toEqual(["team-a"]);

    // Saving the club with a verified crest again keeps the crest and makes it due once more.
    expect((await connections.upsert({ ...other, externalClubName: "B" })).crestAssetId).toBe(
      "222",
    );
    expect((await due(at(5))).map((club) => club.teamId)).toEqual(["team-b"]);
    await connections.recordCrestCheck({
      club: await requestFor(connections, other.teamId),
      answer: answered("333"),
      checkedAt: at(12),
    });
    expect((await connections.findByTeam(asTeamId("team-b")))?.crestAssetId).toBe("333");
    expect((await due(at(59))).map((club) => club.teamId)).toEqual(["team-a"]);
  });
});

async function postgresProfiles() {
  if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
  const schema = await createIsolatedSchema(databaseUrl, "teams_profiles");
  schemas.push(schema);
  await migrateIsolatedSchema(schema.pool);
  await seedActors(schema.pool, "actor-1", "actor-2", "actor-3", "actor-without-profile");
  return new PostgresPlayerProfileRepository(schema.pool);
}

const profileCases: Array<
  [string, () => Promise<PlayerProfileRepository & PlayerProfileBatchReader>]
> = [["in-memory", async () => new InMemoryPlayerProfileRepository()]];
if (databaseUrl) profileCases.push(["Postgres", postgresProfiles]);

describe.each(profileCases)("%s findByActors", (_name, createRepository) => {
  it("returns one profile per requested actor and skips actors without one", async () => {
    const profiles = await createRepository();
    const [first, second, third] = ["1", "2", "3"].map((id) => ({
      id: `profile-${id}`,
      actorId: asActorId(`actor-${id}`),
      createdAt,
    })) as [PlayerProfile, PlayerProfile, PlayerProfile];
    for (const profile of [first, second, third]) await profiles.saveIfAbsent(profile);

    const found = await profiles.findByActors([
      second.actorId,
      first.actorId,
      second.actorId,
      asActorId("actor-without-profile"),
    ]);
    expect(found).toHaveLength(2);
    expect(found).toEqual(expect.arrayContaining([first, second]));
    expect(await profiles.findByActors([])).toEqual([]);
  });
});

type RosterReads = {
  readonly rosters: CompetitionRosterMembershipRepository & CompetitionRosterBatchReader;
  readonly states: CompetitionRosterStateRepository & CompetitionRosterStateBatchReader;
  readonly invitations: RosterInvitationRepository;
};

async function postgresRosterReads(): Promise<RosterReads> {
  if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
  const schema = await createIsolatedSchema(databaseUrl, "teams_roster_reads");
  schemas.push(schema);
  await migrateIsolatedSchema(schema.pool);
  await insertTenant(schema.pool, "org-1", "competition-1");
  await insertTenant(schema.pool, "org-2", "competition-2");
  await seedActors(schema.pool, "actor-1", "actor-2");
  const profiles = new PostgresPlayerProfileRepository(schema.pool);
  await profiles.saveIfAbsent({ id: "profile-1", actorId: asActorId("actor-1"), createdAt });
  await profiles.saveIfAbsent({ id: "profile-2", actorId: asActorId("actor-2"), createdAt });
  for (const teamId of ["team-a", "team-b", "team-c"]) {
    await schema.pool.query(
      `INSERT INTO teams (id, organization_id, name, created_at, created_by_actor_id)
       VALUES ($1, 'org-1', $1, $2, 'tenant-organizer')`,
      [teamId, createdAt],
    );
  }
  return {
    rosters: new PostgresCompetitionRosterMembershipRepository(schema.pool),
    states: new PostgresCompetitionRosterStateRepository(schema.pool),
    invitations: new PostgresRosterInvitationRepository(schema.pool),
  };
}

const rosterReadCases: Array<[string, () => Promise<RosterReads>]> = [
  [
    "in-memory",
    async () => ({
      rosters: new InMemoryCompetitionRosterMembershipRepository(),
      states: new InMemoryCompetitionRosterStateRepository(),
      invitations: new InMemoryRosterInvitationRepository(),
    }),
  ],
];
if (databaseUrl) rosterReadCases.push(["Postgres", postgresRosterReads]);

describe.each(rosterReadCases)("%s roster reads by teams", (_name, createRepositories) => {
  it("counts members and reads states of the requested teams in their own scope", async () => {
    const { rosters, states } = await createRepositories();
    const organizationId = asOrganizationId("org-1");
    const competitionId = asCompetitionId("competition-1");
    const [teamA, teamB, teamC] = [asTeamId("team-a"), asTeamId("team-b"), asTeamId("team-c")];
    const scope = { organizationId, competitionId };
    const otherScopes = [
      { ...scope, organizationId: asOrganizationId("org-2") },
      { ...scope, competitionId: asCompetitionId("competition-2") },
    ];
    const add = (id: string, playerProfileId: string, competition = competitionId, team = teamA) =>
      rosters.add({
        id,
        organizationId,
        competitionId: competition,
        teamId: team,
        playerProfileId,
        gameAccountId: null,
        role: "player",
        createdAt,
      });
    await add("m-1", "profile-1");
    await add("m-2", "profile-2");
    await add("m-3", "profile-1", asCompetitionId("competition-2"), teamB);
    const locked = { ...scope, teamId: teamA, lockedAt: createdAt };
    const reopened = { ...scope, teamId: teamB, lockedAt: null };
    await states.save(locked);
    await states.save(reopened);
    await states.save({ ...scope, teamId: teamC, lockedAt: createdAt });

    const requested = [teamA, teamB];
    expect(await rosters.countByTeams(organizationId, competitionId, requested)).toEqual(
      new Map([[teamA, 2]]),
    );
    expect(await states.findByTeams(organizationId, competitionId, requested)).toEqual(
      new Map<TeamId, CompetitionRosterState>([
        [teamA, locked],
        [teamB, reopened],
      ]),
    );
    expect((await rosters.countByTeams(organizationId, competitionId, [])).size).toBe(0);
    expect((await states.findByTeams(organizationId, competitionId, [])).size).toBe(0);
    for (const other of otherScopes) {
      const read = [other.organizationId, other.competitionId, [teamA]] as const;
      expect((await rosters.countByTeams(...read)).size).toBe(0);
      expect((await states.findByTeams(...read)).size).toBe(0);
    }
  });

  it("empties one team's roster and leaves other teams and competitions alone", async () => {
    const { rosters } = await createRepositories();
    const organizationId = asOrganizationId("org-1");
    const [first, second] = [asCompetitionId("competition-1"), asCompetitionId("competition-2")];
    const [teamA, teamB] = [asTeamId("team-a"), asTeamId("team-b")];
    const add = (
      id: string,
      playerProfileId: string,
      competitionId: typeof first,
      teamId: typeof teamA,
    ) =>
      rosters.add({
        id,
        organizationId,
        competitionId,
        teamId,
        playerProfileId,
        gameAccountId: null,
        role: "player",
        createdAt,
      });
    await add("m-1", "profile-1", first, teamA);
    await add("m-2", "profile-2", first, teamB);
    await add("m-3", "profile-1", second, teamA);

    await rosters.removeByTeam(asOrganizationId("org-2"), first, teamA);
    expect(await rosters.listByTeam(organizationId, first, teamA)).toHaveLength(1);
    await rosters.removeByTeam(organizationId, first, teamA);

    expect(await rosters.listByTeam(organizationId, first, teamA)).toEqual([]);
    expect(await rosters.listByTeam(organizationId, first, teamB)).toHaveLength(1);
    expect(await rosters.listByTeam(organizationId, second, teamA)).toHaveLength(1);
    expect((await add("m-4", "profile-1", first, teamB))?.teamId).toBe(teamB);
  });

  it("revokes one team's pending and accepted invitations in one competition", async () => {
    const { invitations } = await createRepositories();
    const organizationId = asOrganizationId("org-1");
    const competitionId = asCompetitionId("competition-1");
    const [teamA, teamB] = [asTeamId("team-a"), asTeamId("team-b")];
    const invite = (id: string, status: RosterInvitation["status"], teamId = teamA) =>
      invitations.create({
        id,
        organizationId,
        competitionId,
        teamId,
        role: "player",
        tokenHash: `hash-${id}`,
        status,
        invitedByActorId: asActorId("actor-1"),
        invitedByDisplayName: null,
        invitedByGamertag: null,
        inviteeActorId: null,
        inviteeIdentifier: null,
        message: null,
        expiresAt: new Date(createdAt.getTime() + 60_000),
        acceptedByActorId: status === "accepted" ? asActorId("actor-2") : null,
        respondedAt: null,
        createdAt,
        redeemPolicy: "single",
      });
    await invite("i-pending", "pending");
    await invite("i-accepted", "accepted");
    await invite("i-declined", "declined");
    await invite("i-other-team", "pending", teamB);

    const other = asCompetitionId("competition-2");
    expect(await invitations.revokeByTeam(organizationId, other, teamA, createdAt)).toEqual([]);
    const revoked = await invitations.revokeByTeam(organizationId, competitionId, teamA, createdAt);

    expect([...revoked].sort()).toEqual(["i-accepted", "i-pending"]);
    const statuses = await Promise.all(
      ["i-pending", "i-accepted", "i-declined", "i-other-team"].map(
        async (id) => (await invitations.findById(id))?.status,
      ),
    );
    expect(statuses).toEqual(["revoked", "revoked", "declined", "pending"]);
  });
});
