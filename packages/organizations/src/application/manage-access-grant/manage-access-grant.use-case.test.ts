import { describe, expect, it } from "vite-plus/test";
import { unwrapErr } from "@futrob/test-support";
import {
  asActorId,
  asOrganizationId,
  type ActorId,
  type AuthorizationPort,
  type OrganizationId,
  type Permission,
  type TransactionPort,
} from "@futrob/shared-kernel";
import type { AccessGrant } from "../../domain/entities/access-grant.ts";
import type { OrganizationMembership } from "../../domain/entities/organization-membership.ts";
import type {
  AccessGrantRepository,
  AuthorizationAuditRepository,
} from "../../domain/ports/access-grant.repository.ts";
import { ListMemberAccessGrantsUseCase } from "./list-member-access-grants.use-case.ts";
import {
  DeleteAccessGrantUseCase,
  UpsertAccessGrantUseCase,
} from "./manage-access-grant.use-case.ts";

const actorId = asActorId("organizer-1");
const targetActorId = asActorId("member-1");
const organizationId = asOrganizationId("org-1");
const otherOrganizationId = asOrganizationId("org-2");

describe("contextual access grant management", () => {
  it("rejects a scopeType/scopeId mismatch before persisting", async () => {
    const grants = grantRepository();
    const useCase = new UpsertAccessGrantUseCase(dependencies(grants));

    const result = await useCase.execute({
      actorId,
      targetActorId,
      organizationId,
      permission: "teams.update",
      effect: "allow",
      scopeType: "organization",
      scopeId: "another-org",
      scope: { organizationId },
    });

    expect(unwrapErr(result).code).toBe("authorization.scope_not_found");
    expect(grants.rows.size).toBe(0);
  });

  it("cannot delete a grant by authorizing against a different tenant", async () => {
    const grant: AccessGrant = {
      id: "grant-1",
      organizationId,
      actorId: targetActorId,
      permission: "teams.update",
      effect: "deny",
      scopeType: "organization",
      scopeId: organizationId,
      grantedByActorId: actorId,
      reason: null,
      createdAt: new Date("2026-08-07T00:00:00.000Z"),
      updatedAt: new Date("2026-08-07T00:00:00.000Z"),
    };
    const grants = grantRepository(grant);
    const useCase = new DeleteAccessGrantUseCase(dependencies(grants));

    const result = await useCase.execute({
      actorId,
      grantId: grant.id,
      scope: { organizationId: otherOrganizationId },
    });

    expect(unwrapErr(result).code).toBe("authorization.grant_not_found");
    expect(grants.rows.has(grant.id)).toBe(true);
  });

  it("cannot reuse an existing grant id to change its target identity", async () => {
    const grant: AccessGrant = {
      id: "grant-1",
      organizationId,
      actorId: targetActorId,
      permission: "teams.update",
      effect: "allow",
      scopeType: "organization",
      scopeId: organizationId,
      grantedByActorId: actorId,
      reason: null,
      createdAt: new Date("2026-08-07T00:00:00.000Z"),
      updatedAt: new Date("2026-08-07T00:00:00.000Z"),
    };
    const grants = grantRepository(grant);
    const result = await new UpsertAccessGrantUseCase(dependencies(grants)).execute({
      id: grant.id,
      actorId,
      targetActorId: asActorId("another-member"),
      organizationId,
      permission: grant.permission,
      effect: "deny",
      scopeType: grant.scopeType,
      scopeId: grant.scopeId,
      scope: { organizationId },
    });

    expect(unwrapErr(result).code).toBe("authorization.scope_not_found");
    expect(grants.rows.get(grant.id)).toEqual(grant);
  });

  it("requires authority over the affected permission when deleting a deny", async () => {
    const grant: AccessGrant = {
      id: "grant-1",
      organizationId,
      actorId: targetActorId,
      permission: "teams.update",
      effect: "deny",
      scopeType: "organization",
      scopeId: organizationId,
      grantedByActorId: actorId,
      reason: null,
      createdAt: new Date("2026-08-07T00:00:00.000Z"),
      updatedAt: new Date("2026-08-07T00:00:00.000Z"),
    };
    const grants = grantRepository(grant);
    const result = await new DeleteAccessGrantUseCase(
      dependencies(grants, (permission) => permission === "authorization.grants.manage"),
    ).execute({ actorId, grantId: grant.id, scope: { organizationId } });

    expect(unwrapErr(result).code).toBe("authorization.forbidden");
    expect(grants.rows.has(grant.id)).toBe(true);
  });
});

