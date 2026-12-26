import type { CaptureManualCandidatesRequest, ManualCandidateDto } from "@futrob/api-contracts";
import type { ProviderMatchRepository } from "@futrob/game-data";
import { asPublicCompetitionKey } from "@futrob/public-portal";
import { CandidateDataUnavailable, RESULT_PERMISSION } from "@futrob/results";
import { createFutrobClient } from "@futrob/sdk";
import { asActorId, err, type ActorId } from "@futrob/shared-kernel";
import type { FixturePlan } from "@futrob/scheduling";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { InMemoryActorContactReader } from "@/adapters/identity/actor-contact.reader.ts";
import { InMemoryProviderMatchRepository } from "@/adapters/game-data/persistence/in-memory.repository.ts";
import { PostgresProviderMatchRepository } from "@/adapters/game-data/persistence/postgres.repository.ts";
import { createApp } from "@/app.ts";
import { createFetch, INTERNAL_JOB_SECRET } from "@/http/http-app.harness.ts";
import {
  createIsolatedSchema,
  migrateIsolatedSchema,
  type IsolatedSchema,
} from "@/testing/isolated-schema.ts";
import { seedActors } from "@/testing/seed-actors.ts";
import { bracket, FINAL, stageRules } from "./bracket.fixture.ts";
import {
  AWAY,
  AWAY_CAPTAIN,
  AWAY_PLAYER,
  COMPETITION,
  ENCOUNTER,
  HOME,
  HOME_CAPTAIN,
  NOW,
  OPERATOR,
  ORG,
  SECOND_ENCOUNTER,
  STAFF,
  seedComposition,
} from "./official-selection.composition.fixture.ts";

const HOME_SCORER = `profile-${HOME_CAPTAIN}`;
const AWAY_SCORER = `profile-${AWAY_CAPTAIN}`;
const AWAY_BENCH = `profile-${AWAY_PLAYER}`;
const PUBLIC_KEY = asPublicCompetitionKey("org-selection", COMPETITION);

interface Backend {
  readonly pool: Pool | undefined;
  readonly matches: ProviderMatchRepository;
}

type SlotInput = CaptureManualCandidatesRequest["slots"][number];

const NO_STATS = { goals: 0, assists: 0, yellowCards: 0, redCards: 0 };

/** 2-1 with scorers of both rosters. */
const TWO_ONE: SlotInput = {
  officialSlot: 1,
  homeGoals: 2,
  awayGoals: 1,
  players: [
    { ...NO_STATS, playerProfileId: HOME_SCORER, teamId: HOME, goals: 2, yellowCards: 1 },
    { ...NO_STATS, playerProfileId: AWAY_SCORER, teamId: AWAY, goals: 1 },
    { ...NO_STATS, playerProfileId: AWAY_BENCH, teamId: AWAY, assists: 1 },
  ],
};

/** One league round with the seeded encounters, so tables and the public calendar show them. */
function leaguePlan(slots: 1 | 2): FixturePlan {
  const stage = bracket.stages[0]!;
  const round = stage.rounds[0]!;
  return {
    ...bracket,
    format: "league",
    stages: [
      {
        ...stage,
        kind: "league",
        rounds: [
          {
            ...round,
            encounters: round.encounters.map((entry) => ({ ...entry, officialMatchCount: slots })),
          },
        ],
      },
    ],
  };
}

const score = (officialSlot: 1 | 2, homeGoals: number, awayGoals: number): SlotInput => ({
  officialSlot,
  homeGoals,
  awayGoals,
});

const selectionsOf = (candidates: readonly ManualCandidateDto[]) =>
  candidates.map(({ officialSlot, reference }) => ({ officialSlot, providerMatchRef: reference }));

