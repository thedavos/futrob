import {
  asFixtureStageId,
  asFixtureRoundId,
  type FixtureEncounter,
  type FixtureParticipantSlot,
  type FixturePlaceholderSlot,
  type FixturePlan,
  type FixtureStage,
  type FixtureTie,
} from "@futrob/scheduling";
import { fixtureParticipantSlotSchema } from "@futrob/api-contracts";
import {
  asCompetitionId,
  asEncounterId,
  asOfficialMatchSlotId,
  asOrganizationId,
  asTeamId,
} from "@futrob/shared-kernel";
import { z } from "zod";
import { parseJsonColumn, type PgJsonInput } from "@/adapters/persistence/parse-json-column.ts";
import type { PairedEncounter } from "@/application/scheduling/paired-encounters.ts";
import { pgTextSchema, pgTimestampSchema } from "@/adapters/persistence/pg-scalar.ts";

export function rehydratePlan(
  row: PlanRow,
  stageRows: readonly unknown[],
  roundRows: readonly unknown[],
  encounterRows: readonly unknown[],
): FixturePlan {
  const rounds = roundRows.map((roundRow) => roundRowSchema.parse(roundRow));
  const encounters = encounterRows.map((encounterRow) => encounterRowSchema.parse(encounterRow));
  const stages = stageRows.map((stageRow) => {
    const stage = stageRowSchema.parse(stageRow);
    const stageId = asFixtureStageId(stage.id);
    return {
      id: stageId,
      kind: stage.kind,
      order: stage.stage_order,
      rounds: rounds
        .filter((round) => round.stage_id === stage.id)
        .map((round) => ({
          id: asFixtureRoundId(round.id),
          stageId,
          number: round.round_number,
          scheduledStartAt: round.scheduled_start_at,
          encounters: encounters
            .filter((encounter) => encounter.round_id === round.id)
            .map(rehydrateEncounter),
        })),
    } satisfies FixtureStage;
  });
  const withdrawnTeamIds = seedArraySchema
    .parse(parseJsonColumn(z.unknown(), row.withdrawn_team_ids))
    .map(asTeamId);
  const plan: FixturePlan = {
    id: row.id,
    revision: row.revision,
    status: row.status,
    generationKey: row.generation_key,
    generationFingerprint: row.generation_fingerprint,
    organizationId: asOrganizationId(row.organization_id),
    competitionId: asCompetitionId(row.competition_id),
    rulesVersion: row.rules_version,
    generationVersion: row.generation_version,
    format: row.format,
    timeZone: row.time_zone,
    homeAndAway: row.home_and_away,
    seed: seedArraySchema.parse(parseJsonColumn(z.unknown(), row.seed)).map(asTeamId),
    stages,
  };
  return withdrawnTeamIds.length > 0 ? { ...plan, withdrawnTeamIds } : plan;
}

export function rehydrateEncounter(row: EncounterRow): FixtureEncounter {
  const id = asEncounterId(row.id);
  const officialMatchCount = officialMatchCountSchema.parse(row.official_match_count);
  const slots: readonly (1 | 2)[] = officialMatchCount === 1 ? [1] : [1, 2];
  const encounter: FixtureEncounter = {
    id,
    stageId: asFixtureStageId(row.stage_id),
    roundId: asFixtureRoundId(row.round_id),
    order: row.encounter_order,
    home: parseParticipantSlot(row.home_slot),
    away: parseParticipantSlot(row.away_slot),
    scheduledStartAt: row.scheduled_start_at,
    officialMatchCount,
    series:
      row.series_id && row.resolution_mode
        ? {
            id: row.series_id,
            resolutionMode: row.resolution_mode,
            officialMatches: slots.map((matchSlot) => ({
              id: asOfficialMatchSlotId(`${id}:official-match:${matchSlot}`),
              slot: matchSlot,
            })),
          }
        : null,
  };
  const placed = row.group_id ? { ...encounter, groupId: row.group_id } : encounter;
  return row.closed_without_result ? { ...placed, closedWithoutResult: true } : placed;
}

const advancedFromColumnSchema = z.object({
  advancedFrom: fixtureParticipantSlotSchema.optional(),
});

function parseParticipantSlot(value: PgJsonInput): FixtureParticipantSlot {
  const slot = toParticipantSlot(parseJsonColumn(fixtureParticipantSlotSchema, value));
  const { advancedFrom } = parseJsonColumn(advancedFromColumnSchema, value);
  if (slot.kind !== "team" || !advancedFrom) return slot;
  const origin = toParticipantSlot(advancedFrom);
  if (origin.kind === "team" || origin.kind === "bye") {
    throw new Error("An advanced fixture slot must originate from a placeholder");
  }
  return { ...slot, advancedFrom: origin };
}

