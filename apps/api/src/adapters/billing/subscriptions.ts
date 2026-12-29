import { randomUUID } from "node:crypto";
import {
  isActorAddOnKey,
  isOrganizationPlanKey,
  type ActorSubscription,
  type OrganizationSubscription,
  type PlanChangeAuditEntry,
  type PlanChangeAuditRepository,
  type PlanChangeSnapshot,
  type Subscription,
  type SubscriptionRepository,
  type SubscriptionState,
} from "@futrob/billing";
import {
  asActorId,
  asOrganizationId,
  Panic,
  type ActorId,
  type OrganizationId,
  compareTime,
} from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { z } from "zod";
import { pgJsonInputSchema } from "@/adapters/persistence/parse-json-column.ts";
import { pgTimestampSchema } from "@/adapters/persistence/pg-scalar.ts";
import { getPgExecutor, runInPgAtomicScope } from "@/adapters/persistence/pg-transaction.ts";

const subscriptionRowSchema = z.object({
  id: z.string(),
  subject_type: z.enum(["organization", "actor"]),
  organization_id: z.string().nullable(),
  actor_id: z.string().nullable(),
  plan_key: z.string(),
  status: z.enum(["trialing", "active", "past_due", "canceled"]),
  paid_until: pgTimestampSchema.nullable(),
  trial_ends_at: pgTimestampSchema.nullable(),
  past_due_since: pgTimestampSchema.nullable(),
  canceled_at: pgTimestampSchema.nullable(),
  created_at: pgTimestampSchema,
  updated_at: pgTimestampSchema,
});

type SubscriptionRow = z.infer<typeof subscriptionRowSchema>;

function stateFromRow(row: SubscriptionRow): SubscriptionState {
  switch (row.status) {
    case "active":
      return { status: "active" };
    case "trialing":
      return { status: "trialing", trialEndsAt: required(row.trial_ends_at, "trial_ends_at") };
    case "past_due":
      return { status: "past_due", pastDueSince: required(row.past_due_since, "past_due_since") };
    case "canceled":
      return { status: "canceled", canceledAt: required(row.canceled_at, "canceled_at") };
  }
}

function required(value: Date | null, column: string): Date {
  if (!value) throw new Panic(`billing_subscriptions.${column} violates its status check`);
  return value;
}

function stateColumns(state: SubscriptionState) {
  return {
    trialEndsAt: state.status === "trialing" ? state.trialEndsAt.toISOString() : null,
    pastDueSince: state.status === "past_due" ? state.pastDueSince.toISOString() : null,
    canceledAt: state.status === "canceled" ? state.canceledAt.toISOString() : null,
  };
}

const UPSERT_COLUMNS = `id, subject_type, organization_id, actor_id, plan_key, status,
  trial_ends_at, past_due_since, canceled_at, created_at, updated_at, paid_until`;

export class PostgresSubscriptionRepository implements SubscriptionRepository {
  constructor(private readonly pool: Pool) {}

  async actorExists(id: ActorId) {
    const result = await getPgExecutor(this.pool).query(
      "SELECT 1 FROM actors WHERE id=$1 AND deleted_at IS NULL FOR SHARE",
      [id],
    );
    return result.rows.length > 0;
  }
  async storeCustomer(id: ActorId) {
    const result = await getPgExecutor(this.pool).query<{ store_customer_id: string | null }>(
      "SELECT store_customer_id FROM billing_player_plus_preferences WHERE actor_id=$1",
      [id],
    );
    return result.rows[0]?.store_customer_id ?? null;
  }

  async ensureStoreCustomer(id: ActorId) {
    const db = getPgExecutor(this.pool);
    const existing = await this.storeCustomer(id);
    if (existing) return existing;
    const result = await db.query<{ store_customer_id: string }>(
      `INSERT INTO billing_player_plus_preferences (actor_id, enabled, updated_at, store_customer_id)
       SELECT id, false, now(), $2 FROM actors WHERE id=$1 AND deleted_at IS NULL FOR SHARE
       ON CONFLICT (actor_id) DO UPDATE SET store_customer_id =
         COALESCE(billing_player_plus_preferences.store_customer_id, EXCLUDED.store_customer_id)
       RETURNING store_customer_id`,
      [id, randomUUID()],
    );
    return result.rows[0]?.store_customer_id ?? null;
  }

