import { describe, expect, it } from "vite-plus/test";
import type { TeamId } from "@futrob/shared-kernel";
import type { PublicPlayerDirectoryPort } from "../../domain/ports/public-rankings-reader.port.ts";
import type { PublicStandingsSourceRow } from "../../domain/ports/public-standings-reader.port.ts";
import { GetPublicTeamUseCase } from "./get-public-team.use-case.ts";
import {
  BARRANCO,
  COMPETITION_ID,
  MIRAFLORES,
  ORGANIZATION_ID,
  PUBLIC_KEY,
  SURQUILLO,
  TEAM_NAMES,
  competitionSource,
  countingCalendar,
  countingStandings,
  publishedReader,
  teamDirectory,
} from "../public-portal.test-helper.ts";

const NOW = new Date("2026-11-20T00:00:00.000Z");

function roster(
  names: ReadonlyMap<TeamId, readonly string[]>,
): PublicPlayerDirectoryPort & { readonly asked: TeamId[] } {
  const asked: TeamId[] = [];
  return {
    asked,
    async namesOf() {
      return new Map();
    },
    async rosterNamesOf(_scope, teamId) {
      asked.push(teamId);
      return names.get(teamId) ?? [];
    },
  };
}

const row = (teamId: TeamId, position: number, points: number): PublicStandingsSourceRow => ({
  position,
  teamId,
  played: 2,
  wins: 2,
  draws: 0,
  losses: 0,
  goalsFor: 5,
  goalsAgainst: 1,
  goalDifference: 4,
  points,
  pointsDeducted: 6 - points,
  form: ["win", "win"],
});

function useCase(
  overrides: { readonly status?: "draft" } = {},
  crests: ReadonlyMap<TeamId, string> = new Map(),
) {
  const calendar = countingCalendar(async () => [
    {
      roundNumber: 2,
      scheduledStartAt: new Date("2026-11-08T20:00:00.000Z"),
      homeTeamId: MIRAFLORES,
      awayTeamId: BARRANCO,
      officialScore: [{ homeGoals: 0, awayGoals: 1 }],
      resultOrigin: "walkover",
    },
    {
      roundNumber: 1,
      scheduledStartAt: new Date("2026-11-01T20:00:00.000Z"),
      homeTeamId: BARRANCO,
      awayTeamId: SURQUILLO,
      officialScore: [{ homeGoals: 4, awayGoals: 1 }],
    },
    {
      roundNumber: 3,
      scheduledStartAt: new Date("2026-11-15T20:00:00.000Z"),
      homeTeamId: SURQUILLO,
      awayTeamId: BARRANCO,
      officialScore: null,
    },
    {
      roundNumber: 1,
      scheduledStartAt: new Date("2026-11-01T22:00:00.000Z"),
      homeTeamId: SURQUILLO,
      awayTeamId: MIRAFLORES,
      officialScore: [{ homeGoals: 2, awayGoals: 2 }],
    },
  ]);
  const standings = countingStandings(async () => ({
    tables: [
      {
        stageKind: "groups",
        groupLabel: "A",
        qualifyingSpots: 1,
        rows: [row(BARRANCO, 1, 3), row(SURQUILLO, 2, 3)],
      },
      {
        stageKind: "groups",
        groupLabel: "B",
        qualifyingSpots: 1,
        rows: [row(MIRAFLORES, 1, 6)],
      },
    ],
    swiss: null,
    updatedAt: NOW,
  }));
  const players = roster(new Map([[BARRANCO, ["zeta_9", "AnaGol_10", "beto"]]]));
  const teams = teamDirectory(TEAM_NAMES, undefined, crests);
  return {
    calendar,
    standings,
    players,
    teams,
    subject: new GetPublicTeamUseCase({
      competitions: publishedReader(competitionSource(overrides)),
      teams,
      calendar,
      standings,
      players,
      clock: { now: () => NOW },
    }),
  };
}

