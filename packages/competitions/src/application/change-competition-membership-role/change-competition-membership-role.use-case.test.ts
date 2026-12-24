import { FakeCompetitionRepository } from "../fake-competition-repository.test-helper.ts";
import { describe, expect, it } from "vite-plus/test";
import { unwrapErr, unwrapOk } from "@futrob/test-support";
import {
  asActorId,
  asCompetitionId,
  asOrganizationId,
  type ActorId,
  type AuthorizationPort,
  type OrganizationId,
  type Permission,
} from "@futrob/shared-kernel";
import type { Competition } from "../../domain/entities/competition.ts";
import type { CompetitionRules } from "../../domain/entities/competition-rules.ts";
import type { CompetitionMembership } from "../../domain/entities/competition-membership.ts";
import type { CompetitionMembershipRepository } from "../../domain/ports/competition-membership.repository.ts";
import type { CompetitionRepository } from "../../domain/ports/competition.repository.ts";
import { ChangeCompetitionMembershipRoleUseCase } from "./change-competition-membership-role.use-case.ts";

const organizationId = asOrganizationId("org-1");
const competitionId = asCompetitionId("competition-1");
const managerId = asActorId("manager-1");
const memberId = asActorId("member-1");

describe("ChangeCompetitionMembershipRoleUseCase", () => {
  it("changes only a membership in the authorized competition", async () => {
    const membership: CompetitionMembership = {
      organizationId,
      competitionId,
      actorId: memberId,
      role: "player",
      createdAt: new Date("2026-08-07T00:00:00.000Z"),
    };
    const memberships = membershipRepository(membership);
    const useCase = new ChangeCompetitionMembershipRoleUseCase({
      authorization: authorization(true),
      competitions: competitionRepository(true),
      memberships,
      ...managementDependencies(),
    });

    const result = await useCase.execute({
      actorId: managerId,
      organizationId,
      competitionId,
      targetActorId: memberId,
      role: "captain",
    });

    expect(unwrapOk(result).role).toBe("captain");
  });

  it("does not reveal membership data without the contextual permission", async () => {
    const memberships = membershipRepository(null);
    const useCase = new ChangeCompetitionMembershipRoleUseCase({
      authorization: authorization(false),
      competitions: competitionRepository(true),
      memberships,
      ...managementDependencies(),
    });

    const result = await useCase.execute({
      actorId: managerId,
      organizationId,
      competitionId,
      targetActorId: memberId,
      role: "staff",
    });

    expect(unwrapErr(result).code).toBe("authorization.forbidden");
  });

  it("cannot assign staff when a hidden cross-context capability is missing", async () => {
    const membership: CompetitionMembership = {
      organizationId,
      competitionId,
      actorId: memberId,
      role: "player",
      createdAt: new Date("2026-08-07T00:00:00.000Z"),
    };
    const localOnly: AuthorizationPort = {
      decide: async (request) => ({
        ...request,
        allowed: request.permission.startsWith("competitions."),
        reason: request.permission.startsWith("competitions.") ? "allowed" : "denied",
      }),
      getEffectiveAccess: async (input) => ({ ...input, roles: [], permissions: [] }),
    };
    const result = await new ChangeCompetitionMembershipRoleUseCase({
      authorization: localOnly,
      competitions: competitionRepository(true),
      memberships: membershipRepository(membership),
      ...managementDependencies(),
    }).execute({
      actorId: managerId,
      organizationId,
      competitionId,
      targetActorId: memberId,
      role: "staff",
    });

    const error = unwrapErr(result);
    expect(error.code).toBe("authorization.forbidden");
    expect("permission" in error ? error.permission : undefined).toBe("teams.update");
  });

  it("keeps the role when the organization has no staff seat, after checking authority", async () => {
    const membership: CompetitionMembership = {
      organizationId,
      competitionId,
      actorId: memberId,
      role: "player",
      createdAt: new Date("2026-08-07T00:00:00.000Z"),
    };
    const memberships = membershipRepository(membership);
    const noSeat = {
      lockForAdmission: async () => undefined,
      refusal: async () => ({
        _tag: "OrganizationStaffLimitReached",
        code: "organizations.staff_limit_reached",
        message: "No seat",
      }),
    };
    const promote = (allowed: boolean) =>
      new ChangeCompetitionMembershipRoleUseCase({
        authorization: authorization(allowed),
        competitions: competitionRepository(true),
        memberships,
        ...managementDependencies(),
        staffSeats: noSeat,
      }).execute({
        actorId: managerId,
        organizationId,
        competitionId,
        targetActorId: memberId,
        role: "staff",
      });

    expect(unwrapErr(await promote(false)).code).toBe("authorization.forbidden");
    expect(unwrapErr(await promote(true)).code).toBe("organizations.staff_limit_reached");
    expect((await memberships.findByCompetitionAndActor(competitionId, memberId))?.role).toBe(
      "player",
    );
  });
});

