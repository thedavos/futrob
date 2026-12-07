import { describe, expect, it } from "vite-plus/test";
import { unwrapErr } from "@futrob/test-support";
import { asActorId, asOrganizationId, type AuthorizationPort } from "@futrob/shared-kernel";
import type {
  AuthorizationAuditRepository,
  PlatformRoleRepository,
} from "../../domain/ports/access-grant.repository.ts";
import { createOrgTestHarness, organizationFixture } from "../test-harness.ts";
import { ChangeOrganizationRoleUseCase, RevokeSuperuserUseCase } from "./manage-roles.use-case.ts";

const authorization: AuthorizationPort = {
  decide: async (request) => ({ ...request, allowed: true, reason: "allowed" }),
  getEffectiveAccess: async (input) => ({ ...input, roles: [], permissions: [] }),
};

describe("role escalation guards", () => {
  it("protects the last organizer", async () => {
    const harness = createOrgTestHarness();
    const organizationId = asOrganizationId("org-1");
    const organizerId = asActorId("organizer-1");
    harness.organizations.byId.set(
      organizationId,
      organizationFixture({
        id: organizationId,
        name: "Org",
        createdAt: harness.clock.now(),
        createdByActorId: organizerId,
      }),
    );
    await harness.memberships.add({
      organizationId,
      actorId: organizerId,
      role: "organizer",
      createdAt: harness.clock.now(),
    });
    const useCase = new ChangeOrganizationRoleUseCase({
      authorization,
      audit: auditRepository(),
      clock: harness.clock,
      ids: harness.ids,
      memberships: harness.memberships,
      staffSeats: harness.staffSeats,
      staffSeatHolders: harness.staffSeatHolders,
      roleCapabilities: { permissionsForRole: () => ["organizations.read"] },
      transaction: { runInTransaction: async (operation) => operation() },
      mutationLock: { runWithActors: async (_org, _actors, operation) => operation() },
    });

    const result = await useCase.execute({
      actorId: organizerId,
      organizationId,
      targetActorId: organizerId,
      role: "member",
    });

    expect(unwrapErr(result).code).toBe("authorization.last_organizer");
  });

  it("refuses to demote the only organizer who still administers when the other is denied", async () => {
    const harness = createOrgTestHarness();
    const organizationId = asOrganizationId("org-1");
    const denied = asActorId("organizer-denied");
    const administrator = asActorId("organizer-admin");
    for (const actorId of [denied, administrator]) {
      await harness.memberships.add({
        organizationId,
        actorId,
        role: "organizer",
        createdAt: harness.clock.now(),
      });
    }
    // An explicit deny of grant management on one organizer, as an access grant would apply.
    const withDeny: AuthorizationPort = {
      decide: async (request) => {
        const allowed = !(
          request.actorId === denied && request.permission === "authorization.grants.manage"
        );
        return { ...request, allowed, reason: allowed ? "allowed" : "denied" };
      },
      getEffectiveAccess: async (input) => ({ ...input, roles: [], permissions: [] }),
    };
    const demote = (targetActorId: typeof denied) =>
      new ChangeOrganizationRoleUseCase({
        authorization: withDeny,
        audit: auditRepository(),
        clock: harness.clock,
        ids: harness.ids,
        memberships: harness.memberships,
        staffSeats: harness.staffSeats,
        staffSeatHolders: harness.staffSeatHolders,
        roleCapabilities: { permissionsForRole: () => ["organizations.read"] },
        transaction: { runInTransaction: async (operation) => operation() },
        mutationLock: { runWithActors: async (_org, _actors, operation) => operation() },
      }).execute({ actorId: administrator, organizationId, targetActorId, role: "member" });

    expect(unwrapErr(await demote(administrator)).code).toBe("authorization.last_organizer");
    expect((await harness.memberships.findByOrgAndActor(organizationId, administrator))?.role).toBe(
      "organizer",
    );
    expect((await demote(denied)).isOk()).toBe(true);
  });

  it("protects the last superuser and rejects a missing assignment", async () => {
    const first = asActorId("super-1");
    const roles = platformRoles(first);
    const useCase = new RevokeSuperuserUseCase({
      authorization,
      audit: auditRepository(),
      clock: { now: () => new Date("2026-08-07T00:00:00.000Z") },
      ids: { generate: () => "audit-1" },
      platformRoles: roles,
      transaction: { runInTransaction: async (operation) => operation() },
      mutationLock: { runWithActors: async (_org, _actors, operation) => operation() },
    });

    const missing = await useCase.execute({ actorId: first, targetActorId: asActorId("missing") });
    const last = await useCase.execute({ actorId: first, targetActorId: first });

    expect(unwrapErr(missing).code).toBe("authorization.platform_role_not_found");
    expect(unwrapErr(last).code).toBe("authorization.last_superuser");
  });

  it("cannot promote a role with capabilities the manager does not hold", async () => {
    const harness = createOrgTestHarness();
    const organizationId = asOrganizationId("org-1");
    const managerId = asActorId("manager-1");
    const memberId = asActorId("member-1");
    await harness.memberships.add({
      organizationId,
      actorId: memberId,
      role: "member",
      createdAt: harness.clock.now(),
    });
    const limitedAuthorization: AuthorizationPort = {
      decide: async (request) => ({
        ...request,
        allowed:
          request.permission === "authorization.roles.manage" ||
          request.permission === "organizations.read",
        reason:
          request.permission === "authorization.roles.manage" ||
          request.permission === "organizations.read"
            ? "allowed"
            : "denied",
      }),
      getEffectiveAccess: async (input) => ({ ...input, roles: [], permissions: [] }),
    };
    const result = await new ChangeOrganizationRoleUseCase({
      authorization: limitedAuthorization,
      audit: auditRepository(),
      clock: harness.clock,
      ids: harness.ids,
      memberships: harness.memberships,
      staffSeats: harness.staffSeats,
      staffSeatHolders: harness.staffSeatHolders,
      roleCapabilities: {
        permissionsForRole: () => ["organizations.read", "teams.update"],
      },
      transaction: { runInTransaction: async (operation) => operation() },
      mutationLock: { runWithActors: async (_org, _actors, operation) => operation() },
    }).execute({
      actorId: managerId,
      organizationId,
      targetActorId: memberId,
      role: "organizer",
    });

    expect(unwrapErr(result).code).toBe("authorization.forbidden");
    expect(await harness.memberships.findByOrgAndActor(organizationId, memberId)).toMatchObject({
      role: "member",
    });
  });

  it("cannot demote a member whose current role exceeds the manager's authority", async () => {
    const harness = createOrgTestHarness();
    const organizationId = asOrganizationId("org-1");
    const managerId = asActorId("manager-1");
    const organizerId = asActorId("organizer-1");
    await harness.memberships.add({
      organizationId,
      actorId: organizerId,
      role: "organizer",
      createdAt: harness.clock.now(),
    });
    await harness.memberships.add({
      organizationId,
      actorId: asActorId("organizer-2"),
      role: "organizer",
      createdAt: harness.clock.now(),
    });
    const delegated = new Set(["authorization.roles.manage", "organizations.read"]);
    const delegatedAuthorization: AuthorizationPort = {
      decide: async (request) => ({
        ...request,
        allowed: delegated.has(request.permission),
        reason: delegated.has(request.permission) ? "allowed" : "denied",
      }),
      getEffectiveAccess: async (input) => ({ ...input, roles: [], permissions: [] }),
    };
    const result = await new ChangeOrganizationRoleUseCase({
      authorization: delegatedAuthorization,
      audit: auditRepository(),
      clock: harness.clock,
      ids: harness.ids,
      memberships: harness.memberships,
      staffSeats: harness.staffSeats,
      staffSeatHolders: harness.staffSeatHolders,
      roleCapabilities: {
        permissionsForRole: (role) =>
          role === "organizer"
            ? ["organizations.read", "organizations.update"]
            : ["organizations.read"],
      },
      transaction: { runInTransaction: async (operation) => operation() },
      mutationLock: { runWithActors: async (_org, _actors, operation) => operation() },
    }).execute({
      actorId: managerId,
      organizationId,
      targetActorId: organizerId,
      role: "member",
    });

    expect(unwrapErr(result)).toMatchObject({
      code: "authorization.forbidden",
      permission: "organizations.update",
    });
    expect(await harness.memberships.findByOrgAndActor(organizationId, organizerId)).toMatchObject({
      role: "organizer",
    });
  });
});

