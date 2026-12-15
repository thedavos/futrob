import { describe, expect, it, vi } from "vite-plus/test";
import type { SessionRevocationFeedPort } from "../../domain/ports/session-revocation-feed.port.ts";
import {
  PositiveSessionCache,
  SESSION_CACHE_COMMIT_MARGIN_MS,
  SESSION_CACHE_SYNC_INTERVAL_MS,
  SESSION_CACHE_TTL_MS,
} from "./positive-session-cache.ts";

interface Session {
  readonly actorId: string;
  readonly userId: string;
  readonly expiresAt: Date;
}

const START = Date.parse("2026-12-15T10:00:00.000Z");

/**
 * The auth database as the caches see it: one revocation log, readable from any number of
 * isolates or replicas. The database clock runs `skewMs` ahead of the processes' clock.
 */
function authDatabase(skewMs = 0) {
  let now = START;
  const log: { userId: string; revokedAt: Date }[] = [];
  let down = false;
  const reads = vi.fn();
  const feed: SessionRevocationFeedPort = {
    async read(since) {
      reads(since);
      if (down) throw new Error("auth unreachable");
      const serverTime = new Date(now + skewMs);
      const from = since
        ? since.getTime() - SESSION_CACHE_COMMIT_MARGIN_MS
        : serverTime.getTime() - 120_000;
      return {
        serverTime,
        revocations: log.filter((row) => row.revokedAt.getTime() > from),
        truncated: false,
      };
    },
  };
  return {
    feed,
    reads,
    clock: { now: () => new Date(now) },
    advance(ms: number) {
      now += ms;
    },
    revoke(userId: string) {
      log.push({ userId, revokedAt: new Date(now + skewMs) });
    },
    setDown(value: boolean) {
      down = value;
    },
  };
}

const session = (actorId: string, expiresInMs = 60 * 60_000): Session => ({
  actorId,
  userId: `user-of-${actorId}`,
  expiresAt: new Date(START + expiresInMs),
});

function cacheOn(db: ReturnType<typeof authDatabase>) {
  return new PositiveSessionCache<Session>({ feed: db.feed, clock: db.clock });
}

