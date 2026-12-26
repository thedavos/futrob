import type {
  FixtureEncounter,
  FixtureParticipantSlot,
  FixturePlaceholderSlot,
  FixturePlan,
  FixturePlanRepository,
  FixtureStage,
} from "@futrob/scheduling";
import type {
  CompetitionStandingStageKind,
  CompetitionStandingStructure,
  CompetitionStandingStructureReaderPort,
  CompetitionStandingTableStructure,
} from "@futrob/statistics";
import type { CompetitionId, EncounterId, OrganizationId, TeamId } from "@futrob/shared-kernel";

/**
 * Tables of the competition's current fixture (#359): one per league or Swiss stage and one per
 * group of a groups stage. Knockout and playoffs stages have none. A table's qualifying spots
 * are the ranks a later stage draws from it; an advanced Team keeps its rank in `advancedFrom`.
 */
export class FixtureStandingStructureReader implements CompetitionStandingStructureReaderPort {
  constructor(
    private readonly deps: { readonly fixturePlans: Pick<FixturePlanRepository, "listActive"> },
  ) {}

  async find(
    organizationId: OrganizationId,
    competitionId: CompetitionId,
  ): Promise<CompetitionStandingStructure | null> {
    const plans = await this.deps.fixturePlans.listActive(organizationId, competitionId);
    const current = currentPlanOf(plans);
    return current ? standingStructureOf(current) : null;
  }
}

/** The active plan with the highest generation. */
export function currentPlanOf(plans: readonly FixturePlan[]): FixturePlan | null {
  return plans.reduce<FixturePlan | null>(
    (latest, plan) =>
      latest && latest.generationVersion >= plan.generationVersion ? latest : plan,
    null,
  );
}

export function standingStructureOf(plan: FixturePlan): CompetitionStandingStructure {
  const ranks = drawnRanks(plan);
  const tables: CompetitionStandingTableStructure[] = [];
  for (const stage of [...plan.stages].sort((left, right) => left.order - right.order)) {
    const kind = tableKind(stage);
    if (!kind) continue;
    const encounters = stage.rounds.flatMap((round) => round.encounters);
    const groupIds =
      kind === "groups"
        ? [...new Set(encounters.flatMap((encounter) => encounter.groupId ?? []))].sort(
            (left, right) => left.localeCompare(right, "en", { numeric: true }),
          )
        : [null];
    groupIds.forEach((groupId, index) => {
      const own = encounters.filter((encounter) => (encounter.groupId ?? null) === groupId);
      const teamIds = new Set<TeamId>(kind === "swiss" ? plan.seed : []);
      for (const encounter of own) {
        for (const teamId of teamsOf(encounter)) teamIds.add(teamId);
      }
      const spots = ranks.get(rankKey(stage.id, groupId))?.size ?? 0;
      tables.push({
        stageId: stage.id,
        stageKind: kind,
        stageOrder: stage.order,
        groupId,
        groupLabel: groupId === null ? null : groupLabel(index),
        teamIds: [...teamIds],
        encounterIds: own.map((encounter): EncounterId => encounter.id),
        qualifyingSpots: spots > 0 ? spots : null,
      });
    });
  }
  return { tables };
}

/** "A" … "Z", then "AA", "AB" … for the group at that position in the stage. */
export function groupLabel(index: number): string {
  let label = "";
  for (let rest = index; rest >= 0; rest = Math.floor(rest / 26) - 1) {
    label = String.fromCharCode(65 + (rest % 26)) + label;
  }
  return label;
}

function tableKind(stage: FixtureStage): CompetitionStandingStageKind | null {
  switch (stage.kind) {
    case "league":
    case "groups":
    case "swiss":
      return stage.kind;
    case "knockout":
    case "playoffs":
      return null;
  }
}

function teamsOf(encounter: FixtureEncounter): TeamId[] {
  return [encounter.home, encounter.away].flatMap((slot) =>
    slot.kind === "team" ? [slot.teamId] : [],
  );
}

function rankKey(stageId: string, groupId: string | null): string {
  return JSON.stringify([stageId, groupId]);
}

/** Ranks each table sends to a later stage, keyed by stage and group. */
function drawnRanks(plan: FixturePlan): Map<string, Set<number>> {
  const ranks = new Map<string, Set<number>>();
  const add = (key: string, rank: number) =>
    ranks.set(key, (ranks.get(key) ?? new Set()).add(rank));
  for (const stage of plan.stages) {
    for (const round of stage.rounds) {
      for (const encounter of round.encounters) {
        for (const slot of [encounter.home, encounter.away]) {
          const source = rankSource(slot);
          if (source?.kind === "stage-rank") add(rankKey(source.stageId, null), source.rank);
          if (source?.kind === "group-rank") {
            add(rankKey(source.stageId, source.groupId), source.rank);
          }
        }
      }
    }
  }
  return ranks;
}

function rankSource(slot: FixtureParticipantSlot): FixturePlaceholderSlot | null {
  switch (slot.kind) {
    case "team":
      return slot.advancedFrom ?? null;
    case "bye":
      return null;
    case "winner":
    case "stage-rank":
    case "group-rank":
      return slot;
  }
}