/** Maps a stored or audited slot, keeping the tie it waits on or was decided from (#357). */
export function toParticipantSlot(
  parsed: z.infer<typeof fixtureParticipantSlotSchema>,
): FixtureParticipantSlot {
  switch (parsed.kind) {
    case "team": {
      const slot = { kind: "team", teamId: asTeamId(parsed.teamId) } as const;
      return parsed.tieBreak ? { ...slot, tieBreak: fixtureTie(parsed.tieBreak) } : slot;
    }
    case "bye":
      return { kind: "bye" };
    case "winner":
      return withPendingTie(
        { kind: "winner", encounterId: asEncounterId(parsed.encounterId) },
        parsed.pendingTie,
      );
    case "group-rank":
      return withPendingTie(
        {
          kind: "group-rank",
          stageId: asFixtureStageId(parsed.stageId),
          groupId: parsed.groupId,
          rank: parsed.rank,
        },
        parsed.pendingTie,
      );
    case "stage-rank":
      return withPendingTie(
        {
          kind: "stage-rank",
          stageId: asFixtureStageId(parsed.stageId),
          rank: parsed.rank,
        },
        parsed.pendingTie,
      );
    default: {
      const _exhaustive: never = parsed;
      throw new Error(`Invalid fixture participant slot: ${String(_exhaustive)}`);
    }
  }
}

type ParsedTie = { readonly candidateTeamIds: readonly string[] };

function fixtureTie(tie: ParsedTie): FixtureTie {
  return { candidateTeamIds: tie.candidateTeamIds.map(asTeamId) };
}

function withPendingTie(
  placeholder: FixturePlaceholderSlot,
  pendingTie: ParsedTie | undefined,
): FixtureParticipantSlot {
  return pendingTie ? { ...placeholder, pendingTie: fixtureTie(pendingTie) } : placeholder;
}

const officialMatchCountSchema = z.union([z.literal(1), z.literal(2)]);
const fixtureStageKindSchema = z.enum(["league", "groups", "knockout", "playoffs", "swiss"]);
const resolutionModeSchema = z.enum(["independent_matches", "aggregate_score"]);
const fixturePlanStatusSchema = z.enum(["active", "superseded"]);
const fixturePlanFormatSchema = z.enum([
  "league",
  "knockout",
  "groups-knockout",
  "league-playoffs",
  "swiss",
]);
const seedArraySchema = z.array(z.string());
export const idRowSchema = z.object({ id: pgTextSchema });

export const planRowSchema = z.object({
  id: z.string(),
  revision: z.coerce.number(),
  status: fixturePlanStatusSchema,
  generation_key: z.string(),
  generation_fingerprint: z.string(),
  organization_id: z.string(),
  competition_id: z.string(),
  rules_version: z.coerce.number(),
  generation_version: z.coerce.number(),
  format: fixturePlanFormatSchema,
  time_zone: z.string(),
  home_and_away: z.coerce.boolean(),
  seed: z.unknown(),
  withdrawn_team_ids: z.unknown(),
});

export const activeEncounterPlacementRowSchema = z.object({
  round_number: z.coerce.number().int(),
  total_rounds: z.coerce.number().int(),
  resolution_mode: resolutionModeSchema.nullable(),
});

export const stageKindRowSchema = z.object({ kind: fixtureStageKindSchema });

const stageRowSchema = z.object({
  id: z.string(),
  kind: fixtureStageKindSchema,
  stage_order: z.coerce.number(),
});

const roundRowSchema = z.object({
  id: z.string(),
  stage_id: z.string(),
  round_number: z.coerce.number(),
  scheduled_start_at: pgTimestampSchema,
});

export const encounterRowSchema = z.object({
  id: z.string(),
  stage_id: z.string(),
  round_id: z.string(),
  encounter_order: z.coerce.number(),
  group_id: z.string().nullable(),
  home_slot: z.unknown(),
  away_slot: z.unknown(),
  scheduled_start_at: pgTimestampSchema,
  official_match_count: z.coerce.number(),
  series_id: z.string().nullable(),
  resolution_mode: resolutionModeSchema.nullable(),
  closed_without_result: z.boolean(),
});

export const pairedEncounterRowSchema = z
  .object({
    id: z.string(),
    scheduled_start_at: pgTimestampSchema,
    official_match_count: officialMatchCountSchema,
    resolution_mode: resolutionModeSchema.nullable(),
    home_team_id: z.string(),
    away_team_id: z.string(),
    round_id: z.string(),
    round_number: z.number().int(),
    total_rounds: z.number().int(),
    stage_id: z.string(),
    stage_kind: fixtureStageKindSchema,
    stage_order: z.number().int(),
  })
  .transform((parsed): PairedEncounter => ({
    encounter: {
      id: asEncounterId(parsed.id),
      scheduledStartAt: parsed.scheduled_start_at,
      officialMatchCount: parsed.official_match_count,
    },
    resolutionMode: parsed.resolution_mode,
    homeTeamId: asTeamId(parsed.home_team_id),
    awayTeamId: asTeamId(parsed.away_team_id),
    roundId: asFixtureRoundId(parsed.round_id),
    roundNumber: parsed.round_number,
    totalRounds: parsed.total_rounds,
    stage: {
      id: asFixtureStageId(parsed.stage_id),
      kind: parsed.stage_kind,
      order: parsed.stage_order,
    },
  }));

export type PlanRow = z.infer<typeof planRowSchema>;
export type EncounterRow = z.infer<typeof encounterRowSchema>;

export function versionKey(
  organizationId: string,
  competitionId: string,
  generationVersion: number,
): string {
  return `${organizationId}\u0000${competitionId}\u0000${generationVersion}`;
}
