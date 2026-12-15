import { describe, expect, it } from "vite-plus/test";
import { groupsKnockoutFixture, noFixture, swissFixture } from "./competition-fixture.fixtures.ts";
import { competitionFixturePageState } from "./competition-fixture-state.ts";

const retry = () => undefined;

describe("competitionFixturePageState", () => {
  it("removes a cached calendar and all its encounter links on a refusal", () => {
    expect(
      competitionFixturePageState({
        data: groupsKnockoutFixture,
        failed: true,
        refused: true,
        retry,
      }).kind,
    ).toBe("not_found");
  });

  it("lists the fixture grouped once a read succeeds", () => {
    const state = competitionFixturePageState({
      data: groupsKnockoutFixture,
      failed: false,
      refused: false,
      retry,
    });
    expect(state.kind).toBe("ready");
    if (state.kind !== "ready") return;
    expect(state.view.stages.map((stage) => stage.kind)).toEqual(["groups", "knockout"]);
    expect(state.refreshFailed).toBe(false);
  });

  it("treats a missing fixture as empty, including when a later refresh fails", () => {
    expect(
      competitionFixturePageState({ data: noFixture, failed: false, refused: false, retry }).kind,
    ).toBe("empty");
    const stale = competitionFixturePageState({
      data: noFixture,
      failed: true,
      refused: false,
      retry,
    });
    expect(stale.kind === "empty" && stale.refreshFailed).toBe(true);
  });

  it("says why a calendar cannot be generated yet, and what generating starts from", () => {
    const source = {
      status: "published",
      format: "league",
      timeZone: "America/Lima",
      teamCount: 6,
    } as const;
    const empty = (generate: Parameters<typeof competitionFixturePageState>[0]["generate"]) => {
      const state = competitionFixturePageState({
        data: noFixture,
        failed: false,
        refused: false,
        retry,
        generate,
      });
      return state.kind === "empty" ? state.generate : "not empty";
    };
    expect(empty(source)).toEqual({
      kind: "ready",
      context: { format: "league", timeZone: "America/Lima", teamCount: 6, generationVersion: 1 },
    });
    expect(empty({ ...source, status: "draft" })).toEqual({ kind: "unpublished" });
    expect(empty({ ...source, status: "paused" })).toEqual({ kind: "closed" });
    expect(empty({ ...source, teamCount: 1 })).toEqual({ kind: "needTeams", minimum: 2 });
    // Two groups of two is the smallest groups-and-knockout fixture.
    const groups = { ...source, format: "groups-knockout" } as const;
    expect(empty({ ...groups, teamCount: 3 })).toEqual({ kind: "needTeams", minimum: 4 });
    expect(empty({ ...groups, teamCount: 4 })).toMatchObject({ kind: "ready" });
    expect(empty(null)).toBeNull();
  });

  it("offers replacing a calendar as its next generation, and Swiss commands only on a Swiss plan", () => {
    const league = competitionFixturePageState({
      data: groupsKnockoutFixture,
      failed: false,
      refused: false,
      retry,
      generate: { status: "published", format: "groups-knockout", timeZone: "UTC", teamCount: 4 },
      canManageSwiss: true,
      canEdit: true,
    });
    expect(league.kind === "ready" && league.regenerate?.generationVersion).toBe(
      groupsKnockoutFixture.fixture!.generationVersion + 1,
    );
    expect(league.kind === "ready" && league.canManageSwiss).toBe(false);
    expect(league.kind === "ready" && league.canEdit).toBe(true);
    const reader = competitionFixturePageState({
      data: swissFixture,
      failed: false,
      refused: false,
      retry,
    });
    expect(reader.kind === "ready" && (reader.regenerate ?? reader.canEdit)).toBe(false);
    const swiss = competitionFixturePageState({
      data: swissFixture,
      failed: false,
      refused: false,
      retry,
      canManageSwiss: true,
    });
    expect(swiss.kind === "ready" && swiss.canManageSwiss).toBe(true);
  });

  it("keeps the last fixture when a refresh fails", () => {
    const state = competitionFixturePageState({
      data: groupsKnockoutFixture,
      failed: true,
      refused: false,
      retry,
    });
    expect(state.kind === "ready" && state.refreshFailed).toBe(true);
  });

  it("hides a refusal and surfaces a failed first read", () => {
    expect(
      competitionFixturePageState({
        data: undefined,
        failed: true,
        refused: true,
        retry,
      }).kind,
    ).toBe("not_found");
    expect(
      competitionFixturePageState({
        data: undefined,
        failed: true,
        refused: false,
        retry,
      }).kind,
    ).toBe("error");
    expect(
      competitionFixturePageState({
        data: undefined,
        failed: false,
        refused: false,
        retry,
      }).kind,
    ).toBe("loading");
  });
});
