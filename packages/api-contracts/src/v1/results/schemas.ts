import { z } from "zod";
import { optInCursorPaginationQuerySchema } from "../pagination.ts";

const providerMatchRefSchema = z.object({
  providerKey: z.enum(["ea-clubs", "manual", "screenshot-ocr"]),
  externalId: z.string().min(1),
});

export const officialSlotSelectionSchema = z.object({
  officialSlot: z.union([z.literal(1), z.literal(2)]),
  providerMatchRef: providerMatchRefSchema,
});

/** Kinds of administrative result an operator can record (#356). */
export const administrativeResultKindSchema = z.enum([
  "manual_result",
  "walkover",
  "administrative_defeat",
]);

/** Where an official slot's score comes from. */
export const officialSlotSourceSchema = z.enum(["provider", "administrative"]);

/** Reschedule or sanction an administrative result carries out. */
export const administrativeResultOriginSchema = z.object({
  type: z.enum(["schedule_change_request", "sanction"]),
  id: z.string().min(1).max(200),
});

export const administrativeDecisionSchema = z.object({
  kind: administrativeResultKindSchema,
  /** Null only for a manual result. */
  winningTeamId: z.string().min(1).nullable(),
});

export const selectionStatusSchema = z.enum([
  "awaiting_provider_data",
  "candidates_available",
  "selection_in_progress",
  "awaiting_opponent_confirmation",
  "confirmed",
  "disputed",
  "organizer_review",
  "approved",
  "voided",
]);

export const integrityFlagSchema = z.object({
  code: z.enum(["provider_data_incomplete", "provider_match_disconnected"]),
  providerMatchRef: providerMatchRefSchema,
});

export const officialMatchSelectionSchema = z.object({
  id: z.string().min(1),
  encounterId: z.string().min(1),
  organizationId: z.string().min(1),
  competitionId: z.string().min(1),
  status: selectionStatusSchema,
  version: z.number().int().nonnegative(),
  round: z.number().int().nonnegative(),
  currentProposalId: z.string().min(1).nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const officialSelectionProposalSchema = z.object({
  id: z.string().min(1),
  round: z.number().int().nonnegative(),
  sequence: z.number().int().nonnegative(),
  /** Null only for proposals stored before Team attribution existed. */
  proposingTeamId: z.string().min(1).nullable(),
  proposedByActorId: z.string().min(1),
  slots: z.array(officialSlotSelectionSchema).min(1).max(2),
  supersedesProposalId: z.string().min(1).nullable(),
  /** Redacted audit text. */
  reason: z.string().nullable(),
  createdAt: z.string().datetime(),
  confirmationDeadline: z.string().datetime(),
});

/** Audit entry without its command key or request fingerprint. */
export const officialSelectionActionSchema = z.object({
  id: z.string().min(1),
  proposalId: z.string().min(1).nullable(),
  type: z.enum([
    "proposed",
    "confirmed",
    "approved",
    "integrity_review_required",
    "rejected",
    "alternative_proposed",
    "dispute_opened",
    "review_started",
    "dispute_resolved_approved",
    "returned_to_selection",
    "voided",
    "reference_reuse_rejected",
    "legacy_review_required",
    "confirmation_expired",
    "administrative_result_approved",
  ]),
  fromStatus: selectionStatusSchema.nullable(),
  toStatus: selectionStatusSchema.nullable(),
  versionBefore: z.number().int().nonnegative(),
  versionAfter: z.number().int().nonnegative(),
  actorId: z.string().min(1),
  teamId: z.string().min(1).nullable(),
  capacity: z.enum(["team", "operator", "system"]),
  /** Redacted audit text. */
  reason: z.string().nullable(),
  officialResultId: z.string().min(1).nullable(),
  details: z
    .object({
      integrityFlags: z.array(integrityFlagSchema).optional(),
      acknowledgedFlags: z.array(integrityFlagSchema).optional(),
      conflictingReference: providerMatchRefSchema.optional(),
      selectedProposalId: z.string().min(1).optional(),
      disputeId: z.string().min(1).optional(),
      confirmationDeadline: z.string().datetime().optional(),
      processedAt: z.string().datetime().optional(),
      /** What the operator decided; set only on `administrative_result_approved`. */
      administrative: administrativeDecisionSchema
        .extend({
          slotSources: z.array(officialSlotSourceSchema).min(1).max(2),
          origin: administrativeResultOriginSchema.nullable(),
          round: z.number().int().positive(),
        })
        .optional(),
    })
    .nullable(),
  occurredAt: z.string().datetime(),
});

export const matchDisputeSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["open", "under_review", "resolved"]),
  openedByActorId: z.string().min(1),
  openedByTeamId: z.string().min(1),
  /** Redacted audit text. */
  openedReason: z.string(),
  openedAt: z.string().datetime(),
  reviewStartedAt: z.string().datetime().nullable(),
  resolvedAt: z.string().datetime().nullable(),
  resolution: z
    .enum(["approved_proposal", "returned_to_selection", "administrative_result"])
    .nullable(),
  resolutionProposalId: z.string().min(1).nullable(),
  /** Redacted audit text. */
  resolutionReason: z.string().nullable(),
});