describe("listing one member's grants", () => {
  const competitionGrant: AccessGrant = {
    ...organizationDeny(targetActorId, "results.approve"),
    id: "competition-grant",
    effect: "allow",
    scopeType: "competition",
    scopeId: "competition-a",
    createdAt: new Date("2026-08-08T00:00:00.000Z"),
  };
  const organizationGrant = organizationDeny(targetActorId, "teams.update");
  const otherMemberGrant = { ...organizationGrant, id: "other", actorId: asActorId("member-2") };
  const otherTenantGrant = {
    ...organizationGrant,
    id: "tenant",
    organizationId: otherOrganizationId,
  };
  const platformGrant: AccessGrant = {
    ...organizationGrant,
    id: "platform",
    organizationId: null,
    scopeType: "platform",
    scopeId: "platform",
  };

  function listing(can: (permission: string) => boolean = () => true) {
    const grants = grantRepository(
      competitionGrant,
      organizationGrant,
      otherMemberGrant,
      otherTenantGrant,
      platformGrant,
    );
    return new ListMemberAccessGrantsUseCase(dependencies(grants, can));
  }

  it("returns the member's grants in this organization at every scope", async () => {
    const result = await listing().execute({ actorId, organizationId, targetActorId });

    expect(result.isOk() && result.value.map((grant) => grant.id)).toEqual([
      organizationGrant.id,
      competitionGrant.id,
    ]);
  });

  it("requires authority to manage grants in the organization", async () => {
    const result = await listing(
      (permission) => permission !== "authorization.grants.manage",
    ).execute({ actorId, organizationId, targetActorId });

    expect(unwrapErr(result).code).toBe("authorization.forbidden");
  });

  it("answers not found for someone outside the organization", async () => {
    const result = await listing().execute({
      actorId,
      organizationId,
      targetActorId: asActorId("stranger"),
    });

    expect(unwrapErr(result).code).toBe("authorization.membership_not_found");
  });
});

describe("last administrative access", () => {
  const firstOrganizer = asActorId("organizer-1");
  const secondOrganizer = asActorId("organizer-2");
  const denyAt = (
    target: ActorId,
    permission: "authorization.roles.manage" | "authorization.grants.manage",
  ) => ({
    actorId: firstOrganizer,
    targetActorId: target,
    organizationId,
    permission,
    effect: "deny" as const,
    scopeType: "organization" as const,
    scopeId: organizationId,
    scope: { organizationId },
  });

  it("refuses a deny that leaves no organizer able to manage roles and grants", async () => {
    const grants = grantRepository();
    const useCase = new UpsertAccessGrantUseCase(
      organizationDependencies(grants, [firstOrganizer]),
    );

    const result = await useCase.execute(denyAt(firstOrganizer, "authorization.roles.manage"));

    expect(unwrapErr(result).code).toBe("authorization.last_organizer");
    expect(grants.rows.size).toBe(0);
  });

  it("does not count an organizer who is already denied one of the two permissions", async () => {
    const grants = grantRepository(
      organizationDeny(secondOrganizer, "authorization.grants.manage"),
    );
    const useCase = new UpsertAccessGrantUseCase(
      organizationDependencies(grants, [firstOrganizer, secondOrganizer]),
    );

    const result = await useCase.execute(denyAt(firstOrganizer, "authorization.roles.manage"));

    expect(unwrapErr(result).code).toBe("authorization.last_organizer");
    expect(grants.rows.size).toBe(1);
  });

  it("stores the deny while another organizer keeps both permissions", async () => {
    const grants = grantRepository();
    const useCase = new UpsertAccessGrantUseCase(
      organizationDependencies(grants, [firstOrganizer, secondOrganizer]),
    );

    const result = await useCase.execute(denyAt(secondOrganizer, "authorization.grants.manage"));

    expect(result.isOk()).toBe(true);
    expect([...grants.rows.values()]).toMatchObject([
      { actorId: secondOrganizer, permission: "authorization.grants.manage", effect: "deny" },
    ]);
  });
});

function organizationDeny(target: ActorId, permission: Permission): AccessGrant {
  return {
    id: `deny-${target}-${permission}`,
    organizationId,
    actorId: target,
    permission,
    effect: "deny",
    scopeType: "organization",
    scopeId: organizationId,
    grantedByActorId: target,
    reason: null,
    createdAt: new Date("2026-08-07T00:00:00.000Z"),
    updatedAt: new Date("2026-08-07T00:00:00.000Z"),
  };
}

