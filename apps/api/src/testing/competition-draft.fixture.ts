import type { Competition, CompetitionDraft } from "@futrob/competitions";
import { asActorId } from "@futrob/shared-kernel";

const CREATED_AT = new Date("2026-10-01T12:00:00.000Z");

/** A league draft with the defaults of a new competition; pass only what the test is about. */
export function competitionDraftFixture(
  overrides: Pick<Competition, "id" | "organizationId"> & Partial<Competition>,
): CompetitionDraft {
  return {
    competition: {
      name: "Liga Futrob",
      status: "draft",
      modality: "fc-clubs",
      exploreListing: "listed",
      resultSource: "ea-clubs",
      manualPlayerStatsEnabled: false,
      gameEdition: "fc26",
      platform: "playstation",
      region: "south-america",
      timeZone: "America/Lima",
      format: "league",
      teams: { min: 2, max: null },
      schedule: { startsOn: null, endsOn: null },
      cover: { kind: "preset", preset: "cup" },
      createdByActorId: asActorId("actor-1"),
      createdAt: CREATED_AT,
      updatedAt: CREATED_AT,
      ...overrides,
    },
    rules: {
      competitionId: overrides.id,
      version: 1,
      regularStage: null,
      knockoutStage: null,
      awayGoalsEnabled: false,
      maxRosterSize: 11,
      rankingEligibility: null,
      createdAt: CREATED_AT,
    },
  };
}
