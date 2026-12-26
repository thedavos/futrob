import { describe, expect, it, vi } from "vite-plus/test";
import { z } from "zod";
import type { CompetitionDraft, CompetitionRepository } from "@futrob/competitions";
import { asActorId, asCompetitionId, asOrganizationId } from "@futrob/shared-kernel";
import { asPgPool } from "@/adapters/persistence/pg-test-double.ts";
import { pgTimestampSchema } from "@/adapters/persistence/pg-scalar.ts";
import { PostgresTransactionPort } from "@/adapters/persistence/pg-transaction.ts";
import { InMemoryCompetitionRepository } from "./in-memory.repository.ts";
import type { CompetitionRulesRow } from "./competition-rules-row.ts";
import { PostgresCompetitionRepository, type CompetitionRow } from "./postgres.repository.ts";

const draft: CompetitionDraft = {
  competition: {
    id: asCompetitionId("competition-1"),
    organizationId: asOrganizationId("org-1"),
    name: "Liga Futrob",
    status: "draft",
    modality: "fc-clubs",
    exploreListing: "listed",
    resultSource: "ea-clubs",
    manualPlayerStatsEnabled: false,
    gameEdition: "FC 26",
    platform: "playstation",
    region: "south-america",
    timeZone: "America/Lima",
    format: "league",
    teams: { min: 2, max: null },
    schedule: { startsOn: null, endsOn: null },
    cover: { kind: "preset", preset: "cup" },
    createdByActorId: asActorId("actor-1"),
    creationKey: "onboarding:competition:actor-1",
    createdAt: new Date("2026-07-31T12:00:00.000Z"),
    updatedAt: new Date("2026-07-31T12:00:00.000Z"),
  },
  rules: {
    competitionId: asCompetitionId("competition-1"),
    version: 1,
    regularStage: {
      officialMatchesPerEncounter: 1,
      resolutionMode: "independent_matches",
      winPoints: 3,
      drawPoints: 1,
      lossPoints: 0,
      allowRescheduling: true,
      maxReschedulesPerTeam: 2,
      minimumRescheduleNoticeHours: 12,
      rescheduleProposalExpiryHours: 12,
      rescheduleRequiresOpponentApproval: true,
      rescheduleRequiresOrganizerApproval: false,
    },
    knockoutStage: null,
    awayGoalsEnabled: false,
    maxRosterSize: null,
    rankingEligibility: null,
    createdAt: new Date("2026-07-31T12:00:00.000Z"),
  },
};

function repositoryCases(): Array<[string, () => CompetitionRepository]> {
  return [
    ["in-memory", () => new InMemoryCompetitionRepository()],
    ["Postgres", () => new PostgresCompetitionRepository(asPgPool(new FakeCompetitionPool()))],
  ];
}

