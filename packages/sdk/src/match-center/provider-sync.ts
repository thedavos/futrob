import type { EncounterProviderSyncDto } from "@futrob/api-contracts";
import { FutrobApiError } from "../errors.ts";

export const PROVIDER_SYNC_POLL_MS = 3_000;

/** Who cannot sync, or an Encounter that cannot be synced, gets no action at all. */
export function isProviderSyncRefusal(error: Error | null): boolean {
  return error instanceof FutrobApiError && [401, 403, 404, 409].includes(error.status);
}

export function providerSyncCooldown(status: EncounterProviderSyncDto | undefined) {
  return status?.state === "succeeded" || status?.state === "failed" ? status.cooldownUntil : null;
}

/** Recheck when the cooldown expires. Only the provider status can unlock another request. */
export function providerSyncPollDelay(
  status: EncounterProviderSyncDto | undefined,
): number | false {
  if (status?.state === "syncing") return PROVIDER_SYNC_POLL_MS;
  const until = providerSyncCooldown(status);
  return until ? Math.max(1_000, new Date(until).getTime() - Date.now()) : false;
}
