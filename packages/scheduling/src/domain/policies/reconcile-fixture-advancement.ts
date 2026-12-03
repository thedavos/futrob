import { asOfficialMatchSlotId, type EncounterId, type TeamId } from "@futrob/shared-kernel";
import type {
  FixtureEncounter,
  FixtureParticipantSlot,
  FixturePlaceholderSlot,
  FixturePlan,
  FixtureSeries,
  SeriesResolutionMode,
} from "../entities/fixture-plan.ts";
import type { OfficialEncounterScore } from "../ports/official-encounter-score-reader.port.ts";
import { planEncounters, replaceEncounter } from "./edit-fixture-encounter.ts";

export interface StandingPoints {
  readonly winPoints: number;
  readonly drawPoints: number;
  readonly lossPoints: number;
}

export interface FixtureAdvancementInput {
  readonly plan: FixturePlan;
  readonly scores: ReadonlyMap<EncounterId, OfficialEncounterScore>;
  readonly standingPoints: StandingPoints;
  /**
   * Active sanctions (ADR-0028), subtracted from a Team's points in every group or stage table
   * it plays in, before ranking. Points may go below zero, as in the official table (#359).
   */
  readonly pointDeductions?: readonly FixturePointDeduction[];
  /** Series mode for an Encounter that becomes Team vs Team through advancement. */
  readonly advancedResolutionMode: SeriesResolutionMode;
  /**
   * Organizer decisions to try instead of the ones stored in the plan, by `placeholderKey`:
   * a Team to choose, or null to drop the stored choice (#357). A Team outside the tie is ignored.
   */
  readonly tieDecisions?: ReadonlyMap<string, TeamId | null>;
}

export interface FixturePointDeduction {
  readonly teamId: TeamId;
  readonly points: number;
}

export interface FixtureAdvancementChange {
  readonly before: FixtureEncounter;
  readonly after: FixtureEncounter;
}

export type FixtureSide = "home" | "away";

/** An advanced slot whose final source is tied without configured tie-break data (DEC-017). */
export interface FixtureTieSlot {
  readonly encounterId: EncounterId;
  readonly side: FixtureSide;
  readonly placeholder: FixturePlaceholderSlot;
  /** Teams the organizer may put in this slot: the tied Teams no other slot of the tie holds. */
  readonly candidateTeamIds: readonly TeamId[];
  /** The organizer's choice in force, or null while the slot waits for one. */
  readonly decidedTeamId: TeamId | null;
}

export interface FixtureAdvancement {
  readonly changes: readonly FixtureAdvancementChange[];
  /** Every tied slot, pending or decided by the organizer. */
  readonly ties: readonly FixtureTieSlot[];
}

type Resolution =
  | { readonly status: "pending" }
  | {
      readonly status: "tie";
      /** Every Team of the tie, sorted: what a stored decision must still match. */
      readonly tiedTeamIds: readonly TeamId[];
      readonly candidateTeamIds: readonly TeamId[];
      readonly decidedTeamId: TeamId | null;
    }
  | { readonly status: "team"; readonly teamId: TeamId };

const PENDING: Resolution = { status: "pending" };

/** Picks the organizer's Team for a slot when it is still one of the given tied Teams. */
type DecisionLookup = (key: string, tiedTeamIds: readonly TeamId[]) => TeamId | null;

/**
 * Derives every advanced slot of the plan from the approved official scores. The result
 * depends only on current state, so repeating it converges and a void restores placeholders.
 */
