import { externalReferenceKey, type ExternalReference } from "@futrob/game-data";
import type { TeamId } from "@futrob/shared-kernel";
import type {
  AdministrativeDecision,
  AdministrativeResultKind,
  AdministrativeResultOrigin,
} from "../entities/official-result.ts";
import type { EncounterOrientedSlotScore } from "./slot-orientation.ts";

/** Highest goal count an operator may record for one administrative slot. */
export const ADMINISTRATIVE_MAX_GOALS = 99;

/** One slot as the operator submits it; goals are oriented to the Encounter's Teams. */
export type AdministrativeSlotInput =
  | {
      readonly officialSlot: number;
      readonly source: "provider";
      readonly providerMatchRef: ExternalReference;
    }
  | {
      readonly officialSlot: number;
      readonly source: "administrative";
      readonly homeGoals: number;
      readonly awayGoals: number;
    };

export type NormalizedAdministrativeSlot =
  | {
      readonly officialSlot: 1 | 2;
      readonly source: "provider";
      readonly providerMatchRef: ExternalReference;
    }
  | {
      readonly officialSlot: 1 | 2;
      readonly source: "administrative";
      readonly homeGoals: number;
      readonly awayGoals: number;
    };

export type AdministrativeResultIssue =
  | { readonly kind: "count"; readonly expected: number; readonly received: number }
  | { readonly kind: "slots"; readonly expected: number }
  | { readonly kind: "duplicate_reference" }
  | { readonly kind: "invalid_score"; readonly officialSlot: number }
  | { readonly kind: "winner_required" }
  | { readonly kind: "winner_not_participant" }
  | { readonly kind: "winner_not_allowed" }
  | { readonly kind: "administrative_slot_required" }
  | { readonly kind: "score_contradicts_winner"; readonly officialSlot: number }
  | { readonly kind: "series_contradicts_winner" }
  | { readonly kind: "provider_slot_unattributable"; readonly officialSlot: number };

export interface AdministrativeEncounter {
  readonly homeTeamId: TeamId;
  readonly awayTeamId: TeamId;
  readonly officialMatchCount: 1 | 2;
}

export type NormalizedAdministrativeResult =
  | {
      readonly ok: true;
      readonly value: AdministrativeDecision & {
        readonly slots: readonly NormalizedAdministrativeSlot[];
      };
    }
  | { readonly ok: false; readonly issue: AdministrativeResultIssue };

function fail(issue: AdministrativeResultIssue): NormalizedAdministrativeResult {
  return { ok: false, issue };
}

function validGoals(goals: number): boolean {
  return Number.isSafeInteger(goals) && goals >= 0 && goals <= ADMINISTRATIVE_MAX_GOALS;
}

/**
 * Validates an administrative result against the Encounter: exactly one entry per slot
 * `1..officialMatchCount`, each either an EA match or a score, no EA match twice, and a
 * winner that fits the kind. A walkover or an administrative defeat names a participating
 * winner, has at least one administrative slot and every administrative slot goes to the
 * winner. A manual result has no declared winner: its score decides.
 */
export function normalizeAdministrativeResult(
  input: {
    readonly kind: AdministrativeResultKind;
    readonly winningTeamId: TeamId | null;
    readonly slots: readonly AdministrativeSlotInput[];
  },
  encounter: AdministrativeEncounter,
): NormalizedAdministrativeResult {
  const expected = encounter.officialMatchCount;
  if (input.slots.length !== expected) {
    return fail({ kind: "count", expected, received: input.slots.length });
  }
  const numbers = new Set(input.slots.map((slot) => slot.officialSlot));
  const exact = Array.from({ length: expected }, (_, index) => index + 1);
  if (numbers.size !== input.slots.length || !exact.every((slot) => numbers.has(slot))) {
    return fail({ kind: "slots", expected });
  }
  const seen = new Set<string>();
  for (const slot of input.slots) {
    if (slot.source === "provider") {
      const key = externalReferenceKey(slot.providerMatchRef);
      if (seen.has(key)) return fail({ kind: "duplicate_reference" });
      seen.add(key);
    } else if (!validGoals(slot.homeGoals) || !validGoals(slot.awayGoals)) {
      return fail({ kind: "invalid_score", officialSlot: slot.officialSlot });
    }
  }

  const slots = [...input.slots]
    .sort((left, right) => left.officialSlot - right.officialSlot)
    .map((slot): NormalizedAdministrativeSlot => {
      const officialSlot = slot.officialSlot === 1 ? 1 : 2;
      return slot.source === "provider"
        ? {
            officialSlot,
            source: "provider",
            providerMatchRef: {
              providerKey: slot.providerMatchRef.providerKey,
              externalId: slot.providerMatchRef.externalId,
            },
          }
        : {
            officialSlot,
            source: "administrative",
            homeGoals: slot.homeGoals,
            awayGoals: slot.awayGoals,
          };
    });

  if (input.kind === "manual_result") {
    if (input.winningTeamId !== null) return fail({ kind: "winner_not_allowed" });
    return { ok: true, value: { kind: input.kind, winningTeamId: null, slots } };
  }

  const winner = input.winningTeamId;
  if (winner === null) return fail({ kind: "winner_required" });
  if (winner !== encounter.homeTeamId && winner !== encounter.awayTeamId) {
    return fail({ kind: "winner_not_participant" });
  }
  if (!slots.some((slot) => slot.source === "administrative")) {
    return fail({ kind: "administrative_slot_required" });
  }
  const winnerIsHome = winner === encounter.homeTeamId;
  for (const slot of slots) {
    if (slot.source !== "administrative") continue;
    const winnerGoals = winnerIsHome ? slot.homeGoals : slot.awayGoals;
    const loserGoals = winnerIsHome ? slot.awayGoals : slot.homeGoals;
    if (winnerGoals <= loserGoals) {
      return fail({ kind: "score_contradicts_winner", officialSlot: slot.officialSlot });
    }
  }
  return { ok: true, value: { kind: input.kind, winningTeamId: winner, slots } };
}

