import { describe, expect, it, vi } from "vite-plus/test";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { STATISTICS_PERMISSION } from "@futrob/statistics";
import {
  asActorId,
  asCompetitionId,
  asTeamId,
  type AuthorizationScope,
} from "@futrob/shared-kernel";
import { TEAM_PERMISSION } from "@futrob/teams";
import type { Pool } from "pg";
import { runInPgReadSnapshot } from "@/adapters/persistence/pg-transaction.ts";
import { runWithAuthorizationRequestMemo } from "@/context/authorization-request-memo.ts";
import { createRbacMatrixFixture, RBAC_MATRIX_NOW } from "./rbac-matrix.fixture.ts";
import { openAuthorizationRequestMemo } from "./scope-resolution-memo.ts";

describe("ContextualAuthorizationAdapter", () => {
  it("allows any authenticated actor to read only their own statistics at platform scope", async () => {
    const fixture = await createRbacMatrixFixture();

    const decision = await fixture.authorization.decide({
      actorId: fixture.actors.outsider,
      permission: STATISTICS_PERMISSION.readOwn,
      scope: fixture.scope("platform"),
    });
    await fixture.grants.upsert({
      id: "deny-own-statistics",
      organizationId: null,
      actorId: fixture.actors.outsider,
      permission: STATISTICS_PERMISSION.readOwn,
      effect: "deny",
      scopeType: "platform",
      scopeId: "platform",
      grantedByActorId: fixture.actors.superuser,
      reason: null,
      createdAt: RBAC_MATRIX_NOW,
      updatedAt: RBAC_MATRIX_NOW,
    });
    const denied = await fixture.authorization.decide({
      actorId: fixture.actors.outsider,
      permission: STATISTICS_PERMISSION.readOwn,
      scope: fixture.scope("platform"),
    });

    expect(decision.allowed).toBe(true);
    expect(denied.allowed).toBe(false);
  });

  it("isolates organization authority from another tenant", async () => {
    const fixture = await createRbacMatrixFixture();
    const own = await fixture.authorization.decide({
      actorId: fixture.actors.organizer,
      permission: COMPETITION_PERMISSION.update,
      scope: fixture.scope("orgA.compA"),
    });
    const otherTenant = await fixture.authorization.decide({
      actorId: fixture.actors.organizer,
      permission: COMPETITION_PERMISSION.update,
      scope: fixture.scope("orgB.compB"),
    });
    expect(own.allowed).toBe(true);
    expect(otherTenant.allowed).toBe(false);
  });

  it("resolves every organization and platform role bundle", async () => {
    const fixture = await createRbacMatrixFixture();
    const scope = fixture.scope("orgA.compA");
    const [organizer, staff, member, superuser] = await Promise.all([
      fixture.authorization.decide({
        actorId: fixture.actors.organizer,
        permission: COMPETITION_PERMISSION.update,
        scope,
      }),
      fixture.authorization.decide({
        actorId: fixture.actors.organizationStaff,
        permission: COMPETITION_PERMISSION.update,
        scope,
      }),
      fixture.authorization.decide({
        actorId: fixture.actors.organizationMember,
        permission: COMPETITION_PERMISSION.update,
        scope,
      }),
      fixture.authorization.decide({
        actorId: fixture.actors.superuser,
        permission: COMPETITION_PERMISSION.update,
        scope: fixture.scope("orgB.compB"),
      }),
    ]);
    expect([organizer.allowed, staff.allowed, member.allowed, superuser.allowed]).toEqual([
      true,
      true,
      false,
      true,
    ]);
  });

  it("resolves staff, captain and player competition bundles", async () => {
    const fixture = await createRbacMatrixFixture();
    const scope = fixture.scope("orgA.compA");
    for (const actorId of [
      fixture.actors.competitionStaff,
      fixture.actors.competitionCaptain,
      fixture.actors.competitionPlayer,
    ]) {
      const read = await fixture.authorization.decide({
        actorId,
        permission: COMPETITION_PERMISSION.read,
        scope,
      });
      expect(read.allowed).toBe(true);
    }
    for (const actorId of [fixture.actors.competitionCaptain, fixture.actors.competitionPlayer]) {
      const update = await fixture.authorization.decide({
        actorId,
        permission: COMPETITION_PERMISSION.update,
        scope,
      });
      expect(update.allowed).toBe(false);
    }
  });

  it("resolves captain, vice captain and player roster bundles", async () => {
    const fixture = await createRbacMatrixFixture();
    const scope = fixture.scope("orgA.compA.teamA");
    const captain = await fixture.authorization.decide({
      actorId: fixture.actors.rosterCaptain,
      permission: TEAM_PERMISSION.rosterRolesManage,
      scope,
    });
    const vice = await fixture.authorization.decide({
      actorId: fixture.actors.viceCaptain,
      permission: TEAM_PERMISSION.rosterManage,
      scope,
    });
    const viceRoles = await fixture.authorization.decide({
      actorId: fixture.actors.viceCaptain,
      permission: TEAM_PERMISSION.rosterRolesManage,
      scope,
    });
    const playerAllowed = await Promise.all(
      [TEAM_PERMISSION.read, TEAM_PERMISSION.rosterRead].map((permission) =>
        fixture.authorization.decide({
          actorId: fixture.actors.rosterPlayer,
          permission,
          scope,
        }),
      ),
    );
    const playerDenied = await Promise.all(
      [
        TEAM_PERMISSION.rosterManage,
        TEAM_PERMISSION.rosterRolesManage,
        TEAM_PERMISSION.invitationsManage,
        TEAM_PERMISSION.externalClubManage,
      ].map((permission) =>
        fixture.authorization.decide({
          actorId: fixture.actors.rosterPlayer,
          permission,
          scope,
        }),
      ),
    );
    expect([captain.allowed, vice.allowed, viceRoles.allowed]).toEqual([true, true, false]);
    expect(playerAllowed.map((decision) => decision.allowed)).toEqual([true, true]);
    expect(playerDenied.map((decision) => decision.allowed)).toEqual([false, false, false, false]);
  });

  it("lets a roster-only player rediscover its competition but not a sibling", async () => {
    const fixture = await createRbacMatrixFixture();
    const own = await fixture.authorization.decide({
      actorId: fixture.actors.rosterPlayer,
      permission: COMPETITION_PERMISSION.read,
      scope: fixture.scope("orgA.compA"),
    });
    const sibling = await fixture.authorization.decide({
      actorId: fixture.actors.rosterPlayer,
      permission: COMPETITION_PERMISSION.read,
      scope: fixture.scope("orgA.compSibling"),
    });
    expect(own.allowed).toBe(true);
    expect(sibling.allowed).toBe(false);
  });

  it("keeps competition staff inside its competition", async () => {
    const fixture = await createRbacMatrixFixture();
    const own = await fixture.authorization.decide({
      actorId: fixture.actors.competitionStaff,
      permission: COMPETITION_PERMISSION.update,
      scope: fixture.scope("orgA.compA"),
    });
    const sibling = await fixture.authorization.decide({
      actorId: fixture.actors.competitionStaff,
      permission: COMPETITION_PERMISSION.update,
      scope: fixture.scope("orgA.compSibling"),
    });
    expect(own.allowed).toBe(true);
    expect(sibling.allowed).toBe(false);
  });

  it("allows a captain to manage only its roster Team", async () => {
    const fixture = await createRbacMatrixFixture();
    const ownTeam = await fixture.authorization.decide({
      actorId: fixture.actors.rosterCaptain,
      permission: TEAM_PERMISSION.rosterManage,
      scope: fixture.scope("orgA.compA.teamA"),
    });
    const rival = await fixture.authorization.decide({
      actorId: fixture.actors.rosterCaptain,
      permission: TEAM_PERMISSION.rosterManage,
      scope: fixture.scope("orgA.compA.teamRival"),
    });
    expect(ownTeam.allowed).toBe(true);
    expect(rival.allowed).toBe(false);
  });

  it("allows Team operations before entry approval without granting encounter authority", async () => {
    const fixture = await createRbacMatrixFixture();
    const entry = await fixture.entries.findByCompetitionAndTeam(
      fixture.ids.orgA,
      fixture.ids.compA,
      fixture.ids.teamA,
    );
    expect(entry).not.toBeNull();
    await fixture.entries.save({ ...entry!, status: "pending" });

    const competitionRead = await fixture.authorization.decide({
      actorId: fixture.actors.rosterCaptain,
      permission: COMPETITION_PERMISSION.participantsRead,
      scope: fixture.scope("orgA.compA"),
    });
    const rosterRead = await fixture.authorization.decide({
      actorId: fixture.actors.rosterCaptain,
      permission: TEAM_PERMISSION.rosterRead,
      scope: fixture.scope("orgA.compA.teamA"),
    });
    const officialSelection = await fixture.authorization.decide({
      actorId: fixture.actors.rosterCaptain,
      permission: "encounters.official-selection.propose",
      scope: fixture.scope("orgA.compA.teamA.encounter"),
    });

    expect(competitionRead.allowed).toBe(true);
    expect(rosterRead.allowed).toBe(true);
    expect(officialSelection.allowed).toBe(false);
  });

  it("keeps rejected-entry roster reads without write or encounter authority", async () => {
    const fixture = await createRbacMatrixFixture();
    const entry = await fixture.entries.findByCompetitionAndTeam(
      fixture.ids.orgA,
      fixture.ids.compA,
      fixture.ids.teamA,
    );
    expect(entry).not.toBeNull();
    await fixture.entries.save({ ...entry!, status: "rejected" });

    const rosterRead = await fixture.authorization.decide({
      actorId: fixture.actors.rosterCaptain,
      permission: TEAM_PERMISSION.rosterRead,
      scope: fixture.scope("orgA.compA.teamA"),
    });
    const rosterManage = await fixture.authorization.decide({
      actorId: fixture.actors.rosterCaptain,
      permission: TEAM_PERMISSION.rosterManage,
      scope: fixture.scope("orgA.compA.teamA"),
    });
    const officialSelection = await fixture.authorization.decide({
      actorId: fixture.actors.rosterCaptain,
      permission: "encounters.official-selection.propose",
      scope: fixture.scope("orgA.compA.teamA.encounter"),
    });

    expect(rosterRead.allowed).toBe(true);
    expect(rosterManage.allowed).toBe(false);
    expect(officialSelection.allowed).toBe(false);
  });

  it("applies deny in the same scope and lets a more-specific allow override it", async () => {
    const fixture = await createRbacMatrixFixture();
    await fixture.grants.upsert({
      id: "deny-org",
      organizationId: fixture.ids.orgA,
      actorId: fixture.actors.organizationStaff,
      permission: COMPETITION_PERMISSION.update,
      effect: "deny",
      scopeType: "organization",
      scopeId: fixture.ids.orgA,
      grantedByActorId: fixture.actors.organizer,
      reason: null,
      createdAt: RBAC_MATRIX_NOW,
      updatedAt: RBAC_MATRIX_NOW,
    });
    const denied = await fixture.authorization.decide({
      actorId: fixture.actors.organizationStaff,
      permission: COMPETITION_PERMISSION.update,
      scope: fixture.scope("orgA.compA"),
    });
    await fixture.grants.upsert({
      id: "allow-comp",
      organizationId: fixture.ids.orgA,
      actorId: fixture.actors.organizationStaff,
      permission: COMPETITION_PERMISSION.update,
      effect: "allow",
      scopeType: "competition",
      scopeId: fixture.ids.compA,
      grantedByActorId: fixture.actors.organizer,
      reason: null,
      createdAt: RBAC_MATRIX_NOW,
      updatedAt: RBAC_MATRIX_NOW,
    });
    const allowed = await fixture.authorization.decide({
      actorId: fixture.actors.organizationStaff,
      permission: COMPETITION_PERMISSION.update,
      scope: fixture.scope("orgA.compA"),
    });
    expect(denied.allowed).toBe(false);
    expect(allowed.allowed).toBe(true);
  });

  it("derives encounter authority only from a participating Team", async () => {
    const fixture = await createRbacMatrixFixture();
    const participant = await fixture.authorization.decide({
      actorId: fixture.actors.rosterCaptain,
      permission: "encounters.official-selection.propose",
      scope: fixture.scope("orgA.compA.encounter"),
    });
    const wrongTeam = await fixture.authorization.decide({
      actorId: fixture.actors.rosterCaptain,
      permission: "encounters.official-selection.propose",
      scope: fixture.scope("orgA.compA.teamB.encounter"),
    });
    expect(participant.allowed).toBe(true);
    expect(wrongTeam.allowed).toBe(false);
    expect(wrongTeam.reason).toBe("scope-mismatch");
  });
});