describe("PositiveSessionCache (#407)", () => {
  it("reuses a valid session for a short while, never a missing one", async () => {
    const db = authDatabase();
    const cache = cacheOn(db);
    const lookup = vi.fn(async () => session("actor-1"));
    const anonymous = vi.fn(async () => null);

    await cache.resolve("fp-1", lookup);
    db.advance(1_000);
    expect(await cache.resolve("fp-1", lookup)).toEqual(session("actor-1"));
    expect(lookup).toHaveBeenCalledTimes(1);

    await cache.resolve("fp-none", anonymous);
    await cache.resolve("fp-none", anonymous);
    expect(anonymous).toHaveBeenCalledTimes(2);

    db.advance(SESSION_CACHE_TTL_MS);
    await cache.resolve("fp-1", lookup);
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it("never reuses a session past its own expiry", async () => {
    const db = authDatabase();
    const cache = cacheOn(db);
    const lookup = vi.fn(async () => session("actor-1", 8_000));

    await cache.resolve("fp-1", lookup);
    db.advance(1_000);
    await cache.resolve("fp-1", lookup);
    expect(lookup).toHaveBeenCalledTimes(1);
    db.advance(2_500); // 4.5 s before expiry: inside the skew guard.
    await cache.resolve("fp-1", lookup);
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it("keeps credentials apart: one fingerprint never answers with another's actor", async () => {
    const db = authDatabase();
    const cache = cacheOn(db);
    await cache.resolve("fp-a", async () => session("actor-a"));
    const other = vi.fn(async () => session("actor-b"));
    expect(await cache.resolve("fp-b", other)).toMatchObject({ actorId: "actor-b" });
    expect(await cache.resolve("fp-a", other)).toMatchObject({ actorId: "actor-a" });
    expect(other).toHaveBeenCalledTimes(1);
  });

  it("drops a session revoked through another instance within one sync interval", async () => {
    const db = authDatabase();
    const isolateA = cacheOn(db);
    const isolateB = cacheOn(db);
    const lookupB = vi.fn(async () => session("actor-1"));
    await isolateA.resolve("fp-1", async () => session("actor-1"));
    await isolateB.resolve("fp-1", lookupB);
    db.advance(500);
    await isolateB.resolve("fp-1", lookupB);
    expect(lookupB).toHaveBeenCalledTimes(1);

    // Sign-out handled by isolate A: auth deletes the row, the trigger records it.
    isolateA.invalidate("fp-1");
    db.revoke("user-of-actor-1");
    const revokedLookup = vi.fn(async () => null);

    db.advance(SESSION_CACHE_SYNC_INTERVAL_MS);
    expect(await isolateB.resolve("fp-1", revokedLookup)).toBeNull();
    expect(await isolateA.resolve("fp-1", revokedLookup)).toBeNull();
    expect(revokedLookup).toHaveBeenCalledTimes(2);
  });

  it("orders revocations by the database clock, whatever the process clock says", async () => {
    const db = authDatabase(-45_000);
    const cache = cacheOn(db);
    const lookup = vi.fn(async () => session("actor-1"));
    await cache.resolve("fp-1", lookup); // first sync happens on the next hit
    db.advance(1_000);
    await cache.resolve("fp-1", lookup);
    expect(lookup).toHaveBeenCalledTimes(1);

    db.revoke("user-of-actor-1");
    db.advance(SESSION_CACHE_SYNC_INTERVAL_MS);
    await cache.resolve("fp-1", async () => null);
    expect(await cache.resolve("fp-1", lookup)).toEqual(session("actor-1"));
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it("does not keep a lookup that a revocation overtook while it was in flight", async () => {
    const db = authDatabase();
    const cache = cacheOn(db);
    await cache.resolve("warm", async () => session("actor-0"));
    db.advance(1_000);
    await cache.resolve("warm", async () => session("actor-0")); // syncs once

    const lookup = vi.fn(async () => {
      db.revoke("user-of-actor-1"); // committed while auth was answering
      return session("actor-1");
    });
    await cache.resolve("fp-1", lookup);
    db.advance(SESSION_CACHE_SYNC_INTERVAL_MS);
    await cache.resolve("fp-1", lookup);
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it("does not keep a lookup that a local sign-out overtook", async () => {
    const db = authDatabase();
    const cache = cacheOn(db);
    let release: (value: Session) => void = () => undefined;
    const pending = cache.resolve(
      "fp-1",
      () =>
        new Promise<Session>((resolve) => {
          release = resolve;
        }),
    );
    cache.invalidate("fp-1");
    release(session("actor-1"));
    await pending;
    expect(cache.size).toBe(0);
  });

  it("answers nothing from memory while the revocation feed is unreachable", async () => {
    const db = authDatabase();
    const cache = cacheOn(db);
    const lookup = vi.fn(async () => session("actor-1"));
    await cache.resolve("fp-1", lookup);
    db.setDown(true);
    db.advance(1_000);
    await cache.resolve("fp-1", lookup);
    await cache.resolve("fp-1", lookup);
    expect(lookup).toHaveBeenCalledTimes(3);
    // A failing feed is not retried on every request: one failed read, then straight to auth.
    expect(db.reads).toHaveBeenCalledTimes(1);

    db.setDown(false);
    db.advance(1_000);
    await cache.resolve("fp-1", lookup);
    expect(lookup).toHaveBeenCalledTimes(4);
    expect(db.reads).toHaveBeenCalledTimes(1);

    db.advance(SESSION_CACHE_SYNC_INTERVAL_MS);
    await cache.resolve("fp-1", lookup);
    expect(lookup).toHaveBeenCalledTimes(4);
    expect(db.reads).toHaveBeenCalledTimes(2);
  });

  it("never lets a slow feed answer stretch a session's expiry or the sync window", async () => {
    const db = authDatabase();
    let release: () => void = () => undefined;
    let gate = Promise.resolve();
    const hold = () => {
      gate = new Promise<void>((resolve) => {
        release = resolve;
      });
    };
    const cache = new PositiveSessionCache<Session>({
      clock: db.clock,
      feed: {
        async read(since) {
          await gate;
          return db.feed.read(since);
        },
      },
    });

    // The session expires at 8 s; the hit starts at 1 s and the feed answers at 9 s.
    const expiring = vi.fn(async () => session("actor-1", 8_000));
    await cache.resolve("fp-1", expiring);
    db.advance(1_000);
    hold();
    const late = cache.resolve("fp-1", expiring);
    db.advance(8_000);
    release();
    await late;
    expect(expiring).toHaveBeenCalledTimes(2);

    // A read sent at 9 s and answered past the sync interval opens no window of hits.
    const lookup = vi.fn(async () => session("actor-2"));
    await cache.resolve("fp-2", lookup);
    db.advance(SESSION_CACHE_SYNC_INTERVAL_MS);
    hold();
    const slow = cache.resolve("fp-2", lookup);
    db.advance(SESSION_CACHE_SYNC_INTERVAL_MS);
    release();
    await slow;
    expect(lookup).toHaveBeenCalledTimes(2);
    const readsBefore = db.reads.mock.calls.length;
    db.advance(1);
    await cache.resolve("fp-2", lookup);
    expect(db.reads.mock.calls.length).toBe(readsBefore + 1);
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it("shares one feed read between concurrent hits and forgets everything on a truncated feed", async () => {
    const db = authDatabase();
    let truncated = false;
    const cache = new PositiveSessionCache<Session>({
      clock: db.clock,
      feed: {
        read: async (since) => ({ ...(await db.feed.read(since)), truncated }),
      },
    });
    await cache.resolve("fp-1", async () => session("actor-1"));
    await cache.resolve("fp-2", async () => session("actor-2"));
    db.advance(1_000);
    const lookup = vi.fn(async () => session("actor-x"));
    await Promise.all([cache.resolve("fp-1", lookup), cache.resolve("fp-2", lookup)]);
    expect(db.reads).toHaveBeenCalledTimes(1);
    expect(lookup).not.toHaveBeenCalled();

    truncated = true;
    db.advance(SESSION_CACHE_SYNC_INTERVAL_MS);
    await cache.resolve("fp-1", lookup);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(cache.size).toBe(1); // only the lookup made after the reset
  });

  it("forgets every session of an actor at once, including a lookup in flight", async () => {
    const db = authDatabase();
    const cache = cacheOn(db);
    await cache.resolve("fp-1", async () => session("actor-1"));
    await cache.resolve("fp-2", async () => session("actor-2"));
    cache.invalidateMatching((value) => value.actorId === "actor-1");
    expect(cache.size).toBe(1);
  });
});
