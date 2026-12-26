import {
  asCompetitionId,
  asEncounterId,
  asOfficialMatchSlotId,
  asOrganizationId,
  asTeamId,
} from "@futrob/shared-kernel";
import type { CompetitionResultSource } from "@futrob/competitions";
import { asFixtureStageId } from "@futrob/scheduling";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vite-plus/test";
import { InMemoryCompetitionRepository } from "@/adapters/competitions/in-memory.repository.ts";
import { RepositoryCompetitionResultSourceReader } from "@/adapters/competitions/result-source.readers.ts";
import { asPgPool, createFakePgClient } from "@/adapters/persistence/pg-test-double.ts";
import { runInPgAtomicScope } from "@/adapters/persistence/pg-transaction.ts";
import { InMemoryEncounterScheduleRepository } from "@/adapters/scheduling/encounter-schedule.repository.ts";
import { InMemoryOfficialMatchRepository } from "@/adapters/scheduling/official-match.repository.ts";
import { InMemoryExternalClubConnectionRepository } from "@/adapters/teams/external-club-connection.repository.ts";
import {
  encounterReadMemoMiddleware,
  runWithEncounterReadMemo,
} from "@/context/encounter-read-memo.ts";
import { competitionDraftFixture } from "@/testing/competition-draft.fixture.ts";
import { SchedulingEncounterReader } from "./bridges.ts";

const snapshot = {
  encounterId: asEncounterId("encounter-1"),
  organizationId: asOrganizationId("org-1"),
  competitionId: asCompetitionId("competition-1"),
  stageId: asFixtureStageId("stage-league-1"),
  homeTeamId: asTeamId("home-1"),
  awayTeamId: asTeamId("away-1"),
  scheduledStartAt: new Date("2026-09-01T01:00:00.000Z"),
  officialMatchCount: 2 as const,
};

async function readerWith(
  slot2StartAt: Date | null,
  resultSource: CompetitionResultSource | null = "ea-clubs",
) {
  const competitions = new InMemoryCompetitionRepository();
  if (resultSource) {
    await competitions.saveDraft(
      competitionDraftFixture({
        id: snapshot.competitionId,
        organizationId: snapshot.organizationId,
        resultSource,
      }),
    );
  }
  const schedules = new InMemoryEncounterScheduleRepository();
  await schedules.upsert(snapshot);
  const matches = new InMemoryOfficialMatchRepository();
  if (slot2StartAt) {
    await matches.saveSchedules([
      {
        id: asOfficialMatchSlotId("slot-2"),
        encounterId: snapshot.encounterId,
        organizationId: snapshot.organizationId,
        competitionId: snapshot.competitionId,
        slot: 2,
        status: "scheduled",
        scheduledStartAt: slot2StartAt,
        createdAt: new Date("2026-08-01T00:00:00.000Z"),
      },
    ]);
  }
  const reader = new SchedulingEncounterReader(
    schedules,
    matches,
    new InMemoryExternalClubConnectionRepository(),
    new RepositoryCompetitionResultSourceReader(competitions),
  );
  return { reader, schedules };
}

async function readWith(...input: Parameters<typeof readerWith>) {
  return (await readerWith(...input)).reader.getById(snapshot.encounterId);
}

describe("SchedulingEncounterReader", () => {
  it("stage-reader-parity", async () => {
    expect((await readWith(null))?.stageId).toBe(snapshot.stageId);
  });

  it.each([
    ["ea-clubs", true],
    ["manual", false],
    [null, false],
  ] as const)("a competition fed by %s accepts provider matches: %s", async (source, accepts) => {
    expect((await readWith(null, source))?.acceptsProviderMatches).toBe(accepts);
  });

  it("reads a moved slot 2 start next to the Encounter start of slot 1", async () => {
    const read = await readWith(new Date("2026-09-02T01:00:00.000Z"));

    expect(read?.scheduledStartAt).toEqual(new Date("2026-09-01T01:00:00.000Z"));
    expect(read?.officialMatchStarts).toEqual([
      { slot: 1, scheduledStartAt: new Date("2026-09-01T01:00:00.000Z") },
      { slot: 2, scheduledStartAt: new Date("2026-09-02T01:00:00.000Z") },
    ]);
  });

  it("starts every slot with the Encounter when no slot row stores its own start", async () => {
    expect((await readWith(null))?.officialMatchStarts).toEqual([
      { slot: 1, scheduledStartAt: new Date("2026-09-01T01:00:00.000Z") },
      { slot: 2, scheduledStartAt: new Date("2026-09-01T01:00:00.000Z") },
    ]);
  });
});

describe("SchedulingEncounterReader request memo", () => {
  it.each([
    ["GET", 1],
    ["POST", 2],
  ])("a %s that asks twice reads the Encounter %i time(s)", async (method, reads) => {
    const { reader, schedules } = await readerWith(null);
    const findById = vi.spyOn(schedules, "findById");
    const app = new Hono().use(encounterReadMemoMiddleware()).all("/", async (c) => {
      const [first, second] = await Promise.all([
        reader.getById(snapshot.encounterId),
        reader.getById(snapshot.encounterId),
      ]);
      expect(second).toEqual(first);
      return c.body(null, 204);
    });

    expect((await app.request("/", { method })).status).toBe(204);
    expect(findById).toHaveBeenCalledTimes(reads);

    // The next request starts from an empty memo.
    await app.request("/", { method });
    expect(findById).toHaveBeenCalledTimes(reads * 2);
  });

  it("keeps Encounters apart and shares a missing one", async () => {
    const { reader, schedules } = await readerWith(null);
    const findById = vi.spyOn(schedules, "findById");
    const missing = asEncounterId("encounter-missing");

    await runWithEncounterReadMemo(async () => {
      expect((await reader.getById(snapshot.encounterId))?.encounterId).toBe(snapshot.encounterId);
      expect(await reader.getById(missing)).toBeNull();
      expect(await reader.getById(missing)).toBeNull();
    });
    expect(findById).toHaveBeenCalledTimes(2);
  });

  it("reads again inside a transaction", async () => {
    const { reader, schedules } = await readerWith(null);
    const client = createFakePgClient();
    const pool = asPgPool({
      connect: async () => ({ ...client, release: () => undefined }),
      query: client.query,
    });

    await runWithEncounterReadMemo(async () => {
      await reader.getById(snapshot.encounterId);
      const moved = new Date("2026-09-03T01:00:00.000Z");
      await schedules.upsert({ ...snapshot, scheduledStartAt: moved });
      const read = await runInPgAtomicScope(pool, () => reader.getById(snapshot.encounterId));
      expect(read?.scheduledStartAt).toEqual(moved);
    });
  });

  it("retries after a failed read", async () => {
    const { reader, schedules } = await readerWith(null);
    vi.spyOn(schedules, "findById").mockRejectedValueOnce(new Error("connection lost"));

    await runWithEncounterReadMemo(async () => {
      await expect(reader.getById(snapshot.encounterId)).rejects.toThrow("connection lost");
      expect((await reader.getById(snapshot.encounterId))?.encounterId).toBe(snapshot.encounterId);
    });
  });
});