export function reconcileFixtureAdvancement(input: FixtureAdvancementInput): FixtureAdvancement {
  const byId = new Map<EncounterId, FixtureEncounter>();
  for (const encounter of planEncounters(input.plan)) byId.set(encounter.id, encounter);
  const desired = new Map<EncounterId, FixtureEncounter>();
  const ties: FixtureTieSlot[] = [];
  const decisionFor = tieDecisionLookup(byId.values(), input.tieDecisions);

  const desiredEncounter = (encounter: FixtureEncounter): FixtureEncounter => {
    const known = desired.get(encounter.id);
    if (known) return known;
    const home = desiredSlot(encounter, "home");
    const away = desiredSlot(encounter, "away");
    const concrete = home.kind === "team" && away.kind === "team";
    const next: FixtureEncounter = {
      ...encounter,
      home,
      away,
      series: concrete
        ? (encounter.series ?? newSeries(encounter, input.advancedResolutionMode))
        : null,
    };
    desired.set(encounter.id, next);
    return next;
  };

  const desiredSlot = (encounter: FixtureEncounter, side: FixtureSide): FixtureParticipantSlot => {
    const slot = encounter[side];
    const placeholder = placeholderOf(slot);
    if (!placeholder) return slot;
    const resolution = resolve(placeholder);
    switch (resolution.status) {
      case "pending":
        return placeholder;
      case "team":
        return { kind: "team", teamId: resolution.teamId, advancedFrom: placeholder };
      case "tie": {
        const { candidateTeamIds, decidedTeamId, tiedTeamIds } = resolution;
        ties.push({
          encounterId: encounter.id,
          side,
          placeholder,
          candidateTeamIds,
          decidedTeamId,
        });
        return decidedTeamId
          ? {
              kind: "team",
              teamId: decidedTeamId,
              advancedFrom: placeholder,
              tieBreak: { candidateTeamIds: tiedTeamIds },
            }
          : { ...placeholder, pendingTie: { candidateTeamIds } };
      }
    }
  };

  const resolve = (placeholder: FixturePlaceholderSlot): Resolution => {
    switch (placeholder.kind) {
      case "winner": {
        const source = byId.get(placeholder.encounterId);
        if (!source) return PENDING;
        const winner = encounterWinner(desiredEncounter(source), input.scores);
        if (winner.status !== "tie") return winner;
        const decidedTeamId = decisionFor(placeholderKey(placeholder), winner.tiedTeamIds);
        return { ...winner, decidedTeamId };
      }
      case "group-rank":
        return rankedTeam(
          [...byId.values()]
            .filter(
              (encounter) =>
                encounter.stageId === placeholder.stageId &&
                encounter.groupId === placeholder.groupId,
            )
            .map(desiredEncounter),
          placeholder,
          input,
          decisionFor,
        );
      case "stage-rank":
        return rankedTeam(
          [...byId.values()]
            .filter((encounter) => encounter.stageId === placeholder.stageId)
            .map(desiredEncounter),
          placeholder,
          input,
          decisionFor,
        );
    }
  };

  const changes: FixtureAdvancementChange[] = [];
  for (const before of byId.values()) {
    const after = desiredEncounter(before);
    if (
      slotKey(before.home) !== slotKey(after.home) ||
      slotKey(before.away) !== slotKey(after.away) ||
      (before.series === null) !== (after.series === null)
    ) {
      changes.push({ before, after });
    }
  }
  return { changes, ties };
}

/**
 * The plan as generation saves it: reconciled with no results, so a Team facing a bye already
 * sits in its next Encounter, and an Encounter that two byes complete gets its series.
 */
export function withOpeningAdvancement(
  plan: FixturePlan,
  rules: Pick<FixtureAdvancementInput, "standingPoints" | "advancedResolutionMode">,
): FixturePlan {
  if (!hasAdvancementSlots(plan)) return plan;
  const { changes } = reconcileFixtureAdvancement({ ...rules, plan, scores: new Map() });
  return changes.reduce((current, { after }) => replaceEncounter(current, after), plan);
}

/** The placeholder behind a slot, without the tie it may be waiting on. */
export function placeholderOf(slot: FixtureParticipantSlot): FixturePlaceholderSlot | null {
  switch (slot.kind) {
    case "team":
      return slot.advancedFrom ? barePlaceholder(slot.advancedFrom) : null;
    case "bye":
      return null;
    case "winner":
    case "group-rank":
    case "stage-rank":
      return barePlaceholder(slot);
  }
}

function barePlaceholder(placeholder: FixturePlaceholderSlot): FixturePlaceholderSlot {
  switch (placeholder.kind) {
    case "winner":
      return { kind: "winner", encounterId: placeholder.encounterId };
    case "group-rank":
      return {
        kind: "group-rank",
        stageId: placeholder.stageId,
        groupId: placeholder.groupId,
        rank: placeholder.rank,
      };
    case "stage-rank":
      return { kind: "stage-rank", stageId: placeholder.stageId, rank: placeholder.rank };
  }
}

/** Identifies an advanced slot across reconciliations: one placeholder appears once per plan. */
export function placeholderKey(placeholder: FixturePlaceholderSlot): string {
  switch (placeholder.kind) {
    case "winner":
      return `winner:${placeholder.encounterId}`;
    case "group-rank":
      return `group-rank:${placeholder.stageId}:${placeholder.groupId}:${placeholder.rank}`;
    case "stage-rank":
      return `stage-rank:${placeholder.stageId}:${placeholder.rank}`;
  }
}

/**
 * Reads the organizer decisions stored in the plan, overridden by `overrides`. A decision holds
 * only while the source is tied between exactly the Teams it was taken among.
 */
