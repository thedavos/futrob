import { z } from "zod";

export const runConfirmationExpiryResponseSchema = z.object({
  expired: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  /** Selections another command changed meanwhile; the next run retries them. */
  conflicts: z.number().int().nonnegative(),
});
