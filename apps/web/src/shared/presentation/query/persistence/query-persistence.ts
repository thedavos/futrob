import {
  hashKey,
  type Query,
  type QueryCacheNotifyEvent,
  type QueryClient,
} from "@tanstack/react-query";
import { FutrobApiError } from "@futrob/sdk";
import type { ClockPort } from "@futrob/shared-kernel";
import { z } from "zod";
import { clientHttpErrorSchema } from "@/shared/infrastructure/http/client-http-error.ts";
import {
  ensureIdentityEpoch,
  onIdentityPurge,
  readIdentityEpoch,
  type IdentityEpoch,
} from "../identity-change.ts";
import { onUnauthorizedRead, type UnauthorizedReadListener } from "../stored-refusal.ts";
import {
  PERSISTED_QUERY_FORMAT,
  PERSISTED_QUERY_MAX_AGE_CAP_MS,
  PERSISTED_QUERY_POLICIES,
  persistedQueryPolicyFor,
  policyVersionTag,
  type PersistedAnswer,
  type PersistedQueryPolicy,
} from "./persisted-query-policies.ts";
import type { PersistedQueryRecord, PersistedQueryStore } from "./persisted-query-store.ts";

/** Tabs tell each other to purge after a `401`; identity changes travel on their own channel. */
export const QUERY_PERSISTENCE_CHANNEL = "futrob:query-persistence";

/** `epoch` is the identity epoch of the session that met the `401`. */
const purgeNotice = z.object({ type: z.literal("purge"), epoch: z.string() });

/** Performance entries a restore leaves, for DevTools and RUM. */
export const RESTORE_MEASURE = "futrob:persisted-queries:restore";
export const RESTORE_SINCE_NAVIGATION_MEASURE = "futrob:persisted-queries:restore-since-navigation";

export type RestoreTiming = {
  /** From the confirmed session (`start`) to the restored answers being in the cache. */
  readonly sinceSessionMs: number;
  /** From navigation start: the full boot, recorded apart from the session-relative time. */
  readonly sinceNavigationMs: number;
  readonly restored: number;
};

export type QueryPersistence = {
  /**
   * Restores `actorId`'s stored answers into the cache, then stores its allowlisted reads,
   * until the returned function runs. Call only once the session and its actor are confirmed.
   */
  readonly start: (actorId: string) => () => void;
  /** Blocks any restore and write in flight, and empties the store for every tab. */
  readonly purge: () => Promise<void>;
  /** Listens for identity purges and for other tabs' purges until the returned function runs. */
  readonly connect: () => () => void;
};

type Session = {
  readonly actorId: string;
  readonly epoch: string;
  readonly generation: number;
  unauthorizedHandled: boolean;
  /** Policies refused (403/404) during this session: a restore still pending skips them. */
  readonly refusedPolicies: Set<string>;
};

const systemClock: ClockPort = { now: () => new Date() };

function httpStatus(error: Error): number | undefined {
  if (error instanceof FutrobApiError) return error.status;
  return clientHttpErrorSchema.safeParse(error).data?.status;
}

function defaultMeasure(timing: RestoreTiming, startedAt: number, endedAt: number) {
  try {
    performance.measure(RESTORE_MEASURE, {
      start: startedAt,
      end: endedAt,
      detail: { restored: timing.restored },
    });
    performance.measure(RESTORE_SINCE_NAVIGATION_MEASURE, { start: 0, end: endedAt });
  } catch {
    // No User Timing (old engines, some test runtimes): the restore still counts.
  }
}