const competitionDisputeTeamSchema = z.object({
  teamId: z.string().min(1),
  /** Null when the Team can no longer be read; the case stays listed. */
  name: z.string().min(1).nullable(),
});

/** One Encounter whose selection waits on an operator decision. */
export const competitionDisputeSchema = z.object({
  encounterId: z.string().min(1),
  status: z.enum(["disputed", "organizer_review"]),
  home: competitionDisputeTeamSchema,
  away: competitionDisputeTeamSchema,
  scheduledStartAt: z.string().datetime(),
  /** When the selection entered its current status. */
  since: z.string().datetime(),
  /**
   * Active dispute summary; null when the case reached organizer review without one
   * (integrity flags or an expired confirmation window). The reason stays on the Encounter.
   */
  dispute: z
    .object({
      id: z.string().min(1),
      status: z.enum(["open", "under_review"]),
      openedByTeamId: z.string().min(1),
      openedAt: z.string().datetime(),
      reviewStartedAt: z.string().datetime().nullable(),
    })
    .nullable(),
});

export const listCompetitionDisputesQuerySchema = optInCursorPaginationQuerySchema;
export type ListCompetitionDisputesQuery = z.infer<typeof listCompetitionDisputesQuerySchema>;

/** Operator queue of a competition, the case that has waited longest first. */
export const listCompetitionDisputesResponseSchema = z.object({
  competition: z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    timeZone: z.string().min(1),
  }),
  disputes: z.array(competitionDisputeSchema),
  /** Present when paginated with `limit` or `cursor`; null when no further rows remain. */
  nextCursor: z.string().min(1).nullable().optional(),
});

export const officialSelectionAllowedActionSchema = z.enum([
  "propose",
  "confirm",
  "reject",
  "propose_alternative",
  "open_dispute",
  "review_dispute",
  "resolve_dispute",
  "record_administrative_result",
  "void",
]);

export const officialSelectionViewSchema = z.object({
  encounterId: z.string().min(1),
  /** Null before the first proposal. */
  selection: officialMatchSelectionSchema.nullable(),
  proposals: z.array(officialSelectionProposalSchema),
  actions: z.array(officialSelectionActionSchema),
  disputes: z.array(matchDisputeSchema),
  activeDispute: matchDisputeSchema.nullable(),
  approvedResultId: z.string().min(1).nullable(),
  integrityFlags: z.array(integrityFlagSchema),
  /** Commands the requesting Team or operator can issue now; version checks still apply. */
  allowedActions: z.array(officialSelectionAllowedActionSchema),
});

export const approvedOfficialResultSchema = z.object({
  id: z.string().min(1),
  revision: z.number().int().positive(),
  status: z.enum(["approved", "voided"]),
  approvalBasis: z.enum(["team_agreement", "operator_resolution", "administrative"]).nullable(),
  proposalId: z.string().min(1).nullable(),
  approvedAt: z.string().datetime(),
  /** Set when an operator recorded the result administratively; null from an older API. */
  administrativeDecision: administrativeDecisionSchema.nullable().default(null),
  /** Source of each slot in slot order; empty from an API that predates #356. */
  slotSources: z.array(officialSlotSourceSchema).max(2).default([]),
});

export const officialSelectionCommandResponseSchema = z.object({
  selection: officialMatchSelectionSchema,
  proposal: officialSelectionProposalSchema.nullable(),
  /** Audit entries the command wrote, in order. */
  actions: z.array(officialSelectionActionSchema),
  dispute: matchDisputeSchema.nullable(),
  /** Set only when this command approved a result. */
  approvedResult: approvedOfficialResultSchema.nullable(),
  integrityFlags: z.array(integrityFlagSchema),
  /** True when the command key had already produced this outcome. */
  replayed: z.boolean(),
});

/**
 * Opt-in to the administrative-result vocabulary (#356). Older clients validate closed enums,
 * so without it a read keeps the earlier shape: an administrative approval reads as
 * `approved` or `dispute_resolved_approved`, its dispute resolution as null, its approval
 * basis as `operator_resolution`, and `record_administrative_result` is not offered.
 */
export const officialSelectionIncludeQuerySchema = z.object({
  include: z.literal("administrative").optional(),
});

export const getTeamOfficialSelectionQuerySchema = officialSelectionIncludeQuerySchema.extend({
  actingTeamId: z.string().min(1),
});

const selectionCommandFields = {
  /** Selection version the caller read; `0` before the first proposal. */
  expectedVersion: z.number().int().nonnegative(),
  /** Client-chosen key; repeating it with the same payload returns the original outcome. */
  commandKey: z.string().trim().min(1).max(200),
};

const selectionCommandSchema = z.object(selectionCommandFields);

const teamCommandSchema = z.object({
  /** Team the authenticated actor speaks for; the server verifies the representation. */
  actingTeamId: z.string().min(1),
  ...selectionCommandFields,
});

const slotSelectionsSchema = z.array(officialSlotSelectionSchema).min(1).max(2);
const auditReasonSchema = z.string().max(1000);

