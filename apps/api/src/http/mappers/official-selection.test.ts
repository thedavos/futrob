import { z } from "zod";
import { describe, expect, it } from "vite-plus/test";
import {
  approvedOfficialResultSchema,
  matchDisputeSchema,
  officialSelectionActionSchema,
  officialSelectionViewSchema,
} from "@futrob/api-contracts";
import type {
  ConfirmationAction,
  MatchDispute,
  OfficialResult,
  OfficialSelectionView,
} from "@futrob/results";
import {
  asActorId,
  asCompetitionId,
  asEncounterId,
  asOrganizationId,
  asTeamId,
} from "@futrob/shared-kernel";
import { toApprovedResultDto, toOfficialSelectionViewDto } from "./official-selection.ts";

// The closed enums an SDK released before #356 validates the same responses with.
const legacyAction = officialSelectionActionSchema.extend({
  type: z.enum([
    "proposed",
    "confirmed",
    "approved",
    "integrity_review_required",
    "rejected",
    "alternative_proposed",
    "dispute_opened",
    "review_started",
    "dispute_resolved_approved",
    "returned_to_selection",
    "voided",
    "reference_reuse_rejected",
    "legacy_review_required",
    "confirmation_expired",
  ]),
});
const legacyDispute = matchDisputeSchema.extend({
  resolution: z.enum(["approved_proposal", "returned_to_selection"]).nullable(),
});
const legacyView = officialSelectionViewSchema.extend({
  actions: z.array(legacyAction),
  disputes: z.array(legacyDispute),
  activeDispute: legacyDispute.nullable(),
  allowedActions: z.array(
    z.enum([
      "propose",
      "confirm",
      "reject",
      "propose_alternative",
      "open_dispute",
      "review_dispute",
      "resolve_dispute",
      "void",
    ]),
  ),
});
const legacyResult = approvedOfficialResultSchema.extend({
  approvalBasis: z.enum(["team_agreement", "operator_resolution"]).nullable(),
});

const scope = {
  organizationId: asOrganizationId("org-1"),
  competitionId: asCompetitionId("competition-1"),
  encounterId: asEncounterId("encounter-1"),
};
const at = new Date("2026-09-14T20:00:00.000Z");

const dispute: MatchDispute = {
  ...scope,
  id: "dispute-1",
  selectionId: "selection-1",
  status: "resolved",
  openedByActorId: asActorId("captain-1"),
  openedByTeamId: asTeamId("team-away"),
  openedReason: "Marcador incorrecto",
  openedAt: at,
  reviewStartedByActorId: asActorId("organizer-1"),
  reviewStartedAt: at,
  resolvedByActorId: asActorId("organizer-1"),
  resolvedAt: at,
  resolution: "administrative_result",
  resolutionProposalId: null,
  resolutionReason: null,
};

function administrativeAction(disputeId: string | undefined): ConfirmationAction {
  return {
    ...scope,
    id: "action-1",
    selectionId: "selection-1",
    proposalId: null,
    type: "administrative_result_approved",
    fromStatus: "organizer_review",
    toStatus: "approved",
    versionBefore: 2,
    versionAfter: 3,
    actorId: asActorId("organizer-1"),
    teamId: null,
    capacity: "operator",
    reason: null,
    commandKey: "key-1",
    requestFingerprint: "fingerprint",
    officialResultId: "result-1",
    details: {
      disputeId,
      administrative: {
        kind: "walkover",
        winningTeamId: asTeamId("team-home"),
        slotSources: ["administrative"],
        origin: null,
        round: 1,
      },
    },
    occurredAt: at,
  };
}

function view(action: ConfirmationAction): OfficialSelectionView {
  return {
    encounterId: scope.encounterId,
    selection: {
      ...scope,
      id: "selection-1",
      status: "approved",
      version: 3,
      round: 1,
      currentProposalId: null,
      createdAt: at,
      updatedAt: at,
    },
    proposals: [],
    actions: [action],
    disputes: [dispute],
    activeDispute: null,
    approvedResultId: "result-1",
    integrityFlags: [],
    allowedActions: ["void", "record_administrative_result"],
  };
}

const result: OfficialResult = {
  ...scope,
  id: "result-1",
  revision: 1,
  status: "voided",
  slots: [],
  approvedAt: at,
  approvedBy: asActorId("organizer-1"),
  proposalId: null,
  approvalBasis: "administrative",
  administrativeDecision: { kind: "walkover", winningTeamId: asTeamId("team-home") },
};

describe("official selection DTOs for clients released before #356", () => {
  it("send the administrative vocabulary only to clients that ask for it", () => {
    const current = toOfficialSelectionViewDto(view(administrativeAction("dispute-1")), {
      administrative: true,
    });
    expect(legacyView.safeParse(current).success).toBe(false);
    expect(current).toMatchObject({
      actions: [
        {
          type: "administrative_result_approved",
          details: { administrative: { kind: "walkover" } },
        },
      ],
      disputes: [{ resolution: "administrative_result" }],
      allowedActions: ["void", "record_administrative_result"],
    });

    const legacy = toOfficialSelectionViewDto(view(administrativeAction("dispute-1")), {
      administrative: false,
    });
    expect(legacyView.parse(legacy)).toMatchObject({
      actions: [{ type: "dispute_resolved_approved", officialResultId: "result-1" }],
      disputes: [{ status: "resolved", resolution: null }],
      allowedActions: ["void"],
    });
    expect(legacy.actions[0]?.details?.administrative).toBeUndefined();
    expect(officialSelectionViewSchema.parse(legacy)).toEqual(legacy);
  });

  it("reads an administrative result without a dispute as an approval", () => {
    const legacy = toOfficialSelectionViewDto(view(administrativeAction(undefined)), {
      administrative: false,
    });
    expect(legacyView.parse(legacy).actions).toMatchObject([{ type: "approved" }]);
  });

  it("reads a voided administrative result as an operator resolution", () => {
    expect(toApprovedResultDto(result, { administrative: true })).toMatchObject({
      approvalBasis: "administrative",
      administrativeDecision: { kind: "walkover" },
    });
    expect(
      legacyResult.parse(toApprovedResultDto(result, { administrative: false })),
    ).toMatchObject({ status: "voided", approvalBasis: "operator_resolution" });
  });
});
