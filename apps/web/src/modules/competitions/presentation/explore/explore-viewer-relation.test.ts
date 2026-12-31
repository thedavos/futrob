import { describe, expect, it } from "vite-plus/test";
import {
  exploreCompetitionFixture,
  exploreMembershipsFixture,
} from "./explore-competitions.fixtures.ts";
import { exploreDetailContext, exploreViewerRelation } from "./explore-viewer-relation.ts";

describe("exploreViewerRelation", () => {
  it("treats organizer and staff as managers", () => {
    expect(
      exploreViewerRelation({
        organizationId: "org-1",
        competitionId: "c-1",
        memberships: [{ organizationId: "org-1", role: "organizer" }],
        accessibleCompetitions: [],
      }),
    ).toBe("manager");
  });

  it("treats a listed competitor as a participant", () => {
    expect(
      exploreViewerRelation({
        organizationId: "org-1",
        competitionId: "c-1",
        memberships: [{ organizationId: "org-1", role: "member" }],
        accessibleCompetitions: [{ competition: { id: "c-1" }, role: "captain" }],
      }),
    ).toBe("participant");
  });

  it("treats staff of one competition as its manager, not as a competitor", () => {
    const relation = (competitionId: string) =>
      exploreViewerRelation({
        organizationId: "org-1",
        competitionId,
        memberships: [],
        accessibleCompetitions: [{ competition: { id: "c-1" }, role: "staff" }],
      });
    expect(relation("c-1")).toBe("manager");
    expect(relation("c-2")).toBe("visitor");
  });

  it("treats everyone else as a visitor", () => {
    expect(
      exploreViewerRelation({
        organizationId: "org-1",
        competitionId: "c-1",
        memberships: [],
        accessibleCompetitions: [],
      }),
    ).toBe("visitor");
  });
});

describe("competition detail", () => {
  const org = exploreMembershipsFixture("staff").memberships;
  const item = exploreCompetitionFixture();
  it("requires scoped update access regardless of membership and checks the current competition", () => {
    expect(exploreDetailContext(item, org, false, ["other"]).relation).toBe("visitor");
    expect(exploreDetailContext(item, org, false, [item.competition.id]).relation).toBe(
      "participant",
    );
    expect(exploreDetailContext(item, [], true, [item.competition.id]).relation).toBe("manager");
  });
  const logo = { kind: "upload", key: "organization-logos/org-cuervos/crest.webp" } as const;
  const detail = { ...item, organization: { ...item.organization, slug: "nueva-liga", logo } };
  it("shows the current public identity without requiring or granting membership", () => {
    for (const memberships of [[], org]) {
      expect(exploreDetailContext(detail, memberships, false, [])).toEqual({
        relation: "visitor",
        portal: { organizationSlug: "nueva-liga", competitionKey: item.competition.id },
        sharePublic: true,
        logo,
      });
    }
  });
  it("ignores a mismatched organization even with a membership", () => {
    const other = { ...detail, organization: { ...detail.organization, id: "other" } };
    const context = exploreDetailContext(other, org, false, []);
    expect(context.portal).toBeNull();
    expect(context.logo).toBeUndefined();
  });
  it("keeps the logo without promoting a portal during registration", () => {
    const open = exploreCompetitionFixture({ competition: { status: "registration" } });
    expect(
      exploreDetailContext({ ...open, organization: detail.organization }, [], false, []),
    ).toEqual({
      relation: "visitor",
      portal: null,
      sharePublic: false,
      logo,
    });
  });
  it("never guesses another organization's slug or logo", () => {
    const data = exploreDetailContext(item, [{ ...org[0]!, organizationId: "other" }], false, []);
    expect(data.portal).toBeNull();
    expect(data.logo).toBeUndefined();
  });
  it.each(["published", "paused", "finished"] as const)(
    "can open and share a listed %s portal",
    (status) => {
      const data = exploreDetailContext(
        exploreCompetitionFixture({ competition: { status } }),
        org,
        false,
        [],
      );
      expect(data.portal).toEqual({
        organizationSlug: "liga-cuervos",
        competitionKey: item.competition.id,
      });
      expect(data.sharePublic).toBe(true);
    },
  );
  it.each(["registration", "draft", "archived"] as const)(
    "does not offer a %s portal",
    (status) => {
      const data = exploreDetailContext(
        exploreCompetitionFixture({ competition: { status } }),
        org,
        true,
        [],
      );
      expect(data.portal).toBeNull();
      expect(data.sharePublic).toBe(false);
    },
  );
  it("keeps unlisted portal navigation separate from public promotion", () => {
    const data = exploreDetailContext(
      exploreCompetitionFixture({ competition: { exploreListing: "unlisted" } }),
      org,
      true,
      [],
    );
    expect(data.portal).not.toBeNull();
    expect(data.sharePublic).toBe(false);
  });
});
