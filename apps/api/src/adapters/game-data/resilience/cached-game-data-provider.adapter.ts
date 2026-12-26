import { createHash, randomUUID } from "node:crypto";
import { err, ok, type ClockPort, type IdGeneratorPort, type Result } from "@futrob/shared-kernel";
import {
  externalClubSchema as externalClubWireSchema,
  providerMatchSchema,
  providerMatchTeamSchema,
} from "@futrob/api-contracts";
import { z } from "zod";
import {
  ProviderRefreshInProgress,
  isRetryableProviderError,
  type ExternalClub,
  type GameDataProviderPort,
  type GetExternalClubInput,
  type GetRecentMatchesInput,
  type IngestedProviderMatches,
  type ProviderError,
  type ProviderHealthOutcome,
  type ProviderHealthPort,
  type ProviderMatch,
  type ProviderMatchIngestionPort,
  type SearchExternalClubsInput,
} from "@futrob/game-data";
import { SingleFlight } from "@/utils/single-flight.ts";
import type { ProviderResponseCache } from "./provider-response-cache.ts";
import {
  currentJobCorrelation,
  currentRequestCorrelation,
  logCorrelatedError,
  logCorrelatedInfo,
} from "@/context/request-correlation.ts";

type CacheOutcome = Extract<ProviderHealthOutcome, `cache_${string}`>;

const REFRESH_LEASE_MS = 45_000;
const FOLLOWER_POLL_MS = 50;
// Up to 5.25 seconds for a concurrent profile refresh, with fewer reads as the wait grows.
const PROFILE_POLL_DELAYS_MS = [50, 100, 200, 400, 500, 500, 500, 500, 500, 500, 500, 500, 500];
const PROFILE_MATCH_TTL_MS = 30_000;
/** The wire team plus the missing-score mark, which never goes on the wire. */
const cachedTeamSchema = providerMatchTeamSchema.extend({
  goalsMissing: z.literal(true).optional(),
});
const profileMatchesSchema: z.ZodType<ProviderMatch[]> = z.array(
  providerMatchSchema.extend({
    occurredAt: z.coerce.date(),
    home: cachedTeamSchema,
    away: cachedTeamSchema,
  }),
);

/**
 * Cached club metadata: the wire fields plus the provider crest id, which never goes on the wire.
 * Entries cached before the crest id existed read as without crest.
 */
const externalClubSchema = externalClubWireSchema.extend({
  crestAssetId: z.string().nullable().catch(null),
});

