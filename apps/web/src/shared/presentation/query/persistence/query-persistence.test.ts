// @vitest-environment jsdom

import { QueryClient, hashKey, type QueryKey } from "@tanstack/react-query";
import { FutrobApiError } from "@futrob/sdk";
import { playerStatisticMetricSchema, type GetMyStatisticsResponse } from "@futrob/api-contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  beginIdentityChange,
  ensureIdentityEpoch,
  purgeCachedIdentity,
  readIdentityEpoch,
} from "../identity-change.ts";
import { competitionRankingsQueryOptions } from "@/modules/statistics/presentation/competition-rankings/competition-rankings-queries.ts";
import { queryKeys } from "../query-keys.ts";
import { purgeSiblingScopeOnRefusal } from "../scoped-placeholder-data.ts";
import { readKeepingRefusal } from "../stored-refusal.ts";
import {
  PERSISTED_QUERY_MAX_AGE_CAP_MS,
  PERSISTED_QUERY_POLICIES,
  persistedQueryPolicyFor,
} from "./persisted-query-policies.ts";
import type { PersistedQueryRecord, PersistedQueryStore } from "./persisted-query-store.ts";
import { createQueryPersistence, type RestoreTiming } from "./query-persistence.ts";

/**
 * In-memory stand-in with IndexedDB's ordering: every operation first waits for the database
 * to open (`opened`), then runs in the order it started; `put` checks `stillCurrent` in the
 * same task that writes. `put` takes one extra hop, like a write whose transaction starts after
 * a clear queued behind it, so only its `stillCurrent` check keeps it from landing.
 */
function memoryStore() {
  const records = new Map<string, PersistedQueryRecord>();
  let open!: () => void;
  let opened: Promise<void> = Promise.resolve();
  const store: PersistedQueryStore = {
    readAll: async () => {
      await opened;
      return [...records.values()];
    },
    put: async (record, stillCurrent) => {
      await opened;
      await Promise.resolve();
      if (stillCurrent()) records.set(record.id, record);
    },
    remove: async (ids) => {
      await opened;
      for (const id of ids) records.delete(id);
    },
    clear: async () => {
      await opened;
      records.clear();
    },
  };
  return {
    store,
    records,
    /** Holds every operation until `release`, like a database still opening. */
    hold() {
      opened = new Promise((resolve) => {
        open = resolve;
      });
    },
    release: () => open(),
  };
}

const ACTOR_A = "actor-a";
const ACTOR_B = "actor-b";

const METRICS = playerStatisticMetricSchema.options;
const metricValues = <T>(value: T) =>
  Object.fromEntries(METRICS.map((metric) => [metric, value])) as Record<
    (typeof METRICS)[number],
    T
  >;

const statistics = (playerProfileId: string): GetMyStatisticsResponse => ({
  statistics: {
    playerProfileId,
    matchesPlayed: 4,
    minutes: 360,
    totals: metricValues(3),
    averages: metricValues(0.75),
    per90: metricValues(0.75),
    partial: { ...metricValues(false), minutes: false },
    sourceRevisionMax: 2,
    updatedAt: "2026-12-01T12:00:00.000Z",
  },
});

const statsKey = (actorId: string): QueryKey => [...queryKeys.statistics.me({}), actorId];

let now: number;
const clock = { now: () => new Date(now) };
let memory: ReturnType<typeof memoryStore>;
let timings: RestoreTiming[];

function persistenceFor(
  queryClient: QueryClient,
  channel = new BroadcastChannel("test"),
  store: PersistedQueryStore = memory.store,
) {
  const persistence = createQueryPersistence({
    queryClient,
    store,
    clock,
    monotonicNow: () => 0,
    onRestored: (timing) => timings.push(timing),
    openChannel: () => channel,
  });
  return persistence;
}

const apiError = (status: number) =>
  new FutrobApiError({
    status,
    body: { code: `api.status_${status}`, messageKey: `errors.status_${status}` },
  });

