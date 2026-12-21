import { compareTime } from "@futrob/shared-kernel";
import type { ProviderHealthResponse } from "@futrob/api-contracts";

export type ProviderHealthStatus = ProviderHealthResponse["status"];
export type ProviderCircuitState = ProviderHealthResponse["circuitState"];

export type ProviderHealthView = {
  readonly status: ProviderHealthStatus;
  readonly circuitState: ProviderCircuitState;
  readonly empty: boolean;
  readonly sampleSize: number;
  readonly successRate: number | null;
  readonly averageLatencyMs: number | null;
  readonly successCount: number;
  readonly failureCount: number;
  readonly cacheHitRate: number | null;
  readonly cache: ProviderHealthResponse["cache"];
  readonly observedAt: Date;
  readonly windowStartedAt: Date;
  readonly lastSuccessfulAt: Date | null;
  readonly lastFailureAt: Date | null;
};

export function providerHealthView(health: ProviderHealthResponse): ProviderHealthView {
  const calls = health.successCount + health.failureCount;
  const lookups = health.cache.hits + health.cache.misses + health.cache.stale;
  return {
    status: health.status,
    circuitState: health.circuitState,
    empty: health.sampleSize === 0 && calls === 0 && lookups === 0,
    sampleSize: health.sampleSize,
    successRate: calls === 0 ? null : health.successCount / calls,
    averageLatencyMs: health.averageLatencyMs,
    successCount: health.successCount,
    failureCount: health.failureCount,
    cacheHitRate: lookups === 0 ? null : (health.cache.hits + health.cache.stale) / lookups,
    cache: health.cache,
    observedAt: new Date(health.observedAt),
    windowStartedAt: new Date(health.windowStartedAt),
    lastSuccessfulAt: health.lastSuccessfulAt ? new Date(health.lastSuccessfulAt) : null,
    lastFailureAt: health.lastFailureAt ? new Date(health.lastFailureAt) : null,
  };
}

export function latestCallResult({ lastSuccessfulAt, lastFailureAt }: ProviderHealthView) {
  if (!lastSuccessfulAt) return lastFailureAt ? "failure" : "noResults";
  if (!lastFailureAt) return "success";
  const order = compareTime(lastSuccessfulAt, lastFailureAt);
  if (order === 0) return "tied";
  return order > 0 ? "success" : "failure";
}
