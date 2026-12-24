import { err, ok, type TransactionPort } from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import type { ProviderMatch } from "../../domain/entities/provider-match.ts";
import type { RawProviderObservation } from "../../domain/entities/raw-provider-observation.ts";
import { ProviderTimeout } from "../../domain/errors/provider.errors.ts";
import type {
  ProviderMatchIngestionPort,
  ProviderMatchObservationDraft,
} from "../../domain/ports/provider-match-ingestion.port.ts";
import { SyncRecentProviderMatchesUseCase } from "./sync-recent-provider-matches.use-case.ts";

const INPUT = {
  externalClubId: "home",
  platform: "common-gen5",
  gameEdition: "fc26",
  matchType: "friendlyMatch",
  maxResultCount: 10,
} as const;

const INGESTION_CONTEXT = {
  externalClubId: INPUT.externalClubId,
  platform: INPUT.platform,
  gameEdition: INPUT.gameEdition,
  matchType: INPUT.matchType,
};

function draft(externalResourceId: string): ProviderMatchObservationDraft {
  return {
    providerKey: "ea-clubs",
    resourceType: "match",
    externalResourceId,
    endpointKey: "/clubs/matches",
    payloadHash: `hash-${externalResourceId}`,
    storageRef: "inline",
    payload: { matchId: externalResourceId },
    observedAt: new Date("2026-08-10T12:00:00.000Z"),
    httpStatus: 200,
    schemaVersion: "ea-clubs.match.v1",
  };
}

function providerMatch(externalMatchId: string): ProviderMatch {
  return {
    id: `ea-clubs:${externalMatchId}`,
    provider: { key: "ea-clubs", externalMatchId },
    game: { edition: "fc26", platform: "common-gen5", mode: "friendlyMatch" },
    occurredAt: new Date("2026-08-10T11:00:00.000Z"),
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
}

/** Commits what a transaction wrote only if its operation resolves. */
function harness(ingest: ProviderMatchIngestionPort["ingestRecentMatches"]) {
  const committed = {
    observations: [] as RawProviderObservation[],
    matches: [] as ProviderMatch[],
    appendCalls: 0,
  };
  let pending: Array<() => void> = [];
  const transaction: TransactionPort = {
    async runInTransaction(operation) {
      pending = [];
      const result = await operation();
      for (const write of pending) write();
      return result;
    },
  };
  let nextId = 0;
  const useCase = new SyncRecentProviderMatchesUseCase({
    ingestions: { get: () => ({ key: "ea-clubs", ingestRecentMatches: ingest }) },
    rawObservations: {
      append: () => Promise.reject(new Error("observations must be appended together")),
      async appendMany(observations) {
        committed.appendCalls += 1;
        pending.push(() => committed.observations.push(...observations));
      },
    },
    matches: {
      async upsertMany(matches) {
        pending.push(() => committed.matches.push(...matches));
      },
      findByExternalId: async () => null,
      listBetweenClubs: async () => [],
    },
    ids: { generate: () => `observation-${(nextId += 1)}` },
    transaction,
  });
  return { useCase, committed };
}

describe("SyncRecentProviderMatchesUseCase", () => {
  const ingested = async () =>
    ok({
      observations: [draft("m-1"), draft("m-2")],
      matches: [providerMatch("m-1"), providerMatch("m-2")],
    });

  it("appends every observation with its query in one call and runs the checkpoint with the matches", async () => {
    const { useCase, committed } = harness(ingested);
    const checkpoints: string[][] = [];

    const result = await useCase.execute("ea-clubs", INPUT, async (matches) => {
      checkpoints.push(matches.map((match) => match.provider.externalMatchId));
    });

    expect(result.isOk()).toBe(true);
    expect(committed.appendCalls).toBe(1);
    expect(committed.observations).toEqual([
      { id: "observation-1", ...draft("m-1"), ingestionContext: INGESTION_CONTEXT },
      { id: "observation-2", ...draft("m-2"), ingestionContext: INGESTION_CONTEXT },
    ]);
    expect(committed.matches).toEqual([providerMatch("m-1"), providerMatch("m-2")]);
    expect(checkpoints).toEqual([["m-1", "m-2"]]);
  });

  it("commits nothing when the checkpoint fails", async () => {
    const { useCase, committed } = harness(ingested);

    await expect(
      useCase.execute("ea-clubs", INPUT, () => Promise.reject(new Error("lease lost"))),
    ).rejects.toThrow("lease lost");
    expect(committed).toEqual({ observations: [], matches: [], appendCalls: 1 });
  });

  it("writes nothing when the provider fails", async () => {
    const timeout = new ProviderTimeout({
      code: "game_data.ea_clubs_timeout",
      message: "timeout",
      path: "/clubs/matches",
      cause: "timeout",
    });
    const { useCase, committed } = harness(async () => err(timeout));

    const result = await useCase.execute("ea-clubs", INPUT);

    expect(result.isErr() && result.error).toBe(timeout);
    expect(committed.appendCalls).toBe(0);
  });
});
