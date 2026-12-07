import type { CompetitionEntry } from "@futrob/competitions";
import type { FixtureEncounter, FixturePlan } from "@futrob/scheduling";
import { asCompetitionId, asOrganizationId, asTeamId, type TeamId } from "@futrob/shared-kernel";
import type {
  CompetitionRosterMembership,
  ExternalClubConnection,
  PlayerExternalClubAssociation,
  Team,
} from "@futrob/teams";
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
  const CREST =
    "https://eafc26.content.easports.com/fc/fltOnlineAssets/26E4D4D6-8DBB-4A9A-BD99-9C47D3AA341D/2026/fcweb/crests/256x256/l131001.png";

  function directory(
    options: {
      readonly connection?: Partial<ExternalClubConnection> | null;
      readonly associations?: Readonly<Record<string, Partial<PlayerExternalClubAssociation>[]>>;
    } = {},
  ) {
    const names = new Map<TeamId, string>([
      [teamA, "Alpha FC"],
      [teamB, "Beta FC"],
      [teamC, "Gamma FC"],
    ]);
    const association = (value: Partial<PlayerExternalClubAssociation>) =>
      ({
        providerKey: "ea-clubs",
        externalClubId: "club-a",
        imageUrl: null,
        ...value,
      }) as PlayerExternalClubAssociation;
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
      connections: {
        findByTeam: async (teamId) =>
          teamId === teamA && options.connection !== null
            ? ({
                teamId,
                providerKey: "ea-clubs",
                externalClubId: "club-a",
                gameEdition: "fc26",
                ...options.connection,
              } as ExternalClubConnection)
            : null,
      },
      rosters: {
        listByTeam: async (_organizationId, _competitionId, teamId) =>
          teamId === teamA
            ? (["profile-1", "profile-2"].map((playerProfileId) => ({
                playerProfileId,
              })) as CompetitionRosterMembership[])
            : [],
      },
      associations: {
        listByPlayerProfile: async (playerProfileId) =>
          (options.associations?.[playerProfileId] ?? []).map(association),
      },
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

  it("takes the crest a roster player captured for the team's connected club", async () => {
    const crest = await directory({
      associations: {
        "profile-1": [{ externalClubId: "club-other", imageUrl: "https://other.png" }],
        "profile-2": [
          { externalClubId: "club-a", imageUrl: null },
          { externalClubId: "club-a", imageUrl: CREST },
        ],
      },
    }).crestUrlOf(scope, teamA);

    expect(crest).toBe(CREST);
  });

  it("has no crest without a club connection or a captured image of that club", async () => {
    const associations = { "profile-1": [{ externalClubId: "club-a", imageUrl: CREST }] };

    expect(await directory({ connection: null, associations }).crestUrlOf(scope, teamA)).toBeNull();
    expect(
      await directory({
        associations: { "profile-1": [{ externalClubId: "club-b", imageUrl: CREST }] },
      }).crestUrlOf(scope, teamA),
    ).toBeNull();
    expect(await directory({ associations }).crestUrlOf(scope, teamB)).toBeNull();
  });

  it("publishes only a crest on the EA crest CDN of the connected club's edition", async () => {
    const declared = (imageUrl: string) =>
      directory({ associations: { "profile-1": [{ externalClubId: "club-a", imageUrl }] } });

    for (const imageUrl of [
      "https://tracker.example/crest.png",
      "https://eafc26.content.easports.com.tracker.example/fcweb/crests/256x256/l131001.png",
      "https://eafc25.content.easports.com/fc/fltOnlineAssets/25E4CDAE-799B-45BE-B257-667FDCDE8044/2025/fcweb/crests/256x256/l131001.png",
      `${CREST}?track=1`,
    ]) {
      expect(await declared(imageUrl).crestUrlOf(scope, teamA), imageUrl).toBeNull();
    }
    expect(await declared(CREST).crestUrlOf(scope, teamA)).toBe(CREST);
  });
});
