import type {
  OfficialResult,
  OfficialResultScoreSlot,
  OfficialResultScoreSummary,
  OfficialResultSlotSnapshot,
} from "@futrob/results";
import {
  asActorId,
  asCompetitionId,
  asEncounterId,
  asOrganizationId,
  asTeamId,
} from "@futrob/shared-kernel";
import { z } from "zod";
import { parseJsonColumn, type PgJsonInput } from "@/adapters/persistence/parse-json-column.ts";
import {
  pgNullableTextSchema,
  pgTextSchema,
  pgTimestampSchema,
} from "@/adapters/persistence/pg-scalar.ts";
import { externalReferenceSchema } from "./official-selection-rows.ts";

const officialResultStatusSchema = z.enum(["approved", "voided"]);
const approvalBasisSchema = z.enum(["team_agreement", "operator_resolution", "administrative"]);
const administrativeKindSchema = z.enum(["manual_result", "walkover", "administrative_defeat"]);

const providerPlayerMatchStatsSchema = z.object({
  externalPlayerId: z.string(),
  displayName: z.string(),
  externalClubId: z.string(),
  position: z.string().nullable(),
  minutesPlayed: z.number().nullable(),
  goals: z.number().nullable(),
  assists: z.number().nullable(),
  shots: z.number().nullable(),
  passAttempts: z.number().nullable(),
  passesMade: z.number().nullable(),
  tackleAttempts: z.number().nullable(),
  tacklesMade: z.number().nullable(),
  saves: z.number().nullable(),
  yellowCards: z.number().nullable(),
  redCards: z.number().nullable(),
  isMvp: z.boolean().nullable(),
  rating: z.number().nullable(),
});

const officialSlotNumberSchema = z.union([z.literal(1), z.literal(2)]);
const slotOccurredAtSchema = z.union([pgTimestampSchema, z.string()]);

/** An operator-decided slot (#356): Encounter Teams, goals and the slot's scheduled start. */
const administrativeSlotSnapshotSchema = z.object({
  officialSlot: officialSlotNumberSchema,
  source: z.literal("administrative"),
  homeTeamId: z.string().transform(asTeamId),
  awayTeamId: z.string().transform(asTeamId),
  homeGoals: z.number(),
  awayGoals: z.number(),
  occurredAt: slotOccurredAtSchema,
  players: z.array(z.never()),
});

/** A provider-backed slot; rows written before #356 have no `source`. */
const providerSlotSnapshotSchema = z.object({
  officialSlot: officialSlotNumberSchema,
  source: z.literal("provider").optional(),
  providerMatchRef: externalReferenceSchema,
  homeExternalClubId: z.string(),
  awayExternalClubId: z.string(),
  homeGoals: z.number(),
  awayGoals: z.number(),
  occurredAt: slotOccurredAtSchema,
  gameEdition: z.string(),
  platform: z.string(),
  players: z.array(providerPlayerMatchStatsSchema),
  homeTeamId: z.string().transform(asTeamId).nullable().optional(),
  awayTeamId: z.string().transform(asTeamId).nullable().optional(),
});

const officialResultSlotSnapshotSchema = z.union([
  administrativeSlotSnapshotSchema,
  providerSlotSnapshotSchema,
]);

const officialResultScoreSlotSchema = z.object({
  officialSlot: officialSlotNumberSchema,
  homeTeamId: z.string().transform(asTeamId).nullable().optional(),
  awayTeamId: z.string().transform(asTeamId).nullable().optional(),
  homeGoals: z.number(),
  awayGoals: z.number(),
});

export const officialResultScoreRowSchema = z.object({
  encounter_id: pgTextSchema,
  revision: z.coerce.number(),
  status: officialResultStatusSchema,
  score_slots: z.custom<PgJsonInput>((value) => value !== undefined),
  administrative_kind: z.union([z.null(), administrativeKindSchema]),
  administrative_winning_team_id: pgNullableTextSchema,
});

export const officialResultRowSchema = z.object({
  id: pgTextSchema,
  encounter_id: pgTextSchema,
  organization_id: pgTextSchema,
  competition_id: pgTextSchema,
  revision: z.coerce.number(),
  status: officialResultStatusSchema,
  slots: z.custom<PgJsonInput>((value) => value !== undefined),
  approved_at: pgTimestampSchema,
  approved_by: pgTextSchema,
  selection_id: pgNullableTextSchema,
  proposal_id: pgNullableTextSchema,
  approval_basis: z.union([z.null(), approvalBasisSchema]),
  administrative_kind: z.union([z.null(), administrativeKindSchema]),
  administrative_winning_team_id: pgNullableTextSchema,
});

export function normalizeOfficialResult(result: OfficialResult): OfficialResult {
  return {
    ...result,
    selectionId: result.selectionId ?? null,
    proposalId: result.proposalId ?? null,
    approvalBasis: result.approvalBasis ?? null,
    administrativeDecision: result.administrativeDecision ?? null,
  };
}

export function rehydrateOfficialResult(
  row: z.infer<typeof officialResultRowSchema>,
): OfficialResult {
  const slots = parseJsonColumn(z.array(officialResultSlotSnapshotSchema), row.slots).map(
    rehydrateOfficialResultSlot,
  );
  return {
    id: row.id,
    encounterId: asEncounterId(row.encounter_id),
    organizationId: asOrganizationId(row.organization_id),
    competitionId: asCompetitionId(row.competition_id),
    revision: row.revision,
    status: row.status,
    slots,
    approvedAt: row.approved_at,
    approvedBy: asActorId(row.approved_by),
    selectionId: row.selection_id,
    proposalId: row.proposal_id,
    approvalBasis: row.approval_basis,
    administrativeDecision: row.administrative_kind
      ? {
          kind: row.administrative_kind,
          winningTeamId:
            row.administrative_winning_team_id === null
              ? null
              : asTeamId(row.administrative_winning_team_id),
        }
      : null,
  };
}

function rehydrateOfficialResultSlot(
  slot: z.infer<typeof officialResultSlotSnapshotSchema>,
): OfficialResultSlotSnapshot {
  return {
    ...slot,
    occurredAt: slot.occurredAt instanceof Date ? slot.occurredAt : new Date(slot.occurredAt),
  };
}

export function projectOfficialResultScoreSummary(
  result: OfficialResult,
): OfficialResultScoreSummary {
  return {
    encounterId: result.encounterId,
    revision: result.revision,
    status: result.status,
    slots: result.slots.map((slot): OfficialResultScoreSlot => ({
      officialSlot: slot.officialSlot,
      homeTeamId: slot.homeTeamId ?? null,
      awayTeamId: slot.awayTeamId ?? null,
      homeGoals: slot.homeGoals,
      awayGoals: slot.awayGoals,
    })),
    administrativeDecision: result.administrativeDecision ?? null,
  };
}

export function rehydrateOfficialResultScoreSummary(
  row: z.infer<typeof officialResultScoreRowSchema>,
): OfficialResultScoreSummary {
  const slots = parseJsonColumn(z.array(officialResultScoreSlotSchema), row.score_slots);
  return {
    encounterId: asEncounterId(row.encounter_id),
    revision: row.revision,
    status: row.status,
    slots,
    administrativeDecision: row.administrative_kind
      ? {
          kind: row.administrative_kind,
          winningTeamId:
            row.administrative_winning_team_id === null
              ? null
              : asTeamId(row.administrative_winning_team_id),
        }
      : null,
  };
}