export const proposeOfficialSelectionRequestSchema = teamCommandSchema.extend({
  selections: slotSelectionsSchema,
});

export const confirmOfficialSelectionRequestSchema = teamCommandSchema;

export const rejectOfficialSelectionRequestSchema = teamCommandSchema.extend({
  reason: auditReasonSchema,
});

export const proposeAlternativeOfficialSelectionRequestSchema = teamCommandSchema.extend({
  selections: slotSelectionsSchema,
  reason: auditReasonSchema,
});

export const openMatchDisputeRequestSchema = teamCommandSchema.extend({
  reason: auditReasonSchema,
});

export const reviewMatchDisputeRequestSchema = selectionCommandSchema.extend({
  reason: auditReasonSchema.trim().min(1),
});

export const resolveMatchDisputeRequestSchema = selectionCommandSchema.extend({
  reason: auditReasonSchema.trim().min(1),
  decision: z.discriminatedUnion("type", [
    z.object({
      type: z.literal("approve_proposal"),
      proposalId: z.string().min(1),
      acknowledgeIntegrityFlags: z.boolean().optional(),
    }),
    z.object({ type: z.literal("return_to_selection") }),
  ]),
});

/** One slot of an administrative result: an EA match or a score oriented to the Encounter. */
export const administrativeResultSlotSchema = z.discriminatedUnion("source", [
  z.object({
    officialSlot: z.union([z.literal(1), z.literal(2)]),
    source: z.literal("provider"),
    providerMatchRef: providerMatchRefSchema,
  }),
  z.object({
    officialSlot: z.union([z.literal(1), z.literal(2)]),
    source: z.literal("administrative"),
    homeGoals: z.number().int().min(0).max(99),
    awayGoals: z.number().int().min(0).max(99),
  }),
]);

/**
 * Records a manual result, a walkover or an administrative defeat (#356). The operator must
 * give a reason and confirm explicitly; the result is applied like any approval.
 */
export const recordAdministrativeResultRequestSchema = selectionCommandSchema.extend({
  kind: administrativeResultKindSchema,
  /** Required for a walkover or an administrative defeat; null for a manual result. */
  winningTeamId: z.string().min(1).nullable(),
  slots: z.array(administrativeResultSlotSchema).min(1).max(2),
  reason: auditReasonSchema.trim().min(1),
  confirmed: z.literal(true),
  acknowledgeIntegrityFlags: z.boolean().optional(),
  origin: administrativeResultOriginSchema.nullable().optional(),
});

export type AdministrativeResultKind = z.infer<typeof administrativeResultKindSchema>;
export type AdministrativeResultSlotDto = z.infer<typeof administrativeResultSlotSchema>;
export type AdministrativeResultOriginDto = z.infer<typeof administrativeResultOriginSchema>;
export type OfficialSlotSource = z.infer<typeof officialSlotSourceSchema>;
export type RecordAdministrativeResultRequest = z.input<
  typeof recordAdministrativeResultRequestSchema
>;
export type OfficialSelectionViewDto = z.infer<typeof officialSelectionViewSchema>;
export type OfficialSelectionCommandResponse = z.infer<
  typeof officialSelectionCommandResponseSchema
>;
export type OfficialSelectionProposalDto = z.infer<typeof officialSelectionProposalSchema>;
export type OfficialSelectionActionDto = z.infer<typeof officialSelectionActionSchema>;
export type MatchDisputeDto = z.infer<typeof matchDisputeSchema>;
export type CompetitionDisputeDto = z.infer<typeof competitionDisputeSchema>;
export type ListCompetitionDisputesResponse = z.infer<typeof listCompetitionDisputesResponseSchema>;
export type GetTeamOfficialSelectionQuery = z.infer<typeof getTeamOfficialSelectionQuerySchema>;
export type OfficialSelectionIncludeQuery = z.infer<typeof officialSelectionIncludeQuerySchema>;
export type ProposeOfficialSelectionRequest = z.infer<typeof proposeOfficialSelectionRequestSchema>;
export type ConfirmOfficialSelectionRequest = z.infer<typeof confirmOfficialSelectionRequestSchema>;
export type RejectOfficialSelectionRequest = z.infer<typeof rejectOfficialSelectionRequestSchema>;
export type ProposeAlternativeOfficialSelectionRequest = z.infer<
  typeof proposeAlternativeOfficialSelectionRequestSchema
>;
export type OpenMatchDisputeRequest = z.infer<typeof openMatchDisputeRequestSchema>;
export type ReviewMatchDisputeRequest = z.infer<typeof reviewMatchDisputeRequestSchema>;
export type ResolveMatchDisputeRequest = z.infer<typeof resolveMatchDisputeRequestSchema>;

export const voidOfficialResultRequestSchema = z.object({
  reason: z.string().trim().min(1).optional(),
});
export type VoidOfficialResultRequest = z.infer<typeof voidOfficialResultRequestSchema>;
export const voidOfficialResultResponseSchema = approvedOfficialResultSchema;
export type VoidOfficialResultResponse = z.infer<typeof voidOfficialResultResponseSchema>;
