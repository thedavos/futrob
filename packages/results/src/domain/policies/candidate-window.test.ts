import { describe, expect, it } from "vite-plus/test";
import { candidateSearchWindowsFor, candidateWindowFor } from "./candidate-window.ts";

describe("candidateWindowFor", () => {
  it("candidate-window-product-default", () => {
    expect(candidateWindowFor(new Date("2026-09-14T20:00:00.000Z"))).toEqual({
      from: new Date("2026-09-14T14:00:00.000Z"),
      to: new Date("2026-09-15T02:00:00.000Z"),
    });
  });
});

describe("candidateSearchWindowsFor", () => {
  const base = { scheduledStartAt: new Date("2026-09-15T20:00:00.000Z") };

  it("searches one window per distant slot, earliest first", () => {
    expect(
      candidateSearchWindowsFor({
        ...base,
        officialMatchStarts: [
          { slot: 2, scheduledStartAt: new Date("2026-09-17T20:00:00.000Z") },
          { slot: 1, scheduledStartAt: new Date("2026-09-15T20:00:00.000Z") },
        ],
      }),
    ).toEqual([
      { from: new Date("2026-09-15T14:00:00.000Z"), to: new Date("2026-09-16T02:00:00.000Z") },
      { from: new Date("2026-09-17T14:00:00.000Z"), to: new Date("2026-09-18T02:00:00.000Z") },
    ]);
  });

  it("merges the windows of slots that overlap", () => {
    expect(
      candidateSearchWindowsFor({
        ...base,
        officialMatchStarts: [
          { slot: 1, scheduledStartAt: new Date("2026-09-15T20:00:00.000Z") },
          { slot: 2, scheduledStartAt: new Date("2026-09-15T22:00:00.000Z") },
        ],
      }),
    ).toEqual([
      { from: new Date("2026-09-15T14:00:00.000Z"), to: new Date("2026-09-16T04:00:00.000Z") },
    ]);
  });

  it("falls back to the Encounter start without slot starts", () => {
    const encounterWindow = [
      { from: new Date("2026-09-15T14:00:00.000Z"), to: new Date("2026-09-16T02:00:00.000Z") },
    ];
    expect(candidateSearchWindowsFor(base)).toEqual(encounterWindow);
    expect(candidateSearchWindowsFor({ ...base, officialMatchStarts: [] })).toEqual(
      encounterWindow,
    );
  });
});
