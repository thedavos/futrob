import {
  err,
  ok,
  type ActorId,
  type AuthorizationPort,
  type ClockPort,
  type EncounterId,
  type IdGeneratorPort,
  type OrganizationId,
  type Result,
  type TeamId,
} from "@futrob/shared-kernel";
import type { ExternalReference, ProviderMatch } from "@futrob/game-data";
import type {
  ConfirmationAction,
  ConfirmationActionDetails,
  ConfirmationActionType,
  ConfirmationCapacity,
} from "../domain/entities/confirmation-action.ts";
import type { MatchDispute } from "../domain/entities/match-dispute.ts";
import type {
  OfficialMatchSelection,
  OfficialSelectionProposal,
  OfficialSlotSelection,
} from "../domain/entities/official-match-selection.ts";
import {
  isAdministrativeSlot,
  type AdministrativeDecision,
  type AdministrativeOfficialResultSlot,
  type OfficialResult,
  type OfficialResultApprovalBasis,
  type OfficialResultSlotSnapshot,
  type ProviderOfficialResultSlot,
} from "../domain/entities/official-result.ts";
import {
  ReasonRequired,
  SelectionAlreadyApproved,
  SelectionProposalStale,
  SelectionStateConflict,
  SelectionVersionConflict,
} from "../domain/errors/official-selection.errors.ts";
import { ProviderMatchSnapshotMissing } from "../domain/errors/official-result.errors.ts";
import type { CapturedSlotMismatch } from "../domain/errors/select-official-matches.errors.ts";
import { capturedSlotIssue } from "./captured-slot.ts";
import type {
  EncounterCandidateAssociationRepository,
  WriteIfEligibleResult,
} from "../domain/ports/encounter-candidate-association.repository.ts";
import type { EncounterScheduleSnapshot } from "../domain/ports/encounter-reader.port.ts";
import type {
  CandidateMatchScope,
  ProviderMatchReaderPort,
} from "../domain/ports/provider-match-reader.port.ts";
import type { TeamRepresentationPort } from "../domain/ports/team-representation.port.ts";
import { acceptsCandidateFrom } from "../domain/policies/candidate-source.ts";
import { integrityFlagsFor, type IntegrityFlag } from "../domain/policies/integrity-flags.ts";
import { redactOptionalAuditReason } from "../domain/policies/audit-reason.ts";
import { RESULT_PERMISSION } from "../domain/policies/result-permissions.ts";
import {
  canApplySelectionCommand,
  type SelectionCommand,
} from "../domain/policies/selection-transitions.ts";
import type { CommandFingerprint } from "./command-fingerprint.ts";

export type SelectionActor =
  | { readonly capacity: "team"; readonly actorId: ActorId; readonly teamId: TeamId }
  | { readonly capacity: "operator" | "system"; readonly actorId: ActorId };

/** Trimmed reason, or null when it is missing or blank. */
export function normalizeReason(reason: string | null | undefined): string | null {
  const trimmed = reason?.trim();
  return trimmed ? trimmed : null;
}

export function requireReason(
  reason: string | null | undefined,
  field: string,
): Result<string, ReasonRequired> {
  const normalized = normalizeReason(reason);
  if (normalized) return ok(normalized);
  return err(
    new ReasonRequired({
      code: "results.reason_required",
      message: `A reason is required (${field})`,
    }),
  );
}

/**
 * Writes only while every reference is an eligible candidate of the Encounter and comes from
 * its competition's result source, whatever the stored associations say.
 */
export async function writeIfEligibleFor<T>(
  associations: EncounterCandidateAssociationRepository,
  encounter: EncounterScheduleSnapshot,
  refs: readonly ExternalReference[],
  write: () => Promise<T>,
): Promise<WriteIfEligibleResult<T>> {
  const foreign = refs.find((ref) => !acceptsCandidateFrom(encounter, ref.providerKey));
  if (foreign) return { status: "ineligible", providerMatchRef: foreign };
  return associations.writeIfEligible(encounter.organizationId, encounter.encounterId, refs, write);
}

