import { z } from "zod";

/** Responsibility the account holder must hand over before deleting the account. */
export const accountDeletionBlockerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("player-subscription") }),
  z.object({
    kind: z.literal("sole-organizer"),
    organizationId: z.string().min(1),
    organizationName: z.string(),
  }),
  z.object({
    kind: z.literal("active-captain"),
    competitionId: z.string().min(1),
    competitionName: z.string(),
    teamId: z.string().min(1),
    teamName: z.string(),
  }),
]);
export type AccountDeletionBlockerDto = z.infer<typeof accountDeletionBlockerSchema>;

export const accountDeletionStateSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("active") }),
  z.object({
    status: z.literal("scheduled"),
    requestedAt: z.iso.datetime(),
    /** After this instant the account is anonymized and can no longer sign in. */
    scheduledFor: z.iso.datetime(),
  }),
]);

export const accountDeletionStatusSchema = z.object({
  deletion: accountDeletionStateSchema,
  blockers: z.array(accountDeletionBlockerSchema),
});
export type AccountDeletionStatusDto = z.infer<typeof accountDeletionStatusSchema>;

export const getAccountDeletionResponseSchema = accountDeletionStatusSchema;
export type GetAccountDeletionResponse = z.infer<typeof getAccountDeletionResponseSchema>;

export const requestAccountDeletionRequestSchema = z.object({
  /** Current password, re-entered to confirm it is the account holder. */
  password: z.string().min(1).max(128),
});
export type RequestAccountDeletionRequest = z.infer<typeof requestAccountDeletionRequestSchema>;

export const requestAccountDeletionResponseSchema = accountDeletionStatusSchema;
export type RequestAccountDeletionResponse = z.infer<typeof requestAccountDeletionResponseSchema>;

export const cancelAccountDeletionResponseSchema = accountDeletionStatusSchema;
export type CancelAccountDeletionResponse = z.infer<typeof cancelAccountDeletionResponseSchema>;

export const initiatePublicAccountDeletionRequestSchema = z.object({
  email: z.email().max(254),
  locale: z.enum(["es", "en"]).default("es"),
});
export type InitiatePublicAccountDeletionRequest = z.input<
  typeof initiatePublicAccountDeletionRequestSchema
>;

/** Uniform anti-enumeration acknowledgement for both registered and unregistered addresses. */
export const initiatePublicAccountDeletionResponseSchema = z.object({
  accepted: z.literal(true),
});
export type InitiatePublicAccountDeletionResponse = z.infer<
  typeof initiatePublicAccountDeletionResponseSchema
>;

export const confirmPublicAccountDeletionRequestSchema = z.object({
  token: z.string().min(1).max(200),
});
export type ConfirmPublicAccountDeletionRequest = z.infer<
  typeof confirmPublicAccountDeletionRequestSchema
>;

export const confirmPublicAccountDeletionResponseSchema = accountDeletionStatusSchema;
export type ConfirmPublicAccountDeletionResponse = z.infer<
  typeof confirmPublicAccountDeletionResponseSchema
>;

export const runAccountDeletionResponseSchema = z.object({
  deleted: z.number().int().nonnegative(),
  postponed: z.number().int().nonnegative(),
  /** Session revocations auth did not confirm; those accounts stay out of deletion until it does. */
  revocationsFailed: z.number().int().nonnegative(),
  /** Accounts whose erasure failed; the next run retries them. */
  erasuresFailed: z.number().int().nonnegative(),
});
export type RunAccountDeletionResponse = z.infer<typeof runAccountDeletionResponseSchema>;
