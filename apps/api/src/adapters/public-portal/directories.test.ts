import { asCompetitionId, asOrganizationId, asTeamId, type TeamId } from "@futrob/shared-kernel";
import type { CompetitionRosterMembership, PlayerGameAccount, Team } from "@futrob/teams";
import { describe, expect, it } from "vite-plus/test";
import { InMemoryExternalClubConnectionRepository } from "@/adapters/teams/external-club-connection.repository.ts";
import { RosterPublicPlayerDirectory, TeamsPublicTeamDirectory } from "./directories.ts";

const scope = {
  organizationId: asOrganizationId("org-portal"),
  competitionId: asCompetitionId("comp-portal"),
};
const teamA = asTeamId("team-a");
const teamB = asTeamId("team-b");

describe("public team directory", () => {
  const teamC = asTeamId("team-c-unapproved");
  const otherCompetition = { ...scope, competitionId: asCompetitionId("comp-other") };

  function directory() {
    const names = new Map<TeamId, string>([
      [teamA, "Alpha FC"],
      [teamB, "Beta FC"],
      [teamC, "Gamma FC"],
    ]);
    let findByIdsCalls = 0;
    let approvedIdCalls = 0;
    let activeTeamIdCalls = 0;
    const connections = new InMemoryExternalClubConnectionRepository();
    return {
      connections,
      counts: () => ({ findByIdsCalls, approvedIdCalls, activeTeamIdCalls }),
      subject: new TeamsPublicTeamDirectory({
        teams: {
          findByIds: async (_organizationId, teamIds) => {
            findByIdsCalls += 1;
            return teamIds.flatMap((teamId) => {
              const name = names.get(teamId);
              return name ? [{ id: teamId, name } as Team] : [];
            });
          },
        },
        entries: {
          listApprovedTeamIdsByCompetition: async () => {
            approvedIdCalls += 1;
            return [teamA];
          },
        },
        fixturePlans: {
          listActiveTeamIds: async () => {
            activeTeamIdCalls += 1;
            return [teamA, teamB];
          },
        },
        connections,
      }),
    };
  }

  it("gives each team an opaque reference, stable in a competition and different in another", async () => {
    const { subject, counts } = directory();

    const first = await subject.identitiesOf(scope, [teamA, teamB, teamA]);
    const again = await subject.identitiesOf(scope, [teamA]);
    const elsewhere = await subject.identitiesOf(otherCompetition, [teamA]);

    const ref = first.get(teamA)?.ref;
    expect(ref).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(again.get(teamA)?.ref).toBe(ref);
    expect(first.get(teamB)?.ref).not.toBe(ref);
    expect(elsewhere.get(teamA)?.ref).not.toBe(ref);
    expect(ref).not.toContain(teamA);
    expect(first.get(teamA)?.name).toBe("Alpha FC");
    expect(counts().findByIdsCalls).toBe(3);
  });

  it("resolves a reference among approved participants and fixture teams using only IDs", async () => {
    const { subject, counts } = directory();
    const identities = await subject.identitiesOf(scope, [teamA, teamB, teamC]);
    const refOf = (teamId: TeamId) => identities.get(teamId)?.ref ?? "missing";

    expect(await subject.findByRef(scope, refOf(teamA))).toEqual({
      teamId: teamA,
      name: "Alpha FC",
      ref: refOf(teamA),
      crestUrl: null,
    });
    // In the fixture but not an approved entry.
    expect((await subject.findByRef(scope, refOf(teamB)))?.name).toBe("Beta FC");
    // A pending entry the portal never names.
    expect(await subject.findByRef(scope, refOf(teamC))).toBeNull();
    expect(await subject.findByRef(scope, teamA)).toBeNull();
    expect(await subject.findByRef(otherCompetition, refOf(teamA))).toBeNull();
    expect(counts().approvedIdCalls).toBe(5);
    expect(counts().activeTeamIdCalls).toBe(5);
  });

  it("builds the crest URL only from the crest stored from EA for the connected club", async () => {
    const { subject, connections } = directory();
    const ref = (await subject.identitiesOf(scope, [teamA])).get(teamA)?.ref ?? "missing";
    const club = {
      teamId: teamA,
      providerKey: "ea-clubs" as const,
      externalClubId: "10754",
      externalClubName: "Fera",
      gameEdition: "FC 26",
      platform: "common-gen5",
    };
    await connections.upsert(club);
    expect((await subject.findByRef(scope, ref))?.crestUrl).toBeNull();

    const [request] = await connections.listDueForCrestCheck({
      providerKeys: ["ea-clubs"],
      checkedBefore: new Date("2026-12-10T12:00:00.000Z"),
      limit: 1,
    });
    await connections.recordCrestCheck({
      club: request!,
      answer: { kind: "answered", crestAssetId: "99160122" },
      checkedAt: new Date("2026-12-10T12:00:00.000Z"),
    });
    expect((await subject.findByRef(scope, ref))?.crestUrl).toBe(
      "https://eafc26.content.easports.com/fc/fltOnlineAssets/26E4D4D6-8DBB-4A9A-BD99-9C47D3AA341D/2026/fcweb/crests/256x256/l99160122.png",
    );

    // Switching club drops the crest of the previous one at once.
    await connections.upsert({ ...club, externalClubId: "20001" });
    expect((await subject.findByRef(scope, ref))?.crestUrl).toBeNull();
  });

  it("lists approved participants with their references in one team batch", async () => {
    const { subject, counts } = directory();
    const participants = await subject.listParticipants(scope);

    expect(participants.map(({ name }) => name)).toEqual(["Alpha FC"]);
    expect(counts().findByIdsCalls).toBe(1);
    expect(counts().approvedIdCalls).toBe(1);
  });
});

