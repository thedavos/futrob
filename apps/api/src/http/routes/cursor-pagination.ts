import { Buffer } from "node:buffer";
import type { z } from "zod";
import { DEFAULT_CURSOR_PAGE_LIMIT } from "@futrob/api-contracts";
import { validationErrorResponse } from "@/http/errors.ts";

export function compareLex(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export type CursorTokenPayload = Readonly<Record<string, string | number | boolean | null>>;

export function encodeCursorToken(payload: CursorTokenPayload): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function decodeCursorToken<S extends z.ZodType>(raw: string, schema: S): z.infer<S> | null {
  try {
    const json = Buffer.from(raw, "base64url").toString("utf8");
    const parsed: unknown = JSON.parse(json);
    const validated = schema.safeParse(parsed);
    return validated.success ? validated.data : null;
  } catch {
    return null;
  }
}

export function invalidCursorResponse(
  message = "cursor is not a valid cursor for this list",
): Response {
  return validationErrorResponse([{ code: "custom", path: ["cursor"], message }]);
}

export type CursorPaginationResult<T> =
  | { readonly kind: "unpaginated"; readonly items: readonly T[] }
  | {
      readonly kind: "paginated";
      readonly items: readonly T[];
      readonly nextCursor: string | null;
    }
  | { readonly kind: "invalid_cursor" };

/**
 * Applies opt-in cursor pagination over an already deterministically sorted list.
 * When both `limit` and `cursor` are omitted, returns all items with `kind: "unpaginated"`
 * so legacy callers receive the exact previous response shape.
 */
export function paginateOrderedItems<T, K>(input: {
  readonly items: readonly T[];
  readonly limit?: number;
  readonly cursor?: string;
  readonly keyOf: (item: T) => K;
  readonly compareKey: (left: K, right: K) => number;
  readonly decodeCursor: (raw: string) => K | null;
  readonly encodeCursor: (key: K) => string;
}): CursorPaginationResult<T> {
  if (input.limit === undefined && input.cursor === undefined) {
    return { kind: "unpaginated", items: input.items };
  }
  const pageLimit = input.limit ?? DEFAULT_CURSOR_PAGE_LIMIT;
  let afterKey: K | null = null;
  if (input.cursor !== undefined) {
    afterKey = input.decodeCursor(input.cursor);
    if (afterKey === null) return { kind: "invalid_cursor" };
  }
  const remaining =
    afterKey === null
      ? input.items
      : input.items.filter((item) => input.compareKey(input.keyOf(item), afterKey) > 0);
  const page = remaining.slice(0, pageLimit);
  const last = page.at(-1);
  const nextCursor =
    remaining.length > pageLimit && last !== undefined
      ? input.encodeCursor(input.keyOf(last))
      : null;
  return { kind: "paginated", items: page, nextCursor };
}
