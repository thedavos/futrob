import type { OptInCursorPaginationQuery } from "@futrob/api-contracts";

export function cursorPaginationSuffix(query: OptInCursorPaginationQuery): string {
  const search = new URLSearchParams();
  if (query.limit !== undefined) search.set("limit", String(query.limit));
  if (query.cursor !== undefined) search.set("cursor", query.cursor);
  return search.size > 0 ? `?${search.toString()}` : "";
}