/** The Team must play the Encounter, be represented by the actor and be allowed by policy. */
export async function authorizeTeamActor(
  deps: {
    readonly authorization: AuthorizationPort;
    readonly teamRepresentation: TeamRepresentationPort;
  },
  input: {
    readonly actorId: ActorId;
    readonly actingTeamId: TeamId;
    readonly encounter: EncounterScheduleSnapshot;
    readonly permission:
      | typeof RESULT_PERMISSION.officialSelectionPropose
      | typeof RESULT_PERMISSION.officialSelectionResolve;
  },
): Promise<boolean> {
  const { encounter, actingTeamId } = input;
  if (actingTeamId !== encounter.homeTeamId && actingTeamId !== encounter.awayTeamId) {
    return false;
  }
  const representation = await deps.teamRepresentation.findRepresentation({
    actorId: input.actorId,
    organizationId: encounter.organizationId,
    competitionId: encounter.competitionId,
    teamId: actingTeamId,
  });
  if (!representation) return false;
  const decision = await deps.authorization.decide({
    actorId: input.actorId,
    permission: input.permission,
    scope: {
      organizationId: encounter.organizationId,
      competitionId: encounter.competitionId,
      teamId: actingTeamId,
      encounterId: encounter.encounterId,
    },
  });
  return decision.allowed;
}

/** Administrative authority is the explicit `results.approve` capability on the Encounter. */
export async function authorizeOperator(
  deps: { readonly authorization: AuthorizationPort },
  input: { readonly actorId: ActorId; readonly encounter: EncounterScheduleSnapshot },
): Promise<boolean> {
  const decision = await deps.authorization.decide({
    actorId: input.actorId,
    permission: RESULT_PERMISSION.resultApprove,
    scope: {
      organizationId: input.encounter.organizationId,
      competitionId: input.encounter.competitionId,
      encounterId: input.encounter.encounterId,
    },
  });
  return decision.allowed;
}

export function rivalTeamOf(
  encounter: EncounterScheduleSnapshot,
  teamId: string | null,
): TeamId | null {
  if (teamId === encounter.homeTeamId) return encounter.awayTeamId;
  if (teamId === encounter.awayTeamId) return encounter.homeTeamId;
  return null;
}

/** Rejects a command the current status does not accept, with the most specific error. */
export function statusConflict(
  selection: OfficialMatchSelection | null,
  command: SelectionCommand,
  encounterId: EncounterId,
): SelectionAlreadyApproved | SelectionStateConflict | null {
  const status = selection?.status ?? null;
  if (canApplySelectionCommand(status, command)) return null;
  if (status === "approved" && command !== "void") {
    return new SelectionAlreadyApproved({
      code: "results.selection_already_approved",
      message: "The selection is already approved and cannot be changed by this command",
      encounterId,
    });
  }
  return new SelectionStateConflict({
    code: "results.selection_state_conflict",
    message: `Selection status ${status ?? "none"} does not accept ${command}`,
    command,
    status,
  });
}

/** An approved selection is protected: report that before any staleness. */
export function approvedGuard(
  selection: OfficialMatchSelection,
  command: SelectionCommand,
  encounterId: EncounterId,
): SelectionAlreadyApproved | null {
  if (selection.status !== "approved" || command === "void") return null;
  return new SelectionAlreadyApproved({
    code: "results.selection_already_approved",
    message: "The selection is already approved and cannot be changed by this command",
    encounterId,
  });
}

export function versionConflict(
  expectedVersion: number,
  currentVersion: number,
): SelectionVersionConflict {
  return new SelectionVersionConflict({
    code: "results.selection_version_conflict",
    message: "The selection changed since it was read",
    expectedVersion,
    currentVersion,
  });
}