async function seedManual(
  backend: Backend,
  options: {
    readonly source?: "ea-clubs" | "manual";
    readonly playerStats?: boolean;
    readonly slots?: 1 | 2;
    readonly withBracket?: boolean;
  } = {},
) {
  const { source = "manual", playerStats = true, slots = 1 } = options;
  if (backend.pool) await seedActors(backend.pool, STAFF);
  const clock = { value: NOW, now: () => clock.value };
  const { modules, project } = await seedComposition({
    ...backend,
    clock,
    ...(source === "manual" && { manualResults: { playerStats } }),
  });
  const draft = await modules.competitions.repository.findById(ORG, COMPETITION);
  const edited = await modules.competitions.repository.updateDraft({
    competition: {
      ...draft!.competition,
      format: options.withBracket ? "knockout" : "league",
    },
    rules: { ...draft!.rules, regularStage: stageRules, knockoutStage: stageRules },
  });
  await modules.competitions.repository.changeStatus(
    { ...edited!, competition: { ...edited!.competition, status: "published" } },
    "draft",
  );
  await modules.scheduling.fixturePlans.save(options.withBracket ? bracket : leaguePlan(slots));
  if (slots === 2) {
    const encounter = await modules.scheduling.encounters.findById(ENCOUNTER);
    await modules.scheduling.encounters.upsert({ ...encounter!, officialMatchCount: 2 });
  }
  await modules.teams.repositories.accounts.saveIfAbsent({
    id: "account-home",
    playerProfileId: HOME_SCORER,
    identifier: "HomeStriker",
    normalizedIdentifier: "homestriker",
    providerExternalPlayerId: null,
    platform: "playstation",
    gameEdition: "fc26",
    createdAt: NOW,
  });
  const membership = await modules.teams.repositories.rosters.findById(`roster-${HOME_CAPTAIN}`);
  await modules.teams.repositories.rosters.update({
    ...membership!,
    gameAccountId: "account-home",
  });

  const app = createApp({
    modules,
    checkDbHealth: () => Promise.resolve("ok"),
    internalJobSecret: INTERNAL_JOB_SECRET,
    correlationLogger: { info: () => undefined, error: () => undefined },
  });
  /** The published SDK against the real routes, so its schemas read every response. */
  const as = (actorId: ActorId) =>
    createFutrobClient({
      baseUrl: "http://api.test/v1",
      getAccessToken: () => INTERNAL_JOB_SECRET,
      getExtraHeaders: () => ({ "X-Futrob-Actor-Id": actorId }),
      maxRetries: 0,
      fetchImpl: createFetch(async (url, init) => app.request(url, init)),
    });

  /** Everything an approval changes, as its readers see it. */
  async function projections() {
    const operator = as(OPERATOR);
    const scope = { organizationId: ORG, competitionId: COMPETITION };
    const [standings, rankings, teams, publicStandings, publicScorers, calendar] =
      await Promise.all([
        operator.statistics.getCompetitionStandings(scope),
        operator.statistics.getCompetitionRankings(scope),
        operator.statistics.getCompetitionTeamStatistics(scope),
        modules.publicPortal.getStandings.execute({ key: PUBLIC_KEY }),
        modules.publicPortal.getRankings.execute({ key: PUBLIC_KEY, kind: "scorer" }),
        modules.publicPortal.getCalendar.execute({ key: PUBLIC_KEY }),
      ]);
    if (publicStandings.isErr() || publicScorers.isErr() || calendar.isErr()) {
      throw new Error("the competition must be public");
    }
    const ranking = (kind: string) =>
      rankings.rankings
        .find((entry) => entry.kind === kind)
        ?.rows.map((row) => [row.playerProfileId, row.value, row.matchesPlayed]) ?? [];
    return {
      points: Object.fromEntries(
        (standings.standings?.rows ?? []).map((row) => [row.teamId, row.points]),
      ),
      scorers: ranking("scorer"),
      assisters: ranking("assister"),
      ratings: ranking("rating"),
      teamGoals: Object.fromEntries(teams.teams.map((team) => [team.teamId, team.totals.goals])),
      publicRows: (publicStandings.value.tables[0]?.rows ?? []).filter((row) => row.played > 0)
        .length,
      publicScorers: publicScorers.value.rows.map((row) => [row.playerName, row.value]),
      publicScores: calendar.value.entries.flatMap((entry) => entry.score ?? []),
    };
  }

  const capture = (actorId: ActorId, actingTeamId: string | null, inputs: SlotInput[]) =>
    as(actorId).encounters.captureManualCandidates(ORG, ENCOUNTER, { actingTeamId, slots: inputs });

  async function proposeAsHome(inputs: SlotInput[], expectedVersion = 0) {
    const { candidates } = await capture(HOME_CAPTAIN, HOME, inputs);
    const proposed = await as(HOME_CAPTAIN).results.proposeOfficialSelection(ORG, ENCOUNTER, {
      actingTeamId: HOME,
      selections: selectionsOf(candidates),
      expectedVersion,
      commandKey: `propose-${expectedVersion}`,
    });
    return { candidates, proposed, proposalId: proposed.proposal!.id };
  }

  const confirmAsAway = (proposalId: string, expectedVersion = 1) =>
    as(AWAY_CAPTAIN).results.confirmOfficialSelection(ORG, ENCOUNTER, proposalId, {
      actingTeamId: AWAY,
      expectedVersion,
      commandKey: `confirm-${expectedVersion}`,
    });

  const voidResult = (officialResultId: string) =>
    as(OPERATOR).results.voidOfficialResult(officialResultId, { reason: "Wrong score" });

  return {
    clock,
    modules,
    project,
    as,
    capture,
    projections,
    proposeAsHome,
    confirmAsAway,
    voidResult,
  };
}

