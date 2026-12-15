/**
 * Revocations recorded by `apps/auth` (every deleted or shortened session, migration 0081), read
 * by the short positive session caches of web and API (#407, ADR-0036). Times are the auth
 * database's: a reader compares them only with each other, never with its own clock.
 */
export interface SessionRevocationBatch {
  /** Database time of the read: the cursor of the next one. */
  readonly serverTime: Date;
  /** Users with a session revoked after the cursor minus the commit margin. */
  readonly revocations: readonly { readonly userId: string; readonly revokedAt: Date }[];
  /** More than one page: every cached session must be forgotten. */
  readonly truncated: boolean;
}

export interface SessionRevocationFeedPort {
  /** Revocations after `since` (with the feed's margin), or the recent ones without a cursor. */
  read(since: Date | null): Promise<SessionRevocationBatch>;
}