export class CachedGameDataProviderAdapter
  implements GameDataProviderPort, ProviderMatchIngestionPort
{
  readonly key;
  readonly capabilities;
  /** Lookups in flight in this process; the Postgres lease coordinates the other replicas. */
  private readonly searches = new SingleFlight<Result<ExternalClub[], ProviderError>>();
  private readonly clubs = new SingleFlight<Result<ExternalClub, ProviderError>>();
  private readonly profileMatches = new SingleFlight<Result<ProviderMatch[], ProviderError>>();

  constructor(
    private readonly provider: GameDataProviderPort & ProviderMatchIngestionPort,
    private readonly deps: {
      readonly cache: ProviderResponseCache;
      readonly clock: ClockPort;
      readonly ids: IdGeneratorPort;
      readonly sleep: (delayMs: number) => Promise<void>;
      readonly searchTtlMs: number;
      readonly clubTtlMs: number;
      readonly staleMs: number;
      readonly health?: Pick<ProviderHealthPort, "record">;
    },
  ) {
    this.key = provider.key;
    this.capabilities = provider.capabilities;
  }

  searchClubs(input: SearchExternalClubsInput) {
    return this.loadShared(
      this.searches,
      "search-clubs",
      normalizeSearch(input),
      this.deps.searchTtlMs,
      z.array(externalClubSchema),
      () => this.provider.searchClubs(input),
    );
  }

  getClubInfo(input: GetExternalClubInput) {
    return this.loadShared(
      this.clubs,
      "club-info",
      normalizeClub(input),
      this.deps.clubTtlMs,
      externalClubSchema,
      () => this.provider.getClubInfo(input),
    );
  }

  /**
   * Returns persisted provider metadata from the cache without acquiring a refresh lease or
   * calling the upstream provider, so read paths never block on a cold or expired cache.
   */
  async readCachedClubInfo(input: GetExternalClubInput): Promise<ExternalClub | null> {
    const key = cacheKey(this.key, "club-info", normalizeClub(input));
    const cached = await this.deps.cache.read(key);
    if (!cached) return null;
    const parsed = externalClubSchema.safeParse(cached.value);
    return parsed.success ? parsed.data : null;
  }

  getRecentMatches(input: GetRecentMatchesInput): Promise<Result<ProviderMatch[], ProviderError>> {
    if (input.purpose !== "player-profile") return this.provider.getRecentMatches(input);
    // Share only the club observations. Account matching, filtering and Plus access run per read.
    return this.loadShared(
      this.profileMatches,
      "profile-matches",
      {
        window: JSON.stringify([
          input.gameEdition,
          input.platform,
          input.externalClubId,
          input.matchType,
          input.maxResultCount,
        ]),
      },
      PROFILE_MATCH_TTL_MS,
      profileMatchesSchema,
      () => this.provider.getRecentMatches(input),
      0,
    );
  }

  ingestRecentMatches(
    input: GetRecentMatchesInput,
  ): Promise<Result<IngestedProviderMatches, ProviderError>> {
    return this.provider.ingestRecentMatches(input);
  }

  /**
   * One lookup per key at a time in this process: concurrent callers wait for its answer
   * instead of asking Postgres for the lease. Health counts that lookup once.
   */
  private loadShared<T>(
    flight: SingleFlight<Result<T, ProviderError>>,
    operation: string,
    normalizedInput: Readonly<Record<string, string>>,
    ttlMs: number,
    schema: z.ZodType<T>,
    load: () => Promise<Result<T, ProviderError>>,
    staleMs = this.deps.staleMs,
  ): Promise<Result<T, ProviderError>> {
    const key = cacheKey(this.key, operation, normalizedInput);
    return flight.run(
      key,
      () => this.loadCached(key, operation, ttlMs, schema, load, staleMs),
      () =>
        logCorrelatedInfo("provider.cache", {
          provider: this.key,
          operation,
          outcome: "coalesced",
        }),
    );
  }

  private async loadCached<T>(
    key: string,
    operation: string,
    ttlMs: number,
    schema: z.ZodType<T>,
    load: () => Promise<Result<T, ProviderError>>,
    staleMs: number,
  ): Promise<Result<T, ProviderError>> {
    const startedAt = performance.now();
    // A lookup can log a miss and then a stale or fresh answer; health counts only how it ended.
    const observed: CacheOutcome[] = [];
    const observe = (outcome: CacheOutcome) => {
      observed.push(outcome);
      this.logCache(operation, outcome);
    };
    try {
      const resolve = () =>
        this.resolveCached(key, operation, ttlMs, schema, load, staleMs, observe);
      const result = await resolve();
      // Another replica is refreshing. Honor its Retry-After here and try once more for every
      // caller of this key, instead of sending each of them back at the same time. Profile
      // reads have already polled for longer than that.
      if (
        operation === "profile-matches" ||
        result.isOk() ||
        !ProviderRefreshInProgress.is(result.error)
      ) {
        return result;
      }
      await this.deps.sleep(result.error.retryAfterSeconds * 1_000);
      return await resolve();
    } finally {
      const finalOutcome = observed.at(-1);
      if (finalOutcome) this.recordHealth(operation, finalOutcome, startedAt);
    }
  }

  private async resolveCached<T>(
    key: string,
    operation: string,
    ttlMs: number,
    schema: z.ZodType<T>,
    load: () => Promise<Result<T, ProviderError>>,
    staleMs: number,
    observe: (outcome: CacheOutcome) => void,
  ): Promise<Result<T, ProviderError>> {
    const now = this.deps.clock.now();
    let cached = await this.deps.cache.read(key);
    if (cached && cached.freshUntil > now) {
      observe("cache_hit");
      return ok(schema.parse(cached.value));
    }
    observe("cache_miss");

    const token = this.deps.ids.generate();
    const tryAcquire = (at: Date) =>
      this.deps.cache.tryAcquireRefresh({
        key,
        providerKey: this.key,
        operation,
        token,
        now: at,
        leaseExpiresAt: new Date(at.getTime() + REFRESH_LEASE_MS),
      });
    let acquired = await tryAcquire(now);
    if (!acquired) {
      if (cached && cached.staleUntil > this.deps.clock.now()) {
        observe("cache_stale");
        return ok(schema.parse(cached.value));
      }
      const isProfile = operation === "profile-matches";
      const waits = isProfile ? PROFILE_POLL_DELAYS_MS : [FOLLOWER_POLL_MS];
      for (const delay of waits) {
        await this.deps.sleep(delay);
        cached = await this.deps.cache.read(key);
        if (cached && cached.freshUntil > this.deps.clock.now()) {
          observe("cache_hit");
          return ok(schema.parse(cached.value));
        }
        // The other replica may have failed and released: refresh here instead of waiting it out.
        if (isProfile && (await tryAcquire(this.deps.clock.now()))) {
          acquired = true;
          break;
        }
      }
    }
    if (!acquired) {
      if (cached && cached.staleUntil > this.deps.clock.now()) {
        observe("cache_stale");
        return ok(schema.parse(cached.value));
      }
      return err(
        new ProviderRefreshInProgress({
          code: "game_data.provider_refresh_in_progress",
          message: "Provider response refresh is already in progress",
          retryAfterSeconds: 1,
        }),
      );
    }

    try {
      const result = await load();
      if (!result.isOk()) {
        if (cached && cached.staleUntil > now && isRetryableProviderError(result.error)) {
          observe("cache_stale");
          return ok(schema.parse(cached.value));
        }
        return result;
      }
      const refreshedAt = this.deps.clock.now();
      await this.deps.cache.write({
        key,
        providerKey: this.key,
        operation,
        value: result.value,
        freshUntil: new Date(refreshedAt.getTime() + ttlMs),
        staleUntil: new Date(refreshedAt.getTime() + ttlMs + staleMs),
        token,
        now: refreshedAt,
      });
      return result;
    } finally {
      await this.deps.cache.release(key, token);
    }
  }

  private logCache(operation: string, outcome: CacheOutcome): void {
    logCorrelatedInfo("provider.cache", { provider: this.key, operation, outcome });
  }

  /** Best effort: a failed telemetry write never delays or breaks the provider response. */
  private recordHealth(operation: string, outcome: CacheOutcome, startedAt: number): void {
    if (!this.deps.health) return;
    const write = this.deps.health.record({
      id: randomUUID(),
      providerKey: this.key,
      operation,
      outcome,
      latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
      occurredAt: this.deps.clock.now(),
      requestId: currentRequestCorrelation()?.requestId ?? null,
      jobId: currentJobCorrelation() ?? null,
    });
    void write.catch(() => {
      logCorrelatedError("provider.health.record_failed", { provider: this.key, operation });
    });
  }
}

function cacheKey(
  providerKey: string,
  operation: string,
  input: Readonly<Record<string, string>>,
): string {
  const canonical = Object.entries(input)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  const digest = createHash("sha256").update(canonical).digest("hex");
  return `provider-cache:v1:${providerKey}:${operation}:${digest}`;
}

function normalizeSearch(input: SearchExternalClubsInput) {
  return {
    edition: input.gameEdition.trim().toLowerCase(),
    platform: input.platform.trim().toLowerCase(),
    query: input.query.trim().toLocaleLowerCase("en-US"),
  };
}

function normalizeClub(input: GetExternalClubInput) {
  return {
    edition: input.gameEdition.trim().toLowerCase(),
    externalClubId: input.externalClubId.trim(),
    platform: input.platform.trim().toLowerCase(),
  };
}