describe("GetPublicTeamUseCase", () => {
  it("builds the team page from its roster accounts, approved results and table rows", async () => {
    const { subject } = useCase();

    const result = await subject.execute({ key: PUBLIC_KEY, teamRef: "pub-ref-barranco-fc" });

    expect(result.isOk() && result.value).toEqual({
      ref: "pub-ref-barranco-fc",
      name: "Barranco FC",
      crestUrl: null,
      roster: [{ playerName: "AnaGol_10" }, { playerName: "beto" }, { playerName: "zeta_9" }],
      results: [
        {
          roundNumber: 1,
          scheduledStartAt: new Date("2026-11-01T20:00:00.000Z"),
          homeTeamName: "Barranco FC",
          awayTeamName: "Surquillo United",
          status: "official",
          score: [{ homeGoals: 4, awayGoals: 1 }],
          resultOrigin: null,
        },
        {
          roundNumber: 2,
          scheduledStartAt: new Date("2026-11-08T20:00:00.000Z"),
          homeTeamName: "Miraflores CF",
          awayTeamName: "Barranco FC",
          status: "official",
          score: [{ homeGoals: 0, awayGoals: 1 }],
          resultOrigin: "walkover",
        },
      ],
      standings: [
        {
          stageKind: "groups",
          groupLabel: "A",
          row: {
            position: 1,
            teamName: "Barranco FC",
            teamRef: "pub-ref-barranco-fc",
            played: 2,
            wins: 2,
            draws: 0,
            losses: 0,
            goalsFor: 5,
            goalsAgainst: 1,
            goalDifference: 4,
            points: 3,
            pointsDeducted: 3,
            form: ["win", "win"],
          },
        },
      ],
    });
  });

  it("publishes the crest the directory verified with the provider", async () => {
    const crestUrl =
      "https://eafc26.content.easports.com/fc/fltOnlineAssets/26E4D4D6-8DBB-4A9A-BD99-9C47D3AA341D/2026/fcweb/crests/256x256/l99160122.png";
    const { subject } = useCase({}, new Map([[BARRANCO, crestUrl]]));

    const barranco = await subject.execute({ key: PUBLIC_KEY, teamRef: "pub-ref-barranco-fc" });
    const surquillo = await subject.execute({
      key: PUBLIC_KEY,
      teamRef: "pub-ref-surquillo-united",
    });

    expect(barranco.isOk() && barranco.value.crestUrl).toBe(crestUrl);
    expect(surquillo.isOk() && surquillo.value.crestUrl).toBeNull();
  });

  it("carries no internal id of the team, competition or organization", async () => {
    const { subject } = useCase();

    const result = await subject.execute({ key: PUBLIC_KEY, teamRef: "pub-ref-barranco-fc" });

    expect(result.isOk()).toBe(true);
    const wire = JSON.stringify(result.isOk() && result.value);
    for (const internal of [BARRANCO, SURQUILLO, MIRAFLORES, COMPETITION_ID, ORGANIZATION_ID]) {
      expect(wire).not.toContain(internal);
    }
  });

  it("answers team not found for an unknown reference and for the internal team id", async () => {
    const { subject, calendar, players } = useCase();

    for (const teamRef of ["pub-ref-unknown", BARRANCO]) {
      const result = await subject.execute({ key: PUBLIC_KEY, teamRef });
      expect(result.isErr() && result.error.code).toBe("public_portal.team_not_found");
    }
    expect(calendar.calls).toEqual([]);
    expect(players.asked).toEqual([]);
  });

  it("does not look the team up in an unpublished competition", async () => {
    const { subject, teams, standings } = useCase({ status: "draft" });

    const result = await subject.execute({ key: PUBLIC_KEY, teamRef: "pub-ref-barranco-fc" });

    expect(result.isErr() && result.error.code).toBe("public_portal.competition_not_found");
    expect(teams.calls).toBe(0);
    expect(standings.calls).toEqual([]);
  });
});