function auditRepository(): AuthorizationAuditRepository {
  return {
    append: async () => undefined,
    listByOrganization: async () => [],
  };
}

function platformRoles(actorId: ReturnType<typeof asActorId>): PlatformRoleRepository {
  const assignment = {
    actorId,
    role: "superuser" as const,
    assignedByActorId: actorId,
    createdAt: new Date("2026-08-07T00:00:00.000Z"),
  };
  return {
    findSuperuser: async (requested) => (requested === actorId ? assignment : null),
    listSuperusersAmong: async (actorIds) => (actorIds.includes(actorId) ? [assignment] : []),
    countSuperusers: async () => 1,
    assignInitialSuperuserIfEmpty: async () => null,
    assignSuperuser: async (value) => value,
    revokeSuperuser: async () => true,
    revokeSuperuserProtectingLast: async (requested) =>
      requested === actorId ? "last-superuser" : "not-found",
  };
}

describe("staff seats", () => {
  it("refuses a promotion past the plan's staff seats and allows it after an upgrade", async () => {
    const harness = createOrgTestHarness();
    const organizationId = asOrganizationId("org-1");
    const organizerId = asActorId("organizer-1");
    const memberId = asActorId("member-1");
    for (const [actorId, role] of [
      [organizerId, "organizer"],
      [asActorId("staff-1"), "staff"],
      [memberId, "member"],
    ] as const) {
      await harness.memberships.add({
        organizationId,
        actorId,
        role,
        createdAt: harness.clock.now(),
      });
    }
    harness.setStaffSeatLimit(2);
    const useCase = new ChangeOrganizationRoleUseCase({
      authorization,
      audit: auditRepository(),
      clock: harness.clock,
      ids: harness.ids,
      memberships: harness.memberships,
      staffSeats: harness.staffSeats,
      staffSeatHolders: harness.staffSeatHolders,
      roleCapabilities: { permissionsForRole: () => ["organizations.read"] },
      transaction: { runInTransaction: async (operation) => operation() },
      mutationLock: { runWithActors: async (_org, _actors, operation) => operation() },
    });
    const promote = {
      actorId: organizerId,
      organizationId,
      targetActorId: memberId,
      role: "staff" as const,
    };

    expect(unwrapErr(await useCase.execute(promote))).toMatchObject({
      code: "organizations.staff_limit_reached",
      max: 2,
    });

    harness.setStaffSeatLimit(10);
    expect((await useCase.execute(promote)).isOk()).toBe(true);
  });

  it("counts competition-only staff toward the seats and lets them become organization staff", async () => {
    const harness = createOrgTestHarness();
    const organizationId = asOrganizationId("org-1");
    const organizerId = asActorId("organizer-1");
    const refereeId = asActorId("referee-1");
    const memberId = asActorId("member-1");
    for (const [actorId, role] of [
      [organizerId, "organizer"],
      [refereeId, "member"],
      [memberId, "member"],
    ] as const) {
      await harness.memberships.add({
        organizationId,
        actorId,
        role,
        createdAt: harness.clock.now(),
      });
    }
    harness.addCompetitionStaff(organizationId, refereeId);
    harness.setStaffSeatLimit(2);
    const useCase = new ChangeOrganizationRoleUseCase({
      authorization,
      audit: auditRepository(),
      clock: harness.clock,
      ids: harness.ids,
      memberships: harness.memberships,
      staffSeats: harness.staffSeats,
      staffSeatHolders: harness.staffSeatHolders,
      roleCapabilities: { permissionsForRole: () => ["organizations.read"] },
      transaction: { runInTransaction: async (operation) => operation() },
      mutationLock: { runWithActors: async (_org, _actors, operation) => operation() },
    });
    const promote = (targetActorId: typeof memberId) =>
      useCase.execute({ actorId: organizerId, organizationId, targetActorId, role: "staff" });

    expect(unwrapErr(await promote(memberId)).code).toBe("organizations.staff_limit_reached");
    expect((await promote(refereeId)).isOk()).toBe(true);
  });
});
