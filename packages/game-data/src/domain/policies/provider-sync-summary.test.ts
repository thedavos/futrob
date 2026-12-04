import { describe, expect, it } from "vite-plus/test";
import type { ProviderSyncJob } from "../entities/provider-sync-job.ts";
import { summarizeProviderSync } from "./provider-sync-summary.ts";

const now = new Date("2026-10-10T20:00:00.000Z");
const COOLDOWN_MS = 5 * 60 * 1000;

function job(matchType: string, state: Partial<ProviderSyncJob> & Pick<ProviderSyncJob, "status">) {
  return {
    id: `job-${matchType}`,
    organizationId: "org-1",
    providerKey: "ea-clubs",
    kind: "recent-matches",
    sync: {
      externalClubId: "10754",
      platform: "common-gen5",
      gameEdition: "fc26",
      matchType,
      maxResultCount: 50,
    },
    dedupeKey: matchType,
    requestId: "request-1",
    attempt: 1,
    maxAttempts: 4,
    createdAt: new Date("2026-10-10T19:50:00.000Z"),
    updatedAt: new Date("2026-10-10T19:58:00.000Z"),
    ...state,
  } as ProviderSyncJob;
}

describe("provider sync summary", () => {
  it("is idle before any target was synced", () => {
    expect(summarizeProviderSync([null, null], now, COOLDOWN_MS)).toEqual({ state: "idle" });
  });

  it("keeps syncing while one target retries, reporting the provider failure and retry time", () => {
    expect(
      summarizeProviderSync(
        [
          job("leagueMatch", {
            status: "succeeded",
            completedAt: new Date("2026-10-10T19:59:00.000Z"),
          }),
          job("friendlyMatch", {
            status: "retry_scheduled",
            availableAt: new Date("2026-10-10T20:02:00.000Z"),
            lastErrorCode: "game_data.ea_clubs_http_error",
          }),
        ],
        now,
        COOLDOWN_MS,
      ),
    ).toEqual({
      state: "syncing",
      lastCompletedAt: new Date("2026-10-10T19:59:00.000Z"),
      nextRetryAt: new Date("2026-10-10T20:02:00.000Z"),
      lastErrorCode: "game_data.ea_clubs_http_error",
    });
  });

  it("reports a failed target over the others' successes and waits for the earliest cooldown", () => {
    expect(
      summarizeProviderSync(
        [
          job("leagueMatch", {
            status: "dead",
            completedAt: new Date("2026-10-10T19:57:00.000Z"),
            lastErrorCode: "game_data.provider_unavailable",
          }),
          job("friendlyMatch", {
            status: "succeeded",
            completedAt: new Date("2026-10-10T19:58:00.000Z"),
          }),
        ],
        now,
        COOLDOWN_MS,
      ),
    ).toEqual({
      state: "failed",
      lastCompletedAt: new Date("2026-10-10T19:58:00.000Z"),
      lastErrorCode: "game_data.provider_unavailable",
      cooldownUntil: new Date("2026-10-10T20:02:00.000Z"),
    });
  });

  it("allows a new sync now when any target was never synced or left its cooldown", () => {
    const synced = job("leagueMatch", {
      status: "succeeded",
      completedAt: new Date("2026-10-10T19:59:00.000Z"),
    });
    const stale = job("friendlyMatch", {
      status: "succeeded",
      completedAt: new Date("2026-10-10T19:40:00.000Z"),
    });

    expect(summarizeProviderSync([synced, null], now, COOLDOWN_MS)).toEqual({
      state: "succeeded",
      lastCompletedAt: new Date("2026-10-10T19:59:00.000Z"),
      cooldownUntil: null,
    });
    expect(summarizeProviderSync([synced, stale], now, COOLDOWN_MS)).toMatchObject({
      cooldownUntil: null,
    });
  });
});
