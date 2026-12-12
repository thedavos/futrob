import type {
  FixtureEncounter,
  FixturePlan,
  FixturePlanRepository,
  FixtureRoundId,
  FixtureStage,
  SeriesResolutionMode,
} from "@futrob/scheduling";
import {
  compareTime,
  type CompetitionId,
  type EncounterId,
  type OrganizationId,
  type TeamId,
} from "@futrob/shared-kernel";

export type PairedEncounter = {
  readonly encounter: Pick<FixtureEncounter, "id" | "scheduledStartAt" | "officialMatchCount">;
  readonly resolutionMode: SeriesResolutionMode | null;
  readonly homeTeamId: TeamId;
  readonly awayTeamId: TeamId;
  readonly roundNumber: number;
  readonly roundId: FixtureRoundId;
  readonly totalRounds: number;
  readonly stage: Pick<FixtureStage, "id" | "kind" | "order">;
};

export type CompetitionEncounterCursorKey = {
  readonly scheduledStartAt: Date;
  readonly stageOrder: number;
  readonly roundNumber: number;
  readonly encounterId: EncounterId;
};

export interface PairedEncounterReader extends Pick<FixturePlanRepository, "listActive"> {
  /** At most limit paired Encounters across all active plans, strictly after the key. */
  listActivePairedEncounters(input: {
    readonly organizationId: OrganizationId;
    readonly competitionId: CompetitionId;
    readonly after?: CompetitionEncounterCursorKey;
    readonly limit: number;
  }): Promise<readonly PairedEncounter[]>;
}

export function keyOfPaired(entry: PairedEncounter): CompetitionEncounterCursorKey {
  return {
    scheduledStartAt: entry.encounter.scheduledStartAt,
    stageOrder: entry.stage.order,
    roundNumber: entry.roundNumber,
    encounterId: entry.encounter.id,
  };
}

function compareCursorKeys(
  left: CompetitionEncounterCursorKey,
  right: CompetitionEncounterCursorKey,
): number {
  return (
    compareTime(left.scheduledStartAt, right.scheduledStartAt) ||
    left.stageOrder - right.stageOrder ||
    left.roundNumber - right.roundNumber ||
    (left.encounterId < right.encounterId ? -1 : left.encounterId > right.encounterId ? 1 : 0)
  );
}

export function orderedPairedEncounters(
  plans: readonly FixturePlan[],
  after?: CompetitionEncounterCursorKey,
): PairedEncounter[] {
  const paired = plans.flatMap(pairedEncounters);
  const candidates = after
    ? paired.filter((entry) => compareCursorKeys(keyOfPaired(entry), after) > 0)
    : paired;
  return candidates.sort((left, right) => compareCursorKeys(keyOfPaired(left), keyOfPaired(right)));
}

/**
 * Encounters of a plan still to be played or already played: two teams on the slots, which leaves
 * out byes and placeholders, and not closed without a result, which will never have one.
 */
export function pairedEncounters(plan: FixturePlan): PairedEncounter[] {
  return plan.stages.flatMap((stage) =>
    stage.rounds.flatMap((round) =>
      round.encounters.flatMap((encounter): PairedEncounter[] =>
        encounter.home.kind === "team" &&
        encounter.away.kind === "team" &&
        !encounter.closedWithoutResult
          ? [
              {
                encounter,
                resolutionMode: encounter.series?.resolutionMode ?? null,
                homeTeamId: encounter.home.teamId,
                awayTeamId: encounter.away.teamId,
                roundNumber: round.number,
                roundId: round.id,
                totalRounds: stage.rounds.length,
                stage: { id: stage.id, kind: stage.kind, order: stage.order },
              },
            ]
          : [],
      ),
    ),
  );
}