/** A server answer: what a `queryFn` resolving would leave in the cache. */
async function serve(queryClient: QueryClient, queryKey: QueryKey, data: unknown) {
  await queryClient.fetchQuery({ queryKey, queryFn: async () => data });
}

/** Lets pending store operations and restores run. */
async function settle() {
  for (let index = 0; index < 5; index++) await Promise.resolve();
  await new Promise<void>((resolve) => queueMicrotask(resolve));
  for (let index = 0; index < 5; index++) await Promise.resolve();
}

beforeEach(() => {
  now = Date.UTC(2026, 11, 15, 12);
  localStorage.clear();
  memory = memoryStore();
  timings = [];
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("persisted query allowlist", () => {
  it("gives every policy a finite age within the cap", () => {
    for (const policy of PERSISTED_QUERY_POLICIES) {
      expect(Number.isFinite(policy.maxAgeMs)).toBe(true);
      expect(policy.maxAgeMs).toBeGreaterThan(0);
      expect(policy.maxAgeMs).toBeLessThanOrEqual(PERSISTED_QUERY_MAX_AGE_CAP_MS);
    }
  });

  it("never persists permissions, disputes, proposals, audit, sessions or credentials", () => {
    const forbidden: QueryKey[] = [
      queryKeys.authorization.effectiveAccess({ organizationId: "org-1" }, ["statistics.read"]),
      queryKeys.encounters.disputes("org-1", "competition-1"),
      queryKeys.encounters.operatorSelection("org-1", "encounter-1"),
      queryKeys.encounters.officialSelection("org-1", "encounter-1", "team-1"),
      [...queryKeys.encounters.all, "schedule-change-requests", "encounter-1"],
      queryKeys.organizations.auditForActor("org-1", { limit: 25 }, ACTOR_A),
      queryKeys.organizations.memberGrants("org-1", ACTOR_A),
      queryKeys.identity.sessions(),
      queryKeys.identity.accountDeletion(),
      queryKeys.billing.disputes(),
      queryKeys.billing.payments("org-1"),
      queryKeys.competitions.entryInvitations("org-1", "competition-1"),
      // An allowlisted shape that smuggles a forbidden segment is still refused.
      ["statistics", "me", "summary", {}, "audit"],
    ];
    for (const queryKey of forbidden) expect(persistedQueryPolicyFor(queryKey)).toBeNull();
  });

  it("stores only the listed fields and nothing of a refusal or an empty read", () => {
    const owned = persistedQueryPolicyFor(statsKey(ACTOR_A));
    expect(owned?.match).toEqual({ actorId: ACTOR_A });
    const withExtra = {
      statistics: { ...statistics("profile-a").statistics, email: "a@example.test" },
      permissions: ["statistics.read"],
    };
    expect(owned?.policy.answer.safeParse(withExtra).data).toEqual(statistics("profile-a"));
    expect(owned?.policy.answer.safeParse({ statistics: null }).success).toBe(false);
    expect(owned?.policy.answer.safeParse({ outcome: "refused", status: 403 }).success).toBe(false);
  });
});

describe("query persistence", () => {
  it("restores the confirmed actor's answers as stale, so screens read them again", async () => {
    ensureIdentityEpoch(clock);
    const first = new QueryClient();
    const stopFirst = persistenceFor(first).start(ACTOR_A);
    await serve(first, statsKey(ACTOR_A), statistics("profile-a"));
    await settle();
    stopFirst();
    expect(memory.records.size).toBe(1);

    const reloaded = new QueryClient();
    persistenceFor(reloaded).start(ACTOR_A);
    await settle();

    expect(reloaded.getQueryData(statsKey(ACTOR_A))).toEqual(statistics("profile-a"));
    expect(reloaded.getQueryState(statsKey(ACTOR_A))?.isInvalidated).toBe(true);
    expect(timings.at(-1)).toEqual(expect.objectContaining({ restored: 1 }));
  });

  it("never restores over an answer or a refusal the server already gave", async () => {
    ensureIdentityEpoch(clock);
    const first = new QueryClient();
    const stop = persistenceFor(first).start(ACTOR_A);
    await serve(first, statsKey(ACTOR_A), statistics("profile-a"));
    await settle();
    stop();

    const reloaded = new QueryClient();
    memory.hold();
    persistenceFor(reloaded).start(ACTOR_A);
    await reloaded
      .fetchQuery({
        queryKey: statsKey(ACTOR_A),
        queryFn: async () => {
          throw apiError(403);
        },
        retry: false,
      })
      .catch(() => undefined);
    memory.release();
    await settle();

    expect(reloaded.getQueryData(statsKey(ACTOR_A))).toBeUndefined();
    // The refusal also removed the stored copy.
    expect(memory.records.size).toBe(0);
  });

  it("purges memory and storage on an A→B change, and B never sees A's answers", async () => {
    ensureIdentityEpoch(clock);
    const queryClient = new QueryClient();
    const persistence = persistenceFor(queryClient);
    const disconnect = persistence.connect();
    const stopA = persistence.start(ACTOR_A);
    await serve(queryClient, statsKey(ACTOR_A), statistics("profile-a"));
    await settle();
    expect(memory.records.size).toBe(1);

    const transition = beginIdentityChange(queryClient, clock);
    transition.finish();
    stopA();
    await settle();
    expect(memory.records.size).toBe(0);
    expect(queryClient.getQueryData(statsKey(ACTOR_A))).toBeUndefined();

    persistence.start(ACTOR_B);
    await settle();
    expect(queryClient.getQueryData(statsKey(ACTOR_A))).toBeUndefined();
    expect(timings.at(-1)).toEqual(expect.objectContaining({ restored: 0 }));
    disconnect();
  });

  it("drops a write that was in flight when the purge started", async () => {
    ensureIdentityEpoch(clock);
    const queryClient = new QueryClient();
    const persistence = persistenceFor(queryClient);
    const disconnect = persistence.connect();
    persistence.start(ACTOR_A);
    await settle();

    memory.hold();
    await serve(queryClient, statsKey(ACTOR_A), statistics("profile-a"));
    // The write waits for the database; the sign-out ends before it opens.
    purgeCachedIdentity(queryClient);
    memory.release();
    await settle();

    expect(memory.records.size).toBe(0);
    disconnect();
  });

  it("writes nothing while another tab's identity change is pending, and restores nothing after it", async () => {
    ensureIdentityEpoch(clock);
    const queryClient = new QueryClient();
    persistenceFor(queryClient).start(ACTOR_A);
    await settle();

    // Another tab starts a sign-out; this tab hears nothing (it may be suspended).
    const otherTab = beginIdentityChange(new QueryClient(), clock);
    await serve(queryClient, statsKey(ACTOR_A), statistics("profile-a"));
    await settle();
    expect(memory.records.size).toBe(0);

    otherTab.finish();
    expect(readIdentityEpoch()?.pending).toBe(false);
  });

  it("discards records from another identity epoch, another actor or past their age", async () => {
    const { epoch } = ensureIdentityEpoch(clock)!;
    /** A stored summary for `competitionId`, valid unless `overrides` break it. */
    const record = (
      competitionId: string,
      overrides: Partial<PersistedQueryRecord> = {},
    ): PersistedQueryRecord => {
      const actorId = overrides.actorId ?? ACTOR_A;
      const queryKey = [...queryKeys.statistics.me({ competitionId }), actorId];
      const stored: PersistedQueryRecord = {
        id: `${actorId}\u0000${hashKey(queryKey)}`,
        actorId,
        epoch: epoch!,
        format: 1,
        policy: "statistics.me.summary@1",
        queryKey,
        data: statistics(`profile-${competitionId}`),
        dataUpdatedAt: now - 1000,
        expiresAt: now + 1000,
        ...overrides,
      };
      memory.records.set(stored.id, stored);
      return stored;
    };
    const valid = record("valid");
    record("old-epoch", { epoch: "previous" });
    record("other-actor", { actorId: ACTOR_B });
    record("expired", { expiresAt: now });
    record("beyond-cap", { expiresAt: now + PERSISTED_QUERY_MAX_AGE_CAP_MS + 1 });
    record("old-policy", { policy: "statistics.me.summary@0" });
    record("old-format", { format: 0 });
    record("tampered", { data: { statistics: { playerProfileId: "" } } });

    const queryClient = new QueryClient();
    persistenceFor(queryClient).start(ACTOR_A);
    await settle();

    expect(queryClient.getQueryData(valid.queryKey)).toEqual(statistics("profile-valid"));
    expect([...memory.records.keys()]).toEqual([valid.id]);
    expect(timings).toEqual([expect.objectContaining({ restored: 1 })]);
  });

  it("on a 401 empties storage, resets persisted answers and tells the other tabs", async () => {
    ensureIdentityEpoch(clock);
    const channel = new BroadcastChannel("test-401");
    const post = vi.spyOn(channel, "postMessage");
    const queryClient = new QueryClient();
    const persistence = persistenceFor(queryClient, channel);
    persistence.start(ACTOR_A);
    await serve(queryClient, queryKeys.billing.publicPlans(), [
      { key: "free", version: 1, entitlements: {} },
    ]);
    await serve(queryClient, statsKey(ACTOR_A), statistics("profile-a"));
    await settle();

    await queryClient
      .fetchQuery({
        queryKey: [...queryKeys.statistics.me({ competitionId: "c-1" }), ACTOR_A],
        queryFn: async () => {
          throw apiError(401);
        },
        retry: false,
      })
      .catch(() => undefined);
    await settle();

    expect(memory.records.size).toBe(0);
    expect(post).toHaveBeenCalledWith({ type: "purge", epoch: readIdentityEpoch()?.epoch });
    expect(queryClient.getQueryData(statsKey(ACTOR_A))).toBeUndefined();
    // Reads after the 401 are not written back.
    await serve(queryClient, statsKey(ACTOR_A), statistics("profile-a"));
    await settle();
    expect(memory.records.size).toBe(0);
    channel.close();
  });

  it("on a 401 a read keeps as its value, still empties storage and tells the other tabs", async () => {
    ensureIdentityEpoch(clock);
    const channel = new BroadcastChannel("test-stored-401");
    const post = vi.spyOn(channel, "postMessage");
    const queryClient = new QueryClient();
    persistenceFor(queryClient, channel).start(ACTOR_A);
    await serve(queryClient, statsKey(ACTOR_A), statistics("profile-a"));
    await settle();
    expect(memory.records.size).toBe(1);

    // The real Rankings reader stores the refusal as data: the cache reports a success.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          { code: "auth.unauthenticated", messageKey: "errors.auth.unauthenticated" },
          { status: 401 },
        ),
      ),
    );
    const rankings = await queryClient.fetchQuery(
      competitionRankingsQueryOptions("org-1", "competition-1", ACTOR_A),
    );
    await settle();

    expect(rankings).toEqual({ kind: "refused", reason: "forbidden" });
    expect(memory.records.size).toBe(0);
    expect(post).toHaveBeenCalledWith({ type: "purge", epoch: readIdentityEpoch()?.epoch });
    expect(queryClient.getQueryData(statsKey(ACTOR_A))).toBeUndefined();
    channel.close();
  });

  it("on a 403 removes every stored variant of the refused read, not only its key", async () => {
    ensureIdentityEpoch(clock);
    const variant = (competitionId: string): QueryKey => [
      ...queryKeys.statistics.me({ competitionId }),
      ACTOR_A,
    ];
    const first = new QueryClient();
    const stop = persistenceFor(first).start(ACTOR_A);
    await serve(first, variant("c-1"), statistics("profile-c-1"));
    await serve(first, variant("c-2"), statistics("profile-c-2"));
    await settle();
    expect(memory.records.size).toBe(2);

    await first
      .fetchQuery({
        queryKey: variant("c-1"),
        queryFn: async () => {
          throw apiError(403);
        },
        retry: false,
      })
      .catch(() => undefined);
    await settle();
    stop();
    expect(memory.records.size).toBe(0);

    const reloaded = new QueryClient();
    persistenceFor(reloaded).start(ACTOR_A);
    await settle();
    expect(reloaded.getQueryData(variant("c-2"))).toBeUndefined();
    expect(timings.at(-1)).toEqual(expect.objectContaining({ restored: 0 }));
  });

  it("ignores a 401 kept as data from a read that started before the change to B", async () => {
    ensureIdentityEpoch(clock);
    const channel = new BroadcastChannel("test-late-401");
    const post = vi.spyOn(channel, "postMessage");
    const queryClient = new QueryClient();
    const persistence = persistenceFor(queryClient, channel);
    const disconnect = persistence.connect();
    const stopA = persistence.start(ACTOR_A);
    await settle();

    // A's read ignores the abort signal and is still out when the account changes.
    let answer!: (error: Error) => void;
    const lateRead = readKeepingRefusal(
      () =>
        new Promise<never>((_resolve, reject) => {
          answer = reject;
        }),
      (error) => (error instanceof FutrobApiError ? error.status : undefined),
    );
    beginIdentityChange(queryClient, clock).finish();
    stopA();
    persistence.start(ACTOR_B);
    await serve(queryClient, statsKey(ACTOR_B), statistics("profile-b"));
    await settle();
    expect(memory.records.size).toBe(1);

    answer(apiError(401));
    await expect(lateRead).resolves.toEqual({ outcome: "refused", status: 401 });
    await settle();

    expect(memory.records.size).toBe(1);
    expect(queryClient.getQueryData(statsKey(ACTOR_B))).toEqual(statistics("profile-b"));
    expect(post).not.toHaveBeenCalled();
    disconnect();
    channel.close();
  });

  it("ignores a late 401 in a tab that has not yet heard another tab changed to B", async () => {
    ensureIdentityEpoch(clock);
    const channel = new BroadcastChannel("test-stale-tab-401");
    const post = vi.spyOn(channel, "postMessage");
    const tabA = new QueryClient();
    persistenceFor(tabA, channel).start(ACTOR_A);
    await settle();
    let answer!: (error: Error) => void;
    const lateRead = readKeepingRefusal(
      () =>
        new Promise<never>((_resolve, reject) => {
          answer = reject;
        }),
      (error) => (error instanceof FutrobApiError ? error.status : undefined),
    );

    // The other tab signs in as B; tab A has not processed the identity notice yet.
    const tabB = new QueryClient();
    beginIdentityChange(tabB, clock).finish();
    persistenceFor(tabB).start(ACTOR_B);
    await serve(tabB, statsKey(ACTOR_B), statistics("profile-b"));
    await settle();
    expect(memory.records.size).toBe(1);

    answer(apiError(401));
    await lateRead;
    await tabA
      .fetchQuery({
        queryKey: statsKey(ACTOR_A),
        queryFn: async () => {
          throw apiError(401);
        },
        retry: false,
      })
      .catch(() => undefined);
    await settle();

    expect(memory.records.size).toBe(1);
    expect(tabB.getQueryData(statsKey(ACTOR_B))).toEqual(statistics("profile-b"));
    expect(post).not.toHaveBeenCalled();
    channel.close();
  });

  it("does not restore a sibling variant once a 403 arrives while the store is opening", async () => {
    ensureIdentityEpoch(clock);
    const prefix = [...queryKeys.statistics.all, "me", "summary"];
    const variant = (competitionId: string): QueryKey => [
      ...queryKeys.statistics.me({ competitionId }),
      ACTOR_A,
    ];
    const first = new QueryClient();
    const stop = persistenceFor(first).start(ACTOR_A);
    await serve(first, variant("c-1"), statistics("profile-c-1"));
    await serve(first, variant("c-2"), statistics("profile-c-2"));
    await settle();
    stop();
    expect(memory.records.size).toBe(2);

    const reloaded = new QueryClient();
    memory.hold();
    persistenceFor(reloaded).start(ACTOR_A);
    // What `useMyStatisticsQuery` does on a refusal: drop the siblings from memory, then throw.
    await reloaded
      .fetchQuery({
        queryKey: variant("c-1"),
        queryFn: async () => {
          purgeSiblingScopeOnRefusal(reloaded, prefix, hashKey(variant("c-1")));
          throw apiError(403);
        },
        retry: false,
      })
      .catch(() => undefined);
    memory.release();
    await settle();

    expect(reloaded.getQueryData(variant("c-2"))).toBeUndefined();
    expect(memory.records.size).toBe(0);
  });

  it("ignores another tab's 401 notice that arrives after the account changed to B", async () => {
    ensureIdentityEpoch(clock);
    const outbox = new BroadcastChannel("test-late-notice-out");
    const post = vi.spyOn(outbox, "postMessage");
    const tabA = new QueryClient();
    persistenceFor(tabA, outbox).start(ACTOR_A);
    await tabA
      .fetchQuery({
        queryKey: statsKey(ACTOR_A),
        queryFn: async () => {
          throw apiError(401);
        },
        retry: false,
      })
      .catch(() => undefined);
    await settle();
    const notice = post.mock.calls[0]?.[0];
    expect(notice).toEqual({ type: "purge", epoch: expect.any(String) });

    // B signs in and stores an answer before A's notice is delivered.
    const inbox = new BroadcastChannel("test-late-notice-in");
    const tabB = new QueryClient();
    beginIdentityChange(tabB, clock).finish();
    const persistenceB = persistenceFor(tabB, inbox);
    const disconnect = persistenceB.connect();
    persistenceB.start(ACTOR_B);
    await serve(tabB, statsKey(ACTOR_B), statistics("profile-b"));
    await settle();
    expect(memory.records.size).toBe(1);

    inbox.onmessage?.(new MessageEvent("message", { data: notice }));
    await settle();
    expect(memory.records.size).toBe(1);
    expect(tabB.getQueryData(statsKey(ACTOR_B))).toEqual(statistics("profile-b"));
    // B keeps writing.
    const other: QueryKey = [...queryKeys.statistics.me({ competitionId: "c-2" }), ACTOR_B];
    await serve(tabB, other, statistics("profile-b-2"));
    await settle();
    expect(memory.records.size).toBe(2);
    disconnect();
    outbox.close();
  });

  it("purges when another tab announces a 401", async () => {
    ensureIdentityEpoch(clock);
    const name = "test-cross-tab";
    let cleared!: () => void;
    const purged = new Promise<void>((resolve) => {
      cleared = resolve;
    });
    const store: PersistedQueryStore = {
      ...memory.store,
      clear: async () => {
        await memory.store.clear();
        cleared();
      },
    };
    const queryClient = new QueryClient();
    const persistence = persistenceFor(queryClient, new BroadcastChannel(name), store);
    const disconnect = persistence.connect();
    persistence.start(ACTOR_A);
    await serve(queryClient, statsKey(ACTOR_A), statistics("profile-a"));
    await settle();
    expect(memory.records.size).toBe(1);

    const otherTab = new BroadcastChannel(name);
    otherTab.postMessage({ type: "purge", epoch: readIdentityEpoch()?.epoch });
    otherTab.close();
    await purged;

    expect(memory.records.size).toBe(0);
    expect(queryClient.getQueryData(statsKey(ACTOR_A))).toBeUndefined();
    disconnect();
  });

  it("ignores optimistic patches: only server answers are stored", async () => {
    ensureIdentityEpoch(clock);
    const queryClient = new QueryClient();
    persistenceFor(queryClient).start(ACTOR_A);
    await settle();

    queryClient.setQueryData(statsKey(ACTOR_A), statistics("profile-a"));
    await settle();

    expect(memory.records.size).toBe(0);
  });
});
