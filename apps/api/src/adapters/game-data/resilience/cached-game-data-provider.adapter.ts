import { createHash } from "node:crypto";
import { err, ok, type ClockPort, type IdGeneratorPort, type Result } from "@futrob/shared-kernel";
import {
  externalClubSchema as externalClubWireSchema,
  providerMatchSchema,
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
  type ProviderMatch,
  type ProviderMatchIngestionPort,
  type SearchExternalClubsInput,
} from "@futrob/game-data";
import type { ProviderResponseCache } from "./provider-response-cache.ts";
import { logCorrelatedInfo } from "@/context/request-correlation.ts";

const REFRESH_LEASE_MS = 45_000;
const FOLLOWER_POLL_MS = 50;
// Up to 5.25 seconds for a concurrent profile refresh, with fewer reads as the wait grows.
const PROFILE_POLL_DELAYS_MS = [50, 100, 200, 400, 500, 500, 500, 500, 500, 500, 500, 500, 500];
const PROFILE_MATCH_TTL_MS = 30_000;
const profileMatchesSchema: z.ZodType<ProviderMatch[]> = z.array(
  providerMatchSchema.extend({ occurredAt: z.coerce.date() }),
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
    },
  ) {
    this.key = provider.key;
    this.capabilities = provider.capabilities;
  }

  searchClubs(input: SearchExternalClubsInput) {
    return this.loadCached(
      "search-clubs",
      normalizeSearch(input),
      this.deps.searchTtlMs,
      z.array(externalClubSchema),
      () => this.provider.searchClubs(input),
    );
  }

  getClubInfo(input: GetExternalClubInput) {
    return this.loadCached(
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
    return this.loadCached(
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

  private async loadCached<T>(
    operation: string,
    normalizedInput: Readonly<Record<string, string>>,
    ttlMs: number,
    schema: z.ZodType<T>,
    load: () => Promise<Result<T, ProviderError>>,
    staleMs = this.deps.staleMs,
  ): Promise<Result<T, ProviderError>> {
    const key = cacheKey(this.key, operation, normalizedInput);
    const now = this.deps.clock.now();
    let cached = await this.deps.cache.read(key);
    if (cached && cached.freshUntil > now) {
      this.logCache(operation, "cache_hit");
      return ok(schema.parse(cached.value));
    }
    this.logCache(operation, "cache_miss");

    const token = this.deps.ids.generate();
    const acquired = await this.deps.cache.tryAcquireRefresh({
      key,
      providerKey: this.key,
      operation,
      token,
      now,
      leaseExpiresAt: new Date(now.getTime() + REFRESH_LEASE_MS),
    });
    if (!acquired) {
      if (cached && cached.staleUntil > this.deps.clock.now()) {
        this.logCache(operation, "cache_stale");
        return ok(schema.parse(cached.value));
      }
      const waits = operation === "profile-matches" ? PROFILE_POLL_DELAYS_MS : [FOLLOWER_POLL_MS];
      for (const delay of waits) {
        await this.deps.sleep(delay);
        cached = await this.deps.cache.read(key);
        if (cached && cached.freshUntil > this.deps.clock.now()) {
          this.logCache(operation, "cache_hit");
          return ok(schema.parse(cached.value));
        }
      }
      if (cached && cached.staleUntil > this.deps.clock.now()) {
        this.logCache(operation, "cache_stale");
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
          this.logCache(operation, "cache_stale");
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

  private logCache(operation: string, outcome: "cache_hit" | "cache_miss" | "cache_stale"): void {
    logCorrelatedInfo("provider.cache", { provider: this.key, operation, outcome });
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