export function createQueryPersistence({
  queryClient,
  store,
  policies = PERSISTED_QUERY_POLICIES,
  clock = systemClock,
  ensureEpoch = ensureIdentityEpoch,
  readEpoch = readIdentityEpoch,
  monotonicNow = () => performance.now(),
  onRestored = () => undefined,
  openChannel = () => new BroadcastChannel(QUERY_PERSISTENCE_CHANNEL),
  onUnauthorized = onUnauthorizedRead,
}: {
  readonly queryClient: QueryClient;
  readonly store: PersistedQueryStore;
  readonly policies?: readonly PersistedQueryPolicy[];
  readonly clock?: ClockPort;
  /** The shared identity epoch when a session starts; writes the first one if there is none. */
  readonly ensureEpoch?: () => IdentityEpoch | undefined;
  /** The shared identity epoch, read without writing, before every restore and write. */
  readonly readEpoch?: () => IdentityEpoch | undefined;
  readonly monotonicNow?: () => number;
  readonly onRestored?: (timing: RestoreTiming) => void;
  readonly openChannel?: () => BroadcastChannel;
  /** Reads that store a `401` as their value, which the query cache reports as a success. */
  readonly onUnauthorized?: (listener: UnauthorizedReadListener) => () => void;
}): QueryPersistence {
  let generation = 0;
  let session: Session | null = null;

  const current = (owner: Session) => session === owner && owner.generation === generation;
  /** Still the session, and no identity change started or ended in any tab since it began. */
  const trusted = (owner: Session) => {
    if (!current(owner)) return false;
    const shared = readEpoch();
    return shared !== undefined && !shared.pending && shared.epoch === owner.epoch;
  };

  const recordId = (actorId: string, queryHash: string) => `${actorId}\u0000${queryHash}`;

  function ownerOf(query: Query, owner: Session) {
    const owned = persistedQueryPolicyFor(query.queryKey, policies);
    if (!owned) return null;
    if (owned.match.actorId !== null && owned.match.actorId !== owner.actorId) return null;
    return owned.policy;
  }

  function persist(query: Query, owner: Session) {
    const policy = ownerOf(query, owner);
    if (!policy || !trusted(owner)) return;
    const id = recordId(owner.actorId, query.queryHash);
    const projection = policy.answer.safeParse(query.state.data);
    if (!projection.success) {
      // A refusal or an empty answer replaces what was stored for this read.
      void store.remove([id]);
      return;
    }
    const now = clock.now().getTime();
    const dataUpdatedAt = Math.min(query.state.dataUpdatedAt, now);
    const record: PersistedQueryRecord = {
      id,
      actorId: owner.actorId,
      epoch: owner.epoch,
      format: PERSISTED_QUERY_FORMAT,
      policy: policyVersionTag(policy),
      queryKey: query.queryKey,
      data: projection.data,
      dataUpdatedAt,
      expiresAt: dataUpdatedAt + Math.min(policy.maxAgeMs, PERSISTED_QUERY_MAX_AGE_CAP_MS),
    };
    void store.put(record, () => trusted(owner));
  }

  /**
   * Resets the answers persistence could have restored, except `keep`: inactive ones are
   * emptied, mounted ones read again (and meet the same `401`). Call after `block`, so nothing
   * they read is written back.
   */
  function dropPersistableAnswers(keep?: string) {
    void queryClient.resetQueries({
      predicate: (query) =>
        query.queryHash !== keep && persistedQueryPolicyFor(query.queryKey, policies) !== null,
    });
  }

  /**
   * The session is gone: nothing stored for it may come back, in this tab or another. Only a
   * session the shared epoch still names speaks for the store: once another tab changed the
   * account, this tab's late `401` belongs to the old one, and its identity notice purges it.
   */
  function onUnauthorizedSession(owner: Session, keep?: string) {
    if (!trusted(owner) || owner.unauthorizedHandled) return;
    owner.unauthorizedHandled = true;
    const purged = purgeEverywhere(owner.epoch);
    dropPersistableAnswers(keep);
    void purged;
  }

  /**
   * Access revoked or resource gone: every stored answer of the refused read's policy goes,
   * not only the refused key, as the query hooks drop the sibling variants from memory.
   */
  async function removeRefusedScope(policy: PersistedQueryPolicy, owner: Session) {
    const records = await store.readAll();
    const refused = records.filter(
      (record) =>
        record.actorId === owner.actorId &&
        persistedQueryPolicyFor(record.queryKey, policies)?.policy.id === policy.id,
    );
    await store.remove(refused.map((record) => record.id));
  }

  function onCacheEvent(event: QueryCacheNotifyEvent, owner: Session) {
    if (event.type !== "updated" || !current(owner)) return;
    const { action, query } = event;
    if (action.type === "success") {
      // `setQueryData` (optimistic patches, restores) is not a server answer.
      if (!action.manual) persist(query, owner);
      return;
    }
    if (action.type !== "error") return;
    const status = httpStatus(action.error);
    if (status === 401) {
      onUnauthorizedSession(owner, query.queryHash);
      return;
    }
    const policy = status === 403 || status === 404 ? ownerOf(query, owner) : null;
    if (!policy) return;
    // Before the removal waits on the store, so a restore already reading it skips the policy.
    owner.refusedPolicies.add(policy.id);
    void removeRefusedScope(policy, owner);
  }

  async function restore(owner: Session, startedAt: number) {
    const records = await store.readAll();
    if (!trusted(owner)) return;
    const now = clock.now().getTime();
    const discard: string[] = [];
    let restored = 0;
    for (const record of records) {
      const data = restorable(record, owner, now);
      if (data === undefined) {
        discard.push(record.id);
        continue;
      }
      const existing = queryClient.getQueryState(record.queryKey);
      // A server answer already in memory, refusals included, is newer than anything stored.
      if (existing && (existing.data !== undefined || existing.errorUpdatedAt > 0)) continue;
      queryClient.setQueryData(record.queryKey, data, { updatedAt: record.dataUpdatedAt });
      // Shown at once, read again from the server as soon as a screen mounts it.
      void queryClient.invalidateQueries(
        { queryKey: record.queryKey, exact: true },
        { cancelRefetch: false },
      );
      restored++;
    }
    void store.remove(discard);
    const endedAt = monotonicNow();
    const timing: RestoreTiming = {
      sinceSessionMs: endedAt - startedAt,
      sinceNavigationMs: endedAt,
      restored,
    };
    defaultMeasure(timing, startedAt, endedAt);
    onRestored(timing);
  }

  function restorable(
    record: PersistedQueryRecord,
    owner: Session,
    now: number,
  ): PersistedAnswer | undefined {
    if (record.format !== PERSISTED_QUERY_FORMAT) return undefined;
    if (record.actorId !== owner.actorId || record.epoch !== owner.epoch) return undefined;
    // A clock moved back or a tampered record would otherwise outlive the cap.
    if (!(record.expiresAt > now) || record.expiresAt - now > PERSISTED_QUERY_MAX_AGE_CAP_MS) {
      return undefined;
    }
    const owned = persistedQueryPolicyFor(record.queryKey, policies);
    if (!owned || policyVersionTag(owned.policy) !== record.policy) return undefined;
    if (owner.refusedPolicies.has(owned.policy.id)) return undefined;
    if (owned.match.actorId !== null && owned.match.actorId !== owner.actorId) return undefined;
    if (record.id !== recordId(owner.actorId, hashKey(record.queryKey))) return undefined;
    const answer = owned.policy.answer.safeParse(record.data);
    return answer.success ? answer.data : undefined;
  }

  function block() {
    generation++;
    session = null;
  }

  function purge(): Promise<void> {
    block();
    return store.clear();
  }

  /** Blocks in this task, then tells the other tabs. */
  function purgeEverywhere(epoch: string): Promise<void> {
    const purged = purge();
    try {
      const channel = openChannel();
      channel.postMessage({ type: "purge", epoch } satisfies z.infer<typeof purgeNotice>);
      channel.close();
    } catch {
      // Without BroadcastChannel other tabs still check the identity epoch before restoring.
    }
    return purged;
  }

  return {
    start(actorId) {
      block();
      const shared = ensureEpoch();
      if (!shared || shared.pending || shared.epoch === null) return () => undefined;
      const owner: Session = {
        actorId,
        epoch: shared.epoch,
        generation,
        unauthorizedHandled: false,
        refusedPolicies: new Set(),
      };
      session = owner;
      const startedAt = monotonicNow();
      const unsubscribe = queryClient
        .getQueryCache()
        .subscribe((event) => onCacheEvent(event, owner));
      // A read that keeps its `401` as data resolves as a success; it still ends the session,
      // unless it started in an earlier session (an A read landing after the change to B).
      const stopUnauthorized = onUnauthorized((startedInEpoch) => {
        if (startedInEpoch === owner.epoch) onUnauthorizedSession(owner);
      });
      void restore(owner, startedAt);
      return () => {
        unsubscribe();
        stopUnauthorized();
        if (session === owner) block();
      };
    },
    purge,
    connect() {
      const stopPurging = onIdentityPurge(queryClient, () => void purge());
      let channel: BroadcastChannel | null = null;
      try {
        channel = openChannel();
        channel.onmessage = (event) => {
          const notice = purgeNotice.safeParse(event.data);
          // A notice that arrives after the account changed speaks for the old session, which
          // the identity change already purged; applying it would wipe the new one.
          if (!notice.success || readEpoch()?.epoch !== notice.data.epoch) return;
          const purged = purge();
          dropPersistableAnswers();
          void purged;
        };
      } catch {
        channel = null;
      }
      return () => {
        stopPurging();
        channel?.close();
      };
    },
  };
}
