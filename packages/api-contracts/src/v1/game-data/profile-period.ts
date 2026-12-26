import { z } from "zod";

/** Both bounds or neither; `from` is inclusive and `to` exclusive. */
export const gameProfilePeriodFields = {
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
};

export function refineGameProfilePeriod(
  value: { readonly from?: string | undefined; readonly to?: string | undefined },
  ctx: z.RefinementCtx,
): void {
  if ((value.from === undefined) !== (value.to === undefined)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: value.from === undefined ? ["from"] : ["to"],
      message: "from and to must be provided together",
    });
    return;
  }
  if (value.from !== undefined && value.to !== undefined && value.from >= value.to) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["to"],
      message: "to must be after from",
    });
  }
}
