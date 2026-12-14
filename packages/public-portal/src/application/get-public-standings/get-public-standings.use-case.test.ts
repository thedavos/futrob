import { describe, expect, it } from "vite-plus/test";
import { GetPublicStandingsUseCase } from "./get-public-standings.use-case.ts";
import {
  BARRANCO,
  COMPETITION_ID,
  MIRAFLORES,
  ORGANIZATION_ID,
  PUBLIC_KEY,
  SURQUILLO,
  TEAM_NAMES,
  competitionSource,
  countingStandings,
  publishedReader,
  teamDirectory,
} from "../public-portal.test-helper.ts";

const UPDATED_AT = new Date("2026-11-08T20:00:00.000Z");

const row = (position: number, teamId: typeof BARRANCO, points: number) => ({
  position,
  teamId,
  played: 1,
  wins: points === 3 ? 1 : 0,
  draws: 0,
  losses: points === 3 ? 0 : 1,
  goalsFor: points === 3 ? 2 : 0,
  goalsAgainst: points === 3 ? 0 : 2,
  goalDifference: points === 3 ? 2 : -2,
  points,
  pointsDeducted: 0,
  form: points === 3 ? (["draw", "win"] as const) : (["draw", "loss"] as const),
});

function table(input: {
  readonly rows: readonly object[];
  readonly stageKind?: "league" | "groups" | "swiss";
  readonly groupLabel?: string;
  readonly qualifyingSpots?: number;
  readonly stageId?: string;
  readonly groupId?: string;
}) {
  return {
    ...input,
    stageKind: input.stageKind ?? "league",
    groupLabel: input.groupLabel ?? null,
    qualifyingSpots: input.qualifyingSpots ?? null,
    rows: input.rows as ReturnType<typeof row>[],
  };
}