function tieDecisionLookup(
  encounters: Iterable<FixtureEncounter>,
  overrides: ReadonlyMap<string, TeamId | null> | undefined,
): DecisionLookup {
  const stored = new Map<string, { teamId: TeamId; tiedTeamIds: readonly TeamId[] }>();
  for (const encounter of encounters) {
    for (const slot of [encounter.home, encounter.away]) {
      if (slot.kind !== "team" || !slot.advancedFrom || !slot.tieBreak) continue;
      stored.set(placeholderKey(slot.advancedFrom), {
        teamId: slot.teamId,
        tiedTeamIds: slot.tieBreak.candidateTeamIds,
      });
    }
  }
  return (key, tiedTeamIds) => {
    if (overrides?.has(key)) {
      const teamId = overrides.get(key) ?? null;
      return teamId && tiedTeamIds.includes(teamId) ? teamId : null;
    }
    const decision = stored.get(key);
    if (!decision || !sameTeams(decision.tiedTeamIds, tiedTeamIds)) return null;
    return tiedTeamIds.includes(decision.teamId) ? decision.teamId : null;
  };
}

function sameTeams(left: readonly TeamId[], right: readonly TeamId[]): boolean {
  return (
    left.length === right.length && sortedTeams(left).every((id, i) => id === sortedTeams(right)[i])
  );
}

function sortedTeams(teamIds: Iterable<TeamId>): TeamId[] {
  return [...teamIds].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
}

export function hasAdvancementSlots(plan: FixturePlan): boolean {
  for (const encounter of planEncounters(plan)) {
    if (placeholderOf(encounter.home) || placeholderOf(encounter.away)) return true;
  }
  return false;
}

function encounterWinner(
  encounter: FixtureEncounter,
  scores: ReadonlyMap<EncounterId, OfficialEncounterScore>,
): Resolution {
  const { home, away } = encounter;
  if (home.kind === "team" && away.kind === "bye") return { status: "team", teamId: home.teamId };
  if (home.kind === "bye" && away.kind === "team") return { status: "team", teamId: away.teamId };
  if (home.kind !== "team" || away.kind !== "team" || !encounter.series) return PENDING;
  const score = scores.get(encounter.id);
  if (!score) return PENDING;
  const side = seriesWinnerSide(encounter.series.resolutionMode, score.slots);
  if (side === null) {
    const tiedTeamIds = sortedTeams([home.teamId, away.teamId]);
    return { status: "tie", tiedTeamIds, candidateTeamIds: tiedTeamIds, decidedTeamId: null };
  }
  return { status: "team", teamId: side === "home" ? home.teamId : away.teamId };
}

/**
 * The side that wins a played series under its resolution mode, or null on a tie. Aggregate
 * mode adds goals; independent mode counts the matches each side won.
 */
export function seriesWinnerSide(
  resolutionMode: SeriesResolutionMode,
  slots: readonly { readonly homeGoals: number; readonly awayGoals: number }[],
): "home" | "away" | null {
  let homeValue = 0;
  let awayValue = 0;
  for (const slot of slots) {
    switch (resolutionMode) {
      case "aggregate_score":
        homeValue += slot.homeGoals;
        awayValue += slot.awayGoals;
        break;
      case "independent_matches":
        homeValue += Number(slot.homeGoals > slot.awayGoals);
        awayValue += Number(slot.awayGoals > slot.homeGoals);
        break;
    }
  }
  if (homeValue === awayValue) return null;
  return homeValue > awayValue ? "home" : "away";
}

interface StandingRow {
  readonly teamId: TeamId;
  points: number;
  goalsFor: number;
  goalsAgainst: number;
}

/**
 * Ranks a group or stage once every Team vs Team Encounter in it has an approved result.
 * Order: points after active deductions, goal difference, goals for. A tie that touches the
 * requested rank goes to organizer review instead of an implicit order (DEC-014 continues with
 * criteria not modeled). The ranks a tie spans share its Teams: a Team the organizer put in one
 * of them leaves the others, and the last Team left takes the last rank without a decision.
 */
