import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { asActorId, type ActorId, type OrganizationId } from "@futrob/shared-kernel";
import { stubFetch } from "@/http/http-app.harness.ts";
import {
  createIsolatedSchema,
  migrateIsolatedSchema,
  type IsolatedSchema,
} from "@/testing/isolated-schema.ts";
import { seedActors } from "@/testing/seed-actors.ts";
import { createModules, type AppModules } from "./create-modules.ts";

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)("competition lifecycle on Postgres", () => {
  let isolated: IsolatedSchema;
  beforeAll(async () => {
    isolated = await createIsolatedSchema(databaseUrl ?? "", "competition_lifecycle");
    await migrateIsolatedSchema(isolated.pool);
  });
  afterAll(async () => {
    await isolated?.drop();
  });

  async function freeOrganization(actorId: ActorId, name: string) {
    await seedActors(isolated.pool, actorId);
    const modules = createModules({
      pool: isolated.pool,
      fetcher: stubFetch,
      eaClubsBaseUrl: "https://example.test",
    });
    const org = await modules.organizations.createOrganization.execute({
      actorId,
      name,
      timeZone: "UTC",
    });
    if (org.isErr()) throw org.error;
    return { modules, organizationId: org.value.organization.id };
  }

  function createDraft(
    modules: AppModules,
    organizationId: OrganizationId,
    actorId: ActorId,
    name: string,
  ) {
    return modules.competitions.createDraft.execute({
      actorId,
      organizationId,
      name,
      format: "league",
      gameEdition: "fc26",
      platform: "playstation",
      region: "south-america",
      timeZone: "UTC",
    });
  }

  it("frees the Free slot on finish and keeps the deleted draft's audit entry", async () => {
    const actorId = asActorId("lifecycle-pg-owner");
    const { modules, organizationId } = await freeOrganization(actorId, "Lifecycle PG");

    const first = await createDraft(modules, organizationId, actorId, "Primera");
    if (first.isErr()) throw first.error;
    const blocked = await createDraft(modules, organizationId, actorId, "Segunda");
    expect(blocked.isErr() && blocked.error.code).toBe("competitions.plan_limit_reached");

    const deleted = await modules.competitionLifecycle.deleteDraft.execute({
      actorId,
      organizationId,
      competitionId: first.value.competition.id,
    });
    expect(deleted.isOk()).toBe(true);
    const audit = await isolated.pool.query(
      `SELECT competition_id, object_id, object_label, actor_id
       FROM organization_operation_audit
       WHERE organization_id = $1 AND action = 'competitions.draft_deleted'`,
      [organizationId],
    );
    expect(audit.rows).toEqual([
      {
        competition_id: null,
        object_id: first.value.competition.id,
        object_label: "Primera",
        actor_id: actorId,
      },
    ]);

    const second = await createDraft(modules, organizationId, actorId, "Segunda");
    if (second.isErr()) throw second.error;
    // Publishing needs participants; the status is the only fact this check depends on.
    await isolated.pool.query(`UPDATE competitions SET status = 'published' WHERE id = $1`, [
      second.value.competition.id,
    ]);
    const finished = await modules.competitionLifecycle.finish.execute({
      actorId,
      organizationId,
      competitionId: second.value.competition.id,
      reason: "Cierre",
    });
    expect(finished.isOk() && finished.value.competition.status).toBe("finished");
    const finishAudit = await isolated.pool.query(
      `SELECT competition_id, reason FROM organization_operation_audit
       WHERE organization_id = $1 AND action = 'competitions.finished'`,
      [organizationId],
    );
    expect(finishAudit.rows).toEqual([
      { competition_id: second.value.competition.id, reason: "Cierre" },
    ]);

    expect((await createDraft(modules, organizationId, actorId, "Tercera")).isOk()).toBe(true);
  });

  it("keeps a stale edit from restoring a deleted draft", async () => {
    const actorId = asActorId("lifecycle-pg-editor");
    const { modules, organizationId } = await freeOrganization(actorId, "Lifecycle edit");
    const created = await createDraft(modules, organizationId, actorId, "Borrador");
    if (created.isErr()) throw created.error;
    const stale = created.value;

    const deleted = await modules.competitionLifecycle.deleteDraft.execute({
      actorId,
      organizationId,
      competitionId: stale.competition.id,
    });
    expect(deleted.isOk()).toBe(true);
    const edited = await modules.competitions.repository.updateDraft({
      ...stale,
      competition: { ...stale.competition, name: "Restaurado" },
    });

    expect(edited).toBeNull();
    const stored = await isolated.pool.query(
      `SELECT count(*)::int AS total FROM competitions WHERE organization_id = $1`,
      [organizationId],
    );
    expect(stored.rows[0]).toEqual({ total: 0 });
  });

  it("stores the result source through creation and edits, and refuses player stats on EA rows", async () => {
    const actorId = asActorId("lifecycle-pg-manual");
    const { modules, organizationId } = await freeOrganization(actorId, "Lifecycle manual");
    const created = await createDraft(modules, organizationId, actorId, "Liga manual");
    if (created.isErr()) throw created.error;
    const { competition } = created.value;
    expect(competition).toMatchObject({
      resultSource: "ea-clubs",
      manualPlayerStatsEnabled: false,
    });

    const manual = { resultSource: "manual", manualPlayerStatsEnabled: true } as const;
    await modules.competitions.repository.updateDraft({
      ...created.value,
      competition: { ...competition, ...manual },
    });

    expect(
      (await modules.competitions.repository.findById(organizationId, competition.id))?.competition,
    ).toMatchObject(manual);
    expect(await modules.competitions.repository.listByOrganization(organizationId)).toMatchObject([
      manual,
    ]);
    await expect(
      isolated.pool.query("UPDATE competitions SET result_source = 'ea-clubs' WHERE id = $1", [
        competition.id,
      ]),
    ).rejects.toMatchObject({ constraint: "competitions_manual_player_stats_check" });
    await expect(
      isolated.pool.query("UPDATE competitions SET result_source = 'ocr' WHERE id = $1", [
        competition.id,
      ]),
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("lets only one of two concurrent creations take the last Free slot", async () => {
    const actorId = asActorId("lifecycle-pg-racer");
    const { modules, organizationId } = await freeOrganization(actorId, "Lifecycle race");

    const results = await Promise.all([
      createDraft(modules, organizationId, actorId, "Izquierda"),
      createDraft(modules, organizationId, actorId, "Derecha"),
    ]);

    expect(results.filter((result) => result.isOk())).toHaveLength(1);
    expect(results.find((result) => result.isErr())?.isErr()).toBe(true);
    const stored = await isolated.pool.query(
      `SELECT count(*)::int AS total FROM competitions WHERE organization_id = $1`,
      [organizationId],
    );
    expect(stored.rows[0]).toEqual({ total: 1 });
  });
});
