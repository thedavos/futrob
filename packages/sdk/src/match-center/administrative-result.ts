import type {
  AdministrativeResultKind,
  AdministrativeResultOriginDto,
  OfficialSelectionViewDto,
  RecordAdministrativeResultRequest,
} from "@futrob/api-contracts";
import {
  commandDraftReducer,
  emptyDraft,
  type Attempt,
  type CommandDraft,
  type CommandEvent,
  type Submission,
} from "./selection-command.ts";

/*
 * The operator's administrative result (#356): a manual result, a walkover or an
 * administrative defeat. Every client renders its own dialog over this model; the server
 * re-checks every rule, so this only stops a request that would certainly be refused.
 */

export const ADMINISTRATIVE_COMMAND = "record_administrative_result";
export type AdministrativeCommand = typeof ADMINISTRATIVE_COMMAND;

export const ADMINISTRATIVE_RESULT_KINDS = [
  "manual_result",
  "walkover",
  "administrative_defeat",
] as const satisfies readonly AdministrativeResultKind[];

/** Highest score the API accepts for one administrative slot. */
export const ADMINISTRATIVE_MAX_GOALS = 99;

/** Score a walkover or an administrative defeat suggests for the winner of each slot. */
export const ADMINISTRATIVE_DEFAULT_SCORE = { winner: 3, loser: 0 } as const;

export type AdministrativeEncounter = {
  readonly homeTeamId: string;
  readonly awayTeamId: string;
  readonly officialMatchCount: 1 | 2;
};

/** One slot as the operator sets it: a typed score or one associated EA match. */
export type AdministrativeSlotDraft = {
  readonly officialSlot: 1 | 2;
  readonly source: "administrative" | "provider";
  /** Raw text of each field; parsed when the intent is built. */
  readonly homeGoals: string;
  readonly awayGoals: string;
  /** External id of the chosen EA match when `source` is `provider`. */
  readonly providerExternalId: string | null;
};

export type AdministrativeInput = {
  readonly kind: AdministrativeResultKind | null;
  readonly winningTeamId: string | null;
  readonly slots: readonly AdministrativeSlotDraft[];
  readonly reason: string;
  /** The operator ticked that the decision is final and applied at once. */
  readonly confirmed: boolean;
  readonly acknowledged: boolean;
  /** Reschedule or sanction the decision carries out; set only by an entry point. */
  readonly origin: AdministrativeResultOriginDto | null;
};

export type AdministrativeIntent = {
  readonly kind: AdministrativeCommand;
  readonly request: Omit<RecordAdministrativeResultRequest, "expectedVersion" | "commandKey">;
};

export type AdministrativeEdit =
  | { readonly type: "choose_kind"; readonly kind: AdministrativeResultKind }
  | { readonly type: "choose_winner"; readonly teamId: string }
  | {
      readonly type: "edit_slot";
      readonly officialSlot: 1 | 2;
      readonly change: Partial<Omit<AdministrativeSlotDraft, "officialSlot">>;
    }
  | { readonly type: "edit_reason"; readonly text: string }
  | { readonly type: "confirm"; readonly confirmed: boolean }
  | { readonly type: "acknowledge"; readonly acknowledged: boolean };

export type AdministrativeDraft = CommandDraft<
  AdministrativeCommand,
  AdministrativeIntent,
  AdministrativeInput
>;
export type AdministrativeDraftEvent = CommandEvent<
  AdministrativeCommand,
  AdministrativeIntent,
  AdministrativeEdit
>;

/** What an entry point already knows: a reschedule closed as walkover or a sanction. */
export type AdministrativePrefill = {
  readonly kind: AdministrativeResultKind;
  readonly winningTeamId: string | null;
  readonly origin: AdministrativeResultOriginDto | null;
};

function slotDraft(officialSlot: 1 | 2): AdministrativeSlotDraft {
  return {
    officialSlot,
    source: "administrative",
    homeGoals: "",
    awayGoals: "",
    providerExternalId: null,
  };
}

