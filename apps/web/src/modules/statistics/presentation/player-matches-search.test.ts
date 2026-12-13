import { describe, expect, it } from "vite-plus/test";
import {
  normalizePlayerMatchesSearch,
  matchesInPeriod,
  playerMatchesSearchSchema,
} from "./player-matches-search.ts";

import { recentProviderMatchFixture } from "./player-matches-page.fixtures.ts";

describe("player matches search", () => {
  it("normalizes legacy and absent values for list and detail routes", () => {
    expect(normalizePlayerMatchesSearch(playerMatchesSearchSchema.parse({}))).toEqual({
      view: "all",
      sort: "newest",
    });
    expect(
      normalizePlayerMatchesSearch(playerMatchesSearchSchema.parse({ view: "recent" })),
    ).toEqual({
      view: "all",
      sort: "newest",
    });
    expect(
      normalizePlayerMatchesSearch(
        playerMatchesSearchSchema.parse({ view: "playoff", sort: "oldest" }),
      ),
    ).toEqual({
      view: "playoff",
      sort: "oldest",
    });
  });

  it("preserves a numeric club, period, mode and sort for the return link", () => {
    const search = {
      club: 10754,
      from: "2026-08-03",
      to: "2026-08-09",
      view: "friendly",
      sort: "oldest",
    };
    expect(normalizePlayerMatchesSearch(playerMatchesSearchSchema.parse(search))).toEqual({
      ...search,
      club: "10754",
    });
  });

  it("drops malformed club IDs and incomplete, impossible or reversed periods", () => {
    for (const dates of [
      { from: "2026-08-04" },
      { from: "2026-02-30", to: "2026-03-01" },
      { from: "bad", to: "bad" },
      { from: "2026-09-01", to: "2026-08-01" },
    ]) {
      expect(
        normalizePlayerMatchesSearch(
          playerMatchesSearchSchema.parse({ ...dates, club: ["other"] }),
        ),
      ).toEqual({ view: "all", sort: "newest" });
    }
  });

  it("includes both local calendar dates and keeps missed matches until the next midnight", () => {
    const rows = [2, 3, 4, 5].map((day) =>
      recentProviderMatchFixture({
        kind: "not_played",
        occurredAt: new Date(2026, 7, day).toISOString(),
      }),
    );
    expect(matchesInPeriod(rows, { from: "2026-08-03", to: "2026-08-04" })).toEqual(
      rows.slice(1, 3),
    );
    expect(matchesInPeriod(rows, {})).toBe(rows);
  });
});
