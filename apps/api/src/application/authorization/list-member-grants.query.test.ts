import type { AccessGrant } from "@futrob/organizations";
import {
  asActorId,
  asCompetitionId,
  asEncounterId,
  asOrganizationId,
  asTeamId,
  ok,
  type Permission,
} from "@futrob/shared-kernel";
import { asFixtureStageId } from "@futrob/scheduling";
import { describe, expect, it } from "vite-plus/test";
import { ListMemberGrantsQuery } from "./list-member-grants.query.ts";

const ORG = asOrganizationId("org-1");
const OTHER_ORG = asOrganizationId("org-2");
const MEMBER = asActorId("member-1");

function grant(id: string, scopeType: AccessGrant["scopeType"], scopeId: string): AccessGrant {
  return {
    id,
    organizationId: ORG,
    actorId: MEMBER,
    permission: "encounters.schedule.manage" as Permission,
    effect: "allow",
    scopeType,
    scopeId,
    grantedByActorId: asActorId("organizer-1"),
    reason: null,
    createdAt: new Date("2026-10-01T12:00:00.000Z"),
    updatedAt: new Date("2026-10-01T12:00:00.000Z"),
  };
}

function encounter(id: string, organizationId: typeof ORG, competitionId: string) {
  return {
    encounterId: asEncounterId(id),
    organizationId,
    competitionId: asCompetitionId(competitionId),
    stageId: asFixtureStageId("stage-1"),
    homeTeamId: asTeamId("home"),
    awayTeamId: asTeamId("away"),
    scheduledStartAt: new Date("2026-10-10T20:00:00.000Z"),
    officialMatchCount: 1 as const,
  };
}

describe("ListMemberGrantsQuery", () => {
  it("names the competition each grant applies within, never one from another organization", async () => {
    const query = new ListMemberGrantsQuery({
      grants: {
        execute: async () =>
          ok([
            grant("org", "organization", ORG),
            grant("comp", "competition", "comp-a"),
            grant("enc", "encounter", "enc-1"),
            grant("foreign", "encounter", "enc-2"),
            grant("team", "team", "team-1"),
          ]),
      },
      encounters: {
        findByIds: async () => [
          encounter("enc-1", ORG, "comp-b"),
          encounter("enc-2", OTHER_ORG, "comp-x"),
        ],
      },
    });

    const result = await query.execute({
      actorId: asActorId("organizer-1"),
      organizationId: ORG,
      targetActorId: MEMBER,
    });

    expect(result.isOk() && result.value.map((item) => [item.id, item.competitionId])).toEqual([
      ["org", null],
      ["comp", "comp-a"],
      ["enc", "comp-b"],
      ["foreign", null],
      ["team", null],
    ]);
  });
});
