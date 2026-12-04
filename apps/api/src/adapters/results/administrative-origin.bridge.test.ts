import type { CompetitionSanction } from "@futrob/competitions";
import type { AdministrativeResultOrigin } from "@futrob/results";
import {
  createInitialScheduleChangeRequest,
  type ScheduleChangeRequest,
  type ScheduleChangeResolution,
} from "@futrob/scheduling";
import {
  asActorId,
  asCompetitionId,
  asEncounterId,
  asOrganizationId,
  asTeamId,
} from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import { AdministrativeOriginBridge } from "./administrative-origin.bridge.ts";

const organizationId = asOrganizationId("org-1");
const competitionId = asCompetitionId("competition-1");
const encounterId = asEncounterId("encounter-1");
const home = asTeamId("team-home");
const away = asTeamId("team-away");
const now = new Date("2026-09-10T12:00:00.000Z");

function request(
  resolution: ScheduleChangeResolution | null,
  overrides: Partial<ScheduleChangeRequest> = {},
): ScheduleChangeRequest {
  const created = createInitialScheduleChangeRequest({
    requestId: "request-1",
    proposalId: "proposal-1",
    organizationId,
    competitionId,
    encounterId,
    homeTeamId: home,
    awayTeamId: away,
    officialMatchCount: 1,
    currentStartAt: new Date("2026-09-14T20:00:00.000Z"),
    requestingTeamId: home,
    initiatedByActorId: asActorId("actor-captain"),
    scope: { type: "entire_encounter" },
    proposedStartAt: new Date("2026-09-15T20:00:00.000Z"),
    reason: "Conflicto de horario",
    idempotencyKey: "request-key",
    now,
  });
  if (!created.isOk()) throw created.error;
  return {
    ...created.value,
    status: "resolved_by_organizer",
    actions: [
      {
        id: "action-1",
        kind: "schedule_change_resolved",
        actorId: asActorId("actor-organizer"),
        authority: "organizer",
        proposalId: "proposal-1",
        fromVersion: 1,
        toVersion: 2,
        responseDeadline: now,
        processedAt: now,
        resolution,
      },
    ],
    ...overrides,
  };
}

function sanction(overrides: Partial<CompetitionSanction> = {}): CompetitionSanction {
  return {
    id: "sanction-1",
    organizationId,
    competitionId,
    targetType: "team",
    teamId: away,
    playerProfileId: null,
    type: "administrative_defeat",
    pointsDeducted: null,
    suspensionMatches: null,
    encounterId,
    reason: "Alineación indebida",
    imposedByActorId: asActorId("actor-organizer"),
    imposedAt: now,
    requestId: "req-1",
    revocation: null,
    ...overrides,
  };
}

function bridge(input: {
  readonly request?: ScheduleChangeRequest | null;
  readonly sanction?: CompetitionSanction | null;
}) {
  return new AdministrativeOriginBridge({
    scheduleChangeRequests: {
      findById: async (org, id) =>
        input.request && org === input.request.organizationId && id === input.request.id
          ? input.request
          : null,
    },
    sanctions: {
      findById: async (org, competition, id) =>
        input.sanction &&
        org === input.sanction.organizationId &&
        competition === input.sanction.competitionId &&
        id === input.sanction.id
          ? input.sanction
          : null,
    },
  });
}

const fromRequest: AdministrativeResultOrigin = {
  type: "schedule_change_request",
  id: "request-1",
};
const fromSanction: AdministrativeResultOrigin = { type: "sanction", id: "sanction-1" };
const walkover: ScheduleChangeResolution = {
  outcome: "walkover_intended",
  reason: "No se presentó",
  winningTeamId: home,
};

function find(reader: AdministrativeOriginBridge, origin: AdministrativeResultOrigin) {
  return reader.find({ organizationId, competitionId, encounterId, origin });
}

describe("AdministrativeOriginBridge (#356)", () => {
  it("reads a reschedule resolved as a walkover with its winner", async () => {
    await expect(find(bridge({ request: request(walkover) }), fromRequest)).resolves.toEqual({
      kind: "walkover",
      winningTeamId: home,
    });
  });

  it.each([
    ["kept the schedule", request({ outcome: "schedule_kept", reason: "Se mantiene" })],
    ["is still open", request(walkover, { status: "open" })],
    ["is on another Encounter", request(walkover, { encounterId: asEncounterId("encounter-2") })],
    [
      "is in another competition",
      request(walkover, { competitionId: asCompetitionId("competition-2") }),
    ],
  ])("ignores a reschedule that %s", async (_label, stored) => {
    await expect(find(bridge({ request: stored }), fromRequest)).resolves.toBeNull();
  });

  it("reads an active administrative defeat with the sanctioned Team as loser", async () => {
    await expect(find(bridge({ sanction: sanction() }), fromSanction)).resolves.toEqual({
      kind: "administrative_defeat",
      losingTeamId: away,
    });
  });

  it.each([
    [
      "was revoked",
      sanction({
        revocation: {
          actorId: asActorId("actor-organizer"),
          at: now,
          reason: "Error",
          requestId: "r",
        },
      }),
    ],
    ["is not an administrative defeat", sanction({ type: "warning", encounterId: null })],
    ["is on another Encounter", sanction({ encounterId: "encounter-2" })],
  ])("ignores a sanction that %s", async (_label, stored) => {
    await expect(find(bridge({ sanction: stored }), fromSanction)).resolves.toBeNull();
  });

  it("does not read an origin of another organization", async () => {
    await expect(
      bridge({ request: request(walkover), sanction: sanction() }).find({
        organizationId: asOrganizationId("org-2"),
        competitionId,
        encounterId,
        origin: fromRequest,
      }),
    ).resolves.toBeNull();
  });
});