export function staleProposal(proposalId: string): SelectionProposalStale {
  return new SelectionProposalStale({
    code: "results.selection_proposal_stale",
    message: "The proposal is no longer the one awaiting a response",
    proposalId,
  });
}

export interface ActionFactoryContext {
  readonly ids: IdGeneratorPort;
  readonly clock: ClockPort;
  readonly organizationId: OrganizationId;
  readonly competitionId: EncounterScheduleSnapshot["competitionId"];
  readonly encounterId: EncounterId;
  readonly actor: SelectionActor;
  readonly commandKey: string | null;
  readonly fingerprint: CommandFingerprint | null;
}

export function buildAction(
  context: ActionFactoryContext,
  input: {
    readonly type: ConfirmationActionType;
    readonly selectionId: string | null;
    readonly proposalId: string | null;
    readonly fromStatus: ConfirmationAction["fromStatus"];
    readonly toStatus: ConfirmationAction["toStatus"];
    readonly versionBefore: number;
    readonly versionAfter: number;
    readonly reason?: string | null;
    readonly officialResultId?: string | null;
    readonly details?: ConfirmationActionDetails | null;
    readonly capacity?: ConfirmationCapacity;
    readonly occurredAt?: Date;
    /** Audit-only entries pass `null` so they never look like a replayable command. */
    readonly commandKey?: string | null;
  },
): ConfirmationAction {
  return {
    id: context.ids.generate(),
    selectionId: input.selectionId,
    proposalId: input.proposalId,
    organizationId: context.organizationId,
    competitionId: context.competitionId,
    encounterId: context.encounterId,
    type: input.type,
    fromStatus: input.fromStatus,
    toStatus: input.toStatus,
    versionBefore: input.versionBefore,
    versionAfter: input.versionAfter,
    actorId: context.actor.actorId,
    teamId: context.actor.capacity === "team" ? context.actor.teamId : null,
    capacity: input.capacity ?? context.actor.capacity,
    reason: redactOptionalAuditReason(input.reason ?? null),
    commandKey: input.commandKey === undefined ? context.commandKey : input.commandKey,
    requestFingerprint: input.commandKey === null ? null : (context.fingerprint?.opaque ?? null),
    officialResultId: input.officialResultId ?? null,
    details: input.details ?? null,
    occurredAt: input.occurredAt ?? context.clock.now(),
  };
}

export type ProposalSnapshots =
  | {
      readonly ok: true;
      readonly slots: readonly ProviderOfficialResultSlot[];
      readonly flags: readonly IntegrityFlag[];
    }
  | {
      readonly ok: false;
      readonly error: ProviderMatchSnapshotMissing | CapturedSlotMismatch;
    };

/** Reads every selected match from the provider and derives the integrity flags. */
export async function snapshotProposal(
  providerMatches: ProviderMatchReaderPort,
  proposal: Pick<OfficialSelectionProposal, "slots" | "organizationId" | "encounterId">,
): Promise<ProposalSnapshots> {
  return snapshotProviderSlots(providerMatches, proposal.slots, proposal);
}

/** Snapshots the provider matches chosen for some official slots. */
export async function snapshotProviderSlots(
  providerMatches: ProviderMatchReaderPort,
  selected: readonly OfficialSlotSelection[],
  scope: CandidateMatchScope,
): Promise<ProposalSnapshots> {
  const slots: ProviderOfficialResultSlot[] = [];
  const entries: Array<{ providerMatchRef: ExternalReference; match: ProviderMatch }> = [];
  for (const slot of selected) {
    const match = await providerMatches.getByExternalRef(slot.providerMatchRef, scope);
    if (!match) {
      return {
        ok: false,
        error: new ProviderMatchSnapshotMissing({
          code: "results.provider_match_snapshot_missing",
          message: "Selected provider match is not available for snapshot",
          externalId: slot.providerMatchRef.externalId,
        }),
      };
    }
    const mismatch = capturedSlotIssue(slot, match);
    if (mismatch) return { ok: false, error: mismatch };
    entries.push({ providerMatchRef: slot.providerMatchRef, match });
    slots.push({
      officialSlot: slot.officialSlot,
      providerMatchRef: slot.providerMatchRef,
      homeExternalClubId: match.home.externalClubId,
      awayExternalClubId: match.away.externalClubId,
      homeGoals: match.home.goals,
      awayGoals: match.away.goals,
      occurredAt: match.occurredAt,
      gameEdition: match.game.edition,
      platform: match.game.platform,
      players: match.players,
    });
  }
  return { ok: true, slots, flags: integrityFlagsFor(entries) };
}

