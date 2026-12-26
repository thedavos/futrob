import type { CompetitionEntryStatus, CompetitionMembershipRole } from "@futrob/competitions";
import { asActorId, asCompetitionId, asOrganizationId, asTeamId } from "@futrob/shared-kernel";
import type { RosterMembershipRole } from "@futrob/teams";
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vite-plus/test";
import { createModules } from "@/di/create-modules.ts";
import { stubFetch } from "@/http/http-app.harness.ts";
import { competitionDraftFixture } from "@/testing/competition-draft.fixture.ts";
import {
  createIsolatedSchema,
  migrateIsolatedSchema,
  type IsolatedSchema,
} from "@/testing/isolated-schema.ts";
import { seedActors } from "@/testing/seed-actors.ts";

const databaseUrl = process.env.TEST_DATABASE_URL;
const ORG = asOrganizationId("org-home");
const OTHER_ORG = asOrganizationId("org-away");
const TEAM = asTeamId("team-home");
const OTHER_TEAM = asTeamId("team-rival");

/** Named so that neither id nor storage order matches the order an actor joined them. */
const COMPETITIONS = [
  ["cmp-b", ORG],
  ["cmp-d", ORG],
  ["cmp-a", OTHER_ORG],
  ["cmp-c", ORG],
] as const;
/** An actor can hold a membership of a competition that `findById` does not return. */
const UNREADABLE = "cmp-unreadable";

type Modules = ReturnType<typeof createModules>;

interface RosterSeed {
  readonly competition: string;
  readonly role: RosterMembershipRole;
  readonly organizationId?: typeof ORG;
}

function entrySeeds(): readonly {
  readonly competition: string;
  readonly status: CompetitionEntryStatus;
  readonly teamId: typeof TEAM;
  readonly organizationId: typeof ORG;
}[] {
  return [
    { competition: "cmp-b", status: "approved", teamId: TEAM, organizationId: ORG },
    { competition: "cmp-a", status: "approved", teamId: TEAM, organizationId: OTHER_ORG },
    { competition: "cmp-c", status: "approved", teamId: TEAM, organizationId: ORG },
    { competition: UNREADABLE, status: "approved", teamId: TEAM, organizationId: ORG },
    { competition: "cmp-pending", status: "pending", teamId: TEAM, organizationId: ORG },
    { competition: "cmp-rejected", status: "rejected", teamId: TEAM, organizationId: ORG },
    // Only the rival is approved here: a roster of TEAM grants nothing.
    { competition: "cmp-d", status: "approved", teamId: OTHER_TEAM, organizationId: ORG },
  ];
}

async function seedCompetitions(modules: Modules, readable: readonly string[]) {
  for (const [id, organizationId] of COMPETITIONS) {
    await modules.competitions.repository.saveDraft(
      competitionDraftFixture({ id: asCompetitionId(id), organizationId, name: id }),
    );
  }
  for (const id of readable) {
    await modules.competitions.repository.saveDraft(
      competitionDraftFixture({ id: asCompetitionId(id), organizationId: ORG, name: id }),
    );
  }
}

async function seedEntries(modules: Modules) {
  for (const entry of entrySeeds()) {
    await modules.competitions.entryRepository.save({
      id: `entry-${entry.competition}`,
      organizationId: entry.organizationId,
      competitionId: asCompetitionId(entry.competition),
      teamId: entry.teamId,
      status: entry.status,
      createdAt: at(0),
      creationKey: null,
    });
  }
}

function at(minute: number): Date {
  return new Date(Date.UTC(2026, 10, 10, 12, minute));
}

async function seedActor(
  modules: Modules,
  actor: string,
  input: {
    readonly rosters?: readonly RosterSeed[];
    readonly direct?: readonly {
      readonly competition: string;
      readonly role: CompetitionMembershipRole;
      readonly organizationId?: typeof ORG;
    }[];
  },
) {
  if (input.rosters) {
    const playerProfileId = `profile-${actor}`;
    await modules.teams.repositories.profiles.saveIfAbsent({
      id: playerProfileId,
      actorId: asActorId(actor),
      createdAt: at(0),
    });
    for (const [index, roster] of input.rosters.entries()) {
      await modules.teams.repositories.rosters.add({
        id: `roster-${actor}-${index}`,
        organizationId: roster.organizationId ?? ORG,
        competitionId: asCompetitionId(roster.competition),
        teamId: TEAM,
        playerProfileId,
        gameAccountId: null,
        role: roster.role,
        createdAt: at(index),
      });
    }
  }
  for (const [index, membership] of (input.direct ?? []).entries()) {
    await modules.competitions.membershipRepository.add({
      organizationId: membership.organizationId ?? ORG,
      competitionId: asCompetitionId(membership.competition),
      actorId: asActorId(actor),
      role: membership.role,
      // Memberships are read newest first.
      createdAt: at(30 - index),
    });
  }
}

