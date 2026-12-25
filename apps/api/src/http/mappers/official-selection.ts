import {
  approvedOfficialResultSchema,
  listCompetitionDisputesResponseSchema,
  officialSelectionCommandResponseSchema,
  officialSelectionViewSchema,
  type ListCompetitionDisputesResponse,
  type VoidOfficialResultResponse,
  type MatchDisputeDto,
  type OfficialSelectionActionDto,
  type OfficialSelectionCommandResponse,
  type OfficialSelectionProposalDto,
  type OfficialSelectionViewDto,
} from "@futrob/api-contracts";
import {
  officialSlotSource,
  type ConfirmationAction,
  type ConfirmOfficialSelectionError,
  type GetOfficialSelectionError,
  type MatchDispute,
  type OfficialMatchSelection,
  type OfficialSelectionCommandOutput,
  type OfficialSelectionProposal,
  type OfficialSelectionView,
  type OpenMatchDisputeError,
  type ProposeAlternativeOfficialSelectionError,
  type ProposeOfficialSelectionError,
  type RejectOfficialSelectionError,
  type ResolveMatchDisputeError,
  type ReviewMatchDisputeError,
  type OfficialResult,
  type RecordAdministrativeOfficialResultError,
} from "@futrob/results";
import type { CompetitionDisputes } from "@/application/results/list-competition-disputes.query.ts";
import { failureToHttp } from "@/http/errors.ts";

export type TeamOfficialSelectionError =
  | GetOfficialSelectionError
  | ProposeOfficialSelectionError
  | ConfirmOfficialSelectionError
  | RejectOfficialSelectionError
  | ProposeAlternativeOfficialSelectionError
  | OpenMatchDisputeError;

/**
 * Status of every expected failure of the Team selection routes. Keyed by the
 * error union so a new Results failure does not compile until it has a status.
 */
export const TEAM_OFFICIAL_SELECTION_ERROR_STATUS = {
  "results.encounter_not_found": 404,
  "results.selection_not_found": 404,
  "results.official_selection_forbidden": 403,
  "results.official_result_forbidden": 403,
  "results.self_confirmation_forbidden": 403,
  "results.invalid_selection": 400,
  "results.duplicate_provider_match": 400,
  "results.captured_slot_mismatch": 400,
  "results.reason_required": 400,
  "results.candidate_not_associated": 409,
  "results.provider_match_snapshot_missing": 409,
  "results.reference_already_claimed": 409,
  "results.selection_not_confirmable": 409,
  "results.selection_version_conflict": 409,
  "results.selection_proposal_stale": 409,
  "results.selection_state_conflict": 409,
  "results.selection_already_approved": 409,
  "results.command_key_reused": 409,
  "results.confirmation_window_closed": 409,
} as const satisfies Record<TeamOfficialSelectionError["code"], number>;

export function teamOfficialSelectionFailureToHttp(error: TeamOfficialSelectionError): Response {
  return failureToHttp(error, TEAM_OFFICIAL_SELECTION_ERROR_STATUS[error.code]);
}

export type OperatorOfficialSelectionError =
  | GetOfficialSelectionError
  | ReviewMatchDisputeError
  | ResolveMatchDisputeError
  | RecordAdministrativeOfficialResultError;

/**
 * Input and rule failures are 400 like the rest of the family; an origin that does not back
 * the decision is a conflict with state owned elsewhere (409).
 */
const OPERATOR_OFFICIAL_SELECTION_ERROR_STATUS = {
  ...TEAM_OFFICIAL_SELECTION_ERROR_STATUS,
  "results.proposal_not_found": 404,
  "results.integrity_flags_not_acknowledged": 409,
  "results.administrative_result_invalid": 400,
  "results.administrative_confirmation_required": 400,
  "results.administrative_origin_mismatch": 409,
} as const satisfies Record<OperatorOfficialSelectionError["code"], number>;

