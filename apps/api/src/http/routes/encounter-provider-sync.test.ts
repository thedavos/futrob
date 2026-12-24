import {
  encounterProviderSyncSchema,
  listEncounterCandidatesResponseSchema,
  requestEncounterProviderSyncResponseSchema,
} from "@futrob/api-contracts";
import { asActorId, asCompetitionId, asEncounterId, asTeamId } from "@futrob/shared-kernel";
import { asFixtureStageId } from "@futrob/scheduling";
import type { ProviderMatchRepository } from "@futrob/game-data";
import type { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { InMemoryProviderMatchRepository } from "@/adapters/game-data/persistence/in-memory.repository.ts";
import { PostgresProviderMatchRepository } from "@/adapters/game-data/persistence/postgres.repository.ts";
import { createApp } from "@/app.ts";
import {
  AWAY,
  AWAY_PLAYER,
  COMPETITION,
  ENCOUNTER,
  HOME,
  HOME_CAPTAIN,
  NOW,
  OPERATOR,
  ORG,
  seedComposition,
  slot,
} from "@/di/official-selection.composition.fixture.ts";
import { expectMatchesOpenApi } from "@/http/contract/openapi-contract.ts";
import { INTERNAL_JOB_SECRET, serviceHeaders } from "@/http/http-app.harness.ts";
import {
  createIsolatedSchema,
  migrateIsolatedSchema,
  type IsolatedSchema,
} from "@/testing/isolated-schema.ts";
import { competitionDraftFixture } from "@/testing/competition-draft.fixture.ts";
import { seedActors } from "@/testing/seed-actors.ts";

const PATH = "/encounters/{encounterId}/provider-sync";
const SYNC_URL = `/v1/encounters/${ENCOUNTER}/provider-sync`;
const CANDIDATES_URL = `/v1/encounters/${ENCOUNTER}/candidates`;
const MEMBER = asActorId("actor-org-member");
const STAFF = asActorId("actor-org-staff");

class TestClock {
  current = NOW;
  now() {
    return this.current;
  }
}

function eaMatch(matchId: string, occurredAt: string) {
  return {
    matchId,
    timestamp: Math.floor(new Date(occurredAt).getTime() / 1_000),
    clubs: {
      "club-home": { goals: "3", details: { name: "Home", clubId: "club-home" } },
      "club-away": { goals: "0", details: { name: "Away", clubId: "club-away" } },
    },
    players: {},
  };
}

type Backend = { readonly pool: Pool | undefined; readonly matches: ProviderMatchRepository };

type SeedOptions = { readonly ea?: () => Response; readonly withPriorCandidates?: boolean };

async function seed(backend: Backend, options: SeedOptions = {}) {
  const clock = new TestClock();
  if (backend.pool) await seedActors(backend.pool, MEMBER, STAFF);
  const { modules } = await seedComposition({
    ...backend,
    clock,
    fetcher: async () => (options.ea ? options.ea() : Response.json([])),
    priorMatches: options.withPriorCandidates === false ? [] : undefined,
  });
  for (const [actorId, role] of [
    [MEMBER, "member"],
    [STAFF, "staff"],
  ] as const) {
    await modules.organizations.repositories.memberships.add({
      organizationId: ORG,
      actorId,
      role,
      createdAt: NOW,
    });
  }
  const app = createApp({
    modules,
    checkDbHealth: () => Promise.resolve("skipped"),
    internalJobSecret: INTERNAL_JOB_SECRET,
    correlationLogger: { info: () => undefined, error: () => undefined },
  });
  const as = (actorId: string, method: "GET" | "POST" = "GET", url = SYNC_URL) =>
    app.request(url, { method, headers: serviceHeaders(actorId) });
  /** The queue consumer's work: run every job until it settles, as the clock allows. */
  const runJobs = async (jobIds: readonly string[]) => {
    for (const jobId of jobIds) {
      for (;;) {
        const job = await modules.gameData.executeProviderSyncJob.execute(jobId);
        if (job?.status !== "retry_scheduled") break;
        clock.current = new Date(job.availableAt.getTime() + 1);
      }
    }
  };
  return { app, as, clock, modules, runJobs };
}

async function candidateIds(response: Response): Promise<readonly string[]> {
  const body = listEncounterCandidatesResponseSchema.parse(await response.json());
  if (body.status !== "ready") throw new Error(`candidates are ${body.status}`);
  return body.candidates.map((candidate) => candidate.reference.externalId);
}

const requestedOf = async (response: Response) =>
  requestEncounterProviderSyncResponseSchema.parse(await response.json());
const syncOf = async (response: Response) =>
  encounterProviderSyncSchema.parse(await response.json());

function encounterSyncBehavior(backend: () => Promise<Backend>) {
  const seeded = async (options?: SeedOptions) => seed(await backend(), options);

  it("syncs both clubs for a captain, follows it to new candidates and charges a repeat nothing", async () => {
    const { as, clock, runJobs } = await seeded({
      withPriorCandidates: false,
      ea: () => Response.json([eaMatch("played", "2026-09-14T20:30:00.000Z")]),
    });
    expect(await candidateIds(await as(HOME_CAPTAIN, "GET", CANDIDATES_URL))).toEqual([]);

    const idle = await as(HOME_CAPTAIN);
    expect(await idle.json()).toEqual({ state: "idle" });

    const requested = await as(HOME_CAPTAIN, "POST");
    expect(requested.status).toBe(202);
    await expectMatchesOpenApi(requested.clone(), "post", PATH);
    const { jobs, sync } = await requestedOf(requested);
    expect(jobs).toHaveLength(6);
    expect(sync).toEqual({
      state: "syncing",
      lastCompletedAt: null,
      nextRetryAt: null,
      lastErrorCode: null,
    });

    const again = await as(HOME_CAPTAIN, "POST");
    expect(await again.json()).toMatchObject({ jobs: [], sync: { state: "syncing" } });

    clock.current = new Date("2026-09-14T21:01:00.000Z");
    await runJobs(jobs.map((job) => job.id));

    const settled = await as(HOME_CAPTAIN);
    expect(settled.status).toBe(200);
    await expectMatchesOpenApi(settled.clone(), "get", PATH);
    expect(await settled.json()).toEqual({
      state: "succeeded",
      lastCompletedAt: "2026-09-14T21:01:00.000Z",
      cooldownUntil: "2026-09-14T21:06:00.000Z",
    });
    expect(await candidateIds(await as(HOME_CAPTAIN, "GET", CANDIDATES_URL))).toEqual(["played"]);

    expect(await (await as(HOME_CAPTAIN, "POST")).json()).toMatchObject({ jobs: [] });
    clock.current = new Date("2026-09-14T21:06:00.000Z");
    expect((await requestedOf(await as(HOME_CAPTAIN, "POST"))).jobs).toHaveLength(6);
  });

  it("lets staff and organizers sync, refuses readers with 403 and hides the Encounter from outsiders", async () => {
    const { as } = await seeded();

    for (const reader of [AWAY_PLAYER, MEMBER]) {
      const refused = await as(reader, "POST");
      expect(refused.status).toBe(403);
      await expectMatchesOpenApi(refused.clone(), "post", PATH);
      expect(await refused.json()).toMatchObject({ code: "game_data.encounter_sync_forbidden" });
      expect((await as(reader)).status).toBe(403);
    }
    const hidden = await as("actor-outsider", "POST");
    expect(hidden.status).toBe(404);
    await expectMatchesOpenApi(hidden, "post", PATH);
    expect(await (await as(HOME_CAPTAIN)).json()).toEqual({ state: "idle" });

    expect((await as(STAFF, "POST")).status).toBe(202);
    expect((await as(OPERATOR, "POST")).status).toBe(202);
  });

  it("names the Team without an EA club and creates no job", async () => {
    const { app, as, modules } = await seeded();
    const unconnected = asEncounterId("enc-unconnected");
    const withoutClub = asTeamId("team-without-club");
    await modules.teams.repositories.teams.save({
      id: withoutClub,
      organizationId: ORG,
      name: "Sin club",
      createdAt: NOW,
      createdByActorId: OPERATOR,
      creationKey: null,
    });
    await modules.scheduling.encounters.upsert({
      encounterId: unconnected,
      organizationId: ORG,
      competitionId: COMPETITION,
      homeTeamId: HOME,
      awayTeamId: withoutClub,
      scheduledStartAt: NOW,
      officialMatchCount: 1,
      stageId: asFixtureStageId("stage-unconnected"),
    });
    const url = `/v1/encounters/${unconnected}/provider-sync`;

    const refused = await as(HOME_CAPTAIN, "POST", url);
    expect(refused.status).toBe(409);
    await expectMatchesOpenApi(refused.clone(), "post", PATH);
    expect(await refused.json()).toMatchObject({
      code: "game_data.encounter_clubs_not_connected",
      details: { sides: ["away"] },
    });
    const status = await app.request(url, { headers: serviceHeaders(HOME_CAPTAIN) });
    expect(status.status).toBe(409);
    await expectMatchesOpenApi(status, "get", PATH);
  });

  it("refuses a manual competition before creating jobs, charging quota or calling EA", async () => {
    let eaCalls = 0;
    const { as, modules } = await seeded({
      ea: () => {
        eaCalls += 1;
        return Response.json([]);
      },
    });
    const draft = await modules.competitions.repository.findById(ORG, COMPETITION);
    if (!draft) throw new Error("Missing competition fixture");
    const withSource = (resultSource: "ea-clubs" | "manual") =>
      modules.competitions.repository.saveDraft({
        ...draft,
        competition: { ...draft.competition, resultSource },
      });
    const syncQuotaUsed = async () => {
      const plan = await modules.billing.useCases.getOrganizationPlan.execute({
        actorId: OPERATOR,
        organizationId: ORG,
      });
      if (!plan.isOk()) throw plan.error;
      return plan.value.quotas.find((usage) => usage.quota === "provider_sync_jobs")?.used;
    };
    await withSource("manual");
    expect(await syncQuotaUsed()).toBe(0);

    for (const method of ["POST", "GET"] as const) {
      const refused = await as(HOME_CAPTAIN, method);
      expect(refused.status).toBe(409);
      await expectMatchesOpenApi(refused.clone(), method === "POST" ? "post" : "get", PATH);
      expect(await refused.json()).toMatchObject({
        code: "game_data.encounter_result_source_manual",
      });
    }
    // Who may not sync keeps learning only that.
    expect((await as(AWAY_PLAYER, "POST")).status).toBe(403);
    expect((await as("actor-outsider", "POST")).status).toBe(404);
    expect(await syncQuotaUsed()).toBe(0);
    expect(eaCalls).toBe(0);

    await withSource("ea-clubs");
    // Still idle: the refused requests left no job behind.
    expect(await (await as(HOME_CAPTAIN)).json()).toEqual({ state: "idle" });
  });

  it("keeps EA matches out of a manual competition between the same clubs", async () => {
    const { app, as, clock, modules, runJobs } = await seeded({
      withPriorCandidates: false,
      ea: () => Response.json([eaMatch("shared", "2026-09-14T20:30:00.000Z")]),
    });
    const manualCompetition = asCompetitionId("comp-manual");
    const manualEncounter = asEncounterId("enc-manual");
    await modules.competitions.repository.saveDraft(
      competitionDraftFixture({
        id: manualCompetition,
        organizationId: ORG,
        createdByActorId: OPERATOR,
        resultSource: "manual",
      }),
    );
    for (const teamId of [HOME, AWAY]) {
      await modules.competitions.entryRepository.save({
        id: `entry-manual-${teamId}`,
        organizationId: ORG,
        competitionId: manualCompetition,
        teamId,
        status: "approved",
        createdAt: NOW,
        creationKey: null,
      });
    }
    const captain = await modules.teams.repositories.profiles.findByActor(HOME_CAPTAIN);
    if (!captain) throw new Error("Missing captain fixture");
    await modules.teams.repositories.rosters.add({
      id: "roster-manual-captain",
      organizationId: ORG,
      competitionId: manualCompetition,
      teamId: HOME,
      playerProfileId: captain.id,
      gameAccountId: null,
      role: "captain",
      createdAt: NOW,
    });
    await modules.scheduling.encounters.upsert({
      encounterId: manualEncounter,
      organizationId: ORG,
      competitionId: manualCompetition,
      homeTeamId: HOME,
      awayTeamId: AWAY,
      scheduledStartAt: new Date("2026-09-14T20:00:00.000Z"),
      officialMatchCount: 1,
      stageId: asFixtureStageId("stage-manual"),
    });

    const { jobs } = await requestedOf(await as(HOME_CAPTAIN, "POST"));
    clock.current = new Date("2026-09-14T21:01:00.000Z");
    await runJobs(jobs.map((job) => job.id));

    const eligibleIn = async (encounterId: typeof ENCOUNTER) =>
      (await modules.results.associations.listByEncounter(ORG, encounterId))
        .filter((association) => association.eligible)
        .map((association) => association.providerMatchRef.externalId);
    expect(await eligibleIn(ENCOUNTER)).toEqual(["shared"]);
    expect(await modules.results.associations.listByEncounter(ORG, manualEncounter)).toEqual([]);

    const manualCandidates = `/v1/encounters/${manualEncounter}/candidates`;
    expect(await candidateIds(await as(HOME_CAPTAIN, "GET", CANDIDATES_URL))).toEqual(["shared"]);
    expect(await candidateIds(await as(HOME_CAPTAIN, "GET", manualCandidates))).toEqual([]);

    const propose = (encounterId: string) =>
      app.request(
        `/v1/organizations/${ORG}/encounters/${encounterId}/official-selection/proposals`,
        {
          method: "POST",
          headers: serviceHeaders(HOME_CAPTAIN),
          body: JSON.stringify({
            actingTeamId: HOME,
            selections: slot("shared"),
            expectedVersion: 0,
            commandKey: `propose-${encounterId}`,
          }),
        },
      );
    const refused = await propose(manualEncounter);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ code: "results.candidate_not_associated" });
    expect(await modules.results.selections.findLatestByEncounter(manualEncounter)).toBeNull();
    // The refusal claimed nothing: the EA Encounter can still use the match.
    expect((await propose(ENCOUNTER)).status).toBeLessThan(300);
  });

  it("refuses with 402 only when the monthly quota stops every new job", async () => {
    const { as, modules } = await seeded();
    for (let index = 0; index < 57; index++) {
      await modules.gameData.enqueueProviderSyncJob.execute({
        organizationId: ORG,
        providerKey: "ea-clubs",
        requestId: `request-${index}`,
        sync: {
          externalClubId: `club-${index}`,
          platform: "common-gen5",
          gameEdition: "fc26",
          matchType: "friendlyMatch",
          maxResultCount: 10,
        },
      });
    }

    const partial = await as(HOME_CAPTAIN, "POST");
    expect(partial.status).toBe(202);
    const started = await requestedOf(partial);
    expect(started.jobs).toHaveLength(3);
    expect(started.sync.state).toBe("syncing");
    expect(started.quotaExhausted).toMatchObject({
      code: "game_data.sync_quota_exhausted",
      planLimit: "provider_sync_jobs",
      max: 60,
      used: 60,
    });

    const exhausted = await as(HOME_CAPTAIN, "POST");
    expect(exhausted.status).toBe(402);
    await expectMatchesOpenApi(exhausted.clone(), "post", PATH);
    expect(await exhausted.json()).toMatchObject({
      code: "game_data.sync_quota_exhausted",
      details: { planLimit: "provider_sync_jobs", max: 60, used: 60 },
    });
  });

  it("reports an EA failure, retries it and keeps the candidates already synced", async () => {
    const { as, modules, runJobs } = await seeded({
      ea: () => new Response("unavailable", { status: 503 }),
    });
    const { jobs } = await requestedOf(await as(HOME_CAPTAIN, "POST"));

    const first = await modules.gameData.executeProviderSyncJob.execute(jobs[0]!.id);
    expect(first?.status).toBe("retry_scheduled");
    const retrying = await syncOf(await as(HOME_CAPTAIN));
    if (retrying.state !== "syncing" || first?.status !== "retry_scheduled") {
      throw new Error(`expected a scheduled retry, read ${retrying.state}`);
    }
    expect(retrying.lastCompletedAt).toBeNull();
    expect(retrying.lastErrorCode).toBe(first.lastErrorCode);
    expect(retrying.lastErrorCode).toMatch(/^game_data\./);
    expect(retrying.nextRetryAt).toBe(first.availableAt.toISOString());

    await runJobs(jobs.map((job) => job.id));
    const failed = await as(HOME_CAPTAIN);
    await expectMatchesOpenApi(failed.clone(), "get", PATH);
    expect(await failed.json()).toMatchObject({ state: "failed" });
    expect(await candidateIds(await as(HOME_CAPTAIN, "GET", CANDIDATES_URL))).toEqual([
      "m-1",
      "m-2",
    ]);
  });
}

describe("an Encounter's EA sync in memory", () => {
  encounterSyncBehavior(async () => ({
    pool: undefined,
    matches: new InMemoryProviderMatchRepository(),
  }));
});

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)("an Encounter's EA sync on Postgres", () => {
  let isolated: IsolatedSchema;

  beforeAll(async () => {
    isolated = await createIsolatedSchema(databaseUrl ?? "", "encounter_sync_http");
    await migrateIsolatedSchema(isolated.pool);
  });

  afterAll(async () => {
    await isolated?.drop();
  });

  encounterSyncBehavior(async () => {
    const schema = `"${isolated.schema}"`;
    await isolated.pool.query(
      `TRUNCATE ${schema}.organizations, ${schema}.actors, ${schema}.provider_matches,
         ${schema}.provider_sync_jobs, ${schema}.billing_quota_consumptions RESTART IDENTITY CASCADE`,
    );
    return { pool: isolated.pool, matches: new PostgresProviderMatchRepository(isolated.pool) };
  });
});