function suggestedSlots(
  slots: readonly AdministrativeSlotDraft[],
  kind: AdministrativeResultKind | null,
  winningTeamId: string | null,
  encounter: AdministrativeEncounter,
): readonly AdministrativeSlotDraft[] {
  if (kind === null || kind === "manual_result" || winningTeamId === null) return slots;
  const homeWins = winningTeamId === encounter.homeTeamId;
  const { winner, loser } = ADMINISTRATIVE_DEFAULT_SCORE;
  return slots.map((slot) =>
    slot.source === "administrative" && slot.homeGoals === "" && slot.awayGoals === ""
      ? {
          ...slot,
          homeGoals: String(homeWins ? winner : loser),
          awayGoals: String(homeWins ? loser : winner),
        }
      : slot,
  );
}

/** Empty input for the Encounter, with what an entry point already decided. */
export function emptyAdministrativeInput(
  encounter: AdministrativeEncounter,
  prefill: AdministrativePrefill | null = null,
): AdministrativeInput {
  const slots = encounter.officialMatchCount === 2 ? [slotDraft(1), slotDraft(2)] : [slotDraft(1)];
  const kind = prefill?.kind ?? null;
  const winningTeamId = prefill?.winningTeamId ?? null;
  return {
    kind,
    winningTeamId,
    slots: suggestedSlots(slots, kind, winningTeamId, encounter),
    reason: "",
    confirmed: false,
    acknowledged: false,
    origin: prefill?.origin ?? null,
  };
}

/** The winner of an administrative defeat is the side the sanction did not fall on. */
export function winnerAgainst(loserTeamId: string, encounter: AdministrativeEncounter) {
  if (loserTeamId === encounter.homeTeamId) return encounter.awayTeamId;
  if (loserTeamId === encounter.awayTeamId) return encounter.homeTeamId;
  return null;
}

export function emptyAdministrativeDraft(
  encounter: AdministrativeEncounter,
  prefill: AdministrativePrefill | null = null,
): AdministrativeDraft {
  return emptyDraft(emptyAdministrativeInput(encounter, prefill));
}

/** A reducer bound to the Encounter, so a chosen winner suggests the default score. */
export function administrativeDraftReducer(
  encounter: AdministrativeEncounter,
  prefill: AdministrativePrefill | null = null,
) {
  return commandDraftReducer<
    AdministrativeCommand,
    AdministrativeIntent,
    AdministrativeInput,
    AdministrativeEdit
  >(emptyAdministrativeInput(encounter, prefill), (input, edit) => {
    switch (edit.type) {
      case "choose_kind": {
        const winningTeamId = edit.kind === "manual_result" ? null : input.winningTeamId;
        return {
          ...input,
          kind: edit.kind,
          winningTeamId,
          slots: suggestedSlots(input.slots, edit.kind, winningTeamId, encounter),
        };
      }
      case "choose_winner":
        return {
          ...input,
          winningTeamId: edit.teamId,
          slots: suggestedSlots(input.slots, input.kind, edit.teamId, encounter),
        };
      case "edit_slot":
        return {
          ...input,
          slots: input.slots.map((slot) =>
            slot.officialSlot === edit.officialSlot ? { ...slot, ...edit.change } : slot,
          ),
        };
      case "edit_reason":
        return { ...input, reason: edit.text };
      case "confirm":
        return { ...input, confirmed: edit.confirmed };
      case "acknowledge":
        return { ...input, acknowledged: edit.acknowledged };
      default: {
        const exhaustive: never = edit;
        return exhaustive;
      }
    }
  });
}

/** Offered only where the server allows it: never on a confirmed or approved selection. */
export function canRecordAdministrativeResult(view: OfficialSelectionViewDto | null): boolean {
  return view?.allowedActions.includes(ADMINISTRATIVE_COMMAND) ?? false;
}

export type AdministrativeMissing =
  | "kind"
  | "winner"
  | "score"
  | "provider_match"
  | "administrative_slot"
  | "contradiction"
  | "acknowledgement"
  | "reason"
  | "confirmation";