function authorization(allowed: boolean): AuthorizationPort {
  return {
    decide: async (request) => ({ ...request, allowed, reason: allowed ? "allowed" : "denied" }),
    getEffectiveAccess: async (input) => ({ ...input, roles: [], permissions: [] }),
  };
}

function competitionRepository(found: boolean): CompetitionRepository {
  const competition = {
    id: competitionId,
    organizationId,
    name: "Test competition",
    status: "draft",
    modality: "fc-clubs",
    exploreListing: "listed",
    resultSource: "ea-clubs",
    manualPlayerStatsEnabled: false,
    gameEdition: "fc26",
    platform: "playstation",
    region: "europe",
    timeZone: "UTC",
    format: "league",
    teams: { min: 2, max: null },
    schedule: { startsOn: null, endsOn: null },
    cover: { kind: "preset", preset: "cup" },
    createdByActorId: managerId,
    createdAt: new Date("2026-08-07T00:00:00.000Z"),
    updatedAt: new Date("2026-08-07T00:00:00.000Z"),
  } satisfies Competition;
  const rules = {
    competitionId,
    version: 1,
    regularStage: null,
    knockoutStage: null,
    awayGoalsEnabled: false,
    maxRosterSize: null,
    rankingEligibility: null,
    createdAt: new Date("2026-08-07T00:00:00.000Z"),
  } satisfies CompetitionRules;

  return new FakeCompetitionRepository(found ? [{ competition, rules }] : []);
}

function membershipRepository(
  initial: CompetitionMembership | null,
): CompetitionMembershipRepository {
  let current = initial;
  return {
    add: async (membership) => membership,
    updateRole: async (membership) => {
      current = membership;
      return membership;
    },
    findByCompetitionAndActor: async () => current,
    listByActor: async (actorId) => (current?.actorId === actorId ? [current] : []),
    listForOrganizationActors: async (organizationId, actorIds) =>
      current && current.organizationId === organizationId && actorIds.includes(current.actorId)
        ? [current]
        : [],
    listActorIdsByRole: async (organizationId, role) =>
      current && current.organizationId === organizationId && current.role === role
        ? [current.actorId]
        : [],
  };
}

function managementDependencies() {
  return {
    roleCapabilities: {
      permissionsForRole: (role: CompetitionMembership["role"]): readonly Permission[] =>
        role === "staff" ? ["competitions.read", "teams.update"] : ["competitions.read"],
    },
    organizationMemberships: {
      findByOrgAndActor: async () => ({ role: "member" }),
    },
    audit: { append: async () => undefined },
    clock: { now: () => new Date("2026-08-07T00:00:00.000Z") },
    ids: { generate: () => "audit-1" },
    transaction: {
      runInTransaction: async <T>(operation: () => Promise<T>) => operation(),
    },
    mutationLock: {
      runWithActors: async <T>(
        _organizationId: OrganizationId,
        _actorIds: readonly ActorId[],
        operation: () => Promise<T>,
      ) => operation(),
    },
    staffSeats: { lockForAdmission: async () => undefined, refusal: async () => null },
  };
}
