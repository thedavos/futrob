import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { asCompetitionId, asOrganizationId, asTeamId } from "@futrob/shared-kernel";
import type { CompetitionEntry, CompetitionEntryRepository } from "@futrob/competitions";
import {
  createIsolatedSchema,
  migrateIsolatedSchema,
  type IsolatedSchema,
} from "@/testing/isolated-schema.ts";
import { seedActors } from "@/testing/seed-actors.ts";
import {
  InMemoryCompetitionEntryRepository,
  PostgresCompetitionEntryRepository,
} from "./competition-entry.repositories.ts";

const organizationId = asOrganizationId("org-1");
const competitionId = asCompetitionId("competition-1");

describe("approved competition entry count", () => {
  it("counts only approved entries within the requested tenant and competition", async () => {
    const repository = new InMemoryCompetitionEntryRepository();
    const entries: readonly Pick<
      CompetitionEntry,
      "organizationId" | "competitionId" | "status"
    >[] = [
      { organizationId, competitionId, status: "approved" },
      { organizationId, competitionId, status: "pending" },
      { organizationId, competitionId, status: "rejected" },
      { organizationId, competitionId: asCompetitionId("competition-2"), status: "approved" },
      { organizationId: asOrganizationId("org-2"), competitionId, status: "approved" },
    ];
    for (const [index, entry] of entries.entries()) {
      await repository.save({
        ...entry,
        id: `entry-${index}`,
        teamId: asTeamId(`team-${index}`),
        creationKey: null,
        createdAt: new Date("2026-09-28T00:00:00Z"),
      });
    }
    await expect(
      repository.countApprovedByCompetition(organizationId, competitionId),
    ).resolves.toBe(1);
    await expect(
      repository.countApprovedByCompetition(organizationId, asCompetitionId("empty")),
    ).resolves.toBe(0);
  });
});

describe("competition entry batch read", () => {
  it("returns the entry the single read returns when a team has several", async () => {
    const repository = new InMemoryCompetitionEntryRepository();
    const teams = [asTeamId("team-1"), asTeamId("team-2")] as const;
    const entries = [
      { id: "entry-1", teamId: teams[0], status: "pending" },
      { id: "entry-2", teamId: teams[0], status: "approved" },
      { id: "entry-3", teamId: teams[1], status: "approved" },
      { id: "entry-4", teamId: teams[1], status: "rejected" },
    ] as const;
    for (const entry of entries) {
      await repository.save({
        ...entry,
        organizationId,
        competitionId,
        creationKey: null,
        createdAt: new Date("2026-09-28T00:00:00Z"),
      });
    }
    const single = await Promise.all(
      teams.map((teamId) =>
        repository.findByCompetitionAndTeam(organizationId, competitionId, teamId),
      ),
    );
    const refs = teams.map((teamId) => ({ organizationId, competitionId, teamId }));

    expect(single.map((entry) => entry?.id)).toEqual(["entry-1", "entry-3"]);
    // A repeated ref does not repeat its entry.
    await expect(repository.listByCompetitionTeams([...refs, ...refs])).resolves.toEqual(single);
  });
});

/** Two requested Teams among the entries of other Teams, competitions and organizations. */
async function returnsOnlyRequestedTeams(repository: CompetitionEntryRepository) {
  const otherCompetition = asCompetitionId("competition-2");
  for (const [id, entryCompetition, team, status] of [
    ["approved", competitionId, "team-1", "approved"],
    ["rejected", competitionId, "team-2", "rejected"],
    ["other-team", competitionId, "team-3", "approved"],
    ["other-pending", competitionId, "team-4", "pending"],
    ["other-competition", otherCompetition, "team-1", "approved"],
  ] as const) {
    await repository.save({
      id,
      organizationId,
      competitionId: entryCompetition,
      teamId: asTeamId(team),
      status,
      creationKey: null,
      createdAt: new Date("2026-09-28T00:00:00Z"),
    });
  }
  const idsOf = async (organization: string, teams: readonly string[]) =>
    (
      await repository.listByCompetitionAndTeams?.(
        asOrganizationId(organization),
        competitionId,
        teams.map(asTeamId),
      )
    )
      ?.map((entry) => entry.id)
      .sort();

  expect(await idsOf("org-1", ["team-1", "team-2", "team-1", "team-missing"])).toEqual([
    "approved",
    "rejected",
  ]);
  expect(await idsOf("org-1", [])).toEqual([]);
  expect(await idsOf("org-2", ["team-1", "team-2"])).toEqual([]);
}

describe("competition entries of some Teams", () => {
  it("returns only the requested Teams, in every status", () =>
    returnsOnlyRequestedTeams(new InMemoryCompetitionEntryRepository()));
});

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)("postgres competition entries of some Teams", () => {
  let isolated: IsolatedSchema;

  beforeAll(async () => {
    isolated = await createIsolatedSchema(databaseUrl ?? "", "competition_entries");
    await migrateIsolatedSchema(isolated.pool);
    await seedActors(isolated.pool, "organizer");
    await isolated.pool.query(
      `INSERT INTO organizations (
         id, name, normalized_name, slug, time_zone, created_at, created_by_actor_id
       ) VALUES ($1, $1, $1, $1, 'UTC', NOW(), 'organizer')`,
      [organizationId],
    );
    await isolated.pool.query(
      `INSERT INTO competitions (
         id, organization_id, name, status, modality, game_edition, platform,
         region, time_zone, format, created_by_actor_id, created_at, updated_at
       ) SELECT id, $1, id, 'draft', 'fc-clubs', 'FC 26', 'playstation',
                'south-america', 'UTC', 'league', 'organizer', NOW(), NOW()
         FROM unnest(ARRAY['competition-1', 'competition-2']) AS id`,
      [organizationId],
    );
    await isolated.pool.query(
      `INSERT INTO teams (id, organization_id, name, created_at, created_by_actor_id)
       SELECT 'team-' || n, $1, 'Team ' || n, NOW(), 'organizer' FROM generate_series(1, 4) AS n`,
      [organizationId],
    );
  });

  afterAll(async () => {
    await isolated?.drop();
  });

  it("returns only the requested Teams, in every status", () =>
    returnsOnlyRequestedTeams(new PostgresCompetitionEntryRepository(isolated.pool)));
});