export type AdministrativeIntentCheck =
  | { readonly ok: true; readonly intent: AdministrativeIntent }
  | {
      readonly ok: false;
      readonly missing: Exclude<
        AdministrativeMissing,
        "score" | "contradiction" | "provider_match"
      >;
    }
  | {
      readonly ok: false;
      readonly missing: "contradiction" | "provider_match";
      readonly officialSlot: 1 | 2;
    }
  | {
      readonly ok: false;
      readonly missing: "score";
      readonly officialSlot: 1 | 2;
      readonly side: "home" | "away";
    };

function goals(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d{1,2}$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value <= ADMINISTRATIVE_MAX_GOALS ? value : null;
}

/**
 * Whether the acknowledgement is needed: the server already refused the decision because
 * a chosen EA match carries integrity flags.
 */
export function administrativeAcknowledgementRequired(
  submission: Submission<AdministrativeIntent>,
): boolean {
  return (
    submission.status === "invalid" &&
    submission.code === "results.integrity_flags_not_acknowledged"
  );
}

/** Builds the request the operator confirmed, or names the first thing still missing. */
export function buildAdministrativeIntent(
  input: AdministrativeInput,
  encounter: AdministrativeEncounter,
  submission: Submission<AdministrativeIntent> = { status: "idle" },
): AdministrativeIntentCheck {
  if (!input.kind) return { ok: false, missing: "kind" };
  const decisive = input.kind !== "manual_result";
  const winner = input.winningTeamId;
  if (decisive && winner !== encounter.homeTeamId && winner !== encounter.awayTeamId) {
    return { ok: false, missing: "winner" };
  }
  const slots: RecordAdministrativeResultRequest["slots"][number][] = [];
  for (const slot of input.slots) {
    if (slot.source === "provider") {
      if (!slot.providerExternalId)
        return { ok: false, missing: "provider_match", officialSlot: slot.officialSlot };
      slots.push({
        officialSlot: slot.officialSlot,
        source: "provider",
        providerMatchRef: { providerKey: "ea-clubs", externalId: slot.providerExternalId },
      });
      continue;
    }
    const homeGoals = goals(slot.homeGoals);
    const awayGoals = goals(slot.awayGoals);
    if (homeGoals === null || awayGoals === null)
      return {
        ok: false,
        missing: "score",
        officialSlot: slot.officialSlot,
        side: homeGoals === null ? "home" : "away",
      };
    if (decisive) {
      const winnerGoals = winner === encounter.homeTeamId ? homeGoals : awayGoals;
      const loserGoals = winner === encounter.homeTeamId ? awayGoals : homeGoals;
      if (winnerGoals <= loserGoals)
        return { ok: false, missing: "contradiction", officialSlot: slot.officialSlot };
    }
    slots.push({ officialSlot: slot.officialSlot, source: "administrative", homeGoals, awayGoals });
  }
  if (decisive && !slots.some((slot) => slot.source === "administrative")) {
    return { ok: false, missing: "administrative_slot" };
  }
  if (administrativeAcknowledgementRequired(submission) && !input.acknowledged) {
    return { ok: false, missing: "acknowledgement" };
  }
  const reason = input.reason.trim();
  if (!reason) return { ok: false, missing: "reason" };
  if (!input.confirmed) return { ok: false, missing: "confirmation" };
  return {
    ok: true,
    intent: {
      kind: ADMINISTRATIVE_COMMAND,
      request: {
        kind: input.kind,
        winningTeamId: decisive ? winner : null,
        slots,
        reason,
        confirmed: true,
        acknowledgeIntegrityFlags: input.acknowledged,
        origin: input.origin,
      },
    },
  };
}

/** The body an attempt sends; replaying the same attempt sends the same body. */
export function administrativeRequestOf(
  attempt: Attempt<AdministrativeIntent>,
): RecordAdministrativeResultRequest {
  return {
    ...attempt.intent.request,
    expectedVersion: attempt.expectedVersion,
    commandKey: attempt.commandKey,
  };
}
