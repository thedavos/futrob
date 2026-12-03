import { err, ok, type ActorId, type EncounterId, type Result } from "@futrob/shared-kernel";
import type {
  ConfirmationAction,
  ConfirmationActionType,
} from "../domain/entities/confirmation-action.ts";
import type { MatchDispute } from "../domain/entities/match-dispute.ts";
import {
  CommandKeyReused,
  type SelectionVersionConflict,
} from "../domain/errors/official-selection.errors.ts";
import type {
  OfficialMatchSelectionRepository,
  OfficialResultRepository,
} from "../domain/ports/official-result.repository.ts";
import {
  protectOfficialSelectionCommandOutput,
  type OfficialSelectionCommandOutput,
} from "./official-selection-output.ts";
import { versionConflict } from "./selection-command-support.ts";
import { matchesLegacyCommand, type CommandFingerprint } from "./command-fingerprint.ts";

export type ReplayLookup =
  | { readonly kind: "none" }
  | { readonly kind: "replay"; readonly actions: readonly ConfirmationAction[] }
  | { readonly kind: "reused"; readonly error: CommandKeyReused };

/**
 * Looks the command up by `(encounter, actor, commandKey)`. Callers authorize
 * first: a historical key never restores a permission that was revoked.
 */
export async function lookupReplay(
  selections: OfficialMatchSelectionRepository,
  input: {
    readonly encounterId: EncounterId;
    readonly actorId: ActorId;
    readonly commandKey: string;
    readonly fingerprint: CommandFingerprint;
  },
): Promise<ReplayLookup> {
  const actions = await selections.findActionsByCommandKey(input);
  if (actions.length === 0) return { kind: "none" };
  const receipt = actions[0]?.requestFingerprint;
  let matches = false;
  if (receipt?.startsWith("sha256:")) {
    matches =
      /^sha256:[a-f0-9]{64}$/.test(receipt) &&
      actions.every((action) => action.requestFingerprint === input.fingerprint.opaque);
  } else if (receipt === input.fingerprint.legacy) {
    const selectionId = actions[0]?.selectionId;
    const proposals = selectionId ? await selections.listProposals(selectionId) : [];
    matches = matchesLegacyCommand(input.fingerprint, actions, proposals);
  }
  if (!matches) {
    return {
      kind: "reused",
      error: new CommandKeyReused({
        code: "results.command_key_reused",
        message: "The command key was already used for a different request",
      }),
    };
  }
  return { kind: "replay", actions };
}

/**
 * Rebuilds what the command returned when it first ran, not the current state: the
 * selection as that command left it (status, version, round, proposal), the dispute as
 * it stood at that step and the result as it was approved. A later transition never
 * leaks into a replay.
 */
export async function replayOutput(
  deps: {
    readonly selections: OfficialMatchSelectionRepository;
    readonly results: Pick<OfficialResultRepository, "findById">;
  },
  encounterId: EncounterId,
  actions: readonly ConfirmationAction[],
): Promise<OfficialSelectionCommandOutput | null> {
  const last = actions.at(-1);
  const current = await deps.selections.findLatestByEncounter(encounterId);
  if (!current || !last) return null;
  const [proposals, disputes] = await Promise.all([
    deps.selections.listProposals(current.id),
    deps.selections.listDisputes(current.id),
  ]);
  const returned = last.type === "returned_to_selection";
  // An administrative result leaves no current proposal; its action only names the
  // proposal it superseded, and its round is recorded because no proposal carries it.
  const administrative = last.details?.administrative;
  const proposalId = actions.find((action) => action.proposalId)?.proposalId ?? null;
  const proposal = administrative ? null : (proposals.find((row) => row.id === proposalId) ?? null);
  const resultId = actions.find((action) => action.officialResultId)?.officialResultId ?? null;
  const result = resultId ? await deps.results.findById(resultId) : null;
  const disputeId = actions.find((action) => action.details?.disputeId)?.details?.disputeId;
  return protectOfficialSelectionCommandOutput({
    selection: {
      ...current,
      status: last.toStatus ?? current.status,
      version: last.versionAfter,
      round: administrative
        ? administrative.round
        : returned
          ? (proposal?.round ?? current.round) + 1
          : (proposal?.round ?? current.round),
      currentProposalId: returned || administrative ? null : (proposal?.id ?? null),
      updatedAt: last.occurredAt,
    },
    proposal: returned ? null : proposal,
    actions,
    dispute: disputeAsOf(last, disputes.find((row) => row.id === disputeId) ?? null),
    // The result was approved by this command even if a later void closed it.
    approvedResult: result ? { ...result, status: "approved" } : null,
    integrityFlags: actions.flatMap((action) => action.details?.integrityFlags ?? []),
    replayed: true,
  });
}

/** Actions that put a dispute in the `open` state. */
const OPENING_ACTIONS: ReadonlySet<ConfirmationActionType> = new Set([
  "rejected",
  "alternative_proposed",
  "dispute_opened",
]);

function disputeAsOf(last: ConfirmationAction, dispute: MatchDispute | null): MatchDispute | null {
  if (!dispute) return null;
  const unresolved = {
    resolvedByActorId: null,
    resolvedAt: null,
    resolution: null,
    resolutionProposalId: null,
    resolutionReason: null,
  };
  if (OPENING_ACTIONS.has(last.type)) {
    return {
      ...dispute,
      ...unresolved,
      status: "open",
      reviewStartedByActorId: null,
      reviewStartedAt: null,
    };
  }
  if (last.type === "review_started") return { ...dispute, ...unresolved, status: "under_review" };
  return dispute;
}

/**
 * A commit lost the version race. If the same command already landed (concurrent
 * replay) return its outcome; otherwise report the conflict.
 */
export async function conflictOrReplay(
  deps: {
    readonly selections: OfficialMatchSelectionRepository;
    readonly results: Pick<OfficialResultRepository, "findById">;
  },
  input: {
    readonly encounterId: EncounterId;
    readonly actorId: ActorId;
    readonly commandKey: string;
    readonly fingerprint: CommandFingerprint;
    readonly expectedVersion: number;
    readonly currentVersion: number;
  },
): Promise<Result<OfficialSelectionCommandOutput, SelectionVersionConflict | CommandKeyReused>> {
  const replay = await lookupReplay(deps.selections, input);
  if (replay.kind === "reused") return err(replay.error);
  if (replay.kind === "replay") {
    const output = await replayOutput(deps, input.encounterId, replay.actions);
    if (output) return ok(output);
  }
  return err(versionConflict(input.expectedVersion, input.currentVersion));
}
