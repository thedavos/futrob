import type { FixtureParticipantSlotDto, FixturePlanDto } from "@futrob/api-contracts";
import type { FixtureParticipantSlot, FixturePlan } from "@futrob/scheduling";

export function fixturePlanDto(plan: FixturePlan): FixturePlanDto {
  return {
    id: plan.id,
    revision: plan.revision,
    status: plan.status,
    generationKey: plan.generationKey,
    organizationId: plan.organizationId,
    competitionId: plan.competitionId,
    rulesVersion: plan.rulesVersion,
    generationVersion: plan.generationVersion,
    format: plan.format,
    timeZone: plan.timeZone,
    homeAndAway: plan.homeAndAway,
    seed: [...plan.seed],
    withdrawnTeamIds: plan.withdrawnTeamIds?.length ? [...plan.withdrawnTeamIds] : undefined,
    stages: plan.stages.map((stage) => ({
      id: stage.id,
      kind: stage.kind,
      order: stage.order,
      rounds: stage.rounds.map((round) => ({
        id: round.id,
        stageId: round.stageId,
        number: round.number,
        scheduledStartAt: round.scheduledStartAt.toISOString(),
        encounters: round.encounters.map((encounter) => {
          const dto = {
            id: encounter.id,
            stageId: encounter.stageId,
            roundId: encounter.roundId,
            order: encounter.order,
            home: slotDto(encounter.home),
            away: slotDto(encounter.away),
            scheduledStartAt: encounter.scheduledStartAt.toISOString(),
            officialMatchCount: encounter.officialMatchCount,
            series: encounter.series
              ? {
                  id: encounter.series.id,
                  resolutionMode: encounter.series.resolutionMode,
                  officialMatches: encounter.series.officialMatches.map((match) => ({
                    id: match.id,
                    slot: match.slot,
                  })),
                }
              : null,
          };
          return {
            ...dto,
            groupId: encounter.groupId,
            closedWithoutResult: encounter.closedWithoutResult,
          };
        }),
      })),
    })),
  };
}

/** The public shape of a slot: where it advanced from stays internal; ties are shown (#357). */
function slotDto(slot: FixtureParticipantSlot): FixtureParticipantSlotDto {
  switch (slot.kind) {
    case "team":
      return slot.tieBreak
        ? {
            kind: "team",
            teamId: slot.teamId,
            tieBreak: { candidateTeamIds: [...slot.tieBreak.candidateTeamIds] },
          }
        : { kind: "team", teamId: slot.teamId };
    case "bye":
      return { kind: "bye" };
    case "winner":
    case "group-rank":
    case "stage-rank": {
      const { pendingTie, ...placeholder } = slot;
      return pendingTie
        ? { ...placeholder, pendingTie: { candidateTeamIds: [...pendingTie.candidateTeamIds] } }
        : placeholder;
    }
  }
}
