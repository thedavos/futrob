import { describe, expect, it } from "vite-plus/test";
import type { ProviderMatch, RawProviderObservation } from "@futrob/game-data";
import {
  InMemoryProviderMatchRepository,
  InMemoryRawObservationRepository,
} from "./in-memory.repository.ts";

const match: ProviderMatch = {
  id: "ea-clubs:match-1",
  provider: { key: "ea-clubs", externalMatchId: "match-1" },
  game: { edition: "fc26", platform: "common-gen5", mode: "friendlyMatch" },
  occurredAt: new Date("2026-08-10T12:00:00.000Z"),
  home: { externalClubId: "home", name: "Home", goals: 2, imageUrl: null },
  away: { externalClubId: "away", name: "Away", goals: 1, imageUrl: null },
  players: [],
  metadata: {
    durationSeconds: null,
    wasDisconnected: false,
    winnerByForfeit: false,
    completeness: "partial",
  },
};

describe("InMemoryRawObservationRepository", () => {
  it("keeps the first immutable observation for an idempotency key", async () => {
    const repository = new InMemoryRawObservationRepository();
    const observation: RawProviderObservation = {
      id: "observation-1",
      providerKey: "ea-clubs",
      resourceType: "match",
      externalResourceId: "match-1",
      endpointKey: "/clubs/matches",
      payloadHash: "hash-1",
      storageRef: "inline",
      payload: { score: "2-1" },
      observedAt: new Date("2026-08-10T12:01:00.000Z"),
      httpStatus: 200,
      schemaVersion: "ea-clubs.match.v1",
      ingestionContext: null,
    };

    await repository.appendMany([observation]);
    await repository.appendMany([
      { ...observation, id: "observation-2", payload: { score: "changed" } },
    ]);

    expect(repository.rows).toEqual([observation]);
  });
});

describe("InMemoryProviderMatchRepository", () => {
  it("upserts by provider identity and lists either club orientation", async () => {
    const repository = new InMemoryProviderMatchRepository();
    const updated = {
      ...match,
      home: { ...match.home, goals: 3 },
    };

    await repository.upsertMany([match]);
    await repository.upsertMany([updated]);

    await expect(
      repository.findByExternalId({
        providerKey: "ea-clubs",
        externalMatchId: "match-1",
      }),
    ).resolves.toEqual(updated);
    await expect(
      repository.listBetweenClubs({
        providerKey: "ea-clubs",
        homeExternalClubId: "away",
        awayExternalClubId: "home",
        from: new Date("2026-08-10T11:59:00.000Z"),
        to: new Date("2026-08-10T12:01:00.000Z"),
      }),
    ).resolves.toEqual([updated]);
  });

  it("lists matches chronologically with a stable external-reference tie-breaker", async () => {
    const repository = new InMemoryProviderMatchRepository();
    const at = (externalMatchId: string, occurredAt: string): ProviderMatch => ({
      ...match,
      id: `ea-clubs:${externalMatchId}`,
      provider: { key: "ea-clubs", externalMatchId },
      occurredAt: new Date(occurredAt),
    });
    await repository.upsertMany([
      at("late", "2026-08-10T12:02:00.000Z"),
      at("same-b", "2026-08-10T12:01:00.000Z"),
      at("early", "2026-08-10T12:00:00.000Z"),
      at("same-a", "2026-08-10T12:01:00.000Z"),
    ]);

    const listed = await repository.listBetweenClubs({
      providerKey: "ea-clubs",
      homeExternalClubId: "home",
      awayExternalClubId: "away",
      from: new Date("2026-08-10T11:59:00.000Z"),
      to: new Date("2026-08-10T12:03:00.000Z"),
    });

    expect(listed.map((candidate) => candidate.provider.externalMatchId)).toEqual([
      "early",
      "same-a",
      "same-b",
      "late",
    ]);
  });
});
