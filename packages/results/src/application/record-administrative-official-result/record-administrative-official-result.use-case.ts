import {
  err,
  ok,
  type AuthorizationPort,
  type ClockPort,
  type EventPublisherPort,
  type IdGeneratorPort,
  type Result,
} from "@futrob/shared-kernel";
import type { MatchDispute } from "../../domain/entities/match-dispute.ts";
import type {
  OfficialMatchSelection,
  OfficialSlotSelection,
} from "../../domain/entities/official-match-selection.ts";
import {
  officialSlotSource,
  type OfficialResult,
  type OfficialResultSlotSnapshot,
} from "../../domain/entities/official-result.ts";
import {
  AdministrativeConfirmationRequired,
  AdministrativeOriginMismatch,
  AdministrativeResultInvalid,
  type RecordAdministrativeOfficialResultError,
} from "../../domain/errors/administrative-result.errors.ts";
import { OfficialResultForbidden } from "../../domain/errors/official-result.errors.ts";
import {
  IntegrityFlagsNotAcknowledged,
  ReferenceAlreadyClaimed,
} from "../../domain/errors/official-selection.errors.ts";
import {
  CandidateNotAssociated,
  EncounterNotFound,
} from "../../domain/errors/select-official-matches.errors.ts";
import type { AdministrativeOriginReaderPort } from "../../domain/ports/administrative-origin-reader.port.ts";
import type { SeriesResolutionReaderPort } from "../../domain/ports/series-resolution-reader.port.ts";
import type { EncounterCandidateAssociationRepository } from "../../domain/ports/encounter-candidate-association.repository.ts";
import type { EncounterReaderPort } from "../../domain/ports/encounter-reader.port.ts";
import type {
  CommitSelectionTransitionResult,
  OfficialMatchSelectionRepository,
  OfficialResultRepository,
  SelectionTransition,
} from "../../domain/ports/official-result.repository.ts";
import type { ProviderMatchReaderPort } from "../../domain/ports/provider-match-reader.port.ts";
import type { SelectionCommandDigestPort } from "../../domain/ports/selection-command-digest.port.ts";
import { redactAuditReason } from "../../domain/policies/audit-reason.ts";
import {
  administrativeOriginMatches,
  administrativeSeriesIssue,
  normalizeAdministrativeResult,
  type AdministrativeResultIssue,
} from "../../domain/policies/administrative-result.ts";
import { selectionReferences } from "../../domain/policies/slot-selection.ts";
import { encounterOrientedScore } from "../../domain/policies/slot-orientation.ts";
import { commandFingerprint } from "../command-fingerprint.ts";
import {
  protectOfficialSelectionCommandOutput,
  type OfficialSelectionCommandOutput,
} from "../official-selection-output.ts";
import {
  activeDispute,
  approvedGuard,
  authorizeOperator,
  buildAction,
  buildAdministrativeSlot,
  buildApprovedResult,
  requireReason,
  snapshotProviderSlots,
  statusConflict,
  versionConflict,
} from "../selection-command-support.ts";
import { conflictOrReplay, lookupReplay, replayOutput } from "../selection-replay.ts";

import type { RecordAdministrativeOfficialResultInput } from "./record-administrative-official-result.input.ts";

export type { RecordAdministrativeOfficialResultInput };

/**
 * An operator with `results.approve` officializes an Encounter without a Team agreement:
 * a manual result when the provider failed, a walkover or an administrative defeat (#356).
 * Each slot is an EA match (still subject to candidate eligibility, reference uniqueness and
 * integrity flags) or an administrative score. It closes any open negotiation or dispute and
 * produces the same approved result the API projects into statistics and the fixture.
 */
export class RecordAdministrativeOfficialResultUseCase {
  constructor(
    private readonly deps: {
      readonly encounterReader: EncounterReaderPort;
      readonly commandDigest: SelectionCommandDigestPort;
      readonly selections: OfficialMatchSelectionRepository;
      readonly results: OfficialResultRepository;
      readonly associations: EncounterCandidateAssociationRepository;
      readonly providerMatches: ProviderMatchReaderPort;
      readonly administrativeOrigins: AdministrativeOriginReaderPort;
      readonly seriesResolution: SeriesResolutionReaderPort;
      readonly eventPublisher: EventPublisherPort;
      readonly authorization: AuthorizationPort;
      readonly ids: IdGeneratorPort;
      readonly clock: ClockPort;
    },
  ) {}