function rankedTeam(
  encounters: readonly FixtureEncounter[],
  placeholder: Extract<FixturePlaceholderSlot, { readonly rank: number }>,
  input: FixtureAdvancementInput,
  decisionFor: DecisionLookup,
): Resolution {
  const { rank } = placeholder;
  const rows = new Map<TeamId, StandingRow>();
  const row = (teamId: TeamId): StandingRow => {
    const existing = rows.get(teamId);
    if (existing) return existing;
    const created = { teamId, points: 0, goalsFor: 0, goalsAgainst: 0 };
    rows.set(teamId, created);
    return created;
  };
  const record = (home: StandingRow, away: StandingRow, homeGoals: number, awayGoals: number) => {
    const { winPoints, drawPoints, lossPoints } = input.standingPoints;
    home.goalsFor += homeGoals;
    home.goalsAgainst += awayGoals;
    away.goalsFor += awayGoals;
    away.goalsAgainst += homeGoals;
    home.points +=
      homeGoals > awayGoals ? winPoints : homeGoals === awayGoals ? drawPoints : lossPoints;
    away.points +=
      awayGoals > homeGoals ? winPoints : homeGoals === awayGoals ? drawPoints : lossPoints;
  };

  for (const encounter of encounters) {
    const { home, away, series } = encounter;
    if (home.kind !== "team" || away.kind !== "team" || !series) {
      if (placeholderOf(home) || placeholderOf(away)) return PENDING;
      continue;
    }
    const score = input.scores.get(encounter.id);
    if (!score) return PENDING;
    const homeRow = row(home.teamId);
    const awayRow = row(away.teamId);
    if (series.resolutionMode === "aggregate_score") {
      record(
        homeRow,
        awayRow,
        score.slots.reduce((total, slot) => total + slot.homeGoals, 0),
        score.slots.reduce((total, slot) => total + slot.awayGoals, 0),
      );
      continue;
    }
    for (const slot of score.slots) record(homeRow, awayRow, slot.homeGoals, slot.awayGoals);
  }
  // Only Teams of this table: a deduction never adds a Team from another group.
  for (const deduction of input.pointDeductions ?? []) {
    const sanctioned = rows.get(deduction.teamId);
    if (sanctioned) sanctioned.points -= deduction.points;
  }

  const table = [...rows.values()].sort(
    (left, right) =>
      right.points - left.points ||
      right.goalsFor - right.goalsAgainst - (left.goalsFor - left.goalsAgainst) ||
      right.goalsFor - left.goalsFor,
  );
  const ranked = table[rank - 1];
  if (!ranked) return PENDING;
  const sameStanding = (other: StandingRow) =>
    other.points === ranked.points &&
    other.goalsFor === ranked.goalsFor &&
    other.goalsAgainst - other.goalsFor === ranked.goalsAgainst - ranked.goalsFor;
  // Sorting on the compared criteria keeps a tie contiguous: it spans ranks first..last.
  const first = table.findIndex(sameStanding) + 1;
  const tied = table.filter(sameStanding);
  if (tied.length === 1) return { status: "team", teamId: ranked.teamId };
  const tiedTeamIds = sortedTeams(tied.map((row) => row.teamId));

  const decided = new Map<number, TeamId>();
  for (let tiedRank = first; tiedRank < first + tied.length; tiedRank += 1) {
    const teamId = decisionFor(placeholderKey({ ...placeholder, rank: tiedRank }), tiedTeamIds);
    if (teamId) decided.set(tiedRank, teamId);
  }
  // Two ranks never hold the same Team: such conflicting choices both lapse.
  const counts = new Map<TeamId, number>();
  for (const teamId of decided.values()) counts.set(teamId, (counts.get(teamId) ?? 0) + 1);
  for (const [tiedRank, teamId] of decided) {
    if ((counts.get(teamId) ?? 0) > 1) decided.delete(tiedRank);
  }

  const taken = new Set(
    [...decided].filter(([tiedRank]) => tiedRank !== rank).map(([, teamId]) => teamId),
  );
  const candidateTeamIds = tiedTeamIds.filter((teamId) => !taken.has(teamId));
  const decidedTeamId = decided.get(rank) ?? null;
  if (!decidedTeamId && candidateTeamIds.length === 1) {
    return { status: "team", teamId: candidateTeamIds[0]! };
  }
  return { status: "tie", tiedTeamIds, candidateTeamIds, decidedTeamId };
}

function newSeries(
  encounter: FixtureEncounter,
  resolutionMode: SeriesResolutionMode,
): FixtureSeries {
  const slots: readonly (1 | 2)[] = encounter.officialMatchCount === 1 ? [1] : [1, 2];
  return {
    id: `${encounter.id}:series`,
    resolutionMode,
    officialMatches: slots.map((slot) => ({
      id: asOfficialMatchSlotId(`${encounter.id}:official-match:${slot}`),
      slot,
    })),
  };
}

/** Everything a write must persist about a slot, ties included. */
function slotKey(slot: FixtureParticipantSlot): string {
  switch (slot.kind) {
    case "team": {
      const origin = slot.advancedFrom ? placeholderKey(slot.advancedFrom) : "";
      const tieBreak = slot.tieBreak ? sortedTeams(slot.tieBreak.candidateTeamIds).join(",") : "";
      return `team:${slot.teamId}:${origin}:${tieBreak}`;
    }
    case "bye":
      return "bye";
    case "winner":
    case "group-rank":
    case "stage-rank": {
      const tie = slot.pendingTie ? sortedTeams(slot.pendingTie.candidateTeamIds).join(",") : "";
      return `${placeholderKey(slot)}:${tie}`;
    }
  }
}
