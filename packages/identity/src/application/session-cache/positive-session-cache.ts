import type { ClockPort } from "@futrob/shared-kernel";
import type { SessionRevocationFeedPort } from "../../domain/ports/session-revocation-feed.port.ts";

/** What a cache keeps of a valid session: whose it is and until when `apps/auth` honors it. */
export interface CachedSession {
  /** The Better Auth user; revocations are recorded per user. */
  readonly userId: string;
  readonly expiresAt: Date;
}

export interface PositiveSessionCacheOptions {
  readonly feed: SessionRevocationFeedPort;
  readonly clock: ClockPort;
  /** Longest a positive answer is reused. */
  readonly ttlMs?: number;
  /** A hit needs a revocation sync this recent; older, the cache syncs first. */
  readonly syncIntervalMs?: number;
  /** The feed's commit margin: revocations this long before an entry's cursor still drop it. */
  readonly commitMarginMs?: number;
  /** Stops reuse this long before `expiresAt`, so clock skew never stretches a session. */
  readonly expirySkewMs?: number;
  readonly maxEntries?: number;
  /**
   * Concurrent hits wait on one feed read (default). A Workers isolate turns it off: a promise
   * driven by another request's I/O must not be awaited across requests.
   */
  readonly shareSyncAcrossCallers?: boolean;
}

export const SESSION_CACHE_TTL_MS = 15_000;
export const SESSION_CACHE_SYNC_INTERVAL_MS = 5_000;
export const SESSION_CACHE_COMMIT_MARGIN_MS = 30_000;
const EXPIRY_SKEW_MS = 5_000;
const MAX_ENTRIES = 5_000;
/** Revocations older than this before the cursor can no longer drop any live entry. */
const REVOCATION_MEMORY_MS = 120_000;

interface Entry<T> {
  readonly value: T;
  readonly storedAt: number;
  /** Feed cursor (database time) known when the lookup started; null before the first sync. */
  readonly cursor: number | null;
}

interface LookupStart {
  readonly startedAt: number;
  readonly cursor: number | null;
  readonly epoch: number;
}

/**
 * Short positive cache of session lookups against `apps/auth` (#407, ADR-0036), keyed by a
 * fingerprint of the credential (never the credential itself). Only a valid session is kept,
 * at most `ttlMs` and never past its own expiry; "no session" and failures always ask again.
 *
 * Revocation reaches every isolate and replica through the auth-owned feed: a hit is served only
 * when this cache synced within `syncIntervalMs` and no revocation of the entry's user was
 * recorded after the lookup began (minus the commit margin). When the feed cannot be read, the
 * cache answers nothing and every lookup goes to `apps/auth`. A lookup that was in flight when
 * a revocation, a local invalidation or a truncated feed arrived is not stored.
 */
export class PositiveSessionCache<T extends CachedSession> {
  private readonly feed: SessionRevocationFeedPort;
  private readonly clock: ClockPort;
  private readonly ttlMs: number;
  private readonly syncIntervalMs: number;
  private readonly commitMarginMs: number;
  private readonly expirySkewMs: number;
  private readonly maxEntries: number;
  private readonly shareSync: boolean;

  private readonly entries = new Map<string, Entry<T>>();
  /** Latest revocation (database time) seen per user. */
  private readonly revokedAt = new Map<string, number>();
  /** Local time of the last local invalidation per key. */
  private readonly invalidatedAt = new Map<string, number>();
  private cursor: number | null = null;
  /** Local time the last successful feed read was requested (not answered). */
  private syncedAt: number | null = null;
  /** Local time of the last failed feed read; the feed is not retried for a sync interval. */
  private failedAt: number | null = null;
  private epoch = 0;
  private inFlightSync: Promise<boolean> | null = null;

  constructor(options: PositiveSessionCacheOptions) {
    this.feed = options.feed;
    this.clock = options.clock;
    this.ttlMs = options.ttlMs ?? SESSION_CACHE_TTL_MS;
    this.syncIntervalMs = options.syncIntervalMs ?? SESSION_CACHE_SYNC_INTERVAL_MS;
    this.commitMarginMs = options.commitMarginMs ?? SESSION_CACHE_COMMIT_MARGIN_MS;
    this.expirySkewMs = options.expirySkewMs ?? EXPIRY_SKEW_MS;
    this.maxEntries = options.maxEntries ?? MAX_ENTRIES;
    this.shareSync = options.shareSyncAcrossCallers ?? true;
  }