  async execute(
    input: RecordAdministrativeOfficialResultInput,
  ): Promise<Result<OfficialSelectionCommandOutput, RecordAdministrativeOfficialResultError>> {
    const encounter = await this.deps.encounterReader.getById(input.encounterId);
    if (!encounter || encounter.organizationId !== input.organizationId) {
      return err(
        new EncounterNotFound({
          code: "results.encounter_not_found",
          message: "Encounter not found",
          encounterId: input.encounterId,
        }),
      );
    }
    if (!(await authorizeOperator(this.deps, { actorId: input.actorId, encounter }))) {
      return err(
        new OfficialResultForbidden({
          code: "results.official_result_forbidden",
          message: "The actor cannot record administrative results for this encounter",
        }),
      );
    }

    const reason = requireReason(input.reason, "reason");
    const fingerprint = commandFingerprint(this.deps.commandDigest, input, {
      type: "record_administrative_result",
      expectedVersion: input.expectedVersion,
      kind: input.kind,
      winningTeamId: input.winningTeamId,
      slots: input.slots,
      origin: input.origin ?? null,
      confirmed: input.confirmed,
      acknowledgeIntegrityFlags: input.acknowledgeIntegrityFlags === true,
      reason: reason.isOk() ? reason.value : null,
    });
    const replay = await lookupReplay(this.deps.selections, { ...input, fingerprint });
    if (replay.kind === "reused") return err(replay.error);
    if (replay.kind === "replay") {
      const output = await replayOutput(this.deps, input.encounterId, replay.actions);
      if (output) return ok(output);
    }
    if (reason.isErr()) return err(reason.error);
    if (input.confirmed !== true) {
      return err(
        new AdministrativeConfirmationRequired({
          code: "results.administrative_confirmation_required",
          message: "An administrative result must be explicitly confirmed",
        }),
      );
    }

    const normalized = normalizeAdministrativeResult(
      { kind: input.kind, winningTeamId: input.winningTeamId, slots: input.slots },
      encounter,
    );
    if (!normalized.ok) return err(invalid(normalized.issue));
    const decision = {
      kind: normalized.value.kind,
      winningTeamId: normalized.value.winningTeamId,
    };

    const origin = input.origin ?? null;
    if (origin) {
      const facts = await this.deps.administrativeOrigins.find({
        organizationId: encounter.organizationId,
        competitionId: encounter.competitionId,
        encounterId: encounter.encounterId,
        origin,
      });
      if (!administrativeOriginMatches(origin, facts, decision, encounter)) {
        return err(
          new AdministrativeOriginMismatch({
            code: "results.administrative_origin_mismatch",
            message: "The referenced decision does not back this administrative result",
          }),
        );
      }
    }

    const selection = await this.deps.selections.findLatestByEncounter(input.encounterId);
    if (selection) {
      const approved = approvedGuard(selection, "record_administrative_result", input.encounterId);
      if (approved) return err(approved);
    }
    const currentVersion = selection?.version ?? 0;
    if (input.expectedVersion !== currentVersion) {
      return err(versionConflict(input.expectedVersion, currentVersion));
    }
    const conflict = statusConflict(selection, "record_administrative_result", input.encounterId);
    if (conflict) return err(conflict);

    const providerSlots: OfficialSlotSelection[] = [];
    for (const slot of normalized.value.slots) {
      if (slot.source === "provider") {
        providerSlots.push({
          officialSlot: slot.officialSlot,
          providerMatchRef: slot.providerMatchRef,
        });
      }
    }
    const snapshots = await snapshotProviderSlots(this.deps.providerMatches, providerSlots);
    if (!snapshots.ok) return err(snapshots.error);
    if (snapshots.flags.length > 0 && input.acknowledgeIntegrityFlags !== true) {
      return err(
        new IntegrityFlagsNotAcknowledged({
          code: "results.integrity_flags_not_acknowledged",
          message: "Blocking integrity flags must be acknowledged to approve",
          flags: snapshots.flags,
        }),
      );
    }
    const slots: OfficialResultSlotSnapshot[] = normalized.value.slots.map((slot) =>
      slot.source === "provider"
        ? snapshots.slots.find((snapshot) => snapshot.officialSlot === slot.officialSlot)!
        : buildAdministrativeSlot(encounter, slot),
    );

    const now = this.deps.clock.now();
    const latest = await this.deps.results.findLatestByEncounter(encounter.encounterId);
    const selectionId = selection?.id ?? this.deps.ids.generate();
    const result: OfficialResult = buildApprovedResult({
      id: this.deps.ids.generate(),
      encounter,
      previousRevision: latest?.revision ?? 0,
      slots,
      approvedAt: now,
      approvedBy: input.actorId,
      selectionId,
      proposalId: null,
      basis: "administrative",
      administrativeDecision: decision,
    });
    const resolutionMode = await this.deps.seriesResolution.find({
      organizationId: encounter.organizationId,
      competitionId: encounter.competitionId,
      encounterId: encounter.encounterId,
    });
    const series = administrativeSeriesIssue(
      decision,
      result.slots.map((slot) => encounterOrientedScore(slot, encounter)),
      encounter.homeTeamId,
      resolutionMode ?? "aggregate_score",
    );
    if (series) return err(invalid(series));

    const round = selection
      ? selection.status === "voided"
        ? selection.round + 1
        : selection.round
      : 1;
    const nextVersion = currentVersion + 1;
    const nextSelection: OfficialMatchSelection = {
      id: selectionId,
      encounterId: encounter.encounterId,
      organizationId: encounter.organizationId,
      competitionId: encounter.competitionId,
      status: "approved",
      version: nextVersion,
      round,
      currentProposalId: null,
      createdAt: selection?.createdAt ?? now,
      updatedAt: now,
    };
    const auditReason = redactAuditReason(reason.value);
    const disputes = selection ? await this.deps.selections.listDisputes(selection.id) : [];
    const openDispute = activeDispute(disputes);
    const dispute: MatchDispute | null = openDispute
      ? {
          ...openDispute,
          status: "resolved",
          resolvedByActorId: input.actorId,
          resolvedAt: now,
          resolution: "administrative_result",
          resolutionProposalId: null,
          resolutionReason: auditReason,
        }
      : null;
    const context = {
      ids: this.deps.ids,
      clock: this.deps.clock,
      organizationId: encounter.organizationId,
      competitionId: encounter.competitionId,
      encounterId: encounter.encounterId,
      actor: { capacity: "operator", actorId: input.actorId } as const,
      commandKey: input.commandKey,
      fingerprint,
    };
    const action = buildAction(context, {
      type: "administrative_result_approved",
      selectionId,
      // The proposal this decision supersedes, so its pending task is closed.
      proposalId: selection?.currentProposalId ?? null,
      fromStatus: selection?.status ?? null,
      toStatus: "approved",
      versionBefore: currentVersion,
      versionAfter: nextVersion,
      reason: auditReason,
      officialResultId: result.id,
      details: {
        disputeId: dispute?.id,
        acknowledgedFlags: snapshots.flags.length > 0 ? snapshots.flags : undefined,
        administrative: {
          kind: decision.kind,
          winningTeamId: decision.winningTeamId,
          slotSources: result.slots.map(officialSlotSource),
          origin,
          round,
        },
      },
      occurredAt: now,
    });
    const refs = selectionReferences(providerSlots);
    const transition: SelectionTransition = {
      expectedVersion: currentVersion,
      selection: nextSelection,
      newProposals: [],
      actions: [action],
      dispute: dispute ? { kind: "update", dispute } : null,
      // Only the EA matches of this result stay claimed; every earlier claim is released.
      references:
        refs.length > 0
          ? { acquire: refs, release: { keep: refs } }
          : { acquire: [], release: "all" },
    };
    const commit = async (): Promise<CommitSelectionTransitionResult> => {
      const committed = await this.deps.selections.commitTransition(transition);
      if (committed.status === "committed") await this.deps.results.append(result);
      return committed;
    };

    let committed: CommitSelectionTransitionResult;
    if (refs.length === 0) {
      committed = await commit();
    } else {
      const persisted = await this.deps.associations.writeIfEligible(
        encounter.organizationId,
        encounter.encounterId,
        refs,
        commit,
      );
      if (persisted.status === "ineligible") {
        return err(
          new CandidateNotAssociated({
            code: "results.candidate_not_associated",
            message: "Official selection requires an eligible associated candidate",
            providerKey: persisted.providerMatchRef.providerKey,
            externalId: persisted.providerMatchRef.externalId,
          }),
        );
      }
      committed = persisted.value;
    }
    if (committed.status === "version_conflict") {
      return conflictOrReplay(this.deps, {
        encounterId: input.encounterId,
        actorId: input.actorId,
        commandKey: input.commandKey,
        fingerprint,
        expectedVersion: currentVersion,
        currentVersion: committed.currentVersion,
      });
    }
    if (committed.status === "reference_claimed") {
      await this.deps.selections.recordAudit(
        buildAction(context, {
          type: "reference_reuse_rejected",
          selectionId: selection?.id ?? null,
          proposalId: selection?.currentProposalId ?? null,
          fromStatus: selection?.status ?? null,
          toStatus: selection?.status ?? null,
          versionBefore: currentVersion,
          versionAfter: currentVersion,
          commandKey: null,
          details: { conflictingReference: committed.providerMatchRef },
        }),
      );
      return err(
        new ReferenceAlreadyClaimed({
          code: "results.reference_already_claimed",
          message: "The provider match is already claimed by another official match",
          providerKey: committed.providerMatchRef.providerKey,
          externalId: committed.providerMatchRef.externalId,
        }),
      );
    }

    await this.deps.eventPublisher.publish({
      eventName: "results.official-result-approved",
      occurredAt: now.toISOString(),
      payload: {
        encounterId: encounter.encounterId,
        organizationId: encounter.organizationId,
        competitionId: encounter.competitionId,
        approvedBy: input.actorId,
        officialResultId: result.id,
        revision: result.revision,
      },
    });
    return ok(
      protectOfficialSelectionCommandOutput({
        selection: nextSelection,
        proposal: null,
        actions: [action],
        dispute,
        approvedResult: result,
        integrityFlags: snapshots.flags,
        replayed: false,
      }),
    );
  }
}

function invalid(issue: AdministrativeResultIssue): AdministrativeResultInvalid {
  return new AdministrativeResultInvalid({
    code: "results.administrative_result_invalid",
    message: `The administrative result is not valid for this Encounter (${issue.kind})`,
    issue,
  });
}
