import type { EffectiveAccessDto } from "@futrob/api-contracts";
import { BILLING_PERMISSION } from "@futrob/billing";
import { SHELL_PERMISSIONS, allowedPermissionSet } from "@/context/permissions.ts";
import { describe, expect, it } from "vite-plus/test";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { RESULT_PERMISSION } from "@futrob/results";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { STATISTICS_PERMISSION } from "@futrob/statistics";
import { TEAM_PERMISSION } from "@futrob/teams";
import { createTranslator } from "@/shared/presentation/i18n/translate.ts";
import {
  accountNavItems,
  contextNavFor,
  generalNavFor,
  resolveActiveNavHref,
} from "./nav-registry.ts";
import { WORKSPACE_SELECTION_KIND } from "./workspace-selection.ts";

describe("generalNavFor", () => {
  it("uses the active locale for personal navigation and the account menu", () => {
    const english = createTranslator("en");
    const personal = generalNavFor({ kind: WORKSPACE_SELECTION_KIND.personal }, undefined, english);
    expect(personal.items.map((item) => item.label)).toEqual([
      "Home",
      "Competitions",
      "Game data",
      "My matches",
      "My statistics",
      "Invitations",
      "Activity",
    ]);
    expect(personal.items.find((item) => item.id === "activity")).toMatchObject({
      href: "/player/activity",
      icon: "activity",
    });
    expect(accountNavItems(english).map((item) => item.label)).toEqual([
      "Profile",
      "Settings",
      "Terms of service",
      "Privacy policy",
      "Refunds",
    ]);
    expect(accountNavItems().map((item) => item.label)).toContain("Perfil");
  });

  it("filters organization items by effective permissions only", () => {
    const section = generalNavFor(
      {
        kind: WORKSPACE_SELECTION_KIND.organization,
        organizationId: "org-1",
        label: "Org",
      },
      new Set([ORGANIZATION_PERMISSION.read, COMPETITION_PERMISSION.read]),
    );
    expect(section.items.map((item) => item.id)).toEqual(["home", "competitions"]);
  });

  it("links the organization activity feed to actors who review results", () => {
    const organization = {
      kind: WORKSPACE_SELECTION_KIND.organization,
      organizationId: "org-1",
      label: "Org",
    } as const;
    const reviewer = generalNavFor(
      organization,
      new Set([ORGANIZATION_PERMISSION.read, RESULT_PERMISSION.resultApprove]),
    );
    expect(reviewer.items.find((item) => item.id === "activity")).toMatchObject({
      href: "/orgs/org-1/activity",
      icon: "activity",
    });
    const member = generalNavFor(organization, new Set([ORGANIZATION_PERMISSION.read]));
    expect(member.items.map((item) => item.id)).not.toContain("activity");
  });

  it("hides privileged organization items while capabilities are empty", () => {
    const section = generalNavFor(
      {
        kind: WORKSPACE_SELECTION_KIND.organization,
        organizationId: "org-1",
      },
      new Set(),
    );
    expect(section.items).toEqual([]);
  });
});

describe("organization navigation", () => {
  it("never lists the retired players or invitations pages, even with every permission", () => {
    const section = generalNavFor(
      { kind: WORKSPACE_SELECTION_KIND.organization, organizationId: "org-1" },
      new Set([
        ORGANIZATION_PERMISSION.read,
        ORGANIZATION_PERMISSION.membershipsRead,
        ORGANIZATION_PERMISSION.invitationsManage,
        TEAM_PERMISSION.read,
        TEAM_PERMISSION.rosterRead,
      ]),
    );
    const hrefs = section.items.map((item) => item.href);
    expect(hrefs).toContain("/orgs/org-1/settings/members");
    expect(hrefs).not.toContain("/orgs/org-1/players");
    expect(hrefs).not.toContain("/orgs/org-1/invitations");
  });
});