/** Organizers hold every permission at organization scope unless a stored deny says otherwise. */
function organizationDependencies(
  grants: AccessGrantRepository & { readonly rows: Map<string, AccessGrant> },
  organizers: readonly ActorId[],
) {
  const base = dependencies(grants);
  const isDenied = (actor: ActorId, permission: Permission) =>
    [...grants.rows.values()].some(
      (grant) =>
        grant.actorId === actor &&
        grant.permission === permission &&
        grant.effect === "deny" &&
        grant.scopeType === "organization",
    );
  return {
    ...base,
    authorization: {
      decide: async (request) => {
        const allowed =
          organizers.includes(request.actorId) && !isDenied(request.actorId, request.permission);
        return { ...request, allowed, reason: allowed ? "allowed" : "denied" };
      },
      getEffectiveAccess: async (input) => ({ ...input, roles: [], permissions: [] }),
    } satisfies AuthorizationPort,
    memberships: {
      ...base.memberships,
      findByOrgAndActor: async (requestedOrganizationId: OrganizationId, actor: ActorId) =>
        requestedOrganizationId === organizationId && organizers.includes(actor)
          ? {
              organizationId,
              actorId: actor,
              role: "organizer" as const,
              createdAt: new Date("2026-08-07T00:00:00.000Z"),
            }
          : null,
      listActorIdsByRole: async (requestedOrganizationId: OrganizationId, role: string) =>
        requestedOrganizationId === organizationId && role === "organizer" ? organizers : [],
    },
  };
}

function dependencies(
  grants: AccessGrantRepository,
  can: (permission: string) => boolean = () => true,
) {
  return {
    authorization: {
      decide: async (request) => ({
        ...request,
        allowed: can(request.permission),
        reason: can(request.permission) ? ("allowed" as const) : ("denied" as const),
      }),
      getEffectiveAccess: async (input) => ({ ...input, roles: [], permissions: [] }),
    } satisfies AuthorizationPort,
    grants,
    memberships: {
      add: async () => undefined,
      findByActor: async () => [],
      listByOrganization: async () => [],
      findByOrgAndActor: async (
        requestedOrganizationId: typeof organizationId,
        requestedActorId: typeof targetActorId,
      ) =>
        requestedOrganizationId === organizationId && requestedActorId === targetActorId
          ? {
              organizationId,
              actorId: targetActorId,
              role: "member" as const,
              createdAt: new Date("2026-08-07T00:00:00.000Z"),
            }
          : null,
      updateRole: async (membership: OrganizationMembership) => membership,
      updateRoleProtectingLastOrganizer: async (membership: OrganizationMembership) => membership,
      listActorIdsByRole: async () => [],
    },
    transaction: {
      runInTransaction: async <T>(operation: () => Promise<T>) => operation(),
    } satisfies TransactionPort,
    mutationLock: {
      runWithActors: async <T>(
        _organizationId: OrganizationId,
        _actorIds: readonly ActorId[],
        operation: () => Promise<T>,
      ) => operation(),
    },
    audit: {
      append: async () => undefined,
      listByOrganization: async () => [],
    } satisfies AuthorizationAuditRepository,
    clock: { now: () => new Date("2026-08-07T00:00:00.000Z") },
    ids: { generate: () => "generated-id" },
  };
}

function grantRepository(...initial: readonly AccessGrant[]): AccessGrantRepository & {
  readonly rows: Map<string, AccessGrant>;
} {
  const rows = new Map(initial.map((grant) => [grant.id, grant]));
  return {
    rows,
    findById: async (requestedOrganizationId, id) => {
      const row = rows.get(id);
      return row?.organizationId === requestedOrganizationId ? row : null;
    },
    findByKey: async (input) =>
      [...rows.values()].find(
        (row) =>
          row.organizationId === input.organizationId &&
          row.actorId === input.actorId &&
          row.permission === input.permission &&
          row.scopeType === input.scopeType &&
          row.scopeId === input.scopeId,
      ) ?? null,
    listForActorAndScopes: async () => [],
    listForOrganizationActors: async (requestedOrganizationId, actorIds) =>
      [...rows.values()].filter(
        (row) =>
          actorIds.includes(row.actorId) &&
          (row.organizationId === requestedOrganizationId || row.scopeType === "platform"),
      ),
    listForScope: async (requestedOrganizationId, scopeType, scopeId, actorId) =>
      [...rows.values()].filter(
        (row) =>
          row.organizationId === requestedOrganizationId &&
          row.scopeType === scopeType &&
          row.scopeId === scopeId &&
          (!actorId || row.actorId === actorId),
      ),
    upsert: async (grant) => {
      rows.set(grant.id, grant);
      return grant;
    },
    delete: async (requestedOrganizationId, id) => {
      const row = rows.get(id);
      return row?.organizationId === requestedOrganizationId ? rows.delete(id) : false;
    },
  };
}
