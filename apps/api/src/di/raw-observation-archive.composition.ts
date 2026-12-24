import { ArchiveRawProviderObservationsUseCase } from "@futrob/game-data";
import type { ClockPort } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import {
  R2RawObservationArchive,
  type R2ArchiveSettings,
} from "@/adapters/game-data/archive/r2-raw-observation-archive.ts";
import { PostgresRawObservationRepository } from "@/adapters/game-data/persistence/postgres-raw-observation.repository.ts";
import { schedulePeriodicTask, type PeriodicTask } from "@/utils/periodic-task.ts";

/** One run archives up to 2,000 observations; a backlog drains over the following runs. */
export const RAW_OBSERVATION_ARCHIVE_INTERVAL_MS = 10 * 60_000;

const VARIABLES = {
  endpoint: "RAW_ARCHIVE_R2_ENDPOINT",
  bucket: "RAW_ARCHIVE_R2_BUCKET",
  accessKeyId: "RAW_ARCHIVE_R2_ACCESS_KEY_ID",
  secretAccessKey: "RAW_ARCHIVE_R2_SECRET_ACCESS_KEY",
} as const;

export type RawArchiveConfig =
  | { readonly status: "configured"; readonly settings: R2ArchiveSettings }
  /** Names of the variables to set or fix, never their values. */
  | { readonly status: "disabled"; readonly variables: readonly string[] };

/** All four variables or nothing: without a usable archive no payload ever leaves Postgres. */
export function rawArchiveConfigFromEnv(
  source: Readonly<Record<string, string | undefined>>,
): RawArchiveConfig {
  const read = (name: string) => source[name]?.trim() ?? "";
  const settings: R2ArchiveSettings = {
    endpoint: read(VARIABLES.endpoint).replace(/\/+$/, ""),
    bucket: read(VARIABLES.bucket),
    accessKeyId: read(VARIABLES.accessKeyId),
    secretAccessKey: read(VARIABLES.secretAccessKey),
  };
  const variables = [
    ...(isHttpsOrigin(settings.endpoint) ? [] : [VARIABLES.endpoint]),
    ...(settings.bucket ? [] : [VARIABLES.bucket]),
    ...(settings.accessKeyId ? [] : [VARIABLES.accessKeyId]),
    ...(settings.secretAccessKey ? [] : [VARIABLES.secretAccessKey]),
  ];
  return variables.length === 0
    ? { status: "configured", settings }
    : { status: "disabled", variables };
}

function isHttpsOrigin(value: string): boolean {
  return URL.canParse(value) && value.startsWith("https://") && new URL(value).origin === value;
}

/** Archives expired raw observations on a timer. `null` without Postgres or without an archive. */
export function startRawObservationArchive(
  input: Readonly<{
    pool: Pool | undefined;
    config: RawArchiveConfig;
    clock: ClockPort;
    fetcher: typeof fetch;
    onArchived: (result: { readonly archived: number; readonly batches: number }) => void;
    onError: (error: Error) => void;
    intervalMs?: number;
  }>,
): PeriodicTask | null {
  if (!input.pool || input.config.status !== "configured") return null;
  const archive = new ArchiveRawProviderObservationsUseCase({
    observations: new PostgresRawObservationRepository(input.pool),
    archive: new R2RawObservationArchive({
      settings: input.config.settings,
      fetcher: input.fetcher,
    }),
    clock: input.clock,
  });
  return schedulePeriodicTask({
    intervalMs: input.intervalMs ?? RAW_OBSERVATION_ARCHIVE_INTERVAL_MS,
    onError: input.onError,
    async run(shouldStop) {
      const result = await archive.execute(shouldStop);
      if (!result.isOk()) return input.onError(result.error);
      if (result.value.archived > 0) input.onArchived(result.value);
    },
  });
}