describe.each(repositoryCases())("competition %s repository", (_name, createRepository) => {
  it("saves and reads a draft within its organization", async () => {
    const repository = createRepository();
    await repository.saveDraft(draft);

    await expect(
      repository.findById(asOrganizationId("org-1"), asCompetitionId("competition-1")),
    ).resolves.toMatchObject({ competition: { name: "Liga Futrob" }, rules: { version: 1 } });
    await expect(
      repository.findById(asOrganizationId("org-other"), asCompetitionId("competition-1")),
    ).resolves.toBeNull();
    await expect(
      repository.findByCreationKey("onboarding:competition:actor-1"),
    ).resolves.toMatchObject({ competition: { id: "competition-1" } });
  });

  it("round-trips ranking eligibility and defaults to null when unset", async () => {
    const repository = createRepository();
    await repository.saveDraft(draft);
    const unset = await repository.findRulesByCompetitionId(asCompetitionId("competition-1"));
    expect(unset?.rankingEligibility ?? null).toBeNull();

    const rankingEligibility = { minimumMatches: 5, minimumTeamMinutesRatio: 0.4 };
    await repository.saveDraft({ ...draft, rules: { ...draft.rules, rankingEligibility } });
    await expect(
      repository.findRulesByCompetitionId(asCompetitionId("competition-1")),
    ).resolves.toMatchObject({ rankingEligibility });
  });

  it("round-trips the result source and manual player stats", async () => {
    const repository = createRepository();
    const settings = { resultSource: "manual", manualPlayerStatsEnabled: true } as const;
    await repository.saveDraft({ ...draft, competition: { ...draft.competition, ...settings } });
    await expect(
      repository.findById(asOrganizationId("org-1"), asCompetitionId("competition-1")),
    ).resolves.toMatchObject({ competition: settings });
  });

  it("lists competitions for an organization newest-first", async () => {
    const repository = createRepository();
    await repository.saveDraft(draft);
    const listed = await repository.listByOrganization(asOrganizationId("org-1"));
    expect(listed).toHaveLength(1);
    expect(listed[0]?.name).toBe("Liga Futrob");
    await expect(repository.listByOrganization(asOrganizationId("org-other"))).resolves.toEqual([]);
  });

  it("resolves competition names in batch scoped by organization", async () => {
    const repository = createRepository();
    await repository.saveDraft(draft);
    await repository.saveDraft({
      competition: {
        ...draft.competition,
        id: asCompetitionId("competition-2"),
        name: "Copa Futrob",
        creationKey: "onboarding:competition:actor-2",
      },
      rules: {
        ...draft.rules,
        competitionId: asCompetitionId("competition-2"),
      },
    });
    await repository.saveDraft({
      competition: {
        ...draft.competition,
        id: asCompetitionId("competition-other-org"),
        organizationId: asOrganizationId("org-2"),
        name: "Liga Ajena",
        creationKey: "onboarding:competition:actor-3",
      },
      rules: {
        ...draft.rules,
        competitionId: asCompetitionId("competition-other-org"),
      },
    });

    expect(await repository.findNamesByIds([])).toEqual(new Map());

    const resolved = await repository.findNamesByIds([
      {
        organizationId: asOrganizationId("org-1"),
        competitionId: asCompetitionId("competition-1"),
      },
      {
        organizationId: asOrganizationId("org-1"),
        competitionId: asCompetitionId("competition-1"),
      },
      {
        organizationId: asOrganizationId("org-1"),
        competitionId: asCompetitionId("competition-2"),
      },
      {
        organizationId: asOrganizationId("org-1"),
        competitionId: asCompetitionId("competition-other-org"),
      },
      {
        organizationId: asOrganizationId("org-1"),
        competitionId: asCompetitionId("competition-missing"),
      },
    ]);

    expect(resolved).toEqual(
      new Map([
        [asCompetitionId("competition-1"), "Liga Futrob"],
        [asCompetitionId("competition-2"), "Copa Futrob"],
      ]),
    );
  });
});

describe("in-memory partial competition updates", () => {
  it("preserves current structure and rejects stale or foreign status transitions", async () => {
    const repository = new InMemoryCompetitionRepository();
    await repository.saveDraft({
      ...draft,
      competition: { ...draft.competition, name: "Updated name" },
    });
    const opened: CompetitionDraft = {
      ...draft,
      competition: { ...draft.competition, status: "registration" },
    };
    await expect(repository.changeStatus(opened, "draft")).resolves.toMatchObject({
      competition: { status: "registration", name: "Updated name" },
    });
    await expect(repository.changeStatus(opened, "draft")).resolves.toBeNull();
    await expect(
      repository.changeStatus(
        {
          ...opened,
          competition: { ...opened.competition, organizationId: asOrganizationId("org-other") },
        },
        "registration",
      ),
    ).resolves.toBeNull();
  });

  it("changes a cover without overwriting the latest name or status", async () => {
    const repository = new InMemoryCompetitionRepository();
    await repository.saveDraft({
      ...draft,
      competition: { ...draft.competition, name: "Updated name", status: "published" },
    });
    await expect(
      repository.saveCover({
        ...draft,
        competition: { ...draft.competition, cover: { kind: "preset", preset: "league" } },
      }),
    ).resolves.toMatchObject({
      competition: { status: "published", name: "Updated name", cover: { preset: "league" } },
    });
  });
});

describe("in-memory Explore listing", () => {
  it("changes the listing without overwriting the latest name or status", async () => {
    const repository = new InMemoryCompetitionRepository();
    await repository.saveDraft({
      ...draft,
      competition: { ...draft.competition, name: "Updated name", status: "registration" },
    });
    await expect(
      repository.saveExploreListing({
        ...draft,
        competition: { ...draft.competition, exploreListing: "unlisted" },
      }),
    ).resolves.toMatchObject({
      competition: { status: "registration", name: "Updated name", exploreListing: "unlisted" },
    });
  });
});

