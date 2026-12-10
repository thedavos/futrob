import {
  DEFAULT_ACTOR_ADD_ONS,
  DEFAULT_ORGANIZATION_PLANS,
  isActorAddOnKey,
  isOrganizationPlanKey,
  ORGANIZATION_PLAN_KEYS,
  type ActorAddOnPlan,
  type OrganizationPlan,
  type PlanCatalogPort,
} from "@futrob/billing";
import type { ClockPort } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { z } from "zod";
import { parseJsonColumn } from "@/adapters/persistence/parse-json-column.ts";
import { getPgExecutor, isInPgTransaction } from "@/adapters/persistence/pg-transaction.ts";

const limitSchema = z.number().int().nonnegative().nullable();

const organizationEntitlementsSchema = z.object({
  limits: z.object({
    activeCompetitions: limitSchema,
    teamsPerCompetition: limitSchema,
    staffMembers: limitSchema,
  }),
  quotas: z.object({
    provider_sync_jobs: z.object({
      amount: limitSchema,
      period: z.literal("calendar_month_utc"),
      fairUse: z.boolean(),
    }),
  }),
  features: z.object({
    competitionFormats: z.array(z.string()),
    automaticProviderSync: z.boolean(),
    priorityProviderSync: z.boolean(),
    performanceRanking: z.boolean(),
    premiumAnalytics: z.boolean(),
    organizerAnalytics: z.enum(["none", "basic", "full"]),
    portalBranding: z.enum(["futrob", "logo_colors", "advanced"]),
    notificationChannels: z.array(z.enum(["web", "email", "announcements"])),
  }),
});

const actorEntitlementsSchema = z.object({ playerPremiumInsights: z.boolean() });

const planRowSchema = z.object({
  key: z.string(),
  subject_type: z.enum(["organization", "actor"]),
  version: z.number().int(),
  entitlements: z.unknown(),
});

type PlanRow = z.infer<typeof planRowSchema>;

function toOrganizationPlan(row: PlanRow): OrganizationPlan | null {
  if (row.subject_type !== "organization" || !isOrganizationPlanKey(row.key)) return null;
  return {
    subject: "organization",
    key: row.key,
    version: row.version,
    entitlements: parseJsonColumn(organizationEntitlementsSchema, row.entitlements),
  };
}

function toActorAddOn(row: PlanRow): ActorAddOnPlan | null {
  if (row.subject_type !== "actor" || !isActorAddOnKey(row.key)) return null;
  return {
    subject: "actor",
    key: row.key,
    version: row.version,
    entitlements: parseJsonColumn(actorEntitlementsSchema, row.entitlements),
  };
}

/** How long the API reuses the plan catalog before reading it again. */
export const PLAN_CATALOG_CACHE_TTL_MS = 30_000;

/**
 * Reads `billing_plans`, a table of a few rows that changes by hand. With `cacheTtlMs` the
 * whole table is reused for that long, so a catalog edit applies within it and without a
 * restart. Subscriptions are never cached here. Inside a transaction the catalog is read
 * from that transaction, so a write and its checks see the same catalog. Without
 * `cacheTtlMs` every call reads, as tests expect.
 */
export class PostgresPlanCatalog implements PlanCatalogPort {
  private cached: {
    readonly expiresAtMs: number;
    readonly rows: Promise<readonly PlanRow[]>;
  } | null = null;

  constructor(
    private readonly pool: Pool,
    private readonly cache: Readonly<{ cacheTtlMs: number; clock: ClockPort }> | null = null,
  ) {}

  async findOrganizationPlan(key: OrganizationPlan["key"]) {
    const row = (await this.rows()).find((candidate) => candidate.key === key);
    return row ? toOrganizationPlan(row) : null;
  }

  async findActorAddOn(key: ActorAddOnPlan["key"]) {
    const row = (await this.rows()).find((candidate) => candidate.key === key);
    return row ? toActorAddOn(row) : null;
  }

  async listOrganizationPlans() {
    const plans = (await this.rows())
      .map(toOrganizationPlan)
      .filter((plan): plan is OrganizationPlan => plan !== null);
    return sortByUpgradeOrder(plans);
  }

  private rows(): Promise<readonly PlanRow[]> {
    if (!this.cache || this.cache.cacheTtlMs <= 0 || isInPgTransaction()) return this.loadRows();
    const nowMs = this.cache.clock.now().getTime();
    if (this.cached && this.cached.expiresAtMs > nowMs) return this.cached.rows;
    const rows = this.loadRows();
    const entry = { expiresAtMs: nowMs + this.cache.cacheTtlMs, rows };
    this.cached = entry;
    rows.catch(() => {
      if (this.cached === entry) this.cached = null;
    });
    return rows;
  }

  private async loadRows(): Promise<readonly PlanRow[]> {
    const result = await getPgExecutor(this.pool).query(
      "SELECT key, subject_type, version, entitlements FROM billing_plans",
    );
    return result.rows.map((row) => planRowSchema.parse(row));
  }
}

export class InMemoryPlanCatalog implements PlanCatalogPort {
  constructor(
    private readonly organizationPlans: readonly OrganizationPlan[] = DEFAULT_ORGANIZATION_PLANS,
    private readonly addOns: readonly ActorAddOnPlan[] = DEFAULT_ACTOR_ADD_ONS,
  ) {}

  async findOrganizationPlan(key: OrganizationPlan["key"]) {
    return this.organizationPlans.find((plan) => plan.key === key) ?? null;
  }

  async findActorAddOn(key: ActorAddOnPlan["key"]) {
    return this.addOns.find((plan) => plan.key === key) ?? null;
  }

  async listOrganizationPlans() {
    return sortByUpgradeOrder(this.organizationPlans);
  }
}

function sortByUpgradeOrder(plans: readonly OrganizationPlan[]): readonly OrganizationPlan[] {
  return [...plans].sort(
    (a, b) => ORGANIZATION_PLAN_KEYS.indexOf(a.key) - ORGANIZATION_PLAN_KEYS.indexOf(b.key),
  );
}