describe("public player directory", () => {
  it("batches roster and game account reads for rankings and team rosters", async () => {
    let rosterBatchCalls = 0;
    let rosterTeamCalls = 0;
    let accountBatchCalls = 0;
    const memberships: CompetitionRosterMembership[] = [
      {
        id: "r-1",
        organizationId: scope.organizationId,
        competitionId: scope.competitionId,
        teamId: teamA,
        playerProfileId: "p-1",
        gameAccountId: "acc-1",
        role: "captain",
        createdAt: new Date("2026-10-01T00:00:00Z"),
      },
      {
        id: "r-2",
        organizationId: scope.organizationId,
        competitionId: scope.competitionId,
        teamId: teamA,
        playerProfileId: "p-2",
        gameAccountId: "acc-2",
        role: "player",
        createdAt: new Date("2026-10-01T00:00:00Z"),
      },
      {
        id: "r-3",
        organizationId: scope.organizationId,
        competitionId: scope.competitionId,
        teamId: teamB,
        playerProfileId: "p-3",
        gameAccountId: "acc-3",
        role: "player",
        createdAt: new Date("2026-10-01T00:00:00Z"),
      },
      {
        id: "r-foreign",
        organizationId: asOrganizationId("org-other"),
        competitionId: scope.competitionId,
        teamId: teamA,
        playerProfileId: "p-foreign",
        gameAccountId: "acc-foreign",
        role: "player",
        createdAt: new Date("2026-10-01T00:00:00Z"),
      },
    ];
    const accounts = new Map<string, PlayerGameAccount>(
      [
        ["acc-1", "StrikerOne"],
        ["acc-2", "KeeperTwo"],
        ["acc-3", "WingerThree"],
        ["acc-foreign", "Hidden"],
      ].map(([id, identifier]) => [
        id,
        {
          id,
          playerProfileId: `p-${id}`,
          identifier,
          normalizedIdentifier: identifier.toLowerCase(),
          providerExternalPlayerId: null,
          platform: "playstation",
          gameEdition: "fc26",
          createdAt: new Date("2026-10-01T00:00:00Z"),
        },
      ]),
    );

    const subject = new RosterPublicPlayerDirectory(
      {
        listByCompetitionAndPlayers: async (organizationId, competitionId, playerProfileIds) => {
          rosterBatchCalls += 1;
          const wanted = new Set(playerProfileIds);
          return memberships.filter(
            (row) =>
              row.organizationId === organizationId &&
              row.competitionId === competitionId &&
              wanted.has(row.playerProfileId),
          );
        },
        listByTeam: async (organizationId, competitionId, teamId) => {
          rosterTeamCalls += 1;
          return memberships.filter(
            (row) =>
              row.organizationId === organizationId &&
              row.competitionId === competitionId &&
              row.teamId === teamId,
          );
        },
      },
      {
        findByIds: async (ids) => {
          accountBatchCalls += 1;
          return ids.flatMap((id) => {
            const found = accounts.get(id);
            return found ? [found] : [];
          });
        },
      },
    );

    const names = await subject.namesOf(scope, [
      { playerProfileId: "p-1", teamId: teamA },
      { playerProfileId: "p-2", teamId: null },
      // Mismatched teamId is not resolved even though p-3 is in the competition on teamB.
      { playerProfileId: "p-3", teamId: teamA },
      { playerProfileId: "p-foreign", teamId: teamA },
    ]);

    expect([...names.entries()]).toEqual([
      ["p-1", "StrikerOne"],
      ["p-2", "KeeperTwo"],
    ]);
    expect(rosterBatchCalls).toBe(1);
    expect(accountBatchCalls).toBe(1);

    const teamRoster = await subject.rosterNamesOf(scope, teamA);
    expect(teamRoster).toEqual(["StrikerOne", "KeeperTwo"]);
    expect(rosterTeamCalls).toBe(1);
    expect(accountBatchCalls).toBe(2);
  });
});
