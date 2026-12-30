import { DEFAULT_ACTOR_ADD_ONS, DEFAULT_ORGANIZATION_PLANS } from "@futrob/billing";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import {
  createIsolatedSchema,
  migrateIsolatedSchema,
  type IsolatedSchema,
} from "@/testing/isolated-schema.ts";
import { PostgresTransactionPort } from "@/adapters/persistence/pg-transaction.ts";
import { seedActors } from "@/testing/seed-actors.ts";
import {
  billingAdapterContract,
  planRequestAdapterContract,
  CONTRACT_ORG,
  CONTRACT_OTHER_ORG,
  CONTRACT_SUPERUSER,
} from "./billing-adapters.contract.ts";
import { PostgresActiveCompetitionCount } from "@/adapters/competitions/active-competition-count.query.ts";
import { asActorId, asOrganizationId } from "@futrob/shared-kernel";
import { PostgresPlanCatalog } from "./plan-catalog.ts";
import { PostgresPlanRequestRepository } from "./plan-requests.ts";
import { PostgresQuotaLedger } from "./quota-ledger.ts";
import {
  PostgresPlanChangeAuditRepository,
  PostgresSubscriptionRepository,
} from "./subscriptions.ts";

const databaseUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!databaseUrl)("Postgres billing adapters", () => {
  let isolated: IsolatedSchema;

  beforeAll(async () => {
    isolated = await createIsolatedSchema(databaseUrl!, "billing");
    await migrateIsolatedSchema(isolated.pool);
  });
  afterAll(async () => {
    await isolated?.drop();
  });

  it("binds an opaque store customer once per actor and preserves the creator benefit", async () => {
    const store = new PostgresSubscriptionRepository(isolated.pool);
    const a = asActorId("mobile-a"),
      b = asActorId("mobile-b");
    await seedActors(isolated.pool, a, b);
    const now = new Date();
    await store.setOptIn(a, true, now);
    expect((await store.storeSnapshot(a, now)).customer).toBeNull();
    const [first, next] = await Promise.all([
      store.ensureStoreCustomer(a),
      store.ensureStoreCustomer(a),
    ]);
    expect(first).toBe(next);
    expect(first).not.toContain(a);
    expect(await store.ensureStoreCustomer(b)).not.toBe(first);
    expect(await store.optedIn(a)).toBe(true);
    expect(await store.optedIn(b)).toBe(false);
    await store.setOptIn(a, false, new Date());
    expect((await store.storeSnapshot(a, now)).customer).toBe(first);
  });

  it("stores opt-in per account without creating a paid subscription", async () => {
    const store = new PostgresSubscriptionRepository(isolated.pool);
    const a = asActorId("creator-a"),
      b = asActorId("creator-b");
    await seedActors(isolated.pool, a, b);
    expect(await store.optedIn(a)).toBe(false);
    await store.setOptIn(a, true, new Date());
    expect(await store.optedIn(a)).toBe(true);
    expect(await store.optedIn(b)).toBe(false);
    expect(await store.findForActor(a)).toBeNull();
    await store.setOptIn(a, false, new Date());
    expect(await store.optedIn(a)).toBe(false);
  });

  async function freshTenants() {
    await isolated.pool.query(
      "TRUNCATE billing_quota_consumptions, billing_plan_changes, billing_plan_requests, billing_subscriptions",
    );
    await seedActors(isolated.pool, CONTRACT_SUPERUSER);
    await isolated.pool.query(
      `INSERT INTO organizations (id, name, normalized_name, slug, time_zone, created_at, created_by_actor_id)
       VALUES ($1, $1, $1, $1, 'UTC', NOW(), $3), ($2, $2, $2, $2, 'UTC', NOW(), $3)
       ON CONFLICT (id) DO NOTHING`,
      [CONTRACT_ORG, CONTRACT_OTHER_ORG, CONTRACT_SUPERUSER],
    );
    return {
      transaction: new PostgresTransactionPort(isolated.pool),
      ledger: new PostgresQuotaLedger(isolated.pool),
      subscriptions: new PostgresSubscriptionRepository(isolated.pool),
      audit: new PostgresPlanChangeAuditRepository(isolated.pool),
      requests: new PostgresPlanRequestRepository(isolated.pool),
    };
  }

  billingAdapterContract(freshTenants);
  planRequestAdapterContract(freshTenants);

  it("rejects a second open request for an organization and a request for the free plan", async () => {
    const { requests } = await freshTenants();
    const pending = {
      id: "request-a",
      organizationId: CONTRACT_ORG,
      planKey: "pro" as const,
      requestedByActorId: CONTRACT_SUPERUSER,
      status: "pending" as const,
      createdAt: new Date("2026-10-15T12:00:00.000Z"),
      resolvedAt: null,
    };
    await requests.save(pending);

    await expect(requests.save({ ...pending, id: "request-b" })).rejects.toThrow(/unique/);
    await expect(
      requests.save({
        ...pending,
        id: "request-c",
        organizationId: CONTRACT_OTHER_ORG,
        planKey: "free",
      }),
    ).rejects.toThrow(/check/);
  });

  it("seeds the catalog with the in-memory defaults", async () => {
    const catalog = new PostgresPlanCatalog(isolated.pool);

    expect(await catalog.listOrganizationPlans()).toEqual(DEFAULT_ORGANIZATION_PLANS);
    expect(await catalog.findActorAddOn("player_premium")).toEqual(DEFAULT_ACTOR_ADD_ONS[0]);
  });

  it("applies a catalog edit without code", async () => {
    const catalog = new PostgresPlanCatalog(isolated.pool);
    await isolated.pool.query(
      `UPDATE billing_plans
       SET entitlements = jsonb_set(entitlements, '{quotas,provider_sync_jobs,amount}', '75'),
           version = version + 1
       WHERE key = 'free'`,
    );
    try {
      const free = await catalog.findOrganizationPlan("free");
      expect(free?.version).toBe(2);
      expect(free?.entitlements.quotas.provider_sync_jobs.amount).toBe(75);
    } finally {
      await isolated.pool.query(
        `UPDATE billing_plans
         SET entitlements = jsonb_set(entitlements, '{quotas,provider_sync_jobs,amount}', '60'),
             version = 1
         WHERE key = 'free'`,
      );
    }
  });

  it("reuses the cached catalog until it expires and reads live inside a transaction", async () => {
    let nowMs = Date.parse("2026-12-01T12:00:00.000Z");
    const catalog = new PostgresPlanCatalog(isolated.pool, {
      cacheTtlMs: 30_000,
      clock: { now: () => new Date(nowMs) },
    });
    const transaction = new PostgresTransactionPort(isolated.pool);
    const setFreeVersion = (version: number) =>
      isolated.pool.query("UPDATE billing_plans SET version = $1 WHERE key = 'free'", [version]);
    try {
      expect((await catalog.findOrganizationPlan("free"))?.version).toBe(1);
      await setFreeVersion(2);

      expect((await catalog.findOrganizationPlan("free"))?.version).toBe(1);
      const inTransaction = await transaction.runInTransaction(() =>
        catalog.findOrganizationPlan("free"),
      );
      expect(inTransaction?.version).toBe(2);

      nowMs += 30_000;
      expect((await catalog.findOrganizationPlan("free"))?.version).toBe(2);
      expect((await catalog.listOrganizationPlans()).map((plan) => plan.key)).toEqual(
        DEFAULT_ORGANIZATION_PLANS.map((plan) => plan.key),
      );
    } finally {
      await setFreeVersion(1);
    }
  });

  it("counts an organization's active competitions in SQL with the plan-limit statuses", async () => {
    await freshTenants();
    const statuses = ["draft", "registration", "published", "paused", "finished", "archived"];
    await isolated.pool.query("DELETE FROM competitions");
    for (const [index, status] of statuses.entries()) {
      for (const organizationId of [CONTRACT_ORG, CONTRACT_OTHER_ORG]) {
        await isolated.pool.query(
          `INSERT INTO competitions (id, organization_id, name, status, modality, game_edition,
             platform, region, time_zone, format, created_by_actor_id, created_at, updated_at)
           VALUES ($1, $2, $1, $3, 'fc-clubs', 'fc26', 'playstation', 'south-america', 'UTC',
             'league', $4, NOW(), NOW())`,
          [`${organizationId}-comp-${index}`, organizationId, status, CONTRACT_SUPERUSER],
        );
      }
    }
    await isolated.pool.query(
      `UPDATE competitions SET status = 'finished'
       WHERE organization_id = $1 AND status = 'paused'`,
      [CONTRACT_OTHER_ORG],
    );
    const count = new PostgresActiveCompetitionCount(isolated.pool);

    await expect(count.countActive(asOrganizationId(CONTRACT_ORG))).resolves.toBe(4);
    await expect(count.countActive(asOrganizationId(CONTRACT_OTHER_ORG))).resolves.toBe(3);
  });

  it("rejects an add-on on an organization and a subscription for an unknown organization", async () => {
    await freshTenants();
    const insert = (organizationId: string, planKey: string) =>
      isolated.pool.query(
        `INSERT INTO billing_subscriptions (id, subject_type, organization_id, plan_key, status, created_at, updated_at)
         VALUES (gen_random_uuid()::text, 'organization', $1, $2, 'active', NOW(), NOW())`,
        [organizationId, planKey],
      );

    await expect(insert(CONTRACT_ORG, "player_premium")).rejects.toThrow(/foreign key/);
    await expect(insert("missing-org", "pro")).rejects.toThrow(/foreign key/);
  });

  it("removes tenant billing rows with the organization", async () => {
    const { ledger } = await freshTenants();
    await ledger.consume({
      organizationId: CONTRACT_OTHER_ORG,
      quota: "provider_sync_jobs",
      usageKey: "job-1",
      periodKey: "2026-10",
      limit: null,
      consumedAt: new Date(),
    });

    await isolated.pool.query("DELETE FROM organizations WHERE id = $1", [CONTRACT_OTHER_ORG]);

    const remaining = await isolated.pool.query(
      "SELECT COUNT(*)::int AS count FROM billing_quota_consumptions WHERE organization_id = $1",
      [CONTRACT_OTHER_ORG],
    );
    expect(remaining.rows[0]).toEqual({ count: 0 });
  });
});