  async optedIn(id: ActorId) {
    const result = await getPgExecutor(this.pool).query<{ enabled: boolean }>(
      "SELECT enabled FROM billing_player_plus_preferences WHERE actor_id=$1",
      [id],
    );
    return result.rows[0]?.enabled ?? false;
  }
  async setOptIn(id: ActorId, enabled: boolean, now: Date) {
    await getPgExecutor(this.pool).query(
      `INSERT INTO billing_player_plus_preferences (actor_id, enabled, updated_at)
       SELECT id, $2, $3 FROM actors WHERE id=$1 AND deleted_at IS NULL FOR SHARE
       ON CONFLICT (actor_id) DO UPDATE SET enabled=EXCLUDED.enabled, updated_at=EXCLUDED.updated_at`,
      [id, enabled, now],
    );
  }
  withActorLock<T>(id: ActorId, fn: () => Promise<T>) {
    return runInPgAtomicScope(this.pool, async () => {
      await getPgExecutor(this.pool).query(
        "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
        [`billing-actor:${id}`],
      );
      return fn();
    });
  }
  withOrganizationLock<T>(organizationId: OrganizationId, operation: () => Promise<T>): Promise<T> {
    return runInPgAtomicScope(this.pool, async () => {
      await getPgExecutor(this.pool).query(
        "SELECT pg_advisory_xact_lock(hashtextextended($1, 0))",
        [`billing-subscription:${organizationId}`],
      );
      return operation();
    });
  }

