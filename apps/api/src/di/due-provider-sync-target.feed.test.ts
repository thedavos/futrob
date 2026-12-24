import { PROVIDER_SYNC_MATCH_TYPES } from "@futrob/game-data";
import { asFixtureStageId } from "@futrob/scheduling";
import {
  asCompetitionId,
  asEncounterId,
  asOfficialMatchSlotId,
  asOrganizationId,
  asTeamId,
} from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import { InMemoryCompetitionRepository } from "@/adapters/competitions/in-memory.repository.ts";
import { RepositoryCompetitionResultSourceReader } from "@/adapters/competitions/result-source.readers.ts";
import { InMemoryProviderSyncJobRepository } from "@/adapters/game-data/jobs/in-memory-provider-sync-job.repository.ts";
import { InMemoryEncounterScheduleRepository } from "@/adapters/scheduling/encounter-schedule.repository.ts";
import { InMemoryOfficialMatchRepository } from "@/adapters/scheduling/official-match.repository.ts";
import { InMemoryExternalClubConnectionRepository } from "@/adapters/teams/external-club-connection.repository.ts";
import { competitionDraftFixture } from "@/testing/competition-draft.fixture.ts";
import { createDueProviderSyncTargetFeed } from "./due-provider-sync-target.feed.ts";

const now = new Date("2026-10-10T20:00:00.000Z");

describe("createDueProviderSyncTargetFeed", () => {
  it.each([
    ["ea-clubs", [...PROVIDER_SYNC_MATCH_TYPES]],
    ["manual", []],
  ] as const)("reads the in-memory open slots of a %s competition", async (resultSource, due) => {
    const competitions = new InMemoryCompetitionRepository();
    const encounters = new InMemoryEncounterScheduleRepository();
    const matches = new InMemoryOfficialMatchRepository();
    const connections = new InMemoryExternalClubConnectionRepository();
    const organizationId = asOrganizationId("org-1");
    await competitions.saveDraft(
      competitionDraftFixture({
        id: asCompetitionId("competition-1"),
        organizationId,
        resultSource,
      }),
    );
    const encounterId = asEncounterId("encounter-1");
    const homeTeamId = asTeamId("team-home");
    const awayTeamId = asTeamId("team-away");
    await encounters.upsert({
      encounterId,
      organizationId,
      competitionId: asCompetitionId("competition-1"),
      stageId: asFixtureStageId("stage-1"),
      homeTeamId,
      awayTeamId,
      scheduledStartAt: now,
      officialMatchCount: 1,
    });
    await matches.upsertMany([
      {
        id: asOfficialMatchSlotId("slot-1"),
        encounterId,
        organizationId,
        competitionId: asCompetitionId("competition-1"),
        slot: 1,
        status: "awaiting_selection",
        scheduledStartAt: now,
        createdAt: now,
      },
    ]);
    await connections.upsert({
      teamId: homeTeamId,
      providerKey: "ea-clubs",
      externalClubId: "club-home",
      externalClubName: "Home",
      gameEdition: "fc26",
      platform: "common-gen5",
    });

    const targets = await createDueProviderSyncTargetFeed({
      pool: undefined,
      jobs: new InMemoryProviderSyncJobRepository(),
      encounters,
      matches,
      connections,
      resultSources: new RepositoryCompetitionResultSourceReader(competitions),
    }).list({ now, limit: 10, cooldownMs: 900_000, excludeOrganizationIds: [] });

    expect(targets.map((target) => target.matchType)).toEqual(due);
    expect(targets.every((target) => target.externalClubId === "club-home")).toBe(true);
  });
});
