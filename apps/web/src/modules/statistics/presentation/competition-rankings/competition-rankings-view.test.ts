import { describe, expect, it } from "vite-plus/test";
import { rankingsFixture, teamDetailFixture } from "./competition-rankings.fixtures.ts";
import {
  formatRankingValue,
  rankingFormatters,
  rankingNamesFromTeams,
  rankingNamesPending,
  rankingNamesRestriction,
  rankingPlayerName,
  rankingRowNamePending,
  rankingTeamIds,
  selectRankingSnapshot,
} from "./competition-rankings-view.ts";

describe("competition rankings view model", () => {
  it("selects a kind and reports a missing snapshot as not computed", () => {
    expect(selectRankingSnapshot(rankingsFixture, "goalkeeper")?.rows).toHaveLength(1);
    expect(selectRankingSnapshot({ rankings: [] }, "scorer")).toBeNull();
  });

  it("lists each Team once and skips rows without a Team", () => {
    expect(rankingTeamIds(selectRankingSnapshot(rankingsFixture, "scorer"))).toEqual([
      "team-cuervos",
      "team-halcones",
    ]);
    expect(rankingTeamIds(null)).toEqual([]);
  });

  it("takes names only from roster presentation", () => {
    const names = rankingNamesFromTeams([teamDetailFixture("team-cuervos")]);
    expect(names.playersByTeam.get("team-cuervos")?.get("profile-lucia")).toBe("Lucía Pérez");
    expect(names.teams.get("team-cuervos")).toBe("Cuervos FC");
    expect(names.playersByTeam.get("team-cuervos")?.has("profile-unknown")).toBe(false);
  });

  it("names a Team's row only from that Team's roster", () => {
    const names = rankingNamesFromTeams([teamDetailFixture("team-cuervos")]);
    const row = {
      playerProfileId: "profile-lucia",
      position: 1,
      value: 3,
      matchesPlayed: 2,
      minutes: 180,
    };
    expect(rankingPlayerName(names, { ...row, teamId: "team-cuervos" })).toBe("Lucía Pérez");
    expect(rankingPlayerName(names, { ...row, teamId: "team-halcones" })).toBeUndefined();
    expect(rankingPlayerName(names, { ...row, teamId: null })).toBe("Lucía Pérez");
  });

  it("keeps only rows whose roster is still pending loading", () => {
    const names = rankingNamesFromTeams([teamDetailFixture("team-cuervos")]);
    const state = {
      status: "loading",
      names,
      restricted: "none",
      pendingTeams: new Set(["team-halcones"]),
    } as const;
    const row = { position: 1, value: 3, matchesPlayed: 2, minutes: 180 };
    expect(rankingNamesPending(state)).toBe(true);
    expect(
      rankingRowNamePending(state, {
        ...row,
        playerProfileId: "profile-lucia",
        teamId: "team-cuervos",
      }),
    ).toBe(false);
    expect(
      rankingRowNamePending(state, {
        ...row,
        playerProfileId: "profile-mateo",
        teamId: "team-halcones",
      }),
    ).toBe(true);
    // Without a Team, a row waits unless a roster already read names it.
    expect(
      rankingRowNamePending(state, { ...row, playerProfileId: "profile-lucia", teamId: null }),
    ).toBe(false);
    expect(
      rankingRowNamePending(state, { ...row, playerProfileId: "profile-unknown", teamId: null }),
    ).toBe(true);
    const ready = { status: "ready", names, restricted: "none" } as const;
    expect(rankingNamesPending(ready)).toBe(false);
    expect(
      rankingRowNamePending(ready, { ...row, playerProfileId: "profile-unknown", teamId: null }),
    ).toBe(false);
  });

  it("tells whether no, some or every Team refused its roster", () => {
    expect(rankingNamesRestriction(0, 2)).toBe("none");
    expect(rankingNamesRestriction(1, 2)).toBe("some");
    expect(rankingNamesRestriction(2, 2)).toBe("all");
  });

  it("formats rating as an average and every other kind as a count", () => {
    const formatters = rankingFormatters("es");
    expect(formatRankingValue("rating", 7.4666, formatters)).toBe("7,47");
    expect(formatRankingValue("rating", 8, formatters)).toBe("8,0");
    expect(formatRankingValue("scorer", 12, formatters)).toBe("12");
  });
});
