import { z } from "zod";

const comparedBlock = z.object({
  rating: z.number().nullable(),
  goals: z.number().nullable(),
  assists: z.number().nullable(),
  accuracy: z.number().nullable(),
});
/**
 * How many appearances the comparison found and still needs. Optional because web and API
 * deploy separately: a client must keep reading the answer of an API that predates them.
 */
const comparisonSample = {
  required: z.number().int().positive().optional(),
  missing: z.number().int().nonnegative().optional(),
  /** False when the recent window starts after the selected period does. */
  periodCovered: z.boolean().optional(),
};
/** Player Plus: the last five appearances against the previous five. */
export const playerFormComparisonSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("partial"),
    reason: z.enum(["provider_error", "missing_lineup"]).optional(),
    count: z.number().int().nonnegative().optional(),
    ...comparisonSample,
  }),
  z.object({
    status: z.literal("insufficient"),
    count: z.number().int().nonnegative(),
    ...comparisonSample,
  }),
  z.object({
    status: z.literal("ready"),
    current: comparedBlock,
    previous: comparedBlock,
    /** Current minus previous; `accuracyPoints` is in percentage points. */
    delta: z
      .object({
        rating: z.number().nullable(),
        goals: z.number().nullable(),
        assists: z.number().nullable(),
        accuracyPoints: z.number().nullable(),
      })
      .optional(),
    roles: z.array(
      z.object({
        role: z.enum(["attack", "midfield", "defense", "goalkeeper", "unknown"]),
        count: z.number().int(),
        rating: z.number().nullable(),
      }),
    ),
  }),
]);