  /** The cached session for `key`, or the answer of `lookup`, kept when it is a valid session. */
  async resolve(key: string, lookup: () => Promise<T | null>): Promise<T | null> {
    const entry = this.entries.get(key);
    if (entry) {
      const fresh = this.isLive(entry) && (await this.ensureSynced());
      // The sync may have forgotten the entry (truncated feed) or recorded its revocation, and a
      // slow feed must not stretch the entry past its TTL or the session's expiry.
      if (
        fresh &&
        this.entries.get(key) === entry &&
        !this.isRevoked(entry) &&
        this.isLive(entry)
      ) {
        return entry.value;
      }
      if (this.entries.get(key) === entry) this.entries.delete(key);
    }

    const start: LookupStart = {
      startedAt: this.now(),
      cursor: this.cursor,
      epoch: this.epoch,
    };
    const value = await lookup();
    if (value) this.store(key, value, start);
    return value;
  }

  /** Forgets one credential here at once (sign-out or a session change through this process). */
  invalidate(key: string): void {
    const now = this.now();
    this.entries.delete(key);
    // Re-insert so the map stays in time order and the pruning below can stop early.
    this.invalidatedAt.delete(key);
    this.invalidatedAt.set(key, now);
    for (const [stale, at] of this.invalidatedAt) {
      if (now - at <= this.ttlMs * 2) break;
      this.invalidatedAt.delete(stale);
    }
  }

  /** Forgets every session matching `predicate` here, and any lookup still in flight. */
  invalidateMatching(predicate: (value: T) => boolean): void {
    this.epoch += 1;
    for (const [key, entry] of this.entries) {
      if (predicate(entry.value)) this.entries.delete(key);
    }
  }

  get size(): number {
    return this.entries.size;
  }

  private now(): number {
    return this.clock.now().getTime();
  }

  private isLive(entry: Entry<T>): boolean {
    const now = this.now();
    return (
      now < entry.storedAt + this.ttlMs && now < entry.value.expiresAt.getTime() - this.expirySkewMs
    );
  }

  private isRevoked(entry: { readonly value: T; readonly cursor: number | null }): boolean {
    const revokedAt = this.revokedAt.get(entry.value.userId);
    if (revokedAt === undefined) return false;
    // Before the first sync nothing orders the lookup against the revocation: assume after.
    if (entry.cursor === null) return true;
    return revokedAt >= entry.cursor - this.commitMarginMs;
  }

  private store(key: string, value: T, start: LookupStart): void {
    if (start.epoch !== this.epoch) return;
    const invalidated = this.invalidatedAt.get(key);
    if (invalidated !== undefined && invalidated >= start.startedAt) return;
    const entry: Entry<T> = { value, storedAt: this.now(), cursor: start.cursor };
    if (!this.isLive(entry) || this.isRevoked(entry)) return;
    this.entries.delete(key);
    this.entries.set(key, entry);
    for (const oldest of this.entries.keys()) {
      if (this.entries.size <= this.maxEntries) break;
      this.entries.delete(oldest);
    }
  }

  private isSyncFresh(): boolean {
    return this.syncedAt !== null && this.now() - this.syncedAt < this.syncIntervalMs;
  }

  private async ensureSynced(): Promise<boolean> {
    if (this.isSyncFresh()) return true;
    // A failing feed costs one lookup per request, not a feed read plus a lookup: until the
    // interval passes the cache answers nothing and every request asks `apps/auth`.
    if (this.failedAt !== null && this.now() - this.failedAt < this.syncIntervalMs) return false;
    if (!this.shareSync) return (await this.sync()) && this.isSyncFresh();
    this.inFlightSync ??= this.sync().finally(() => {
      this.inFlightSync = null;
    });
    return (await this.inFlightSync) && this.isSyncFresh();
  }

  private async sync(): Promise<boolean> {
    // The read reflects the database as of (about) when it was sent, so its age counts from
    // here: a slow answer must not open a fresh window for revocations it could not see.
    const requestedAt = this.now();
    let batch;
    try {
      batch = await this.feed.read(this.cursor === null ? null : new Date(this.cursor));
    } catch {
      // Invalidation cannot be confirmed: serve nothing until a sync succeeds.
      this.syncedAt = null;
      this.failedAt = this.now();
      return false;
    }
    this.failedAt = null;
    const serverTime = batch.serverTime.getTime();
    if (batch.truncated) {
      this.entries.clear();
      this.revokedAt.clear();
      this.epoch += 1;
    }
    for (const { userId, revokedAt } of batch.revocations) {
      const at = revokedAt.getTime();
      if (at > (this.revokedAt.get(userId) ?? Number.NEGATIVE_INFINITY)) {
        this.revokedAt.set(userId, at);
      }
    }
    for (const [userId, at] of this.revokedAt) {
      if (at < serverTime - REVOCATION_MEMORY_MS) this.revokedAt.delete(userId);
    }
    this.cursor = Math.max(this.cursor ?? Number.NEGATIVE_INFINITY, serverTime);
    this.syncedAt = Math.max(this.syncedAt ?? Number.NEGATIVE_INFINITY, requestedAt);
    return true;
  }
}