const EMPTY = {
  points: {},
  scorers: [],
  assisters: [],
  ratings: [],
  teamGoals: {},
  publicRows: 0,
  publicScorers: [],
  publicScores: [],
};

const codeOf = async (request: Promise<unknown>) => {
  const failure = await request.then(
    () => ({ status: 200, code: "ok" }),
    (error: { status: number; code: string }) => error,
  );
  return [failure.status, failure.code];
};

function suite(backend: () => Promise<Backend>, durable: boolean) {
  it("officializes a typed-in result only when the rival captain confirms it, exactly once", async () => {
    const ctx = await seedManual(await backend());
    const { proposalId, candidates } = await ctx.proposeAsHome([TWO_ONE]);

    expect(await ctx.projections()).toEqual(EMPTY);
    expect(ctx.project).not.toHaveBeenCalled();
    // The rival reads what it is asked to confirm, scorers included.
    const review = await ctx.as(AWAY_CAPTAIN).encounters.listManualCandidates(ORG, ENCOUNTER);
    expect(review).toMatchObject({
      playerStatsEnabled: true,
      home: { roster: [{ playerProfileId: HOME_SCORER, displayName: "HomeStriker" }] },
      candidates: [{ reference: candidates[0]!.reference, home: { goals: 2 }, away: { goals: 1 } }],
    });
    expect(review.away.roster).toHaveLength(2);
    const pending = await ctx.modules.notifications.listActivities.execute({
      audiences: [{ audience: "team", audienceId: AWAY }],
      status: "open",
      requiresAction: true,
    });
    expect(pending.isOk() && pending.value.items).toHaveLength(1);

    const confirmed = await ctx.confirmAsAway(proposalId);

    expect(confirmed).toMatchObject({
      selection: { status: "approved" },
      approvedResult: { approvalBasis: "team_agreement", slotSources: ["provider"] },
      replayed: false,
    });
    const official = {
      points: { [HOME]: 3, [AWAY]: 0 },
      scorers: [
        [HOME_SCORER, 2, 1],
        [AWAY_SCORER, 1, 1],
      ],
      assisters: [[AWAY_BENCH, 1, 1]],
      ratings: [],
      teamGoals: { [HOME]: 2, [AWAY]: 1 },
      publicRows: 2,
      publicScorers: [["HomeStriker", 2]],
      publicScores: [{ homeGoals: 2, awayGoals: 1 }],
    };
    const projected = await ctx.projections();
    expect(projected).toEqual(official);

    const replay = await ctx.confirmAsAway(proposalId);

    expect(replay).toMatchObject({ replayed: true, approvedResult: confirmed.approvedResult });
    expect(ctx.project).toHaveBeenCalledTimes(1);
    expect(await ctx.projections()).toEqual(projected);
    const audit = await ctx.as(OPERATOR).results.getOperatorOfficialSelection(ORG, ENCOUNTER);
    expect(audit.actions.map((action) => action.type)).toEqual([
      "proposed",
      "confirmed",
      "approved",
    ]);
    const settled = await ctx.modules.notifications.listActivities.execute({
      audiences: [{ audience: "team", audienceId: AWAY }],
      status: "open",
      requiresAction: true,
    });
    expect(settled.isOk() && settled.value.items).toEqual([]);
  });

  it("marks what a manual competition cannot measure instead of passing zeros off as facts", async () => {
    const ctx = await seedManual(await backend());
    const { proposalId } = await ctx.proposeAsHome([TWO_ONE]);
    await ctx.confirmAsAway(proposalId);
    const scope = { organizationId: ORG, competitionId: COMPETITION };
    const { statistics, encounters } = ctx.as(HOME_CAPTAIN);
    const operator = ctx.as(OPERATOR).statistics;

    const teams = await operator.getCompetitionTeamStatistics(scope);
    expect(teams.dataSource?.resultSource).toBe("manual");
    expect(teams.dataSource?.unavailableMetrics).toEqual(
      expect.arrayContaining(["minutes", "rating", "passesMade", "tacklesMade", "shots"]),
    );
    expect(teams.dataSource?.unavailableMetrics).not.toContain("goals");
    expect(teams.teams[0]?.averages).toMatchObject({ rating: null, passesMade: null });
    const rankings = await operator.getCompetitionRankings(scope);
    expect(rankings.dataSource?.unavailableKinds).toEqual(["rating", "mvp", "goalkeeper"]);

    const mine = await statistics.getMyStatistics();
    expect(mine.statistics).toMatchObject({
      matchesPlayed: 1,
      totals: { goals: 2, yellowCards: 1 },
      averages: { rating: null },
    });
    expect(mine.statistics?.unavailableMetrics).toEqual(
      expect.arrayContaining(["rating", "passAttempts", "minutes"]),
    );
    const matches = await statistics.getMyMatches();
    expect(matches.matches).toMatchObject([{ source: "manual", goals: 2, rating: null }]);
    expect(await encounters.getMatchCenter(ORG, ENCOUNTER)).toMatchObject({
      resultSource: "manual",
      manualPlayerStatsEnabled: true,
      providerSync: null,
    });
  });

  it("counts every goal of the score for the Team, whoever scored it", async () => {
    const scope = { organizationId: ORG, competitionId: COMPETITION };
    const scoreOnly = await seedManual(await backend(), { playerStats: false });
    const first = await scoreOnly.proposeAsHome([score(1, 2, 1)]);
    await scoreOnly.confirmAsAway(first.proposalId);

    expect(await scoreOnly.projections()).toMatchObject({
      teamGoals: { [HOME]: 2, [AWAY]: 1 },
      scorers: [],
    });
    const teams = await scoreOnly.as(OPERATOR).statistics.getCompetitionTeamStatistics(scope);
    expect(teams.dataSource?.unavailableMetrics).not.toContain("goals");
    expect(teams.teams.map((team) => team.partial.goals)).toEqual([false, false]);

    // One of the two home goals is an own goal, or nobody recorded who scored it.
    const attributed = await seedManual(await backend());
    const second = await attributed.proposeAsHome([
      {
        ...score(1, 2, 1),
        players: [{ ...NO_STATS, playerProfileId: HOME_SCORER, teamId: HOME, goals: 1 }],
      },
    ]);
    await attributed.confirmAsAway(second.proposalId);

    expect(await attributed.projections()).toMatchObject({
      teamGoals: { [HOME]: 2, [AWAY]: 1 },
      scorers: [[HOME_SCORER, 1, 1]],
    });
    const withStats = await attributed.as(OPERATOR).statistics.getCompetitionTeamStatistics(scope);
    expect(withStats.dataSource?.unavailableMetrics).not.toContain("goals");
  });

  it("names players without a game account by their Futrob account, never by email", async () => {
    const source = await backend();
    const ctx = await seedManual(source);
    const contacts = [
      { actorId: AWAY_CAPTAIN, displayName: "Ana Torres", email: "ana@example.test" },
      { actorId: AWAY_PLAYER, displayName: "Lucía Rojas", email: "lucia@example.test" },
      // Has a game account, whose identifier wins.
      { actorId: HOME_CAPTAIN, displayName: "Home Person", email: "home@example.test" },
    ];
    async function save(contact: (typeof contacts)[number]) {
      const reader = ctx.modules.identity.contacts;
      if (reader instanceof InMemoryActorContactReader) reader.rows.set(contact.actorId, contact);
      await source.pool?.query(
        `INSERT INTO actor_contact_profiles (actor_id, display_name, email, updated_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (actor_id) DO UPDATE SET display_name = EXCLUDED.display_name`,
        [contact.actorId, contact.displayName, contact.email, NOW],
      );
    }
    for (const contact of contacts) await save(contact);
    const list = () => ctx.as(HOME_CAPTAIN).encounters.listManualCandidates(ORG, ENCOUNTER);

    const review = await list();
    expect(review.home.roster).toEqual([
      { playerProfileId: HOME_SCORER, displayName: "HomeStriker" },
    ]);
    expect(review.away.roster).toHaveLength(2);
    expect(review.away.roster).toEqual(
      expect.arrayContaining([
        { playerProfileId: AWAY_SCORER, displayName: "Ana Torres" },
        { playerProfileId: AWAY_BENCH, displayName: "Lucía Rojas" },
      ]),
    );

    // Some accounts were registered with the address as their name.
    await save({ ...contacts[0]!, displayName: "Ana@example.test" });
    const renamed = await list();
    expect(renamed.away.roster).toContainEqual({
      playerProfileId: AWAY_SCORER,
      displayName: null,
    });
    expect(JSON.stringify(renamed)).not.toMatch(/@example\.test/i);
  });

  it("keeps each typed-in result in the match it was captured for", async () => {
    const ctx = await seedManual(await backend(), { slots: 2 });
    const mismatch = [400, "results.captured_slot_mismatch"];
    const { candidates } = await ctx.capture(HOME_CAPTAIN, HOME, [score(1, 1, 0), score(2, 0, 3)]);
    const corrected = await ctx.capture(HOME_CAPTAIN, HOME, [score(1, 2, 0), score(2, 0, 3)]);
    const place = (first: ManualCandidateDto, second: ManualCandidateDto) => [
      { officialSlot: 1 as const, providerMatchRef: first.reference },
      { officialSlot: 2 as const, providerMatchRef: second.reference },
    ];
    const swapped = place(candidates[1]!, candidates[0]!);
    const slotOneTwice = place(candidates[0]!, corrected.candidates[0]!);
    const home = ctx.as(HOME_CAPTAIN).results;

    for (const selections of [swapped, slotOneTwice]) {
      expect(
        await codeOf(
          home.proposeOfficialSelection(ORG, ENCOUNTER, {
            actingTeamId: HOME,
            selections,
            expectedVersion: 0,
            commandKey: "misplaced",
          }),
        ),
      ).toEqual(mismatch);
      expect(
        await codeOf(
          ctx.as(OPERATOR).results.recordAdministrativeResult(ORG, ENCOUNTER, {
            kind: "manual_result",
            winningTeamId: null,
            slots: selections.map((entry) => ({ ...entry, source: "provider" as const })),
            reason: "Match sheet",
            confirmed: true,
            expectedVersion: 0,
            commandKey: "misplaced-admin",
          }),
        ),
      ).toEqual(mismatch);
    }
    const proposed = await home.proposeOfficialSelection(ORG, ENCOUNTER, {
      actingTeamId: HOME,
      selections: selectionsOf(candidates),
      expectedVersion: 0,
      commandKey: "right",
    });
    for (const selections of [swapped, slotOneTwice]) {
      expect(
        await codeOf(
          ctx
            .as(AWAY_CAPTAIN)
            .results.proposeAlternativeOfficialSelection(ORG, ENCOUNTER, proposed.proposal!.id, {
              actingTeamId: AWAY,
              selections,
              reason: "Other order",
              expectedVersion: 1,
              commandKey: "misplaced-alternative",
            }),
        ),
      ).toEqual(mismatch);
    }
    expect(await ctx.projections()).toEqual(EMPTY);
  });

  it("refuses a result before the encounter's scheduled start", async () => {
    const ctx = await seedManual(await backend());
    ctx.clock.value = new Date("2026-09-14T19:59:59.000Z");
    const early = [409, "game_data.manual_capture_slot_not_started"];

    expect(await codeOf(ctx.capture(HOME_CAPTAIN, HOME, [TWO_ONE]))).toEqual(early);
    expect(await codeOf(ctx.capture(OPERATOR, null, [TWO_ONE]))).toEqual(early);
    const listed = await ctx.as(HOME_CAPTAIN).encounters.listManualCandidates(ORG, ENCOUNTER);
    expect(listed.candidates).toEqual([]);

    ctx.clock.value = new Date("2026-09-14T20:00:00.000Z");
    expect(await codeOf(ctx.capture(HOME_CAPTAIN, HOME, [TWO_ONE]))).toEqual([200, "ok"]);
  });

  it("settles a two-match encounter that records only scores", async () => {
    const ctx = await seedManual(await backend(), { playerStats: false, slots: 2 });

    expect(await codeOf(ctx.capture(HOME_CAPTAIN, HOME, [score(1, 1, 0)]))).toEqual([
      400,
      "game_data.manual_capture_invalid_slots",
    ]);
    expect(await codeOf(ctx.capture(HOME_CAPTAIN, HOME, [TWO_ONE, score(2, 0, 0)]))).toEqual([
      409,
      "game_data.manual_player_stats_disabled",
    ]);
    const { proposalId } = await ctx.proposeAsHome([score(2, 0, 3), score(1, 1, 0)]);
    expect(await ctx.projections()).toEqual(EMPTY);
    await ctx.confirmAsAway(proposalId);

    expect(await ctx.projections()).toMatchObject({
      points: { [HOME]: 3, [AWAY]: 3 },
      scorers: [],
      publicScores: [
        { homeGoals: 1, awayGoals: 0 },
        { homeGoals: 0, awayGoals: 3 },
      ],
    });
    const scope = { organizationId: ORG, competitionId: COMPETITION };
    const teams = await ctx.as(OPERATOR).statistics.getCompetitionTeamStatistics(scope);
    expect(teams.dataSource?.unavailableMetrics).toEqual(
      expect.arrayContaining(["assists", "yellowCards", "rating"]),
    );
    const review = await ctx.as(AWAY_CAPTAIN).encounters.listManualCandidates(ORG, ENCOUNTER);
    expect(review.home.roster).toEqual([]);
  });

  it("records each match of a two-match encounter for the players who took part", async () => {
    const ctx = await seedManual(await backend(), { slots: 2 });
    const { proposalId } = await ctx.proposeAsHome([TWO_ONE, { ...TWO_ONE, officialSlot: 2 }]);
    await ctx.confirmAsAway(proposalId);

    expect((await ctx.projections()).scorers).toEqual([
      [HOME_SCORER, 4, 2],
      [AWAY_SCORER, 2, 2],
    ]);
  });

  it("confirms when the rival types the same result and disputes when it differs", async () => {
    const ctx = await seedManual(await backend());
    const first = await ctx.proposeAsHome([TWO_ONE]);
    const same = await ctx.capture(AWAY_CAPTAIN, AWAY, [
      { ...TWO_ONE, players: [...TWO_ONE.players!].reverse() },
    ]);
    expect(same.candidates).toEqual(first.candidates);

    const other = await ctx.capture(AWAY_CAPTAIN, AWAY, [score(1, 0, 1)]);
    const disputed = await ctx
      .as(AWAY_CAPTAIN)
      .results.proposeAlternativeOfficialSelection(ORG, ENCOUNTER, first.proposalId, {
        actingTeamId: AWAY,
        selections: selectionsOf(other.candidates),
        reason: "We won",
        expectedVersion: 1,
        commandKey: "alternative",
      });
    expect(disputed).toMatchObject({ selection: { status: "disputed" }, approvedResult: null });
    expect(await ctx.projections()).toEqual(EMPTY);

    const operator = ctx.as(OPERATOR).results;
    await operator.reviewMatchDispute(ORG, ENCOUNTER, {
      expectedVersion: 2,
      commandKey: "review",
      reason: "Checking the evidence",
    });
    const resolved = await operator.resolveMatchDispute(ORG, ENCOUNTER, {
      expectedVersion: 3,
      commandKey: "resolve",
      reason: "The referee confirmed it",
      decision: { type: "approve_proposal", proposalId: disputed.proposal!.id },
    });
    expect(resolved.approvedResult?.approvalBasis).toBe("operator_resolution");
    expect(await ctx.projections()).toMatchObject({
      points: { [HOME]: 0, [AWAY]: 3 },
      scorers: [],
    });
  });

  it("lets the organizer type in and approve a result with its scorers directly", async () => {
    const ctx = await seedManual(await backend());
    const { candidates } = await ctx.capture(OPERATOR, null, [TWO_ONE]);
    expect(candidates[0]?.capturedByTeamId).toBeNull();
    const recorded = await ctx.as(OPERATOR).results.recordAdministrativeResult(ORG, ENCOUNTER, {
      kind: "manual_result",
      winningTeamId: null,
      slots: selectionsOf(candidates).map((slot) => ({ ...slot, source: "provider" as const })),
      reason: "Loaded from the match sheet",
      confirmed: true,
      expectedVersion: 0,
      commandKey: "organizer",
    });
    expect(recorded.approvedResult?.approvalBasis).toBe("administrative");
    expect(await ctx.projections()).toMatchObject({
      points: { [HOME]: 3, [AWAY]: 0 },
      scorers: [
        [HOME_SCORER, 2, 1],
        [AWAY_SCORER, 1, 1],
      ],
    });
  });

  it("withdraws exactly what a voided result contributed and reopens the bracket", async () => {
    const ctx = await seedManual(await backend(), { withBracket: true });
    const finalAway = async () => {
      const [plan] = await ctx.modules.scheduling.fixturePlans.listActive(ORG, COMPETITION);
      return plan!.stages[0]!.rounds[1]!.encounters[0]!.away;
    };
    const { proposalId } = await ctx.proposeAsHome([TWO_ONE]);
    expect(await finalAway()).toEqual({ kind: "winner", encounterId: ENCOUNTER });
    const confirmed = await ctx.confirmAsAway(proposalId);
    expect(await finalAway()).toMatchObject({ kind: "team", teamId: HOME });
    expect((await ctx.projections()).scorers).toHaveLength(2);

    await ctx.voidResult(confirmed.approvedResult!.id);

    expect(await finalAway()).toEqual({ kind: "winner", encounterId: ENCOUNTER });
    expect(await ctx.projections()).toMatchObject({
      scorers: [],
      assisters: [],
      teamGoals: {},
      publicScorers: [],
      publicScores: [],
    });
    const mine = await ctx.as(HOME_CAPTAIN).statistics.getMyStatistics();
    expect(mine.statistics?.totals.goals ?? 0).toBe(0);

    // The same capture can be proposed again and counts once.
    const again = await ctx.proposeAsHome([TWO_ONE], 3);
    await ctx.confirmAsAway(again.proposalId, 4);
    expect((await ctx.projections()).scorers).toEqual([
      [HOME_SCORER, 2, 1],
      [AWAY_SCORER, 1, 1],
    ]);
  });

  it("keeps the result when its winner already plays an official match", async () => {
    const ctx = await seedManual(await backend(), { withBracket: true });
    const { proposalId } = await ctx.proposeAsHome([TWO_ONE]);
    const confirmed = await ctx.confirmAsAway(proposalId);
    // The other semifinal decides the final's rival, and the final gets an active selection.
    const other = await ctx.as(OPERATOR).encounters.captureManualCandidates(ORG, SECOND_ENCOUNTER, {
      slots: [score(1, 0, 1)],
    });
    await ctx.as(OPERATOR).results.recordAdministrativeResult(ORG, SECOND_ENCOUNTER, {
      kind: "manual_result",
      winningTeamId: null,
      slots: selectionsOf(other.candidates).map((slot) => ({ ...slot, source: "provider" })),
      reason: "Match sheet",
      confirmed: true,
      expectedVersion: 0,
      commandKey: "second-semifinal",
    });
    ctx.clock.value = new Date("2026-09-21T21:00:00.000Z");
    const final = await ctx.as(HOME_CAPTAIN).encounters.captureManualCandidates(ORG, FINAL, {
      actingTeamId: HOME,
      slots: [score(1, 1, 0)],
    });
    await ctx.as(HOME_CAPTAIN).results.proposeOfficialSelection(ORG, FINAL, {
      actingTeamId: HOME,
      selections: selectionsOf(final.candidates),
      expectedVersion: 0,
      commandKey: "final",
    });
    const before = durable ? await ctx.projections() : null;

    expect(await codeOf(ctx.voidResult(confirmed.approvedResult!.id))).toEqual([
      409,
      "scheduling.advancement_not_reversible",
    ]);
    // Only Postgres rolls back; the in-memory transaction is a no-op (ADR-0016).
    if (durable) {
      expect(await ctx.projections()).toEqual(before);
      const official = await ctx.modules.results.results.findLatestByEncounter(ENCOUNTER);
      expect(official).toMatchObject({ id: confirmed.approvedResult!.id, status: "approved" });
    }
  });

  it("lets only the encounter's captains and result approvers type in a result", async () => {
    const ctx = await seedManual(await backend());
    const outsider = asActorId("actor-outsider");
    const inputs = [score(1, 1, 1)];
    const { modules } = ctx;
    await modules.organizations.repositories.memberships.add({
      organizationId: ORG,
      actorId: STAFF,
      role: "staff",
      createdAt: NOW,
    });
    await modules.organizations.repositories.grants.upsert({
      id: "deny-approve",
      organizationId: ORG,
      actorId: STAFF,
      permission: RESULT_PERMISSION.resultApprove,
      effect: "deny",
      scopeType: "competition",
      scopeId: COMPETITION,
      grantedByActorId: OPERATOR,
      reason: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    const forbidden = [403, "game_data.manual_capture_forbidden"];

    expect(await codeOf(ctx.capture(HOME_CAPTAIN, HOME, inputs))).toEqual([200, "ok"]);
    expect(await codeOf(ctx.capture(AWAY_CAPTAIN, AWAY, inputs))).toEqual([200, "ok"]);
    expect(await codeOf(ctx.capture(OPERATOR, null, inputs))).toEqual([200, "ok"]);
    // Speaking for the rival, without a Team, or as a player who is no captain.
    expect(await codeOf(ctx.capture(HOME_CAPTAIN, AWAY, inputs))).toEqual(forbidden);
    expect(await codeOf(ctx.capture(HOME_CAPTAIN, null, inputs))).toEqual(forbidden);
    expect(await codeOf(ctx.capture(HOME_CAPTAIN, "team-elsewhere", inputs))).toEqual(forbidden);
    expect(await codeOf(ctx.capture(AWAY_PLAYER, AWAY, inputs))).toEqual(forbidden);
    expect(await codeOf(ctx.capture(STAFF, null, inputs))).toEqual(forbidden);
    expect(await codeOf(ctx.capture(outsider, null, inputs))).toEqual(forbidden);
    for (const actor of [AWAY_PLAYER, outsider]) {
      expect(await codeOf(ctx.as(actor).encounters.listManualCandidates(ORG, ENCOUNTER))).toEqual(
        forbidden,
      );
    }
    expect(
      await codeOf(ctx.as(HOME_CAPTAIN).encounters.listManualCandidates("org-other", ENCOUNTER)),
    ).toEqual([404, "game_data.manual_capture_encounter_not_found"]);
  });

  it("refuses typed-in results in a competition that gets them from EA", async () => {
    const ctx = await seedManual(await backend(), { source: "ea-clubs" });
    const refused = [409, "game_data.encounter_result_source_not_manual"];

    expect(await codeOf(ctx.capture(HOME_CAPTAIN, HOME, [score(1, 1, 0)]))).toEqual(refused);
    expect(await codeOf(ctx.capture(OPERATOR, null, [score(1, 1, 0)]))).toEqual(refused);
    expect(
      await codeOf(ctx.as(HOME_CAPTAIN).encounters.listManualCandidates(ORG, ENCOUNTER)),
    ).toEqual(refused);
    const scope = { organizationId: ORG, competitionId: COMPETITION };
    expect(
      (await ctx.as(OPERATOR).statistics.getCompetitionTeamStatistics(scope)).dataSource,
    ).toEqual({ resultSource: "ea-clubs", unavailableMetrics: [] });
  });
}

describe("manual results composition (in-memory stores)", () => {
  suite(async () => ({ pool: undefined, matches: new InMemoryProviderMatchRepository() }), false);
});

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)("manual results composition on Postgres", () => {
  let isolated: IsolatedSchema;

  beforeAll(async () => {
    isolated = await createIsolatedSchema(databaseUrl ?? "", "manual_results");
    await migrateIsolatedSchema(isolated.pool);
  });

  afterAll(async () => {
    await isolated?.drop();
  });

  const backend = async (): Promise<Backend> => {
    const schema = `"${isolated.schema}"`;
    await isolated.pool.query(
      `TRUNCATE ${schema}.organizations, ${schema}.actors, ${schema}.provider_matches RESTART IDENTITY CASCADE`,
    );
    return { pool: isolated.pool, matches: new PostgresProviderMatchRepository(isolated.pool) };
  };

  suite(backend, true);

  const count = async (table: string) => {
    const { rows } = await isolated.pool.query(`SELECT count(*)::int AS n FROM ${table}`);
    return Number(rows[0].n);
  };

  it("stores nothing when the capture cannot become a candidate", async () => {
    const ctx = await seedManual(await backend());
    vi.spyOn(ctx.modules.results.associateEncounterCandidates, "execute").mockResolvedValueOnce(
      err(
        new CandidateDataUnavailable({
          code: "results.candidate_data_unavailable",
          message: "down",
        }),
      ),
    );

    expect(await codeOf(ctx.capture(HOME_CAPTAIN, HOME, [score(1, 1, 0)]))).toEqual([
      503,
      "results.candidate_data_unavailable",
    ]);
    expect(await count("manual_match_captures")).toBe(0);
  });

  it("stores one capture for identical concurrent requests", async () => {
    const ctx = await seedManual(await backend());

    const [left, right] = await Promise.all([
      ctx.capture(HOME_CAPTAIN, HOME, [TWO_ONE]),
      ctx.capture(AWAY_CAPTAIN, AWAY, [TWO_ONE]),
    ]);

    expect(left).toEqual(right);
    expect(await count("manual_match_captures")).toBe(1);
  });

  it("rolls the approval back when its projection fails", async () => {
    const ctx = await seedManual(await backend());
    const { proposalId } = await ctx.proposeAsHome([TWO_ONE]);
    ctx.project.mockRejectedValueOnce(new Error("projection down"));

    expect((await codeOf(ctx.confirmAsAway(proposalId)))[0]).toBe(500);
    expect(await count("official_results")).toBe(0);
    expect(await count("player_match_contributions")).toBe(0);
    expect(await ctx.projections()).toEqual(EMPTY);

    await ctx.confirmAsAway(proposalId);
    expect(await count("player_match_contributions")).toBe(3);
  });
});
