import { describe, expect, it } from "vite-plus/test";
import { asPublicCompetitionKey } from "../../domain/public-competition-key.ts";
import { GetPublicCompetitionUseCase } from "./get-public-competition.use-case.ts";
import {
  BARRANCO,
  SURQUILLO,
  TEAM_NAMES,
  teamDirectory,
  countingStandings,
  countingCalendar,
  COMPETITION_ID,
  ORGANIZATION_ID,
  PUBLIC_KEY,
  UPLOAD_KEY,
  competitionSource,
  publishedReader,
} from "../public-portal.test-helper.ts";

const PORTADA_KEYS = [
  "approvedTeamCount",
  "coverImage",
  "coverPreset",
  "endsOn",
  "format",
  "gameEdition",
  "name",
  "platform",
  "region",
  "startsOn",
  "status",
  "timeZone",
];

describe("GetPublicCompetitionUseCase", () => {
  const finishedTable = {
    updatedAt: new Date("2026-11-03T03:00:00Z"),
    swiss: null,
    tables: [
      {
        ref: "a".repeat(22),
        stageKind: "league" as const,
        groupLabel: null,
        qualifyingSpots: null,
        rows: [BARRANCO, SURQUILLO].map((teamId, index) => ({
          teamId,
          position: index + 1,
          played: 1,
          wins: 1 - index,
          draws: 0,
          losses: index,
          goalsFor: 1 - index,
          goalsAgainst: index,
          goalDifference: 1 - index * 2,
          points: index ? 0 : 3,
          pointsDeducted: 0,
          form: [],
        })),
      },
    ],
  };

  it("never promotes the runner-up when the actual champion cannot be resolved", async () => {
    const read = await new GetPublicCompetitionUseCase({
      competitions: publishedReader(competitionSource({ status: "finished" })),
      standings: countingStandings(async () => finishedTable),
      teams: teamDirectory(new Map([[SURQUILLO, "Surquillo United"]])),
    }).execute({ key: PUBLIC_KEY, includeChampion: true });
    expect(read.isOk() && read.value.championName).toBeNull();
  });

  const game = {
    roundNumber: 1,
    scheduledStartAt: finishedTable.updatedAt,
    homeTeamId: BARRANCO,
    awayTeamId: SURQUILLO,
    officialScore: [{ homeGoals: 1, awayGoals: 0 }],
  };

  it.each(["published", "paused", "finished"] as const)(
    "only shares a verified, completed league after finishing (%s)",
    async (status) => {
      const resolve = async (listed: boolean, complete: boolean) =>
        new GetPublicCompetitionUseCase({
          competitions: publishedReader(
            competitionSource({ status, exploreListing: listed ? "listed" : "unlisted" }),
          ),
          standings: countingStandings(async () => finishedTable),
          calendar: countingCalendar(async () => [
            complete ? game : { ...game, officialScore: null },
          ]),
          teams: teamDirectory(TEAM_NAMES),
        }).execute({ key: PUBLIC_KEY, includeChampion: true, graphics: true });
      const read = await resolve(true, true);
      expect(read.isOk() && read.value.championShare?.name).toBe(
        status === "finished" ? "Barranco FC" : undefined,
      );
      for (const result of [await resolve(false, true), await resolve(true, false)]) {
        expect(result.isOk() && result.value.championShare).toBeUndefined();
      }
    },
  );

  it.each([true, false])("requires final Swiss standings (isFinal=%s)", async (isFinal) => {
    const read = await new GetPublicCompetitionUseCase({
      competitions: publishedReader(competitionSource({ status: "finished", format: "swiss" })),
      standings: countingStandings(async () => ({
        ...finishedTable,
        tables: finishedTable.tables.map((t) => ({ ...t, stageKind: "swiss" as const })),
        swiss: { roundsTotal: 2, roundsCompleted: isFinal ? 2 : 1, currentRound: null, isFinal },
      })),
      calendar: countingCalendar(async () => [game]),
      teams: teamDirectory(TEAM_NAMES),
    }).execute({ key: PUBLIC_KEY, includeChampion: true, graphics: true });
    expect(read.isOk() && read.value.championShare?.name).toBe(isFinal ? "Barranco FC" : undefined);
  });

  it("uses the resolved two-leg final, never the league leader, a partial score, a tie or a bye", async () => {
    const final = async (winner: "away" | null, legs: number, bye = false) => {
      const read = await new GetPublicCompetitionUseCase({
        competitions: publishedReader(
          competitionSource({ status: "finished", format: "league-playoffs" }),
        ),
        standings: countingStandings(async () => finishedTable),
        bracket: {
          read: async () => ({
            timeZone: "America/Lima",
            stages: [
              {
                kind: "playoffs",
                rounds: [
                  {
                    number: 1,
                    scheduledStartAt: game.scheduledStartAt,
                    encounters: [
                      {
                        order: 1,
                        scheduledStartAt: game.scheduledStartAt,
                        officialMatchCount: 2,
                        home: { kind: "team", teamId: BARRANCO },
                        away: bye ? { kind: "bye" } : { kind: "team", teamId: SURQUILLO },
                        closedWithoutResult: false,
                        winner,
                        officialScore: legs
                          ? [
                              { homeGoals: 1, awayGoals: 0 },
                              { homeGoals: 0, awayGoals: 1 },
                            ].slice(0, legs)
                          : null,
                      },
                    ],
                  },
                ],
              },
            ],
          }),
        },
        teams: teamDirectory(TEAM_NAMES),
      }).execute({ key: PUBLIC_KEY, includeChampion: true, graphics: true });
      return read.isOk() && read.value.championShare?.name;
    };
    expect(await final("away", 2)).toBe("Surquillo United");
    expect(await final(null, 2)).toBeUndefined();
    expect(await final("away", 1)).toBeUndefined();
    expect(await final(null, 0, true)).toBeUndefined();
  });

  it("projects a published competition onto the portada allowlist", async () => {
    const result = await new GetPublicCompetitionUseCase(
      publishedReader(competitionSource({ cover: { kind: "preset", preset: "league" } })),
    ).execute({ key: PUBLIC_KEY });

    expect(result.isOk() && result.value).toEqual({
      name: "Copa Barranco",
      status: "published",
      format: "league",
      platform: "playstation",
      gameEdition: "fc26",
      region: "south-america",
      timeZone: "America/Lima",
      startsOn: "2026-11-01",
      endsOn: null,
      approvedTeamCount: 2,
      coverPreset: "league",
      coverImage: null,
    });
  });

  it("never carries internal fields even when the source object has more than its type", async () => {
    const hostile = {
      ...competitionSource(),
      organizationId: ORGANIZATION_ID,
      createdByActorId: "actor-internal-1",
      creationKey: "creation-key-secret",
      invitationToken: "token-secret",
    };
    const result = await new GetPublicCompetitionUseCase(publishedReader(hostile)).execute({
      key: PUBLIC_KEY,
    });

    expect(result.isOk()).toBe(true);
    if (!result.isOk()) return;
    expect(Object.keys(result.value).sort()).toEqual(PORTADA_KEYS);
    const wire = JSON.stringify(result.value);
    for (const secret of [
      ORGANIZATION_ID,
      COMPETITION_ID,
      UPLOAD_KEY,
      "actor-internal-1",
      "creation-key-secret",
      "token-secret",
    ]) {
      expect(wire).not.toContain(secret);
    }
  });

  it("publishes an uploaded cover by a version of its key, never the key that names the organization", async () => {
    const read = (key: string) =>
      new GetPublicCompetitionUseCase(
        publishedReader(competitionSource({ cover: { kind: "upload", key: key as never } })),
      ).execute({ key: PUBLIC_KEY });

    const first = await read(UPLOAD_KEY);
    const replaced = await read(`competition-covers/${ORGANIZATION_ID}/portada-2.png`);

    expect(first.isOk() && first.value.coverPreset).toBeNull();
    const version = first.isOk() ? first.value.coverImage?.version : undefined;
    expect(version).toMatch(/^[0-9a-f]{8}$/);
    expect(replaced.isOk() && replaced.value.coverImage?.version).not.toBe(version);
    const wire = JSON.stringify(first.isOk() && first.value);
    for (const secret of [UPLOAD_KEY, ORGANIZATION_ID, "competition-covers"]) {
      expect(wire).not.toContain(secret);
    }
  });

  it.each(["published", "paused", "finished"] as const)(
    "serves a %s competition",
    async (status) => {
      const result = await new GetPublicCompetitionUseCase(
        publishedReader(competitionSource({ status })),
      ).execute({ key: PUBLIC_KEY });

      expect(result.isOk() && result.value.status).toBe(status);
    },
  );

  it.each(["draft", "registration", "archived"] as const)(
    "answers not found for a %s competition without saying why",
    async (status) => {
      const result = await new GetPublicCompetitionUseCase(
        publishedReader(competitionSource({ status, name: "Borrador secreto" })),
      ).execute({ key: PUBLIC_KEY });

      expect(result.isErr() && result.error.code).toBe("public_portal.competition_not_found");
      expect(JSON.stringify(result.isErr() && result.error)).not.toContain("Borrador secreto");
    },
  );

  it("answers not found for an unknown key, the internal id, or another organization's slug", async () => {
    const reader = publishedReader(competitionSource());
    const useCase = new GetPublicCompetitionUseCase(reader);

    for (const key of [
      asPublicCompetitionKey(PUBLIC_KEY.organizationSlug, "missing"),
      asPublicCompetitionKey(PUBLIC_KEY.organizationSlug, COMPETITION_ID),
      asPublicCompetitionKey("another-organization", PUBLIC_KEY.competition),
    ]) {
      const result = await useCase.execute({ key });
      expect(result.isErr() && result.error.code).toBe("public_portal.competition_not_found");
    }
  });
});
