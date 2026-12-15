import { asc, gt, lt, sql } from "drizzle-orm";
import type { AuthDb } from "./database.ts";
import { authSessionRevocations } from "./drizzle-schema.ts";

/**
 * Rows a reader asks for again before its cursor. `revoked_at` is taken at the delete, and the
 * transaction can commit later (statements time out after 5 s, idle transactions after 10 s),
 * so a row may become visible after a sync whose server time is already past it.
 */
export const SESSION_REVOCATION_COMMIT_MARGIN_MS = 30_000;
/** A first sync (no cursor) reads this far back: longer than any cache entry can live. */
export const SESSION_REVOCATION_LOOKBACK_MS = 120_000;
/** Beyond this many rows the reader is told to drop everything instead of paging. */
export const SESSION_REVOCATION_PAGE_LIMIT = 1_000;
/** Rows older than this are deleted; no cache entry or cursor needs them. */
export const SESSION_REVOCATION_RETENTION_MS = 60 * 60_000;
const PRUNE_EVERY_MS = 10 * 60_000;

export interface SessionRevocationFeed {
  /** Database time of the read: the reader's next cursor. */
  readonly serverTime: Date;
  /** Users with a session revoked after `since` minus the commit margin, oldest first. */
  readonly revocations: readonly { readonly userId: string; readonly revokedAt: Date }[];
  /** More rows than one page: the reader must forget every cached session. */
  readonly truncated: boolean;
}

export type SessionRevocationReader = (since: Date | null) => Promise<SessionRevocationFeed>;

/**
 * Reads the revocations the `auth_sessions` triggers record (migration 0081) for the web and API
 * session caches (#407, ADR-0036). Times are the database's, so the readers' clocks never meet
 * the rows'. Old rows are pruned at most once every ten minutes per process.
 */
export function createSessionRevocationReader(
  db: AuthDb,
  reportDefect: (cause: unknown) => void = () => undefined,
): SessionRevocationReader {
  let lastPruneAt = 0;
  return async (since) => {
    const now = await db.execute<{ now: Date | string }>(sql`SELECT clock_timestamp() AS now`);
    const serverTime = new Date(now.rows[0]?.now ?? Date.now());
    const from = since
      ? new Date(since.getTime() - SESSION_REVOCATION_COMMIT_MARGIN_MS)
      : new Date(serverTime.getTime() - SESSION_REVOCATION_LOOKBACK_MS);
    const rows = await db
      .select({
        userId: authSessionRevocations.userId,
        revokedAt: authSessionRevocations.revokedAt,
      })
      .from(authSessionRevocations)
      .where(gt(authSessionRevocations.revokedAt, from))
      .orderBy(asc(authSessionRevocations.revokedAt), asc(authSessionRevocations.seq))
      .limit(SESSION_REVOCATION_PAGE_LIMIT + 1);

    if (serverTime.getTime() - lastPruneAt > PRUNE_EVERY_MS) {
      lastPruneAt = serverTime.getTime();
      const cutoff = new Date(serverTime.getTime() - SESSION_REVOCATION_RETENTION_MS);
      await db
        .delete(authSessionRevocations)
        .where(lt(authSessionRevocations.revokedAt, cutoff))
        .catch(reportDefect);
    }

    const truncated = rows.length > SESSION_REVOCATION_PAGE_LIMIT;
    return {
      serverTime,
      revocations: truncated ? [] : rows,
      truncated,
    };
  };
}
