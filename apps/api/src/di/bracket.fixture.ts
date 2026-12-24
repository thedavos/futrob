import {
  asFixtureRoundId,
  asFixtureStageId,
  type FixtureEncounter,
  type FixturePlan,
} from "@futrob/scheduling";
import { asEncounterId, asOfficialMatchSlotId } from "@futrob/shared-kernel";
import {
  AWAY,
  COMPETITION,
  ENCOUNTER,
  HOME,
  ORG,
  SECOND_ENCOUNTER,
} from "./official-selection.composition.fixture.ts";

const STAGE = asFixtureStageId("bracket:stage:1");
export const FINAL = asEncounterId("bracket:final");

export function encounter(
  id: FixtureEncounter["id"],
  round: number,
  home: FixtureEncounter["home"],
  away: FixtureEncounter["away"],
): FixtureEncounter {
  const concrete = home.kind === "team" && away.kind === "team";
  return {
    id,
    stageId: STAGE,
    roundId: asFixtureRoundId(`${STAGE}:round:${round}`),
    order: 1,
    home,
    away,
    scheduledStartAt: new Date("2026-09-14T20:00:00.000Z"),
    officialMatchCount: 1,
    series: concrete
      ? {
          id: `${id}:series`,
          resolutionMode: "independent_matches",
          officialMatches: [{ id: asOfficialMatchSlotId(`${id}:official-match:1`), slot: 1 }],
        }
      : null,
  };
}

export const bracket: FixturePlan = {
  id: "bracket",
  revision: 1,
  status: "active",
  generationKey: "bracket",
  generationFingerprint: "bracket",
  organizationId: ORG,
  competitionId: COMPETITION,
  rulesVersion: 1,
  generationVersion: 1,
  format: "knockout",
  timeZone: "America/Lima",
  homeAndAway: false,
  seed: [HOME, AWAY],
  stages: [
    {
      id: STAGE,
      kind: "knockout",
      order: 1,
      rounds: [
        {
          id: asFixtureRoundId(`${STAGE}:round:1`),
          stageId: STAGE,
          number: 1,
          scheduledStartAt: new Date("2026-09-14T20:00:00.000Z"),
          encounters: [
            encounter(ENCOUNTER, 1, { kind: "team", teamId: HOME }, { kind: "team", teamId: AWAY }),
            {
              ...encounter(
                SECOND_ENCOUNTER,
                1,
                { kind: "team", teamId: HOME },
                { kind: "team", teamId: AWAY },
              ),
              order: 2,
            },
          ],
        },
        {
          id: asFixtureRoundId(`${STAGE}:round:2`),
          stageId: STAGE,
          number: 2,
          scheduledStartAt: new Date("2026-09-21T20:00:00.000Z"),
          encounters: [
            encounter(
              FINAL,
              2,
              { kind: "winner", encounterId: SECOND_ENCOUNTER },
              { kind: "winner", encounterId: ENCOUNTER },
            ),
          ],
        },
      ],
    },
  ],
};

export const stageRules = {
  officialMatchesPerEncounter: 1 as const,
  resolutionMode: "independent_matches" as const,
  winPoints: 3,
  drawPoints: 1,
  lossPoints: 0,
  allowRescheduling: false,
  maxReschedulesPerTeam: 0,
  minimumRescheduleNoticeHours: 0,
  rescheduleProposalExpiryHours: 12,
  rescheduleRequiresOpponentApproval: false,
  rescheduleRequiresOrganizerApproval: false,
};
