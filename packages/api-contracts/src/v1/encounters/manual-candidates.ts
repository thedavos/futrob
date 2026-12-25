import { z } from "zod";

/**
 * Results typed in by hand for an Encounter of a competition whose `resultSource` is `manual`
 * (ADR-0035). A captured slot is only a candidate: its `reference` goes in the `selections` of
 * a proposal, or in a `provider` slot of an administrative result.
 */
const officialSlotNumberSchema = z.union([z.literal(1), z.literal(2)]);
const manualGoalsSchema = z.number().int().min(0).max(99);

/** One player who took part; list everyone who played so appearances count. */
export const manualPlayerLineSchema = z.object({
  playerProfileId: z.string().min(1),
  /** Team they played for: the Encounter's home or away Team. */
  teamId: z.string().min(1),
  goals: manualGoalsSchema,
  assists: manualGoalsSchema,
  yellowCards: z.number().int().min(0).max(2),
  redCards: z.number().int().min(0).max(1),
});

export const captureManualCandidatesRequestSchema = z.object({
  /** Team the captain speaks for; omit it to capture as an operator who approves results. */
  actingTeamId: z.string().min(1).nullable().optional(),
  /** One entry per official slot of the Encounter. */
  slots: z
    .array(
      z.object({
        officialSlot: officialSlotNumberSchema,
        homeGoals: manualGoalsSchema,
        awayGoals: manualGoalsSchema,
        /** Only when the competition has `manualPlayerStatsEnabled`. */
        players: z.array(manualPlayerLineSchema).max(100).optional(),
      }),
    )
    .min(1)
    .max(2),
});

const manualCandidateTeamSchema = z.object({
  teamId: z.string().min(1),
  name: z.string().min(1),
  goals: z.number().int().nonnegative(),
});

export const manualCandidateSchema = z.object({
  reference: z.object({
    providerKey: z.literal("manual"),
    externalId: z.string().min(1),
  }),
  officialSlot: officialSlotNumberSchema,
  home: manualCandidateTeamSchema,
  away: manualCandidateTeamSchema,
  /** Empty when nobody recorded individual statistics. Names are in the rosters. */
  players: z.array(manualPlayerLineSchema),
  /** Scheduled start of the slot when it was captured. */
  occurredAt: z.string().datetime(),
  capturedByActorId: z.string().min(1),
  /** Null when an operator captured it. */
  capturedByTeamId: z.string().min(1).nullable(),
  capturedAt: z.string().datetime(),
});

/** In slot order. Capturing the same content again returns the candidates already stored. */
export const captureManualCandidatesResponseSchema = z.object({
  candidates: z.array(manualCandidateSchema).min(1).max(2),
});

const manualCaptureTeamSchema = z.object({
  teamId: z.string().min(1),
  name: z.string().min(1),
  /** Empty when `playerStatsEnabled` is false. */
  roster: z.array(
    z.object({
      playerProfileId: z.string().min(1),
      /** Game account the player declared; null when there is none. */
      displayName: z.string().min(1).nullable(),
    }),
  ),
});

export const listManualCandidatesResponseSchema = z.object({
  encounterId: z.string().min(1),
  playerStatsEnabled: z.boolean(),
  /** Official slots a capture must fill, in slot order. */
  slots: z
    .array(
      z.object({
        officialSlot: officialSlotNumberSchema,
        scheduledStartAt: z.string().datetime(),
      }),
    )
    .min(1)
    .max(2),
  home: manualCaptureTeamSchema,
  away: manualCaptureTeamSchema,
  /** Newest first, then by slot. */
  candidates: z.array(manualCandidateSchema),
});

export type ManualPlayerLineDto = z.infer<typeof manualPlayerLineSchema>;
export type ManualCandidateDto = z.infer<typeof manualCandidateSchema>;
export type CaptureManualCandidatesRequest = z.infer<typeof captureManualCandidatesRequestSchema>;
export type CaptureManualCandidatesResponse = z.infer<typeof captureManualCandidatesResponseSchema>;
export type ListManualCandidatesResponse = z.infer<typeof listManualCandidatesResponseSchema>;