describe("GetPublicStandingsUseCase", () => {
  it.each(["published", "paused", "finished"] as const)(
    "offers only complete, played, listed snapshots for sharing when %s",
    async (status) => {
      const ref = "a".repeat(22);
      const played = {
        ...table({
          stageKind: "groups",
          groupLabel: "A",
          rows: [row(1, BARRANCO, 3), row(2, SURQUILLO, 0)],
        }),
        ref,
      };
      const standings = countingStandings(async () => ({
        tables: [
          played,
          {
            ...table({ stageKind: "swiss", rows: [{ ...row(1, BARRANCO, 3), played: 0 }] }),
            ref: "b".repeat(22),
          },
          table({ rows: [row(1, BARRANCO, 3)] }),
        ],
        swiss: null,
        updatedAt: UPDATED_AT,
      }));
      const shares = async (graphics: boolean, listed = true, names = TEAM_NAMES) => {
        const read = await new GetPublicStandingsUseCase({
          competitions: publishedReader(
            competitionSource({ status, exploreListing: listed ? "listed" : "unlisted" }),
          ),
          standings,
          teams: teamDirectory(names, undefined, new Map([[SURQUILLO, "surquillo.png"]])),
        }).execute({ key: PUBLIC_KEY, graphics });
        if (read.isOk()) expect(read.value.tables[0]?.tableRef).toBe(ref);
        return read.isOk() && read.value.tables.map((t) => t.share);
      };
      expect(await shares(true)).toEqual([
        { ref, competitionName: "Copa Barranco", crestUrls: [null, "surquillo.png"] },
        undefined,
        undefined,
      ]);
      const none = [undefined, undefined, undefined];
      expect(await shares(false)).toEqual(none);
      expect(await shares(true, false)).toEqual(none);
      expect(await shares(true, true, new Map([[BARRANCO, "Barranco FC"]]))).toEqual(none);
    },
  );

  it("returns the official table in snapshot order with public team names", async () => {
    const standings = countingStandings(async () => ({
      tables: [table({ rows: [row(1, BARRANCO, 3), row(2, SURQUILLO, 0)], qualifyingSpots: 2 })],
      swiss: null,
      updatedAt: UPDATED_AT,
    }));
    const result = await new GetPublicStandingsUseCase({
      competitions: publishedReader(competitionSource()),
      standings,
      teams: teamDirectory(TEAM_NAMES),
    }).execute({ key: PUBLIC_KEY });

    expect(result.isOk() && result.value).toEqual({
      tables: [
        {
          stageKind: "league",
          groupLabel: null,
          qualifyingSpots: 2,
          rows: [
            {
              position: 1,
              teamName: "Barranco FC",
              teamRef: "pub-ref-barranco-fc",
              played: 1,
              wins: 1,
              draws: 0,
              losses: 0,
              goalsFor: 2,
              goalsAgainst: 0,
              goalDifference: 2,
              points: 3,
              pointsDeducted: 0,
              form: ["draw", "win"],
            },
            {
              position: 2,
              teamName: "Surquillo United",
              teamRef: "pub-ref-surquillo-united",
              played: 1,
              wins: 0,
              draws: 0,
              losses: 1,
              goalsFor: 0,
              goalsAgainst: 2,
              goalDifference: -2,
              points: 0,
              pointsDeducted: 0,
              form: ["draw", "loss"],
            },
          ],
        },
      ],
      swiss: null,
      updatedAt: UPDATED_AT,
    });
    expect(standings.calls).toEqual([COMPETITION_ID]);
  });

  it("exposes no identifier of the snapshot: no team, competition or organization id", async () => {
    const result = await new GetPublicStandingsUseCase({
      competitions: publishedReader(competitionSource()),
      standings: countingStandings(async () => ({
        tables: [
          table({
            stageId: "plan-1:stage:1",
            groupId: "group-1",
            groupLabel: "A",
            rows: [{ ...row(1, BARRANCO, 3), organizationId: ORGANIZATION_ID }],
          }),
        ],
        swiss: null,
        updatedAt: UPDATED_AT,
      })),
      teams: teamDirectory(TEAM_NAMES),
    }).execute({ key: PUBLIC_KEY });

    expect(result.isOk()).toBe(true);
    if (!result.isOk()) return;
    expect(Object.keys(result.value.tables[0] ?? {}).sort()).toEqual([
      "groupLabel",
      "qualifyingSpots",
      "rows",
      "stageKind",
    ]);
    expect(Object.keys(result.value.tables[0]?.rows[0] ?? {}).sort()).toEqual([
      "draws",
      "form",
      "goalDifference",
      "goalsAgainst",
      "goalsFor",
      "losses",
      "played",
      "points",
      "pointsDeducted",
      "position",
      "teamName",
      "teamRef",
      "wins",
    ]);
    const wire = JSON.stringify(result.value);
    for (const internal of [BARRANCO, COMPETITION_ID, ORGANIZATION_ID, "plan-1", "group-1"]) {
      expect(wire).not.toContain(internal);
    }
  });

  it("shows the net points and how many an active sanction took away, never why", async () => {
    const result = await new GetPublicStandingsUseCase({
      competitions: publishedReader(competitionSource()),
      standings: countingStandings(async () => ({
        tables: [
          table({
            rows: [
              {
                ...row(1, BARRANCO, 3),
                points: 3,
                pointsDeducted: 3,
                sanctionReason: "Alineación indebida",
              },
            ],
          }),
        ],
        swiss: null,
        updatedAt: UPDATED_AT,
      })),
      teams: teamDirectory(TEAM_NAMES),
    }).execute({ key: PUBLIC_KEY });

    const published = result.isOk() ? result.value.tables[0]?.rows[0] : undefined;
    expect([published?.points, published?.pointsDeducted]).toEqual([3, 3]);
    expect(JSON.stringify(result.isOk() && result.value)).not.toContain("Alineación indebida");
  });

  it("is an empty table, not an error, before any result is projected", async () => {
    const result = await new GetPublicStandingsUseCase({
      competitions: publishedReader(competitionSource()),
      standings: countingStandings(async () => null),
      teams: teamDirectory(TEAM_NAMES),
    }).execute({ key: PUBLIC_KEY });

    expect(result.isOk() && result.value).toEqual({ tables: [], swiss: null, updatedAt: null });
  });

  it("leaves out a row whose team has no public name instead of printing an id", async () => {
    const result = await new GetPublicStandingsUseCase({
      competitions: publishedReader(competitionSource()),
      standings: countingStandings(async () => ({
        tables: [table({ rows: [row(1, MIRAFLORES, 3), row(2, BARRANCO, 0)] })],
        swiss: null,
        updatedAt: UPDATED_AT,
      })),
      teams: teamDirectory(new Map([[BARRANCO, "Barranco FC"]])),
    }).execute({ key: PUBLIC_KEY });

    expect(result.isOk() && result.value.tables[0]?.rows.map((item) => item.teamName)).toEqual([
      "Barranco FC",
    ]);
  });

  it("publishes one table per group with its letter and cut (#359)", async () => {
    const result = await new GetPublicStandingsUseCase({
      competitions: publishedReader(competitionSource()),
      standings: countingStandings(async () => ({
        tables: [
          table({
            stageKind: "groups",
            groupLabel: "A",
            qualifyingSpots: 1,
            rows: [row(1, BARRANCO, 3)],
          }),
          table({
            stageKind: "groups",
            groupLabel: "B",
            qualifyingSpots: 1,
            rows: [row(1, SURQUILLO, 3)],
          }),
        ],
        swiss: null,
        updatedAt: UPDATED_AT,
      })),
      teams: teamDirectory(TEAM_NAMES),
    }).execute({ key: PUBLIC_KEY });

    expect(
      result.isOk() &&
        result.value.tables.map((group) => [
          group.groupLabel,
          group.qualifyingSpots,
          group.rows.map((item) => item.teamName),
        ]),
    ).toEqual([
      ["A", 1, ["Barranco FC"]],
      ["B", 1, ["Surquillo United"]],
    ]);
  });

  it("does not read statistics or teams for an unpublished competition", async () => {
    const standings = countingStandings(async () => null);
    const teams = teamDirectory(TEAM_NAMES);
    const result = await new GetPublicStandingsUseCase({
      competitions: publishedReader(competitionSource({ status: "draft" })),
      standings,
      teams,
    }).execute({ key: PUBLIC_KEY });

    expect(result.isErr() && result.error.code).toBe("public_portal.competition_not_found");
    expect(standings.calls).toEqual([]);
    expect(teams.calls).toBe(0);
  });
});
