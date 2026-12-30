import { redirectSystemPath } from "../../../app/+native-intent";
import { describe, expect, it } from "vite-plus/test";
import { MOBILE_PERMISSION } from "@/modules/authorization/permissions";
import { contextLinks, contextTabs, moreDestinations } from "./nav-registry";

describe("contextTabs", () => {
  it("routes personal tabs under /player without carrying the selected club", () => {
    expect(contextTabs({ kind: "personal", externalClubId: "club-a" }, undefined)).toEqual([
      { id: "home", href: "/player", allowed: true },
      { id: "matches", href: "/player/matches", allowed: true },
      { id: "statistics", href: "/player/statistics", allowed: true },
      { id: "competitions", href: "/player/competitions", allowed: true },
      { id: "more", href: "/player/more", allowed: true },
    ]);
  });

  it("hides the organization home until EffectiveAccess allows organizations.read", () => {
    const context = { kind: "organization", organizationId: "org a" } as const;
    expect(contextTabs(context, undefined).map((tab) => [tab.href, tab.allowed])).toEqual([
      ["/orgs/org%20a", false],
      ["/orgs/org%20a/more", true],
    ]);
    expect(contextTabs(context, new Set())[0]?.allowed).toBe(false);
    expect(contextTabs(context, new Set([MOBILE_PERMISSION.organizationsRead]))[0]?.allowed).toBe(
      true,
    );
  });

  it("roots competition tabs at the competition route and gates its read tabs", () => {
    const context = {
      kind: "competition",
      organizationId: "org-1",
      competitionId: "cup-1",
    } as const;
    expect(contextTabs(context, new Set())).toEqual([
      { id: "overview", href: "/orgs/org-1/competitions/cup-1", allowed: true },
      { id: "standings", href: "/orgs/org-1/competitions/cup-1/standings", allowed: false },
      { id: "fixture", href: "/orgs/org-1/competitions/cup-1/fixture", allowed: false },
      { id: "more", href: "/orgs/org-1/competitions/cup-1/more", allowed: true },
    ]);
    expect(
      contextTabs(context, new Set([MOBILE_PERMISSION.competitionsRead]))
        .filter((tab) => tab.allowed)
        .map((tab) => tab.id),
    ).toEqual(["overview", "fixture", "more"]);
    expect(
      contextTabs(
        context,
        new Set([MOBILE_PERMISSION.competitionsRead, MOBILE_PERMISSION.statisticsRead]),
      ).every((tab) => tab.allowed),
    ).toBe(true);
  });
});

describe("contextLinks", () => {
  const context = { kind: "competition", organizationId: "org-1", competitionId: "cup-1" } as const;

  it("lists competition destinations only once EffectiveAccess allows them", () => {
    expect(contextLinks(context, new Set([MOBILE_PERMISSION.encountersRead]))).toEqual([
      { id: "bracket", href: "/orgs/org-1/competitions/cup-1/bracket" },
    ]);
    expect(contextLinks(context, undefined)).toEqual([]);
    expect(contextLinks(context, new Set([MOBILE_PERMISSION.competitionsRead]))).toEqual([
      { id: "rankings", href: "/orgs/org-1/competitions/cup-1/rankings" },
      { id: "rules", href: "/orgs/org-1/competitions/cup-1/rules" },
    ]);
    expect(
      contextLinks(context, new Set([MOBILE_PERMISSION.teamsRead])).map((link) => link.id),
    ).toEqual(["teams"]);
    expect(contextLinks(context, new Set([MOBILE_PERMISSION.competitionsSanctionsRead]))).toEqual([
      { id: "sanctions", href: "/orgs/org-1/competitions/cup-1/sanctions" },
    ]);
    expect(contextLinks(context, new Set([MOBILE_PERMISSION.encountersResultsApprove]))).toEqual(
      [],
    );
  });
});

describe("moreDestinations", () => {
  it("roots destinations at the context and hides gated ones until access allows them", () => {
    const context = { kind: "organization", organizationId: "org a" } as const;
    expect(moreDestinations(context, undefined)).toEqual([
      { id: "activity", href: "/orgs/org%20a/activity" },
    ]);
    expect(
      moreDestinations(
        context,
        new Set([
          MOBILE_PERMISSION.organizationsMembershipsRead,
          MOBILE_PERMISSION.organizationsUpdate,
        ]),
      ).map((destination) => destination.id),
    ).toEqual(["members", "settings", "activity"]);
  });

  it("offers the actor's Team in a competition and their own spaces in the personal one", () => {
    expect(
      moreDestinations(
        { kind: "competition", organizationId: "org-1", competitionId: "cup-1" },
        undefined,
      ),
    ).toEqual([{ id: "team", href: "/orgs/org-1/competitions/cup-1/team" }]);
    expect(moreDestinations({ kind: "personal", externalClubId: "club-a" }, undefined)).toEqual([
      { id: "teams", href: "/player/teams" },
      { id: "explore", href: "/player/explore" },
    ]);
  });
});

describe("player links", () => {
  it.each([
    ["futrob://orgs/org/settings", "/player"],
    ["futrob://reset-password?token=%e0", "/player"],
    ["futrob://reset-password?token=example%2Fok", "futrob://reset-password?token=example%2Fok"],
    ["/orgs/org/competitions/cup/more", "/player/competitions"],
    ["/orgs/org/competitions/cup/unknown", "/player/competitions"],
    ["/orgs/org/competitions/cup/fixture", "/orgs/org/competitions/cup/fixture"],
    ["/orgs/org/competitions/cup/setup", "/player/competitions"],
    [
      "https://futrob.app/orgs/org/competitions/cup/encounters/game?administrative=1",
      "/orgs/org/competitions/cup/encounters/game?view=player",
    ],
    ["/orgs/org/competitions/cup/team", "/orgs/org/competitions/cup/team?view=player"],
    ["/roster-invitations/accept/demo", "/roster-invitations/accept/demo"],
  ])("opens %s in the player flow", (path, expected) => {
    expect(redirectSystemPath({ path, initial: true })).toBe(expected);
  });
});
