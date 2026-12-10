import { z } from "zod";
import { AUDIT_ACTOR_ID_MAX_LENGTH } from "@futrob/api-contracts";
import type { AuditFilters } from "./audit-filters.tsx";

const instant = z.string().datetime({ offset: true });

/**
 * Pages «Anterior» can walk back through. Past it the oldest cursor gives way, so «Siguiente»
 * keeps going and the page shown is always the last one; going far enough back lands on page one.
 */
const PAGE_HISTORY = 50;

/**
 * Audit filters and the page reached live in the URL, so Back from an affected resource, a
 * reload or a shared link reopen the same read. A stale or hand-edited value is dropped, never
 * sent to the API.
 */
export const auditSearchSchema = z.object({
  competition: z.string().trim().min(1).max(200).optional().catch(undefined),
  actor: z.string().trim().min(1).max(AUDIT_ACTOR_ID_MAX_LENGTH).optional().catch(undefined),
  action: z.string().trim().min(1).max(100).optional().catch(undefined),
  from: instant.optional().catch(undefined),
  to: instant.optional().catch(undefined),
  /** Cursors of the pages walked through, first to last; the last one is the page shown. */
  pages: z
    .array(z.string().min(1).max(2048))
    .min(1)
    .transform((pages) => pages.slice(-PAGE_HISTORY))
    .optional()
    .catch(undefined),
});

export type AuditSearch = z.infer<typeof auditSearchSchema>;

export function auditFiltersFromSearch(search: AuditSearch): AuditFilters {
  // The API refuses a reversed range; reading it as no range keeps the page usable.
  const reversed = search.from && search.to && Date.parse(search.from) > Date.parse(search.to);
  return {
    competitionId: search.competition,
    actorId: search.actor,
    action: search.action,
    from: reversed ? undefined : search.from,
    to: reversed ? undefined : search.to,
  };
}

/** New filters always start from the first page. */
export function auditSearchFromFilters(filters: AuditFilters): AuditSearch {
  return {
    competition: filters.competitionId,
    actor: filters.actorId,
    action: filters.action,
    from: filters.from,
    to: filters.to,
  };
}

export function auditCursors(search: AuditSearch): readonly string[] {
  return search.pages ?? [];
}

export function auditSearchAtPage(search: AuditSearch, pages: readonly string[]): AuditSearch {
  return { ...search, pages: pages.length ? pages.slice(-PAGE_HISTORY) : undefined };
}