/**
 * An administrative slot stands for the Encounter's own Teams, with goals oriented to them,
 * and occurred when the slot was scheduled to start.
 */
export function buildAdministrativeSlot(
  encounter: EncounterScheduleSnapshot,
  slot: { readonly officialSlot: 1 | 2; readonly homeGoals: number; readonly awayGoals: number },
): AdministrativeOfficialResultSlot {
  const start =
    encounter.officialMatchStarts?.find((entry) => entry.slot === slot.officialSlot)
      ?.scheduledStartAt ?? encounter.scheduledStartAt;
  return {
    officialSlot: slot.officialSlot,
    source: "administrative",
    homeTeamId: encounter.homeTeamId,
    awayTeamId: encounter.awayTeamId,
    homeGoals: slot.homeGoals,
    awayGoals: slot.awayGoals,
    occurredAt: start,
    players: [],
  };
}

export function buildApprovedResult(input: {
  readonly id: string;
  readonly encounter: EncounterScheduleSnapshot;
  readonly previousRevision: number;
  readonly slots: readonly OfficialResultSlotSnapshot[];
  readonly approvedAt: Date;
  readonly approvedBy: ActorId;
  readonly selectionId: string;
  /** Null for an administrative result, which no Team proposed. */
  readonly proposalId: string | null;
  readonly basis: OfficialResultApprovalBasis;
  readonly administrativeDecision?: AdministrativeDecision | null;
}): OfficialResult {
  return {
    id: input.id,
    encounterId: input.encounter.encounterId,
    organizationId: input.encounter.organizationId,
    competitionId: input.encounter.competitionId,
    revision: input.previousRevision + 1,
    status: "approved",
    slots: input.slots.map((slot) => attributeSlot(slot, input.encounter)),
    approvedAt: input.approvedAt,
    approvedBy: input.approvedBy,
    selectionId: input.selectionId,
    proposalId: input.proposalId,
    approvalBasis: input.basis,
    administrativeDecision: input.administrativeDecision ?? null,
  };
}

/**
 * Freezes which Encounter team each provider side's club stood for at approval. An
 * administrative slot already names the Encounter's Teams, and a manual capture names them as
 * its clubs.
 */
function attributeSlot(
  slot: OfficialResultSlotSnapshot,
  encounter: EncounterScheduleSnapshot,
): OfficialResultSlotSnapshot {
  if (isAdministrativeSlot(slot)) return slot;
  const isManual = slot.providerMatchRef.providerKey === "manual";
  const homeClubId = isManual ? encounter.homeTeamId : encounter.homeExternalClubId;
  const awayClubId = isManual ? encounter.awayTeamId : encounter.awayExternalClubId;
  const teamOf = (externalClubId: string): TeamId | null =>
    externalClubId === homeClubId
      ? encounter.homeTeamId
      : externalClubId === awayClubId
        ? encounter.awayTeamId
        : null;
  return {
    ...slot,
    homeTeamId: teamOf(slot.homeExternalClubId),
    awayTeamId: teamOf(slot.awayExternalClubId),
  };
}

export function activeDispute(disputes: readonly MatchDispute[]): MatchDispute | null {
  const last = disputes.at(-1);
  return last && last.status !== "resolved" ? last : null;
}
