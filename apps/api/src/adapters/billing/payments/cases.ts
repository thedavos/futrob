import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import type { Pool } from "pg";
import type { ActorId } from "@futrob/shared-kernel";
import { disputeRowSchema } from "@futrob/api-contracts";
import {
  type DisputeEntry,
  type DisputeKey,
  type DisputeRegister,
  InvalidSubscription,
} from "@futrob/billing";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";
import { recordNotice } from "./notices.ts";

const rowColumns = `provider,external_id AS "externalId",currency,amount::float8 AS amount,reason,status,deadline,receipt AS reference,created_at AS recorded`;
const currentCases = `billing_current_disputes d JOIN (
  SELECT provider,event_id,provider_status FROM billing_disputes
) e USING(provider,event_id)`;
const date = z.date().transform((value) => value.toISOString());
const caseSchema = disputeRowSchema.extend({ deadline: date.nullable(), recorded: date });
const fullCase = caseSchema.extend({
  order_id: z.string().nullable(),
  charge: z.string().nullable(),
  providerStatus: z.string().nullable(),
  actor_id: z.string().nullable(),
  paid_until: z.date().nullable(),
  authentication: z.string().nullable(),
  payment_intent: z.string().nullable(),
});
const proof = z.object({
  organization_id: z.string().nullable(),
  subscription_id: z.string().nullable(),
  customer_id: z.string().nullable(),
  country: z.string(),
  actor_id: z.string(),
  verified_email: z.string(),
  client_ip: z.string().nullable(),
  user_agent: z.string().nullable(),
  accepted_at: z.date(),
  version: z.string(),
  disclosure: z.string(),
  plan_key: z.string(),
  price_id: z.string(),
  amount: z.number(),
  currency: z.string(),
  paid_at: z.date(),
  paid_amount: z.coerce.number(),
  paid_currency: z.string(),
  paid_plan: z.string(),
  payment_intent: z.string().nullable(),
  charge_id: z.string().nullable(),
});
export function caseConflict(): never {
  throw new InvalidSubscription({
    code: "billing.invalid_subscription",
    message: "Review the current dispute and linked receipt before proceeding",
  });
}
type Activity = (
  org: string,
  buyer: string,
  start: Date,
  end: Date,
) => Promise<{ kind: string; total: number; buyer: number; first: Date; last: Date }[]>;
export class PostgresCases implements DisputeRegister {
  constructor(
    private readonly pool: Pool,
    private readonly activity: Activity,
  ) {}
  private get db() {
    return getPgExecutor(this.pool);
  }
  async list(offset: number) {
    // An initial response doesn't satisfy an appeal. Keep the submission history intact for the report.
    const r = await this.db.query(
      `SELECT * FROM (
        SELECT ${rowColumns}, submitted AND provider_status IS DISTINCT FROM 'appeal_needs_response' AS submitted
        FROM ${currentCases}
      ) queue ORDER BY (status='open' AND NOT submitted) DESC, deadline ASC NULLS LAST,
        recorded DESC,provider,"externalId" LIMIT 51 OFFSET $1`,
      [offset],
    );
    return {
      cases: r.rows.slice(0, 50).map((item) => caseSchema.parse(item)),
      more: r.rows.length > 50,
    };
  }
  async find(key: DisputeKey) {
    const r = await this.db.query(
      `SELECT ${rowColumns},submitted,order_id,charge_id AS charge,payment_intent,actor_id,paid_until,authentication,
 provider_status AS "providerStatus" FROM ${currentCases} WHERE provider=$1 AND external_id=$2`,
      [key.provider, key.externalId],
    );
    return fullCase.parse(r.rows[0] ?? caseConflict());
  }
  async record(actor: ActorId, input: DisputeEntry, now: Date) {
    const refund = input.status === "refund";
    const linked = await this.db.query(
      `SELECT e.order_id FROM billing_payment_evidence e JOIN billing_receipts r USING(order_id,reference)
 WHERE e.provider=$1 AND e.reference=$2 AND r.currency=$3 AND r.amount>=$4`,
      [input.provider, input.reference, input.currency, input.amount],
    );
    if (linked.rowCount !== 1) caseConflict();
    const existing = await this.db.query(
      "SELECT actor_id,reference FROM billing_disputes WHERE provider=$1 AND external_id=$2",
      [input.provider, input.externalId],
    );
    if (
      !refund &&
      existing.rows.some(
        (row) =>
          (!row.actor_id &&
            !(input.provider === "paddle" && ["won", "lost", "closed"].includes(input.status))) ||
          row.reference !== input.reference,
      )
    )
      caseConflict();
    await recordNotice(
      this.pool,
      {
        ...input,
        eventId: randomUUID(),
        kind: refund ? "refund" : "dispute",
        status: refund ? "recorded" : input.status,
        occurred: now,
        deadline: input.deadline ? new Date(input.deadline) : undefined,
      },
      actor,
    );
  }
  async log(key: DisputeKey, actor: ActorId, kind: string, detail: string) {
    const item = await this.find(key);
    await this.db.query(
      `INSERT INTO billing_dispute_evidence(order_id,provider,external_id,actor_id,kind,detail) VALUES($1,$2,$3,$4,$5,$6)`,
      [item.order_id, key.provider, key.externalId, actor, kind, detail],
    );
  }
  async report(key: DisputeKey) {
    const item = await this.find(key);
    const ref = item.reference;
    const lines = [
      "Futrob | Digital service for managing football competitions",
      "Case " + item.externalId + " / " + item.provider + " / " + item.status,
      "Provider status " + (item.providerStatus ?? "unknown"),
      "Recorded " +
        item.recorded +
        " / " +
        (item.actor_id ? "manual entry" : "signed notification"),
      "Disputed amount (minor units) " + item.amount + " " + item.currency,
      "Reason " + JSON.stringify(item.reason),
      "Response deadline " + (item.deadline ?? "unknown"),
      "Receipt " + (ref ?? "not matched") + " / Charge " + (item.charge ?? "unknown"),
      "3DS result " + (item.authentication ?? "not reported"),
    ];
    const result = await this.db.query(
      `SELECT c.*,o.organization_id,o.country,o.customer_id,o.subscription_id,r.paid_at,
 r.amount AS paid_amount,r.currency AS paid_currency,e.plan_key AS paid_plan,e.payment_intent,e.charge_id
 FROM billing_purchase_consents c JOIN billing_orders o ON o.id=c.order_id
 JOIN billing_receipts r ON r.order_id=c.order_id JOIN billing_payment_evidence e ON e.order_id=r.order_id AND e.reference=r.reference
 WHERE c.order_id=$1 AND r.reference=$2`,
      [item.order_id, ref],
    );
    const p = result.rowCount ? proof.parse(result.rows[0]) : null;
    let used = false;
    let refunded = false;
    if (p && item.paid_until) {
      lines.push(
        "",
        "ORDER AND CONSENT",
        (p.organization_id ? "Organization " + p.organization_id : "Personal Player Plus") +
          " / Order " +
          item.order_id,
        "Checkout initiator account " + p.actor_id + " / Verified email " + p.verified_email,
        "Checkout country " +
          p.country +
          " / IP " +
          (p.client_ip ?? "unknown") +
          " / User agent " +
          JSON.stringify(p.user_agent),
        "Accepted " + p.accepted_at.toISOString() + " / terms, privacy, refunds v" + p.version,
        p.disclosure,
        "Original plan " +
          p.plan_key +
          " / " +
          p.price_id +
          " / monthly " +
          p.amount +
          " " +
          p.currency +
          " (minor units)",
        "Provider customer " + p.customer_id + " / Subscription " + p.subscription_id,
        "Paid " +
          p.paid_amount +
          " " +
          p.paid_currency +
          " (minor units) on " +
          p.paid_at.toISOString(),
        "Paid plan " + p.paid_plan + " through " + item.paid_until.toISOString(),
        "",
        "SERVICE ACTIVITY DURING THE PAID PERIOD",
      );
      if (!p.organization_id) {
        lines.push("Personal subscription. No organization usage applies.");
      } else {
        const usage = await this.db.query(
          `SELECT count(*)::int AS units FROM billing_service_usage_evidence u
 JOIN billing_quota_consumptions q ON q.organization_id=$3 AND q.quota_key=u.kind AND q.usage_key=u.fact_id AND q.consumed_at=u.happened_at
 WHERE u.order_id=$1 AND u.reference=$2`,
          [item.order_id, ref, p.organization_id],
        );
        const units = z.number().parse(usage.rows[0].units);
        lines.push("Organization sync quota units consumed (including automatic jobs) " + units);
        const activity = await this.activity(
          p.organization_id,
          p.actor_id,
          p.paid_at,
          item.paid_until,
        );
        for (const a of activity)
          lines.push(
            a.kind +
              " / organization " +
              a.total +
              " / checkout initiator " +
              a.buyer +
              " / " +
              a.first.toISOString() +
              " - " +
              a.last.toISOString(),
          );
        used = activity.some((a) => a.buyer > 0);
        if (!activity.length) lines.push("No activity feed entries found.");
      }
      const changes = await this.db.query(
        `SELECT recorded_at,detail FROM billing_dispute_evidence WHERE order_id=$1 AND kind='subscription' ORDER BY recorded_at,id`,
        [item.order_id],
      );
      lines.push("", "ACCESS HISTORY");
      for (const r of changes.rows)
        lines.push(date.parse(r.recorded_at) + " " + z.string().parse(r.detail));
      const notices = await this.db.query(
        `SELECT subject,body,accepted_at,provider_message_id,last.event,last.observed_at FROM billing_communications m
 LEFT JOIN LATERAL (SELECT event,observed_at FROM billing_delivery_observations WHERE communication_id=m.id ORDER BY observed_at DESC LIMIT 1) last ON true
 WHERE order_id=$1 AND accepted_at IS NOT NULL ORDER BY accepted_at,id`,
        [item.order_id],
      );
      lines.push("", "MAIL ACCEPTED BY PROVIDER (delivery only if reported)");
      for (const r of notices.rows)
        lines.push(
          date.parse(r.accepted_at) +
            " " +
            r.provider_message_id +
            " " +
            r.subject +
            " " +
            r.body +
            (r.event
              ? "\nProvider status " + r.event + " observed " + date.parse(r.observed_at)
              : ""),
        );
      const refunds = await this.db.query(
        `SELECT DISTINCT ON (external_id, (provider='stripe' AND actor_id IS NOT NULL)) * FROM billing_refunds
         WHERE provider=$1 AND (reference=$2 OR payment_intent=$3 OR charge_id=$4)
         AND (charge_id IS NULL OR $4 IS NULL OR charge_id=$4)
         AND (payment_intent IS NULL OR $3 IS NULL OR payment_intent=$3)
         ORDER BY external_id, (provider='stripe' AND actor_id IS NOT NULL), created_at DESC,
           (status IN ('failed','canceled')) DESC, (status IN ('succeeded','approved')) DESC, event_id DESC`,
        [key.provider, ref, item.payment_intent ?? p.payment_intent, item.charge ?? p.charge_id],
      );
      lines.push("", "REFUND RECORDS");
      let refundedAmount = 0;
      for (const r of refunds.rows) {
        lines.push(
          date.parse(r.created_at) +
            " " +
            r.external_id +
            " " +
            r.status +
            " " +
            r.amount +
            " " +
            r.currency +
            " (minor units)" +
            (r.actor_id ? " / manual" : ""),
        );
        // A manual Stripe entry can describe the same refund under an internal ticket ID.
        // Preserve it as evidence, but only signed successes count towards the charge.
        const confirmed =
          key.provider === "stripe"
            ? r.actor_id === null && r.status === "succeeded"
            : ["recorded", "succeeded", "approved"].includes(r.status);
        if (confirmed && r.currency === p.paid_currency) refundedAmount += Number(r.amount);
      }
      // A dispute can concern only the balance left after a partial refund.
      refunded = p.paid_amount > 0 && refundedAmount >= p.paid_amount;
      if (!refunds.rowCount) lines.push("No matching refunds recorded.");
    } else lines.push("Missing receipt or consent. Verify with provider.");
    const notes = await this.db.query(
      `SELECT recorded_at,detail FROM billing_dispute_evidence WHERE provider=$1 AND external_id=$2 AND kind='note' ORDER BY recorded_at,id`,
      [key.provider, key.externalId],
    );
    if (notes.rowCount) lines.push("", "OPERATOR NOTES");
    for (const r of notes.rows)
      lines.push(date.parse(r.recorded_at) + " " + JSON.stringify(r.detail));
    const body = lines.join("\n");
    return {
      item,
      text: body,
      digest: createHash("sha256").update(body).digest("hex"),
      linked: !!p && p.paid_currency === item.currency && p.paid_amount >= item.amount,
      signed: !item.actor_id,
      used,
      refunded,
    };
  }
}