describe("ContextualAuthorizationAdapter reads", () => {
  function denyRosterRead(fixture: Awaited<ReturnType<typeof createRbacMatrixFixture>>) {
    return fixture.grants.upsert({
      id: "deny-roster-read",
      organizationId: fixture.ids.orgA,
      actorId: fixture.actors.rosterCaptain,
      permission: TEAM_PERMISSION.rosterRead,
      effect: "deny",
      scopeType: "team",
      scopeId: fixture.ids.teamA,
      grantedByActorId: fixture.actors.organizer,
      reason: null,
      createdAt: RBAC_MATRIX_NOW,
      updatedAt: RBAC_MATRIX_NOW,
    });
  }

  it("starts the reads a scope implies together instead of one after another", async () => {
    const fixture = await createRbacMatrixFixture();
    const findProfile = fixture.profiles.findByActor.bind(fixture.profiles);
    const findEntry = fixture.entries.findByCompetitionAndTeam.bind(fixture.entries);
    let releaseProfile: () => void = () => undefined;
    let profileRequested: () => void = () => undefined;
    const profileRead = new Promise<void>((resolve) => {
      profileRequested = resolve;
    });
    let entryReads = 0;
    fixture.profiles.findByActor = async (actorId) => {
      profileRequested();
      await new Promise<void>((resolve) => {
        releaseProfile = resolve;
      });
      return findProfile(actorId);
    };
    fixture.entries.findByCompetitionAndTeam = (...args) => {
      entryReads += 1;
      return findEntry(...args);
    };

    const decision = fixture.authorization.decide({
      actorId: fixture.actors.rosterCaptain,
      permission: TEAM_PERMISSION.rosterRead,
      scope: fixture.scope("orgA.compA.teamA"),
    });
    await profileRead;
    // The Team entry does not wait for the roster, which waits for the profile.
    expect(entryReads).toBe(1);
    releaseProfile();

    await expect(decision).resolves.toMatchObject({ allowed: true });
  });

  const TEAM_PERMISSIONS = [
    TEAM_PERMISSION.read,
    TEAM_PERMISSION.rosterRead,
    TEAM_PERMISSION.rosterManage,
    TEAM_PERMISSION.rosterRolesManage,
  ];

  /** One competition with a Team per case: approved, rejected, without entry, foreign, missing. */
  async function siblingTeamScopes(fixture: Awaited<ReturnType<typeof createRbacMatrixFixture>>) {
    const { orgA, compA, teamA, teamRival, teamB } = fixture.ids;
    const teamIds = ["rejected", "pending", "no-entry"].map((name) => asTeamId(`team-${name}`));
    for (const id of teamIds) {
      await fixture.sources.teams.save({
        id,
        organizationId: orgA,
        name: id,
        createdAt: RBAC_MATRIX_NOW,
        createdByActorId: fixture.actors.organizer,
        creationKey: null,
      });
    }
    for (const status of ["rejected", "pending"] as const) {
      const teamId = asTeamId(`team-${status}`);
      const actorId = asActorId(`captain-${status}`);
      await fixture.entries.save({
        id: `entry-${status}`,
        organizationId: orgA,
        competitionId: compA,
        teamId,
        status,
        createdAt: RBAC_MATRIX_NOW,
        creationKey: null,
      });
      await fixture.profiles.saveIfAbsent({
        id: `profile-${status}`,
        actorId,
        createdAt: RBAC_MATRIX_NOW,
      });
      await fixture.rosters.add({
        id: `roster-${status}`,
        organizationId: orgA,
        competitionId: compA,
        teamId,
        playerProfileId: `profile-${status}`,
        gameAccountId: null,
        role: "captain",
        createdAt: RBAC_MATRIX_NOW,
      });
    }
    return [teamA, teamRival, ...teamIds, teamB, asTeamId("team-missing")].map((teamId) => ({
      organizationId: orgA,
      competitionId: compA,
      teamId,
    }));
  }

  it.each([
    ["listing their entries", true],
    ["without an entry listing", false],
  ])("decides sibling Teams together exactly as one by one, %s", async (_name, listable) => {
    const fixture = await createRbacMatrixFixture();
    const teams = await siblingTeamScopes(fixture);
    if (!listable) Object.assign(fixture.entries, { listByCompetitionAndTeams: undefined });
    const { orgA, orgB, compA, compSibling, teamA, teamRival, encounterId } = fixture.ids;
    const batches = [
      teams,
      [fixture.scope("orgA.compA"), ...teams, ...teams],
      [...teams, fixture.scope("orgA.compA.encounter")],
      [fixture.scope("orgA.compA.encounter"), ...teams.slice(0, 2)],
      teams.map((scope) => ({ ...scope, encounterId })),
      // The Encounter's roster Team is outside the Teams asked about: its entry is read alone.
      [...teams.slice(2), fixture.scope("orgA.compA.encounter")],
      // No shared competition: Teams of two competitions, of two organizations, or of none.
      [...teams, { organizationId: orgA, competitionId: compSibling, teamId: teamA }],
      [...teams, { organizationId: orgB, competitionId: compA, teamId: teamA }],
      [teamA, teamRival].map((teamId) => ({ organizationId: orgA, teamId })),
      [teamA, teamRival].map((teamId) => ({ competitionId: compA, teamId })),
      [teamA, teamRival].map((teamId) => ({
        organizationId: orgA,
        competitionId: asCompetitionId("comp-missing"),
        teamId,
      })),
    ];
    const actorIds = [
      ...Object.values(fixture.actors),
      asActorId("captain-rejected"),
      asActorId("captain-pending"),
    ];

    for (const actorId of actorIds) {
      for (const scopes of batches) {
        for (const permission of TEAM_PERMISSIONS) {
          const together = await fixture.authorization.decideEach({ actorId, permission, scopes });
          const alone = await Promise.all(
            scopes.map((scope) => fixture.authorization.decide({ actorId, permission, scope })),
          );
          expect(together).toEqual(alone);
        }
        const accesses = await fixture.authorization.getEffectiveAccessBatch({
          actorId,
          requests: scopes.map((scope) => ({ scope })),
        });
        expect(accesses).toEqual(
          await Promise.all(
            scopes.map((scope) => fixture.authorization.getEffectiveAccess({ actorId, scope })),
          ),
        );
      }
    }

    const reasons = await fixture.authorization.decideEach({
      actorId: asActorId("captain-rejected"),
      permission: TEAM_PERMISSION.rosterRead,
      scopes: teams,
    });
    expect(reasons.map((decision) => decision.reason)).toEqual([
      "no-assignment",
      "no-assignment",
      "allowed",
      "no-assignment",
      "scope-mismatch",
      "scope-not-found",
      "scope-not-found",
    ]);
  });

  it("reads one roster of a player of several competitions, whose other role stays there", async () => {
    const fixture = await createRbacMatrixFixture();
    const scopes = (await siblingTeamScopes(fixture)).slice(0, 2);
    const { orgA, compA, compSibling, teamA, teamRival } = fixture.ids;
    const actorId = asActorId("two-competitions");
    const { id: playerProfileId } = await fixture.profiles.saveIfAbsent({
      id: "profile-two-competitions",
      actorId,
      createdAt: RBAC_MATRIX_NOW,
    });
    for (const [competitionId, teamId, role] of [
      [compSibling, teamRival, "captain"],
      [compA, teamA, "player"],
    ] as const) {
      await fixture.rosters.add({
        id: `roster-${competitionId}`,
        organizationId: orgA,
        competitionId,
        teamId,
        playerProfileId,
        gameAccountId: null,
        role,
        createdAt: RBAC_MATRIX_NOW,
      });
    }
    const one = vi.spyOn(fixture.rosters, "findByPlayerAndCompetition");
    const all = vi.spyOn(fixture.rosters, "listByPlayerProfile");
    const allowed = async (permission: (typeof TEAM_PERMISSIONS)[number]) =>
      (await fixture.authorization.decideEach({ actorId, permission, scopes })).map(
        (decision) => decision.allowed,
      );

    expect(await allowed(TEAM_PERMISSION.rosterRead)).toEqual([true, false]);
    expect(one.mock.calls).toEqual([[playerProfileId, compA]]);
    expect(all).not.toHaveBeenCalled();
    expect(await allowed(TEAM_PERMISSION.rosterManage)).toEqual([false, false]);
  });

  it("reads the sources of sibling Teams once, however many there are", async () => {
    const fixture = await createRbacMatrixFixture();
    const scopes = await siblingTeamScopes(fixture);
    const { teams, entries, rosters } = fixture.sources;
    const reads = {
      teams: vi.spyOn(teams, "findByIds"),
      team: vi.spyOn(teams, "findById"),
      entries: vi.spyOn(fixture.entries, "listByCompetitionAndTeams"),
      entry: vi.spyOn(entries, "findByCompetitionAndTeam"),
      rosters: vi.spyOn(rosters, "findByPlayerAndCompetition"),
      roster: vi.spyOn(rosters, "findByTeamPlayerCompetition"),
      profileRosters: vi.spyOn(rosters, "listByPlayerProfile"),
    };
    const countReads = async (batch: readonly AuthorizationScope[]) => {
      for (const read of Object.values(reads)) read.mockClear();
      await fixture.authorization.decideEach({
        actorId: fixture.actors.rosterCaptain,
        permission: TEAM_PERMISSION.rosterRead,
        scopes: batch,
      });
      return Object.fromEntries(
        Object.entries(reads).map(([name, read]) => [name, read.mock.calls.length]),
      );
    };

    const once = {
      teams: 1,
      team: 0,
      entries: 1,
      entry: 0,
      rosters: 1,
      roster: 0,
      profileRosters: 0,
    };
    expect(await countReads(scopes.slice(0, 2))).toEqual(once);
    expect(reads.entries.mock.calls[0]?.[2]).toEqual(
      scopes.slice(0, 2).map((scope) => scope.teamId),
    );
    expect(await countReads(scopes)).toEqual(once);
    // Match Center asks about both Teams and their Encounter, whose scope names no Team.
    const encounterScope = fixture.scope("orgA.compA.encounter");
    expect(await countReads([encounterScope, ...scopes.slice(0, 2)])).toEqual(once);
    // One Team alone keeps its indexed point reads.
    expect(await countReads(scopes.slice(0, 1))).toMatchObject({
      teams: 0,
      team: 1,
      entries: 0,
      entry: 1,
      roster: 1,
    });
  });

  it("resolves an (actor, scope) once per request memo and again in the next request", async () => {
    const fixture = await createRbacMatrixFixture();
    const listGrants = fixture.grants.listForActorAndScopes.bind(fixture.grants);
    let grantReads = 0;
    fixture.grants.listForActorAndScopes = (...args) => {
      grantReads += 1;
      return listGrants(...args);
    };
    const scope = fixture.scope("orgA.compA.teamA");
    const readRoster = () =>
      fixture.authorization.decide({
        actorId: fixture.actors.rosterCaptain,
        permission: TEAM_PERMISSION.rosterRead,
        scope,
      });

    const firstRequest = await runWithAuthorizationRequestMemo(async () => {
      const read = await readRoster();
      const access = await fixture.authorization.getEffectiveAccess({
        actorId: fixture.actors.rosterCaptain,
        scope,
        permissions: [TEAM_PERMISSION.rosterRead, TEAM_PERMISSION.rosterManage],
      });
      await denyRosterRead(fixture);
      return { read, access, again: await readRoster() };
    });
    expect(grantReads).toBe(1);
    const nextRequest = await runWithAuthorizationRequestMemo(readRoster);

    expect(firstRequest.read.allowed).toBe(true);
    expect(firstRequest.access.permissions.map((permission) => permission.allowed)).toEqual([
      true,
      true,
    ]);
    expect(firstRequest.again.allowed).toBe(true);
    expect(nextRequest.allowed).toBe(false);
    expect(grantReads).toBe(2);
  });

  it("keeps each actor's authority apart within one request", async () => {
    const fixture = await createRbacMatrixFixture();
    const scope = fixture.scope("orgA.compA.teamA");

    const decisions = await runWithAuthorizationRequestMemo(async () => [
      await fixture.authorization.decide({
        actorId: fixture.actors.rosterCaptain,
        permission: TEAM_PERMISSION.rosterManage,
        scope,
      }),
      await fixture.authorization.decide({
        actorId: fixture.actors.outsider,
        permission: TEAM_PERMISSION.rosterManage,
        scope,
      }),
    ]);

    expect(decisions.map((decision) => decision.allowed)).toEqual([true, false]);
  });

  it("reads for every decision outside a read-only request", async () => {
    const fixture = await createRbacMatrixFixture();
    const scope = fixture.scope("orgA.compA.teamA");

    const before = await fixture.authorization.decide({
      actorId: fixture.actors.rosterCaptain,
      permission: TEAM_PERMISSION.rosterRead,
      scope,
    });
    await denyRosterRead(fixture);
    const after = await fixture.authorization.decide({
      actorId: fixture.actors.rosterCaptain,
      permission: TEAM_PERMISSION.rosterRead,
      scope,
    });

    expect([before.allowed, after.allowed]).toEqual([true, false]);
  });

  it("opens no request memo inside a transaction", async () => {
    const client = { query: async () => ({ rows: [] }), release: () => undefined };
    // Only `connect` and the client's `query`/`release` are used by the snapshot.
    const pool = { connect: async () => client } as unknown as Pool;

    const [outside, inside] = await runWithAuthorizationRequestMemo(async () => [
      openAuthorizationRequestMemo(),
      await runInPgReadSnapshot(pool, async () => openAuthorizationRequestMemo()),
    ]);

    expect(outside).toBeInstanceOf(Map);
    expect(inside).toBeUndefined();
  });

  it("does not keep a failed resolution in the request memo", async () => {
    const fixture = await createRbacMatrixFixture();
    const listGrants = fixture.grants.listForActorAndScopes.bind(fixture.grants);
    let failNext = true;
    fixture.grants.listForActorAndScopes = (...args) => {
      if (failNext) {
        failNext = false;
        return Promise.reject(new Error("connection reset"));
      }
      return listGrants(...args);
    };
    const request = {
      actorId: fixture.actors.rosterCaptain,
      permission: TEAM_PERMISSION.rosterRead,
      scope: fixture.scope("orgA.compA.teamA"),
    };

    await runWithAuthorizationRequestMemo(async () => {
      await expect(fixture.authorization.decide(request)).rejects.toThrow("connection reset");
      await expect(fixture.authorization.decide(request)).resolves.toMatchObject({
        allowed: true,
      });
    });
  });
});
