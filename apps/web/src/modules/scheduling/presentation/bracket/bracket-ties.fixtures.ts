import type { GetCurrentCompetitionFixtureResponse } from "@futrob/api-contracts";
import { groupsThenKnockout } from "./bracket.fixtures.ts";

/**
 * Story and test data only (#357): groups then knockout once the group stage is official. The
 * second of group B is still tied between two Teams, and the organizer already chose the winner
 * of group B from another tie, a choice they can still change.
 */
export const groupsWithTies: GetCurrentCompetitionFixtureResponse = {
  ...groupsThenKnockout,
  fixture: groupsThenKnockout.fixture && {
    ...groupsThenKnockout.fixture,
    stages: groupsThenKnockout.fixture.stages.map((stage) =>
      stage.kind !== "knockout"
        ? stage
        : {
            ...stage,
            rounds: stage.rounds.map((round) =>
              round.number !== 1
                ? round
                : {
                    ...round,
                    encounters: round.encounters.map((encounter) =>
                      encounter.order === 1
                        ? {
                            ...encounter,
                            home: { kind: "team" as const, teamId: "team-1" },
                            away: {
                              kind: "group-rank" as const,
                              stageId: "fixture-cup:stage:groups",
                              groupId: "group-2",
                              rank: 2,
                              pendingTie: { candidateTeamIds: ["team-4", "team-8"] },
                            },
                          }
                        : {
                            ...encounter,
                            home: {
                              kind: "team" as const,
                              teamId: "team-3",
                              tieBreak: { candidateTeamIds: ["team-3", "team-7"] },
                            },
                            away: { kind: "team" as const, teamId: "team-5" },
                          },
                    ),
                  },
            ),
          },
    ),
  },
};
