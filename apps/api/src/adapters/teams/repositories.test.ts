import { asActorId } from "@futrob/shared-kernel";
import type { PlayerGameAccountRepository } from "@futrob/teams";
import { afterAll, describe, expect, it, vi } from "vite-plus/test";
import { asPgPool } from "@/adapters/persistence/pg-test-double.ts";
import {
  createIsolatedSchema,
  type IsolatedSchema,
  migrateIsolatedSchema,
} from "@/testing/isolated-schema.ts";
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