  async findForOrganization(organizationId: OrganizationId) {
    const result = await getPgExecutor(this.pool).query(
      "SELECT * FROM billing_subscriptions WHERE organization_id = $1",
      [organizationId],
    );
    const row = result.rows[0] ? subscriptionRowSchema.parse(result.rows[0]) : null;
    if (!row?.organization_id || !isOrganizationPlanKey(row.plan_key)) return null;
    const subscription: OrganizationSubscription = {
      id: row.id,
      subject: { type: "organization", organizationId: asOrganizationId(row.organization_id) },
      paidUntil: row.paid_until ?? undefined,
      planKey: row.plan_key,
      state: stateFromRow(row),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
    return subscription;
  }

  async findForActor(actorId: ActorId) {
    const result = await getPgExecutor(this.pool).query(
      "SELECT * FROM billing_subscriptions WHERE actor_id = $1",
      [actorId],
    );
    const row = result.rows[0] ? subscriptionRowSchema.parse(result.rows[0]) : null;
    if (!row?.actor_id || !isActorAddOnKey(row.plan_key)) return null;
    const subscription: ActorSubscription = {
      id: row.id,
      subject: { type: "actor", actorId: asActorId(row.actor_id) },
      paidUntil: row.paid_until ?? undefined,
      planKey: row.plan_key,
      state: stateFromRow(row),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
    return subscription;
  }

  async save(subscription: Subscription): Promise<void> {
    const subject = subscription.subject;
    const conflict =
      subject.type === "organization"
        ? "(organization_id) WHERE organization_id IS NOT NULL"
        : "(actor_id) WHERE actor_id IS NOT NULL";
    const columns = stateColumns(subscription.state);
    await getPgExecutor(this.pool).query(
      `INSERT INTO billing_subscriptions (${UPSERT_COLUMNS})
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT ${conflict} DO UPDATE SET
         plan_key = EXCLUDED.plan_key,
         status = EXCLUDED.status,
         trial_ends_at = EXCLUDED.trial_ends_at,
         past_due_since = EXCLUDED.past_due_since,
         canceled_at = EXCLUDED.canceled_at,
         paid_until = EXCLUDED.paid_until, updated_at = EXCLUDED.updated_at`,
      [
        subscription.id,
        subject.type,
        subject.type === "organization" ? subject.organizationId : null,
        subject.type === "actor" ? subject.actorId : null,
        subscription.planKey,
        subscription.state.status,
        columns.trialEndsAt,
        columns.pastDueSince,
        columns.canceledAt,
        subscription.createdAt.toISOString(),
        subscription.updatedAt.toISOString(),
        "paidUntil" in subscription ? (subscription.paidUntil?.toISOString() ?? null) : null,
      ],
    );
  }
}

const snapshotSchema = z.object({
  planKey: z.string(),
  state: z.discriminatedUnion("status", [
    z.object({ status: z.literal("active") }),
    z.object({ status: z.literal("trialing"), trialEndsAt: z.coerce.date() }),
    z.object({ status: z.literal("past_due"), pastDueSince: z.coerce.date() }),
    z.object({ status: z.literal("canceled"), canceledAt: z.coerce.date() }),
  ]),
});

const planChangeRowSchema = z.object({
  id: z.string(),
  changed_by_actor_id: z.string().nullable(),
  before_json: z.null().or(pgJsonInputSchema.pipe(snapshotSchema)),
  after_json: pgJsonInputSchema.pipe(snapshotSchema),
  reason: z.string(),
  occurred_at: pgTimestampSchema,
});

function toSnapshot(parsed: z.infer<typeof snapshotSchema>): PlanChangeSnapshot {
  if (!isOrganizationPlanKey(parsed.planKey) && !isActorAddOnKey(parsed.planKey)) {
    throw new Panic(`billing_plan_changes references unknown plan ${parsed.planKey}`);
  }
  return { planKey: parsed.planKey, state: parsed.state };
}

export class PostgresPlanChangeAuditRepository implements PlanChangeAuditRepository {
  constructor(private readonly pool: Pool) {}

  async append(entry: PlanChangeAuditEntry): Promise<void> {
    const subject = entry.subject;
    await getPgExecutor(this.pool).query(
      `INSERT INTO billing_plan_changes (
         id, subject_type, organization_id, actor_id, changed_by_actor_id,
         before_json, after_json, reason, occurred_at
       ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9)`,
      [
        entry.id,
        subject.type,
        subject.type === "organization" ? subject.organizationId : null,
        subject.type === "actor" ? subject.actorId : null,
        entry.changedByActorId,
        entry.before ? JSON.stringify(entry.before) : null,
        JSON.stringify(entry.after),
        entry.reason,
        entry.occurredAt.toISOString(),
      ],
    );
  }

  async listForOrganization(organizationId: OrganizationId, limit: number) {
    return this.list({ type: "organization", organizationId }, limit);
  }

  async listForActor(actorId: ActorId, limit: number) {
    return this.list({ type: "actor", actorId }, limit);
  }

  private async list(subject: PlanChangeAuditEntry["subject"], limit: number) {
    const column = subject.type === "actor" ? "actor_id" : "organization_id";
    const result = await getPgExecutor(this.pool).query(
      `SELECT id, changed_by_actor_id, before_json, after_json, reason, occurred_at
       FROM billing_plan_changes
       WHERE ${column} = $1
       ORDER BY occurred_at DESC, id DESC
       LIMIT $2`,
      [subject.type === "actor" ? subject.actorId : subject.organizationId, limit],
    );
    return result.rows.map((raw): PlanChangeAuditEntry => {
      const row = planChangeRowSchema.parse(raw);
      return {
        id: row.id,
        subject,
        changedByActorId: row.changed_by_actor_id ? asActorId(row.changed_by_actor_id) : null,
        before: row.before_json === null ? null : toSnapshot(row.before_json),
        after: toSnapshot(row.after_json),
        reason: row.reason,
        occurredAt: row.occurred_at,
      };
    });
  }
}

export class InMemorySubscriptionRepository implements SubscriptionRepository {
  private readonly organizations = new Map<OrganizationId, OrganizationSubscription>();
  private readonly actors = new Map<ActorId, ActorSubscription>();
  private readonly assignmentTails = new Map<string, Promise<void>>();
  private readonly storeCustomers = new Map<ActorId, string>();
  async storeCustomer(id: ActorId) {
    return this.storeCustomers.get(id) ?? null;
  }
  async ensureStoreCustomer(id: ActorId) {
    const customer = this.storeCustomers.get(id) ?? randomUUID();
    this.storeCustomers.set(id, customer);
    return customer;
  }
  private readonly optedActors = new Set<ActorId>();
  async actorExists() {
    return true;
  }
  async optedIn(id: ActorId) {
    return this.optedActors.has(id);
  }
  async setOptIn(id: ActorId, enabled: boolean) {
    if (enabled) this.optedActors.add(id);
    else this.optedActors.delete(id);
  }
  withActorLock<T>(id: ActorId, fn: () => Promise<T>) {
    return this.lock("actor:" + id, fn);
  }

  async withOrganizationLock<T>(
    organizationId: OrganizationId,
    operation: () => Promise<T>,
  ): Promise<T> {
    return this.lock("org:" + organizationId, operation);
  }
  private async lock<T>(organizationId: string, operation: () => Promise<T>) {
    const previous = this.assignmentTails.get(organizationId) ?? Promise.resolve();
    let release!: () => void;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => hold);
    this.assignmentTails.set(organizationId, tail);
    await previous;
    try {
      return await operation();
    } finally {
      release();
      if (this.assignmentTails.get(organizationId) === tail)
        this.assignmentTails.delete(organizationId);
    }
  }

  async findForOrganization(organizationId: OrganizationId) {
    return this.organizations.get(organizationId) ?? null;
  }

  async findForActor(actorId: ActorId) {
    return this.actors.get(actorId) ?? null;
  }

  async save(subscription: Subscription): Promise<void> {
    if (
      subscription.subject.type === "organization" &&
      isOrganizationPlanKey(subscription.planKey)
    ) {
      this.organizations.set(subscription.subject.organizationId, {
        ...subscription,
        subject: subscription.subject,
        planKey: subscription.planKey,
      });
    } else if (subscription.subject.type === "actor" && isActorAddOnKey(subscription.planKey)) {
      this.actors.set(subscription.subject.actorId, {
        ...subscription,
        subject: subscription.subject,
        planKey: subscription.planKey,
      });
    }
  }
}

export class InMemoryPlanChangeAuditRepository implements PlanChangeAuditRepository {
  private readonly entries: PlanChangeAuditEntry[] = [];

