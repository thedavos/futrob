import {
  CHECKOUT_CONSENT,
  CHECKOUT_VERSION,
  MONTHLY_PRICE_USD,
  CheckoutDeclined,
  type PurchaseConsent,
  type PaymentNotice,
  type PaymentOrder,
  type SubscriptionSubject,
  type PaymentStore,
  type Processor,
  type Receipt,
} from "@futrob/billing";
import { recordChange } from "./communications.ts";
import { recordNotice } from "./notices.ts";
import { asOrganizationId, asActorId } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { z } from "zod";
import { getPgExecutor, joinOrRunInPgTransaction } from "@/adapters/persistence/pg-transaction.ts";

const row = z.object({
  id: z.string(),
  provider: z.enum(["stripe", "paddle", "culqi"]),
  country: z.string(),
  plan: z.enum(["pro", "league", "player_premium"]),
  price: z.string(),
  phase: z.enum(["creating", "pending", "active", "past_due", "closed"]),
  checkout: z.string().nullable(),
  url: z.string().nullable(),
  customer: z.string().nullable(),
  subscription: z.string().nullable(),
  paidUntil: z.date().nullable(),
  ending: z.boolean(),
});
function scope(subject: SubscriptionSubject) {
  return subject.type === "actor"
    ? { column: "actor_id", id: subject.actorId }
    : { column: "organization_id", id: subject.organizationId };
}
export class PostgresPaymentStore implements PaymentStore {
  constructor(
    private readonly pool: Pool,
    readonly verifiedEmail: (id: PurchaseConsent["actorId"]) => Promise<string | undefined>,
  ) {}
  private get db() {
    return getPgExecutor(this.pool);
  }
  async current(subject: SubscriptionSubject) {
    const { column, id } = scope(subject);
    const result = await this.db.query(
      `SELECT id,provider,country,plan_key AS plan,price_id AS price,phase,
  checkout_id AS checkout,checkout_url AS url,customer_id AS customer,subscription_id AS subscription,paid_until AS "paidUntil",ending
  FROM billing_orders WHERE ${column}=$1 AND phase <> 'closed'`,
      [id],
    );
    return result.rows.length ? { ...row.parse(result.rows[0]), subject } : null;
  }
  async reserve(o: PaymentOrder, consent: PurchaseConsent) {
    const owner = scope(o.subject);
    if (o.subject.type === "actor") {
      const available = await this.db.query(
        "SELECT 1 FROM actors WHERE id=$1 AND deleted_at IS NULL AND deletion_requested_at IS NULL FOR SHARE",
        [consent.actorId],
      );
      if (!available.rowCount || o.subject.actorId !== consent.actorId)
        throw new CheckoutDeclined({
          code: "billing.checkout_declined",
          message: "Account unavailable",
        });
    }
    const email = await this.verifiedEmail(consent.actorId);
    if (!email)
      throw new CheckoutDeclined({
        code: "billing.checkout_declined",
        message: "Verified account email required",
      });
    await this.db.query(
      `INSERT INTO billing_orders (id,${owner.column},provider,country,plan_key,price_id,phase) VALUES ($1,$2,$3,$4,$5,$6,'creating')`,
      [o.id, owner.id, o.provider, o.country, o.plan, o.price],
    );
    await this.db.query(
      `INSERT INTO billing_purchase_consents
    (order_id,actor_id,verified_email,client_ip,user_agent,locale,version,disclosure,plan_key,price_id,amount,currency,accepted_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'USD',$12)`,
      [
        o.id,
        consent.actorId,
        email,
        consent.clientIp,
        consent.userAgent,
        consent.locale,
        CHECKOUT_VERSION,
        CHECKOUT_CONSENT[consent.locale],
        o.plan,
        o.price,
        MONTHLY_PRICE_USD[o.plan] * 100,
        consent.acceptedAt,
      ],
    );
  }
  async save(o: PaymentOrder, receipt?: Receipt) {
    return joinOrRunInPgTransaction(this.pool, async () => {
      const owner = scope(o.subject);
      const before = await this.db.query(
        `SELECT phase,ending,paid_until,plan_key FROM billing_orders WHERE id=$1 AND ${owner.column}=$2 FOR UPDATE`,
        [o.id, owner.id],
      );
      const previous = z
        .object({
          phase: z.string(),
          ending: z.boolean(),
          paid_until: z.date().nullable(),
          plan_key: z.string(),
        })
        .parse(before.rows[0]);
      await this.db.query(
        `UPDATE billing_orders SET phase=$2,checkout_id=$3,checkout_url=$4,
    customer_id=$5, subscription_id=$6,paid_until=$7,ending=$8,plan_key=$9,price_id=$10,
    check_at=now()+ CASE WHEN $2='pending' AND created_at > now()-interval '15 minutes' THEN interval '45 seconds' WHEN $2='pending' THEN interval '30 minutes' ELSE interval '6 hours' END
    WHERE id=$1 AND ${owner.column}=$11`,
        [
          o.id,
          o.phase,
          o.checkout,
          o.url,
          o.customer,
          o.subscription,
          o.paidUntil,
          o.ending,
          o.plan,
          o.price,
          owner.id,
        ],
      );
      let fresh = false;
      if (receipt) {
        const saved = await this.db.query(
          `INSERT INTO billing_receipts(order_id,reference,amount,currency,paid_at) VALUES($1,$2,$3,$4,$5)
   ON CONFLICT DO NOTHING`,
          [o.id, receipt.reference, receipt.amount, receipt.currency, receipt.paidAt],
        );
        fresh = saved.rowCount === 1;
        if (fresh)
          await this.db.query(
            `INSERT INTO billing_payment_evidence
      (order_id,reference,provider,plan_key,price_id,paid_until,payment_intent,charge_id,authentication)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
            [
              o.id,
              receipt.reference,
              o.provider,
              o.plan,
              o.price,
              o.paidUntil,
              receipt.intent,
              receipt.charge,
              receipt.authentication,
            ],
          );
      }
      if (fresh || previous.phase !== o.phase || previous.ending !== o.ending)
        await recordChange(this.pool, o, previous, fresh ? receipt : undefined);
    });
  }
  async receipts(subject: SubscriptionSubject) {
    const { column, id } = scope(subject);
    const result = await this.db.query(
      `SELECT reference, amount, currency, paid_at AS "paidAt" FROM billing_receipts r
    JOIN billing_orders o ON o.id=r.order_id WHERE o.${column}=$1 ORDER BY paid_at DESC LIMIT 24`,
      [id],
    );
    return z
      .array(
        z.object({
          reference: z.string(),
          amount: z.coerce.number(),
          currency: z.string(),
          paidAt: z.date(),
        }),
      )
      .parse(result.rows);
  }
  async notify(provider: Processor, event: string, order: string, notice?: PaymentNotice) {
    if (notice) return recordNotice(this.pool, notice);
    // Only schedule a lookup of a local order. No state from the payload is authoritative.
    await this.db.query(
      `WITH fresh AS (
    INSERT INTO billing_payment_events(provider,event_id,order_id)
    SELECT provider,$2,id FROM billing_orders WHERE provider=$1 AND id=$3 AND phase <> 'closed'
    ON CONFLICT DO NOTHING RETURNING order_id)
    UPDATE billing_orders SET check_at=now() WHERE id IN (SELECT order_id FROM fresh)`,
      [provider, event, order],
    );
  }
  async due() {
    const result = await this.db
      .query(`UPDATE billing_orders SET check_at=now()+interval '2 minutes' WHERE id IN
   (SELECT id FROM billing_orders WHERE phase IN ('pending','active','past_due') AND check_at<=now()
    ORDER BY check_at LIMIT 25 FOR UPDATE SKIP LOCKED) RETURNING organization_id,actor_id`);
    return result.rows.map((r): SubscriptionSubject =>
      r.actor_id != null
        ? { type: "actor", actorId: asActorId(z.string().parse(r.actor_id)) }
        : {
            type: "organization",
            organizationId: asOrganizationId(z.string().parse(r.organization_id)),
          },
    );
  }
}
