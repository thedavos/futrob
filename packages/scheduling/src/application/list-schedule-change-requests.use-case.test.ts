import {
  asActorId,
  asCompetitionId,
  asEncounterId,
  asOrganizationId,
  asTeamId,
  compareTime,
  type AuthorizationPort,
  type EncounterId,
  type OrganizationId,
} from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import type { EncounterScheduleSnapshot } from "../domain/entities/encounter-schedule-snapshot.ts";
import { asFixtureStageId } from "../domain/entities/fixture-plan.ts";
import type { ScheduleChangeRequest } from "../domain/entities/schedule-change-request.ts";
import { ScheduleChangeRequestNotFound } from "../domain/errors/schedule-change-request.errors.ts";
import type { ScheduleChangeRequestRepository } from "../domain/ports/schedule-change-request.repository.ts";
import { ListScheduleChangeRequestsUseCase } from "./list-schedule-change-requests.use-case.ts";

const organizationId = asOrganizationId("org-1");
const competitionId = asCompetitionId("competition-1");
const encounterId = asEncounterId("encounter-1");
const homeTeamId = asTeamId("team-home");
const awayTeamId = asTeamId("team-away");
const actorId = asActorId("captain-1");
const now = new Date("2026-09-14T20:00:00.000Z");

const encounter: EncounterScheduleSnapshot = {
  encounterId,
  organizationId,
  competitionId,
  stageId: asFixtureStageId("stage-1"),
  homeTeamId,
  awayTeamId,
  scheduledStartAt: new Date("2026-09-20T20:00:00.000Z"),
  officialMatchCount: 2,
};

function request(
  overrides: Partial<ScheduleChangeRequest> & Pick<ScheduleChangeRequest, "id" | "status">,
): ScheduleChangeRequest {
  return {
    organizationId,
    competitionId,
    encounterId,
    requestingTeamId: homeTeamId,
    initiatedByActorId: actorId,
    scope: { type: "entire_encounter" },
    version: 1,
    decisions: [],
    application: null,
    actions: [],
    proposals: [
      {
        id: `${overrides.id}-proposal`,
        proposedStartAt: new Date("2026-09-21T21:30:00.000Z"),
        proposedByActorId: actorId,
        proposedByTeamId: homeTeamId,
        reason: "Team travel conflict",
        createdAt: now,
        responseDeadline: new Date("2026-10-02T00:00:00.000Z"),
      },
    ],
    idempotencyKey: overrides.id,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

class FakeEncounters {
  constructor(private readonly row: EncounterScheduleSnapshot | null) {}

  async findById(id: EncounterId) {
    return this.row?.encounterId === id ? this.row : null;
  }

  async upsert() {
    return this.row;
  }

  async upsertMany() {}

  async deleteByEncounterIds() {}

  async findNextUpcomingByTeamIds() {
    return null;
  }
}

class FakeRequests implements Pick<ScheduleChangeRequestRepository, "listByEncounter"> {
  constructor(readonly rows: ScheduleChangeRequest[]) {}

  async findByIdempotencyKey() {
    return null;
  }

  async listByEncounter(orgId: OrganizationId, targetEncounterId: EncounterId) {
    return this.rows
      .filter((row) => row.organizationId === orgId && row.encounterId === targetEncounterId)
      .sort((left, right) => {
        const time = compareTime(left.createdAt, right.createdAt);
        if (time !== 0) return time;
        return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
      });
  }

  async save(row: ScheduleChangeRequest) {
    return row;
  }
}

function authorization(allowed = true): AuthorizationPort {
  return {
    decide: async (request) => ({
      ...request,
      allowed,
      permission: request.permission,
      reason: allowed ? "allowed" : "denied",
    }),
    getEffectiveAccess: async (input) => ({ ...input, roles: [], permissions: [] }),
  };
}

function listUseCase(deps: {
  readonly authorization: AuthorizationPort;
  readonly encounters: FakeEncounters;
  readonly requests: FakeRequests;
}) {
  return new ListScheduleChangeRequestsUseCase({
    ...deps,
    clock: { now: () => now },
    editGuard: { editableScopes: async ({ scopes }) => scopes },
    matches: { listByEncounter: async () => [] },
    rules: {
      getRules: async () => ({
        allowRescheduling: true,
        acceptsNewRequests: true,
        maxReschedulesPerTeam: 2,
        minimumNoticeHours: 12,
        proposalExpiryHours: 12,
        requiresOpponentApproval: true,
        requiresOrganizerApproval: false,
      }),
      countAppliedReschedules: async () => 0,
    },
  });
}

describe("ListScheduleChangeRequestsUseCase", () => {
  it("does not leak an Encounter the actor cannot read", async () => {
    const useCase = listUseCase({
      authorization: authorization(false),
      encounters: new FakeEncounters(encounter),
      requests: new FakeRequests([request({ id: "req-open", status: "open" })]),
    });

    const result = await useCase.execute({ actorId, encounterId });

    expect(result.isErr()).toBe(true);
    if (result.isOk()) throw new Error("Expected not found");
    expect(result.error).toBeInstanceOf(ScheduleChangeRequestNotFound);
    expect(result.error.code).toBe("scheduling.schedule_change_encounter_not_found");
  });

  it("returns not found when the Encounter is missing", async () => {
    const useCase = listUseCase({
      authorization: authorization(true),
      encounters: new FakeEncounters(null),
      requests: new FakeRequests([]),
    });

    const result = await useCase.execute({ actorId, encounterId });

    expect(result.isErr()).toBe(true);
    if (result.isOk()) throw new Error("Expected not found");
    expect(result.error).toBeInstanceOf(ScheduleChangeRequestNotFound);
  });

  it.each([
    ["open", "active_request_exists"],
    ["escalated", "active_request_exists"],
    ["accepted", null],
    ["resolved_by_organizer", null],
  ] as const)("lists an %s request and reports its scope as %s", async (status, blockedReason) => {
    const useCase = listUseCase({
      authorization: authorization(true),
      encounters: new FakeEncounters({ ...encounter, officialMatchCount: 1 }),
      requests: new FakeRequests([request({ id: "req-1", status })]),
    });

    const result = await useCase.execute({ actorId, encounterId });

    if (result.isErr()) throw result.error;
    expect(result.value.requests.map((view) => view.request.status)).toEqual([status]);
    expect(result.value.creation.scopes.map((scope) => scope.blockedReason)).toEqual([
      blockedReason,
    ]);
  });
});