describe("contextNavFor", () => {
  it("uses personal competition nav without competitions.update", () => {
    const section = contextNavFor(
      {
        kind: WORKSPACE_SELECTION_KIND.competition,
        competitionId: "c1",
        organizationId: "org-1",
      },
      new Set([TEAM_PERMISSION.read, COMPETITION_PERMISSION.read]),
    );
    expect(section.items.map((item) => item.id)).toEqual(["overview", "matches", "team"]);
  });

  it("uses operator competition nav when competitions.update is allowed", () => {
    const section = contextNavFor(
      {
        kind: WORKSPACE_SELECTION_KIND.competition,
        competitionId: "c1",
        organizationId: "org-1",
      },
      new Set([COMPETITION_PERMISSION.update, COMPETITION_PERMISSION.read, TEAM_PERMISSION.read]),
    );
    expect(section.items.map((item) => item.id)).toContain("fixture");
    expect(section.items.map((item) => item.id)).not.toContain("team");
    expect(section.items.map((item) => item.id)).not.toContain("analytics");
  });

  it("keeps operator team stats between rankings and performance with statistics access", () => {
    const competition = {
      kind: WORKSPACE_SELECTION_KIND.competition,
      organizationId: "org-1",
      competitionId: "c1",
    } as const;
    const permissions = new Set([COMPETITION_PERMISSION.read, COMPETITION_PERMISSION.update]);
    expect(contextNavFor(competition, permissions).items.map((item) => item.id)).not.toContain(
      "stats",
    );
    const { items } = contextNavFor(
      competition,
      new Set([...permissions, STATISTICS_PERMISSION.read]),
    );
    const index = items.findIndex((item) => item.id === "stats");
    expect(items.slice(index - 1, index + 2).map((item) => item.id)).toEqual([
      "rankings",
      "stats",
      "team-performance",
    ]);
    const href = "/orgs/org-1/competitions/c1/stats";
    expect(items[index]).toMatchObject({
      href,
      label: "Estadísticas de equipos",
      icon: "statistics",
    });
    expect(resolveActiveNavHref(href, items)).toBe(href);
  });

  it("links a competition's reviewers to its own activity feed, even without organization access", () => {
    const competition = {
      kind: WORKSPACE_SELECTION_KIND.competition,
      competitionId: "c1",
      organizationId: "org-1",
    } as const;
    const reviewer = contextNavFor(
      competition,
      new Set([
        COMPETITION_PERMISSION.read,
        COMPETITION_PERMISSION.sanctionsRead,
        RESULT_PERMISSION.resultApprove,
      ]),
    );
    expect(reviewer.items.find((item) => item.id === "activity")).toMatchObject({
      href: "/orgs/org-1/competitions/c1/activity",
      icon: "activity",
    });
    const viewer = contextNavFor(
      competition,
      new Set([COMPETITION_PERMISSION.read, COMPETITION_PERMISSION.sanctionsRead]),
    );
    expect(viewer.items.map((item) => item.id)).not.toContain("activity");
  });

  it("adds roster management pages for captains", () => {
    const section = contextNavFor(
      {
        kind: WORKSPACE_SELECTION_KIND.competition,
        competitionId: "c1",
        organizationId: "org-1",
      },
      new Set([
        TEAM_PERMISSION.read,
        TEAM_PERMISSION.rosterManage,
        TEAM_PERMISSION.invitationsManage,
        COMPETITION_PERMISSION.read,
      ]),
    );
    expect(section.items.map((item) => item.href)).toEqual([
      "/orgs/org-1/competitions/c1",
      "/orgs/org-1/competitions/c1/matches",
      "/orgs/org-1/competitions/c1/team",
      "/orgs/org-1/competitions/c1/team/roster",
      "/orgs/org-1/competitions/c1/team/invitations",
    ]);
  });

  it("keeps every competition page navigable", () => {
    const player = contextNavFor({
      kind: WORKSPACE_SELECTION_KIND.competition,
      competitionId: "c1",
      organizationId: null,
    });
    const operator = contextNavFor(
      {
        kind: WORKSPACE_SELECTION_KIND.competition,
        competitionId: "c1",
        organizationId: "org-1",
      },
      new Set([COMPETITION_PERMISSION.update, COMPETITION_PERMISSION.read, TEAM_PERMISSION.read]),
    );
    expect(player.items[0]?.href).toBe("/player/competitions/c1");
    expect([...player.items, ...operator.items].filter((item) => item.stub)).toEqual([]);
  });

  it("lists disputes only for actors who can approve results", () => {
    const competition = {
      kind: WORKSPACE_SELECTION_KIND.competition,
      competitionId: "c1",
      organizationId: "org-1",
    } as const;
    const editor = contextNavFor(
      competition,
      new Set([COMPETITION_PERMISSION.update, COMPETITION_PERMISSION.read]),
    );
    const approver = contextNavFor(
      competition,
      new Set([
        COMPETITION_PERMISSION.update,
        COMPETITION_PERMISSION.read,
        RESULT_PERMISSION.resultApprove,
      ]),
    );

    expect(editor.items.map((item) => item.id)).not.toContain("disputes");
    expect(approver.items.find((item) => item.id === "disputes")).toMatchObject({
      href: "/orgs/org-1/competitions/c1/disputes",
    });
  });

  it("hides Mi equipo without teams.read and Estadísticas without statistics.read", () => {
    const playerOnly = contextNavFor(
      {
        kind: WORKSPACE_SELECTION_KIND.competition,
        competitionId: "c1",
        organizationId: "org-1",
      },
      new Set([COMPETITION_PERMISSION.read]),
    );
    expect(playerOnly.items.map((item) => item.id)).toEqual(["overview", "matches"]);

    const withStats = contextNavFor(
      {
        kind: WORKSPACE_SELECTION_KIND.competition,
        competitionId: "c1",
        organizationId: "org-1",
      },
      new Set([COMPETITION_PERMISSION.read, STATISTICS_PERMISSION.read]),
    );
    expect(withStats.items.map((item) => item.id)).toEqual([
      "overview",
      "matches",
      "stats",
      "team-performance",
    ]);
  });
});