const CASES: readonly {
  readonly actor: string;
  readonly given: Parameters<typeof seedActor>[2];
  readonly expected: readonly (readonly [string, string])[];
}[] = [
  { actor: "stranger", given: {}, expected: [] },
  { actor: "player-without-team", given: { rosters: [] }, expected: [] },
  {
    actor: "staff of several competitions",
    given: {
      direct: [
        { competition: "cmp-d", role: "staff" },
        { competition: "cmp-a", role: "staff", organizationId: OTHER_ORG },
        { competition: "cmp-b", role: "staff" },
      ],
    },
    expected: [
      ["cmp-d", "staff"],
      ["cmp-a", "staff"],
      ["cmp-b", "staff"],
    ],
  },
  {
    actor: "direct member of one competition",
    given: { direct: [{ competition: "cmp-pending", role: "captain" }] },
    expected: [["cmp-pending", "captain"]],
  },
  {
    actor: "rostered in several competitions and organizations",
    given: {
      rosters: [
        { competition: "cmp-c", role: "captain" },
        { competition: "cmp-a", role: "player", organizationId: OTHER_ORG },
        { competition: "cmp-b", role: "vice_captain" },
      ],
    },
    expected: [
      ["cmp-c", "captain"],
      ["cmp-a", "player"],
      ["cmp-b", "vice_captain"],
    ],
  },
  {
    actor: "rostered without an approved entry",
    given: {
      rosters: [
        { competition: "cmp-pending", role: "player" },
        { competition: "cmp-rejected", role: "player" },
        { competition: "cmp-d", role: "player" },
      ],
    },
    expected: [],
  },
  {
    actor: "rostered through another organization",
    given: { rosters: [{ competition: "cmp-b", role: "player", organizationId: OTHER_ORG }] },
    expected: [],
  },
  {
    actor: "member through another organization",
    given: { direct: [{ competition: "cmp-b", role: "staff", organizationId: OTHER_ORG }] },
    expected: [],
  },
  {
    actor: "rostered and direct member",
    given: {
      rosters: [
        { competition: "cmp-c", role: "player" },
        { competition: "cmp-b", role: "captain" },
        { competition: "cmp-pending", role: "captain" },
      ],
      direct: [
        { competition: "cmp-pending", role: "player" },
        { competition: "cmp-c", role: "staff" },
      ],
    },
    // The direct role wins and keeps the place of the roster it replaces.
    expected: [
      ["cmp-c", "staff"],
      ["cmp-b", "captain"],
      ["cmp-pending", "player"],
    ],
  },
  {
    actor: "member of an unreadable competition",
    given: {
      rosters: [
        { competition: UNREADABLE, role: "player" },
        { competition: "cmp-b", role: "player" },
      ],
    },
    expected: [["cmp-b", "player"]],
  },
];

async function seedAccess(modules: Modules) {
  await seedEntries(modules);
  for (const { actor, given } of CASES) await seedActor(modules, actor, given);
}

function contract(name: string, createWorld: () => Promise<Modules>) {
  describe(name, () => {
    let modules: Modules;

    beforeAll(async () => {
      modules = await createWorld();
    });

    it.each(CASES)("lists what the actor can discover: $actor", async ({ actor, expected }) => {
      const accessible = await modules.authorization.listAccessibleCompetitions.execute({
        actorId: asActorId(actor),
      });
      expect(accessible.map((item) => [item.competition.id, item.role])).toEqual(expected);
      for (const { competition } of accessible) {
        const draft = await modules.competitions.repository.findById(
          competition.organizationId,
          competition.id,
        );
        expect(competition).toEqual(draft?.competition);
      }
    });
  });
}

contract("accessible competitions in memory", async () => {
  const modules = createModules({
    fetcher: stubFetch,
    eaClubsBaseUrl: "https://example.test",
    pool: undefined,
  });
  await seedCompetitions(modules, ["cmp-pending", "cmp-rejected"]);
  await seedAccess(modules);
  return modules;
});

describe.skipIf(!databaseUrl)("on Postgres", () => {
  let isolated: IsolatedSchema;

  beforeAll(async () => {
    isolated = await createIsolatedSchema(databaseUrl ?? "", "accessible_competitions");
    await migrateIsolatedSchema(isolated.pool);
    const { pool } = isolated;
    await seedActors(pool, "actor-1", ...CASES.map(({ actor }) => actor));
    await pool.query(
      `INSERT INTO organizations (
         id, name, normalized_name, slug, time_zone, created_at, created_by_actor_id
       ) SELECT id, id, id, id, 'America/Lima', NOW(), 'actor-1' FROM UNNEST($1::text[]) AS id`,
      [[ORG, OTHER_ORG]],
    );
    await pool.query(
      `INSERT INTO teams (id, organization_id, name, created_at, created_by_actor_id)
       SELECT id, $2, id, NOW(), 'actor-1' FROM UNNEST($1::text[]) AS id`,
      [[TEAM, OTHER_TEAM], ORG],
    );
    const modules = postgresModules();
    await seedCompetitions(modules, ["cmp-pending", "cmp-rejected", UNREADABLE]);
    // Without its first rules version `findById` does not return a competition.
    await pool.query(`DELETE FROM competition_rules WHERE competition_id = $1`, [UNREADABLE]);
    await seedAccess(modules);
  });

  afterAll(async () => {
    await isolated?.drop();
  });

  function postgresModules() {
    return createModules({
      fetcher: stubFetch,
      eaClubsBaseUrl: "https://example.test",
      pool: isolated.pool,
    });
  }

  contract("accessible competitions", async () => postgresModules());

  it("reads once per kind, however many competitions the actor plays", async () => {
    const { listAccessibleCompetitions } = postgresModules().authorization;
    const queries = vi.spyOn(isolated.pool, "query");
    onTestFinished(() => queries.mockRestore());
    const count = async (actor: string) => {
      queries.mockClear();
      await listAccessibleCompetitions.execute({ actorId: asActorId(actor) });
      return queries.mock.calls.length;
    };
    // Memberships, profile, rosters, entries and competitions.
    expect(await count("rostered in several competitions and organizations")).toBe(5);
    // Nothing accessible: no empty batch reaches Postgres.
    expect(await count("rostered without an approved entry")).toBe(4);
    expect(await count("stranger")).toBe(2);
  });
});