describe("PostgresCompetitionRepository nested in TransactionPort", () => {
  it("joins the outer transaction instead of opening a second BEGIN", async () => {
    const fakePool = new FakeCompetitionPool();
    const connectSpy = vi.spyOn(fakePool, "connect");
    const pool = asPgPool(fakePool);
    const repository = new PostgresCompetitionRepository(pool);
    const transaction = new PostgresTransactionPort(pool);

    await transaction.runInTransaction(async () => {
      await repository.saveDraft(draft);
    });

    expect(connectSpy).toHaveBeenCalledOnce();
    await expect(
      repository.findByCreationKey("onboarding:competition:actor-1"),
    ).resolves.toMatchObject({ competition: { id: "competition-1" } });
  });
});

class FakeCompetitionPool {
  private readonly competitions = new Map<string, CompetitionRow>();
  private readonly rulesByCompetition = new Map<string, CompetitionRulesRow>();

  async connect() {
    return {
      query: (text: string, values?: readonly unknown[]) => this.query(text, values),
      release() {},
    };
  }

  async query(text: string, values: readonly unknown[] = []) {
    if (["BEGIN", "COMMIT", "ROLLBACK"].includes(text)) return { rows: [] };
    if (text.includes("INSERT INTO competitions")) {
      const row: CompetitionRow = {
        id: String(values[0]),
        organization_id: String(values[1]),
        name: String(values[2]),
        status: String(values[3]),
        modality: String(values[4]),
        game_edition: String(values[5]),
        platform: String(values[6]),
        region: String(values[7]),
        time_zone: String(values[8]),
        format: String(values[9]),
        created_by_actor_id: String(values[10]),
        creation_key: values[11] == null ? null : z.string().parse(values[11]),
        created_at: pgTimestampSchema.parse(values[12]),
        updated_at: pgTimestampSchema.parse(values[13]),
        explore_listing: "listed",
        result_source: z.string().parse(values[20]),
        manual_player_stats_enabled: z.boolean().parse(values[21]),
      };
      this.competitions.set(row.id, row);
      return { rows: [row] };
    }
    if (text.includes("INSERT INTO competition_rules")) {
      const rules: CompetitionRulesRow = {
        competition_id: String(values[0]),
        version: Number(values[1]),
        regular_stage: null,
        knockout_stage: null,
        away_goals_enabled: Boolean(values[4]),
        max_roster_size: values[5] == null ? null : Number(values[5]),
        ranking_minimum_matches: values[6] == null ? null : Number(values[6]),
        ranking_minimum_team_minutes_ratio: values[7] == null ? null : Number(values[7]),
        created_at: pgTimestampSchema.parse(values[8]),
      };
      this.rulesByCompetition.set(rules.competition_id, rules);
      return { rows: [rules] };
    }
    if (text.includes("UNNEST($1::text[], $2::text[])")) {
      const orgIds = z.array(z.string()).parse(values[0]);
      const compIds = z.array(z.string()).parse(values[1]);
      const rows = orgIds.flatMap((organizationId, index) => {
        const compId = compIds[index];
        const comp = compId ? this.competitions.get(compId) : undefined;
        return comp && comp.organization_id === organizationId
          ? [{ id: comp.id, name: comp.name }]
          : [];
      });
      return { rows };
    }
    if (text.includes("FROM competitions") && text.includes("WHERE organization_id")) {
      const rows = [...this.competitions.values()].filter(
        (comp) => comp.organization_id === values[0],
      );
      return { rows };
    }
    if (text.includes("SELECT c.*")) {
      const comp = text.includes("c.organization_id")
        ? [...this.competitions.values()].find(
            (item) => item.organization_id === values[0] && item.id === values[1],
          )
        : [...this.competitions.values()].find((item) => item.creation_key === values[0]);
      const rules = comp ? this.rulesByCompetition.get(comp.id) : undefined;
      return {
        rows:
          comp && rules
            ? [
                {
                  ...comp,
                  rules_version: rules.version,
                  regular_stage: rules.regular_stage,
                  knockout_stage: rules.knockout_stage,
                  away_goals_enabled: rules.away_goals_enabled,
                  max_roster_size: rules.max_roster_size,
                  ranking_minimum_matches: rules.ranking_minimum_matches,
                  ranking_minimum_team_minutes_ratio: rules.ranking_minimum_team_minutes_ratio,
                  rules_created_at: rules.created_at,
                },
              ]
            : [],
      };
    }
    if (text.includes("FROM competition_rules") && text.includes("version = 1")) {
      const rules = this.rulesByCompetition.get(String(values[0]));
      return { rows: rules ? [rules] : [] };
    }
    throw new Error(`Unexpected query: ${text}`);
  }
}
