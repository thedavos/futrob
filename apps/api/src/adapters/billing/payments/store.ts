import { asOrganizationId, type OrganizationId } from "@futrob/shared-kernel";
import type { PaymentOrder, PaymentStore, Processor, Receipt } from "@futrob/billing";
import type { Pool } from "pg";
import { z } from "zod";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

const row = z.object({
  id: z.string(),
  organizationId: z.string().transform(asOrganizationId),
  provider: z.enum(["stripe", "paddle", "culqi"]),
  country: z.string(),
  plan: z.enum(["pro", "league"]),
  price: z.string(),
  phase: z.enum(["creating", "pending", "active", "past_due", "closed"]),
  checkout: z.string().nullable(),
  url: z.string().nullable(),
  customer: z.string().nullable(),
  subscription: z.string().nullable(),
  paidUntil: z.date().nullable(),
  ending: z.boolean(),
});
export class PostgresPaymentStore implements PaymentStore {
  constructor(private readonly pool: Pool) {}
  private get db() {
    return getPgExecutor(this.pool);
  }
  async current(id: OrganizationId) {
    const result = await this.db.query(
      `SELECT id,organization_id AS "organizationId",provider,country,plan_key AS plan,price_id AS price,phase,
  checkout_id AS checkout,checkout_url AS url,customer_id AS customer,subscription_id AS subscription,paid_until AS "paidUntil",ending
  FROM billing_orders WHERE organization_id=$1 AND phase <> 'closed'`,
      [id],
    );
    return result.rows.length ? row.parse(result.rows[0]) : null;
  }
  async reserve(o: PaymentOrder) {
    await this.db.query(
      "INSERT INTO billing_orders (id,organization_id,provider,country,plan_key,price_id,phase) VALUES ($1,$2,$3,$4,$5,$6,'creating')",
      [o.id, o.organizationId, o.provider, o.country, o.plan, o.price],
    );
  }
  async save(o: PaymentOrder, receipt?: Receipt) {
    await this.db.query(
      `UPDATE billing_orders SET phase=$2,checkout_id=$3,checkout_url=$4,
    customer_id=$5, subscription_id=$6,paid_until=$7,ending=$8,plan_key=$9,price_id=$10,
    check_at=now()+ CASE WHEN $2='pending' AND created_at > now()-interval '15 minutes' THEN interval '45 seconds' WHEN $2='pending' THEN interval '30 minutes' ELSE interval '6 hours' END
    WHERE id=$1 AND organization_id=$11`,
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
        o.organizationId,
      ],
    );
    if (receipt)
      await this.db.query(
        `INSERT INTO billing_receipts(order_id,reference,amount,currency,paid_at) VALUES($1,$2,$3,$4,$5)
   ON CONFLICT DO NOTHING`,
        [o.id, receipt.reference, receipt.amount, receipt.currency, receipt.paidAt],
      );
  }
  async receipts(id: OrganizationId) {
    const result = await this.db.query(
      `SELECT reference, amount, currency, paid_at AS "paidAt" FROM billing_receipts r
    JOIN billing_orders o ON o.id=r.order_id WHERE o.organization_id=$1 ORDER BY paid_at DESC LIMIT 24`,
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
  async notify(provider: Processor, event: string, order: string) {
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
    ORDER BY check_at LIMIT 25 FOR UPDATE SKIP LOCKED) RETURNING organization_id`);
    return result.rows.map((r) => asOrganizationId(z.string().parse(r.organization_id)));
  }
}