export function operatorOfficialSelectionFailureToHttp(
  error: OperatorOfficialSelectionError,
): Response {
  return failureToHttp(error, OPERATOR_OFFICIAL_SELECTION_ERROR_STATUS[error.code]);
}

function toSelectionDto(selection: OfficialMatchSelection) {
  return {
    id: selection.id,
    encounterId: selection.encounterId,
    organizationId: selection.organizationId,
    competitionId: selection.competitionId,
    status: selection.status,
    version: selection.version,
    round: selection.round,
    currentProposalId: selection.currentProposalId,
    createdAt: selection.createdAt.toISOString(),
    updatedAt: selection.updatedAt.toISOString(),
  };
}

function toProposalDto(proposal: OfficialSelectionProposal): OfficialSelectionProposalDto {
  return {
    id: proposal.id,
    round: proposal.round,
    sequence: proposal.sequence,
    proposingTeamId: proposal.proposingTeamId,
    proposedByActorId: proposal.proposedByActorId,
    slots: proposal.slots.map((slot) => ({
      officialSlot: slot.officialSlot,
      providerMatchRef: slot.providerMatchRef,
    })),
    supersedesProposalId: proposal.supersedesProposalId,
    reason: proposal.reason,
    createdAt: proposal.createdAt.toISOString(),
    confirmationDeadline: proposal.confirmationDeadline.toISOString(),
  };
}

// The command key and request fingerprint stay server-side.
function toActionDto(action: ConfirmationAction): OfficialSelectionActionDto {
  return {
    id: action.id,
    proposalId: action.proposalId,
    type: action.type,
    fromStatus: action.fromStatus,
    toStatus: action.toStatus,
    versionBefore: action.versionBefore,
    versionAfter: action.versionAfter,
    actorId: action.actorId,
    teamId: action.teamId,
    capacity: action.capacity,
    reason: action.reason,
    officialResultId: action.officialResultId,
    details: action.details
      ? {
          integrityFlags: action.details.integrityFlags?.map((flag) => ({ ...flag })),
          acknowledgedFlags: action.details.acknowledgedFlags?.map((flag) => ({ ...flag })),
          conflictingReference: action.details.conflictingReference,
          selectedProposalId: action.details.selectedProposalId,
          disputeId: action.details.disputeId,
          confirmationDeadline: action.details.confirmationDeadline,
          processedAt: action.details.processedAt,
          administrative: action.details.administrative && {
            kind: action.details.administrative.kind,
            winningTeamId: action.details.administrative.winningTeamId,
            slotSources: [...action.details.administrative.slotSources],
            origin: action.details.administrative.origin,
            round: action.details.administrative.round,
          },
        }
      : null,
    occurredAt: action.occurredAt.toISOString(),
  };
}

function toDisputeDto(dispute: MatchDispute): MatchDisputeDto {
  return {
    id: dispute.id,
    status: dispute.status,
    openedByActorId: dispute.openedByActorId,
    openedByTeamId: dispute.openedByTeamId,
    openedReason: dispute.openedReason,
    openedAt: dispute.openedAt.toISOString(),
    reviewStartedAt: dispute.reviewStartedAt?.toISOString() ?? null,
    resolvedAt: dispute.resolvedAt?.toISOString() ?? null,
    resolution: dispute.resolution,
    resolutionProposalId: dispute.resolutionProposalId,
    resolutionReason: dispute.resolutionReason,
  };
}

/**
 * Whether the client asked for the #356 vocabulary (`include=administrative`). Without it a
 * read keeps the values older clients validate against closed enums.
 */
export interface AdministrativeVocabulary {
  readonly administrative: boolean;
}

const ADMINISTRATIVE: AdministrativeVocabulary = { administrative: true };

