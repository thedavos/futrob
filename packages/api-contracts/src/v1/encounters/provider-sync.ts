import { z } from "zod";

/**
 * A person's EA sync of an Encounter's two clubs, summarized from the latest job of each club
 * and mode. `cooldownUntil` null means a new sync may start now.
 */
export const encounterProviderSyncSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("idle") }),
  z.object({
    state: z.literal("syncing"),
    lastCompletedAt: z.string().datetime().nullable(),
    /** Earliest automatic retry after an EA failure; null while nothing failed. */
    nextRetryAt: z.string().datetime().nullable(),
    lastErrorCode: z.string().min(1).nullable(),
  }),
  z.object({
    state: z.literal("succeeded"),
    lastCompletedAt: z.string().datetime(),
    cooldownUntil: z.string().datetime().nullable(),
  }),
  z.object({
    state: z.literal("failed"),
    lastCompletedAt: z.string().datetime(),
    lastErrorCode: z.string().min(1),
    cooldownUntil: z.string().datetime().nullable(),
  }),
]);

export type EncounterProviderSyncDto = z.infer<typeof encounterProviderSyncSchema>;

export const requestEncounterProviderSyncResponseSchema = z.object({
  sync: encounterProviderSyncSchema,
  /** Jobs this request created, for the web Worker to publish; empty when all were covered. */
  jobs: z.array(z.object({ id: z.string().min(1), requestId: z.string().min(1) })),
  /** The quota ran out after the listed jobs; the remaining clubs and modes were not synced. */
  quotaExhausted: z
    .object({
      code: z.literal("game_data.sync_quota_exhausted"),
      planLimit: z.literal("provider_sync_jobs"),
      max: z.number().int().nonnegative(),
      used: z.number().int().nonnegative(),
      resetsAt: z.string().datetime(),
    })
    .nullable(),
});

export type RequestEncounterProviderSyncResponse = z.infer<
  typeof requestEncounterProviderSyncResponseSchema
>;