  async append(entry: PlanChangeAuditEntry): Promise<void> {
    this.entries.push(entry);
  }

  async listForActor(actorId: ActorId, limit: number) {
    return [...this.entries]
      .reverse()
      .filter((entry) => entry.subject.type === "actor" && entry.subject.actorId === actorId)
      .slice(0, limit);
  }

  async listForOrganization(organizationId: OrganizationId, limit: number) {
    return [...this.entries]
      .filter(
        (entry) =>
          entry.subject.type === "organization" && entry.subject.organizationId === organizationId,
      )
      .sort((a, b) => compareTime(b.occurredAt, a.occurredAt) || b.id.localeCompare(a.id))
      .slice(0, limit);
  }
}

/** An order that is still being paid or will renew (ADR-0030). */
const OPEN_RENEWAL_SQL = `phase <> 'closed' AND NOT (phase = 'active' AND ending)`;

/** Keep management available until checkout is closed or renewal has been stopped. */
export async function hasPlayerRenewal(pool: Pool, actorId: ActorId) {
  const orders = await getPgExecutor(pool).query(
    `SELECT 1 FROM billing_orders WHERE actor_id = $1 AND ${OPEN_RENEWAL_SQL}`,
    [actorId],
  );
  return !!orders.rowCount;
}

/** Of the given organizations, those whose plan is still being paid or will renew. */
export async function listOrganizationsWithRenewal(
  pool: Pool,
  organizationIds: readonly OrganizationId[],
): Promise<ReadonlySet<OrganizationId>> {
  if (organizationIds.length === 0) return new Set();
  const orders = await getPgExecutor(pool).query<{ organization_id: string }>(
    `SELECT DISTINCT organization_id FROM billing_orders
     WHERE organization_id = ANY($1) AND ${OPEN_RENEWAL_SQL}`,
    [organizationIds],
  );
  return new Set(orders.rows.map((row) => asOrganizationId(row.organization_id)));
}

/** ADR-0030 keeps actor tombstones and historical audit entries, but no personal settings. */
export async function removeDeletedActorBilling(pool: Pool, actorId: ActorId) {
  const db = getPgExecutor(pool);
  await db.query("DELETE FROM billing_player_plus_preferences WHERE actor_id=$1", [actorId]);
  await db.query("DELETE FROM billing_subscriptions WHERE actor_id=$1", [actorId]);
}
