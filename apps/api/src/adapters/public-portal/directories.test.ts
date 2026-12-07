import type { CompetitionEntry } from "@futrob/competitions";
import type { FixtureEncounter, FixturePlan } from "@futrob/scheduling";
import { asCompetitionId, asOrganizationId, asTeamId, type TeamId } from "@futrob/shared-kernel";
import type { Team } from "@futrob/teams";
import { describe, expect, it } from "vite-plus/test";
import { TeamsPublicTeamDirectory } from "./directories.ts";

const scope = {
  organizationId: asOrganizationId("org-portal"),
  competitionId: asCompetitionId("comp-portal"),
};
const teamA = asTeamId("team-a");
const teamB = asTeamId("team-b");

/** A fixture where A plays B, so B is named publicly without being an approved entry. */
const plan = {
  stages: [
    {
      rounds: [
        {
          encounters: [
            {
              home: { kind: "team", teamId: teamA },
              away: { kind: "team", teamId: teamB },
            } as FixtureEncounter,
          ],
        },
      ],
    },
  ],
} as unknown as FixturePlan;

describe("public team directory", () => {
  const teamC = asTeamId("team-c-unapproved");
  const otherCompetition = { ...scope, competitionId: asCompetitionId("comp-other") };

  function directory() {
    const names = new Map<TeamId, string>([
      [teamA, "Alpha FC"],
      [teamB, "Beta FC"],
      [teamC, "Gamma FC"],
    ]);
    return new TeamsPublicTeamDirectory({
      teams: {
        findById: async (_organizationId, teamId) => {
          const name = names.get(teamId);
          return name ? ({ id: teamId, name } as Team) : null;
        },
      },
      entries: {
        listByCompetition: async () =>
          [
            { teamId: teamA, status: "approved" },
            { teamId: teamC, status: "pending" },
          ] as CompetitionEntry[],
      },
      fixturePlans: { listActive: async () => [plan] },
    });
  }

  it("gives each team an opaque reference, stable in a competition and different in another", async () => {
    const subject = directory();

    const first = await subject.identitiesOf(scope, [teamA, teamB]);
    const again = await subject.identitiesOf(scope, [teamA]);
    const elsewhere = await subject.identitiesOf(otherCompetition, [teamA]);

    const ref = first.get(teamA)?.ref;
    expect(ref).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(again.get(teamA)?.ref).toBe(ref);
    expect(first.get(teamB)?.ref).not.toBe(ref);
    expect(elsewhere.get(teamA)?.ref).not.toBe(ref);
    expect(ref).not.toContain(teamA);
    expect(first.get(teamA)?.name).toBe("Alpha FC");
  });

  it("resolves a reference among approved participants and fixture teams only", async () => {
    const subject = directory();
    const identities = await subject.identitiesOf(scope, [teamA, teamB, teamC]);
    const refOf = (teamId: TeamId) => identities.get(teamId)?.ref ?? "missing";

    expect(await subject.findByRef(scope, refOf(teamA))).toEqual({
      teamId: teamA,
      name: "Alpha FC",
      ref: refOf(teamA),
    });
    // In the fixture but not an approved entry.
    expect((await subject.findByRef(scope, refOf(teamB)))?.name).toBe("Beta FC");
    // A pending entry the portal never names.
    expect(await subject.findByRef(scope, refOf(teamC))).toBeNull();
    expect(await subject.findByRef(scope, teamA)).toBeNull();
    expect(await subject.findByRef(otherCompetition, refOf(teamA))).toBeNull();
  });

  it("lists approved participants with their references", async () => {
    const participants = await directory().listParticipants(scope);

    expect(participants.map(({ name }) => name)).toEqual(["Alpha FC"]);
  });
});
