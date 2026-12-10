import { z } from "zod";

export const DEFAULT_CURSOR_PAGE_LIMIT = 50;
export const MAX_CURSOR_PAGE_LIMIT = 100;

export const cursorTokenSchema = z.string().min(1).max(2048);

export const cursorPaginationLimitSchema = z.coerce
  .number()
  .int()
  .min(1)
  .max(MAX_CURSOR_PAGE_LIMIT);

/** Opt-in cursor pagination query parameters. Omitting both preserves full legacy responses. */
export const optInCursorPaginationQuerySchema = z.object({
  limit: cursorPaginationLimitSchema.optional(),
  cursor: cursorTokenSchema.optional(),
});

export type OptInCursorPaginationQuery = z.infer<typeof optInCursorPaginationQuerySchema>;