describe("plan navigation from shell bootstrap permissions", () => {
  const selection = {
    kind: WORKSPACE_SELECTION_KIND.organization,
    organizationId: "org-1",
  } as const;
  const effectiveAccess = (role: string, billingAllowed: boolean): EffectiveAccessDto => ({
    actorId: "actor-1",
    scope: { organizationId: "org-1" },
    roles: [{ scopeType: "organization", scopeId: "org-1", role }],
    permissions: SHELL_PERMISSIONS.map((permission) => ({
      permission,
      allowed: permission === BILLING_PERMISSION.read && billingAllowed,
      decidedAt: "organization",
    })),
  });
  it.each(["organizer", "staff"])(
    "shows Plan y uso for an authorized %s using the actual probes",
    (role) => {
      const permissions = allowedPermissionSet(effectiveAccess(role, true));
      expect(
        generalNavFor(selection, permissions).items.find((item) => item.id === "plan"),
      ).toMatchObject({
        href: "/orgs/org-1/settings/plan",
      });
    },
  );
  it("hides Plan y uso when billing.read is denied", () => {
    const permissions = allowedPermissionSet(effectiveAccess("staff", false));
    expect(generalNavFor(selection, permissions).items.map((item) => item.id)).not.toContain(
      "plan",
    );
  });
});

describe("sanctions navigation from shell bootstrap permissions", () => {
  it("lets a sanctions reader reach the page without competition editing access", () => {
    const section = contextNavFor(
      {
        kind: WORKSPACE_SELECTION_KIND.competition,
        organizationId: "org-1",
        competitionId: "competition-1",
      },
      new Set([COMPETITION_PERMISSION.sanctionsRead]),
    );

    expect(section.items.map((item) => item.id)).toEqual(["sanctions"]);
  });

  it.each([true, false])("follows the sanctions read decision %s", (canRead) => {
    const access: EffectiveAccessDto = {
      actorId: "actor-1",
      scope: { organizationId: "org-1", competitionId: "competition-1" },
      roles: [],
      permissions: SHELL_PERMISSIONS.map((permission) => ({
        permission,
        allowed: permission === COMPETITION_PERMISSION.sanctionsRead ? canRead : true,
        decidedAt: "competition",
      })),
    };
    const items = contextNavFor(
      {
        kind: WORKSPACE_SELECTION_KIND.competition,
        organizationId: "org-1",
        competitionId: "competition-1",
      },
      allowedPermissionSet(access),
    ).items;
    const href = "/orgs/org-1/competitions/competition-1/sanctions";

    expect(items.some((item) => item.href === href)).toBe(canRead);
    if (canRead) expect(resolveActiveNavHref(href, items)).toBe(href);
  });
});

describe("audit navigation from effective access", () => {
  it.each([true, false])("follows the audit-read decision %s in both contexts", (allowed) => {
    const access: EffectiveAccessDto = {
      actorId: "actor-1",
      scope: { organizationId: "org-1", competitionId: "competition-1" },
      roles: [],
      permissions: SHELL_PERMISSIONS.map((permission) => ({
        permission,
        allowed: permission === ORGANIZATION_PERMISSION.auditTrailRead && allowed,
        decidedAt: "organization",
      })),
    };
    const permissions = allowedPermissionSet(access);
    const organizationItems = generalNavFor(
      { kind: WORKSPACE_SELECTION_KIND.organization, organizationId: "org-1" },
      permissions,
    ).items;
    const competitionItems = contextNavFor(
      {
        kind: WORKSPACE_SELECTION_KIND.competition,
        organizationId: "org-1",
        competitionId: "competition-1",
      },
      permissions,
    ).items;
    expect(organizationItems.some((item) => item.href === "/orgs/org-1/settings/audit")).toBe(
      allowed,
    );
    expect(
      competitionItems.some((item) => item.href === "/orgs/org-1/competitions/competition-1/audit"),
    ).toBe(allowed);
    if (allowed) expect(competitionItems.map((item) => item.id)).toEqual(["audit"]);
  });
});