/**
 * How a two-match series is decided, as scheduling stores it on the Encounter's series:
 * aggregate goals, or matches won. Results reads it through a port and never imports
 * scheduling.
 */
export type SeriesResolutionMode = "aggregate_score" | "independent_matches";

/**
 * Once EA slots are read, a walkover or an administrative defeat must still give the series
 * to the declared winner under the rule the bracket applies (`resolutionMode`), or the bracket
 * would advance someone else or wait for a tiebreak. `null` marks an EA slot whose clubs are
 * not the Encounter's Teams, so its goals cannot be attributed.
 */
export function administrativeSeriesIssue(
  decision: AdministrativeDecision,
  slots: readonly (EncounterOrientedSlotScore | null)[],
  homeTeamId: TeamId,
  resolutionMode: SeriesResolutionMode,
): AdministrativeResultIssue | null {
  if (decision.kind === "manual_result" || decision.winningTeamId === null) return null;
  let home = 0;
  let away = 0;
  for (const [index, slot] of slots.entries()) {
    if (slot === null) return { kind: "provider_slot_unattributable", officialSlot: index + 1 };
    if (resolutionMode === "aggregate_score") {
      home += slot.homeGoals;
      away += slot.awayGoals;
    } else {
      home += Number(slot.homeGoals > slot.awayGoals);
      away += Number(slot.awayGoals > slot.homeGoals);
    }
  }
  const winnerIsHome = decision.winningTeamId === homeTeamId;
  const winnerValue = winnerIsHome ? home : away;
  const loserValue = winnerIsHome ? away : home;
  return winnerValue > loserValue ? null : { kind: "series_contradicts_winner" };
}

/** What the decision referenced by an origin established, as read from its owner. */
export type AdministrativeOriginFacts =
  | { readonly kind: "walkover"; readonly winningTeamId: TeamId }
  | { readonly kind: "administrative_defeat"; readonly losingTeamId: TeamId };

/**
 * An origin must back the same decision: a reschedule resolved as a walkover for the same
 * winner, or an active administrative defeat whose sanctioned Team is the loser. A manual
 * result has no origin.
 */
export function administrativeOriginMatches(
  origin: Pick<AdministrativeResultOrigin, "type">,
  facts: AdministrativeOriginFacts | null,
  decision: AdministrativeDecision,
  encounter: Pick<AdministrativeEncounter, "homeTeamId" | "awayTeamId">,
): boolean {
  if (!facts || decision.winningTeamId === null) return false;
  if (origin.type === "schedule_change_request") {
    return (
      decision.kind === "walkover" &&
      facts.kind === "walkover" &&
      facts.winningTeamId === decision.winningTeamId
    );
  }
  if (decision.kind !== "administrative_defeat" || facts.kind !== "administrative_defeat") {
    return false;
  }
  const rival =
    facts.losingTeamId === encounter.homeTeamId
      ? encounter.awayTeamId
      : facts.losingTeamId === encounter.awayTeamId
        ? encounter.homeTeamId
        : null;
  return rival !== null && rival === decision.winningTeamId;
}
