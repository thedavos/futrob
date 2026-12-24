import { compareByTime, err, ok, type Result } from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import type { RawProviderObservation } from "../../domain/entities/raw-provider-observation.ts";
import {
  RawObservationArchiveUnavailable,
  type RawObservationArchiveError,
} from "../../domain/errors/raw-observation-archive.errors.ts";
import type {
  RawObservationArchiveContent,
  RawObservationArchivePort,
} from "../../domain/ports/raw-observation-archive.port.ts";
import type { RawObservationRetentionRepository } from "../../domain/ports/raw-observation-retention.repository.ts";
import { ArchiveRawProviderObservationsUseCase } from "./archive-raw-provider-observations.use-case.ts";

const NOW = new Date("2026-12-24T12:00:00.000Z");

function observation(id: string, observedAt: string): RawProviderObservation {
  return {
    id,
    providerKey: "ea-clubs",
    resourceType: "match",
    externalResourceId: `match-${id}`,
    endpointKey: "/clubs/matches",
    payloadHash: `hash-${id}`,
    storageRef: "inline",
    payload: { id },
    observedAt: new Date(observedAt),
    httpStatus: 200,
    schemaVersion: "ea-clubs.match.v1",
    ingestionContext: null,
  };
}

const EXPIRED = [
  observation("a", "2026-10-01T00:00:00.000Z"),
  observation("b", "2026-10-02T00:00:00.000Z"),
  observation("c", "2026-11-24T11:59:59.999Z"),
];
/** Exactly 30 days old: still inside the window. */
const RECENT = observation("d", "2026-11-24T12:00:00.000Z");

type Tamper = (
  content: RawObservationArchiveContent,
) => Result<RawObservationArchiveContent, RawObservationArchiveError>;

const unavailable = () =>
  new RawObservationArchiveUnavailable({
    code: "game_data.raw_archive_unavailable",
    message: "down",
  });

function harness(
  options: {
    readonly tamper?: Tamper;
    readonly failWrite?: boolean;
    readonly batchSize?: number;
  } = {},
) {
  const events: string[] = [];
  const inline = new Map([...EXPIRED, RECENT].map((row) => [row.id, row]));
  const archivedAt = new Map<string, string>();
  const artifacts = new Map<string, RawObservationArchiveContent>();
  const observations: RawObservationRetentionRepository = {
    listInlineObservedBefore: async ({ observedBefore, limit }) =>
      [...inline.values()]
        .filter((row) => row.observedAt < observedBefore)
        .sort(compareByTime((row) => row.observedAt))
        .slice(0, limit),
    async markArchived({ observationIds, storageRef }) {
      events.push(`mark:${observationIds.join("+")}`);
      for (const id of observationIds) {
        inline.delete(id);
        archivedAt.set(id, storageRef);
      }
      return observationIds.length;
    },
  };
  const archive: RawObservationArchivePort = {
    async write(batch) {
      if (options.failWrite) return err(unavailable());
      const key = batch.map((row) => row.id).join("+");
      const receipt = { storageRef: `ref-${key}`, sha256: `sha-${key}`, recordCount: batch.length };
      events.push(`write:${key}`);
      artifacts.set(receipt.storageRef, { ...receipt, observations: batch });
      return ok(receipt);
    },
    async read(storageRef) {
      const content = artifacts.get(storageRef);
      events.push(`read:${storageRef}`);
      if (!content) return err(unavailable());
      return options.tamper ? options.tamper(content) : ok(content);
    },
  };
  const useCase = new ArchiveRawProviderObservationsUseCase({
    observations,
    archive,
    clock: { now: () => NOW },
    batchSize: options.batchSize ?? 2,
  });
  return { useCase, events, inline, archivedAt };
}

describe("ArchiveRawProviderObservationsUseCase", () => {
  it("writes, reads back and only then marks each batch of expired observations", async () => {
    const { useCase, events, inline, archivedAt } = harness();

    const result = await useCase.execute();

    expect(result.isOk() && result.value).toEqual({ archived: 3, batches: 2 });
    expect(events).toEqual([
      "write:a+b",
      "read:ref-a+b",
      "mark:a+b",
      "write:c",
      "read:ref-c",
      "mark:c",
    ]);
    expect([...inline.keys()]).toEqual(["d"]);
    expect(Object.fromEntries(archivedAt)).toEqual({ a: "ref-a+b", b: "ref-a+b", c: "ref-c" });
  });

  const failures: Array<[string, Parameters<typeof harness>[0], string]> = [
    ["the write fails", { failWrite: true }, "game_data.raw_archive_unavailable"],
    [
      "the read-back fails",
      { tamper: () => err(unavailable()) },
      "game_data.raw_archive_unavailable",
    ],
    [
      "the digest differs",
      { tamper: (content) => ok({ ...content, sha256: "other" }) },
      "game_data.raw_archive_corrupted",
    ],
    [
      "a record is missing",
      {
        tamper: (content) =>
          ok({ ...content, recordCount: 1, observations: content.observations.slice(1) }),
      },
      "game_data.raw_archive_corrupted",
    ],
    [
      "the records are others",
      {
        tamper: (content) =>
          ok({ ...content, observations: content.observations.map(() => RECENT) }),
      },
      "game_data.raw_archive_corrupted",
    ],
  ];

  it.each(failures)("purges nothing when %s", async (_case, options, code) => {
    const { useCase, inline, archivedAt } = harness(options);

    const result = await useCase.execute();

    expect(result.isErr() && result.error.code).toBe(code);
    expect([...inline.keys()]).toEqual(["a", "b", "c", "d"]);
    expect(archivedAt.size).toBe(0);
  });

  it("keeps the batches already verified when a later one fails", async () => {
    let reads = 0;
    const { useCase, inline } = harness({
      tamper: (content) => ((reads += 1) === 1 ? ok(content) : err(unavailable())),
    });

    expect((await useCase.execute()).isErr()).toBe(true);
    expect([...inline.keys()]).toEqual(["c", "d"]);
  });

  it("does not start another batch once asked to stop", async () => {
    const { useCase, inline } = harness({ batchSize: 1 });
    let asked = 0;

    const result = await useCase.execute(() => (asked += 1) > 1);

    expect(result.isOk() && result.value).toEqual({ archived: 1, batches: 1 });
    expect([...inline.keys()]).toEqual(["b", "c", "d"]);
  });
});