// An administrative approval reads as the approval older clients know, without its decision.
function toLegacyActionDto(action: OfficialSelectionActionDto): OfficialSelectionActionDto {
  if (action.type !== "administrative_result_approved") return action;
  return {
    ...action,
    type: action.details?.disputeId ? "dispute_resolved_approved" : "approved",
    details: action.details && { ...action.details, administrative: undefined },
  };
}

function toLegacyDisputeDto(dispute: MatchDisputeDto): MatchDisputeDto {
  return dispute.resolution === "administrative_result"
    ? { ...dispute, resolution: null }
    : dispute;
}

export function toOfficialSelectionViewDto(
  view: OfficialSelectionView,
  vocabulary: AdministrativeVocabulary,
): OfficialSelectionViewDto {
  const dto = officialSelectionViewSchema.parse({
    encounterId: view.encounterId,
    selection: view.selection ? toSelectionDto(view.selection) : null,
    proposals: view.proposals.map(toProposalDto),
    actions: view.actions.map(toActionDto),
    disputes: view.disputes.map(toDisputeDto),
    activeDispute: view.activeDispute ? toDisputeDto(view.activeDispute) : null,
    approvedResultId: view.approvedResultId,
    integrityFlags: view.integrityFlags,
    allowedActions: view.allowedActions,
  });
  if (vocabulary.administrative) return dto;
  return {
    ...dto,
    actions: dto.actions.map(toLegacyActionDto),
    disputes: dto.disputes.map(toLegacyDisputeDto),
    activeDispute: dto.activeDispute && toLegacyDisputeDto(dto.activeDispute),
    allowedActions: dto.allowedActions.filter(
      (action) => action !== "record_administrative_result",
    ),
  };
}

/** The result a command approved or a void closed; never its slots' provider data. */
export function toApprovedResultDto(
  result: OfficialResult,
  vocabulary: AdministrativeVocabulary = ADMINISTRATIVE,
): VoidOfficialResultResponse {
  const basis =
    !vocabulary.administrative && result.approvalBasis === "administrative"
      ? "operator_resolution"
      : result.approvalBasis;
  return approvedOfficialResultSchema.parse({
    id: result.id,
    revision: result.revision,
    status: result.status,
    approvalBasis: basis ?? null,
    proposalId: result.proposalId ?? null,
    approvedAt: result.approvedAt.toISOString(),
    administrativeDecision: result.administrativeDecision ?? null,
    slotSources: result.slots.map(officialSlotSource),
  });
}

export function toOfficialSelectionCommandResponse(
  output: OfficialSelectionCommandOutput,
): OfficialSelectionCommandResponse {
  const approved = output.approvedResult;
  return officialSelectionCommandResponseSchema.parse({
    selection: toSelectionDto(output.selection),
    proposal: output.proposal ? toProposalDto(output.proposal) : null,
    actions: output.actions.map(toActionDto),
    dispute: output.dispute ? toDisputeDto(output.dispute) : null,
    approvedResult: approved ? toApprovedResultDto(approved) : null,
    integrityFlags: output.integrityFlags,
    replayed: output.replayed,
  });
}

export function toCompetitionDisputesDto(
  list: CompetitionDisputes,
  nextCursor?: string | null,
): ListCompetitionDisputesResponse {
  const base = {
    competition: list.competition,
    disputes: list.disputes.map((row) => ({
      encounterId: row.encounterId,
      status: row.status,
      home: row.home,
      away: row.away,
      scheduledStartAt: row.scheduledStartAt.toISOString(),
      since: row.since.toISOString(),
      dispute: row.dispute
        ? {
            id: row.dispute.id,
            status: row.dispute.status,
            openedByTeamId: row.dispute.openedByTeamId,
            openedAt: row.dispute.openedAt.toISOString(),
            reviewStartedAt: row.dispute.reviewStartedAt?.toISOString() ?? null,
          }
        : null,
    })),
  };
  return listCompetitionDisputesResponseSchema.parse(
    nextCursor !== undefined ? { ...base, nextCursor } : base,
  );
}
