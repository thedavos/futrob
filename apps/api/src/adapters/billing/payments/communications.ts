import { addDays, asActorId, type ActorId } from "@futrob/shared-kernel";
import { createHash } from "node:crypto";
import type { PaymentOrder, Receipt } from "@futrob/billing";
import type { EmailSenderPort } from "@futrob/notifications";
import type { Pool } from "pg";
import { z } from "zod";
import { getPgExecutor, runInPgAtomicScope } from "@/adapters/persistence/pg-transaction.ts";

export async function recordChange(
  pool: Pool,
  order: PaymentOrder,
  previous: { phase: string; ending: boolean; paid_until: Date | null; plan_key: string },
  receipt?: Receipt,
) {
  const db = getPgExecutor(pool);
  if (previous.phase === order.phase && previous.ending === order.ending && !receipt) return;
  const transition = await db.query<{ id: string }>(
    `INSERT INTO billing_dispute_evidence(order_id,provider,kind,detail)
    VALUES($1,$2,'subscription',$3) RETURNING id`,
    [
      order.id,
      order.provider,
      JSON.stringify({
        plan: order.plan,
        phase: order.phase,
        ending: order.ending,
        paidUntil: order.paidUntil,
        receipt: receipt?.reference,
      }),
    ],
  );
  const contact = await db.query("SELECT locale FROM billing_purchase_consents WHERE order_id=$1", [
    order.id,
  ]);
  if (!contact.rowCount) return;
  const es = contact.rows[0].locale === "es";
  const name =
    order.plan === "player_premium"
      ? "Player Plus"
      : order.plan === "pro"
        ? "Pro"
        : es
          ? "Liga"
          : "League";
  const enqueue = async (kind: string, key: string, subject: string, body: string, due?: Date) => {
    // Immutable notices can be reactivated only for the plan named in their body.
    const identity = [order.id, kind, key];
    if (kind === "reminder" || kind === "cancel") identity.push(order.plan);
    const id = createHash("sha256").update(JSON.stringify(identity)).digest("hex");
    await db.query(
      `INSERT INTO billing_communications(id,order_id,kind,subject,body,scheduled_at,next_attempt)
 VALUES($1,$2,$3,$4,$5,coalesce($6,now()),coalesce($6,now()))
 ON CONFLICT (id) DO UPDATE SET obsolete=false
 WHERE billing_communications.kind='reminder' AND billing_communications.obsolete
 AND billing_communications.accepted_at IS NULL AND billing_communications.next_attempt IS NOT NULL`,
      [
        id,
        order.id,
        kind,
        "Futrob · " + subject,
        "Futrob " +
          name +
          " · " +
          order.provider +
          "\n" +
          body +
          "\n" +
          (order.subject.type === "actor"
            ? es
              ? "Gestiona Player Plus en Mis estadísticas."
              : "Manage Player Plus in My statistics."
            : es
              ? "Gestiona tu suscripción en Plan y uso."
              : "Manage your subscription in Plan & usage."),
        due,
      ],
    );
  };
  if (order.phase !== "past_due" && previous.phase === "past_due")
    await db.query(
      "UPDATE billing_communications SET obsolete=true WHERE order_id=$1 AND kind='due' AND accepted_at IS NULL",
      [order.id],
    );
  // A reactivation and another cancellation can happen between two observations.
  const newCancellation =
    order.ending &&
    (!previous.ending ||
      previous.plan_key !== order.plan ||
      previous.paid_until?.getTime() !== order.paidUntil?.getTime());
  if (previous.ending && (!order.ending || order.phase === "closed" || newCancellation))
    await db.query(
      "UPDATE billing_communications SET obsolete=true WHERE order_id=$1 AND kind='cancel' AND accepted_at IS NULL AND NOT obsolete",
      [order.id],
    );
  if (receipt || order.ending !== previous.ending || order.phase === "closed") {
    await db.query(
      "UPDATE billing_communications SET obsolete=true WHERE order_id=$1 AND kind='reminder' AND accepted_at IS NULL AND NOT obsolete",
      [order.id],
    );
  }
  if (receipt) {
    await enqueue(
      "receipt",
      receipt.reference,
      receipt.settledByCredit
        ? es
          ? "Renovación con saldo a favor"
          : "Renewal paid with account credit"
        : es
          ? "Pago confirmado"
          : "Payment confirmed",
      receipt.currency +
        " " +
        (receipt.amount / 100).toFixed(2) +
        " · " +
        receipt.reference +
        "\n" +
        (es ? "Periodo pagado hasta " : "Paid through ") +
        order.paidUntil?.toISOString(),
    );
  }
  if (
    order.phase === "active" &&
    !order.ending &&
    order.paidUntil &&
    (receipt || previous.ending)
  ) {
    const date = order.paidUntil.toISOString();
    await enqueue(
      "reminder",
      date,
      es ? "Próxima renovación" : "Upcoming renewal",
      (es ? "La renovación mensual está prevista para " : "Monthly renewal is scheduled for ") +
        date,
      addDays(order.paidUntil, -3),
    );
  }
  if ((order.phase === "closed" && previous.paid_until) || newCancellation) {
    // The order lock records a transition once. Its ID stays stable across delivery retries.
    await enqueue(
      "cancel",
      z.string().parse(transition.rows[0]?.id),
      es ? "Cancelación confirmada" : "Cancellation confirmed",
      order.phase === "closed"
        ? es
          ? "La suscripción ha finalizado."
          : "Your subscription ended."
        : es
          ? "Se desactivó la renovación automática."
          : "Automatic renewal is off.",
    );
  }
  if (order.phase === "past_due" && previous.phase !== "past_due")
    await enqueue(
      "due",
      String(order.paidUntil),
      es ? "Pago pendiente" : "Payment overdue",
      es ? "Revisa tu método de pago." : "Review your payment method.",
    );
}

const message = z.object({
  id: z.string(),
  order_id: z.string(),
  subject: z.string(),
  body: z.string(),
  actor_id: z.string().transform(asActorId),
  verified_email: z.email(),
  attempts: z.number(),
});
const eligible = `NOT m.obsolete AND m.accepted_at IS NULL
 AND (m.kind<>'due' OR o.phase='past_due')
 AND (m.kind<>'cancel' OR o.ending OR o.phase='closed')
 AND (m.kind<>'reminder' OR (o.phase='active' AND NOT o.ending AND o.paid_until>now()))`;
export async function dispatchBillingMail(
  pool: Pool,
  sender: EmailSenderPort,
  contact: (actorId: ActorId) => Promise<string | undefined>,
) {
  const result = await pool.query(`WITH pending AS (
 SELECT m.id,c.actor_id,c.verified_email FROM billing_communications m
 JOIN billing_purchase_consents c ON c.order_id=m.order_id
 JOIN billing_orders o ON o.id=m.order_id
 WHERE ${eligible} AND m.next_attempt<=now()
 ORDER BY m.next_attempt LIMIT 5 FOR UPDATE OF m SKIP LOCKED)
 UPDATE billing_communications m SET attempts=attempts+1,next_attempt=now()+interval '5 minutes'
 FROM pending p WHERE m.id=p.id RETURNING m.*,p.actor_id,p.verified_email`);
  for (const raw of result.rows) {
    const row = message.parse(raw);
    // Consent is historical evidence. Recheck each recipient immediately before dispatch,
    // even on retries or when erasure started after this batch was claimed.
    const email = await contact(row.actor_id);
    if (!email || email !== row.verified_email) {
      await pool.query(
        "UPDATE billing_communications SET obsolete=true,next_attempt=NULL WHERE id=$1 AND accepted_at IS NULL",
        [row.id],
      );
      continue;
    }
    // Reconciliation can invalidate a claimed notice while the contact is being checked.
    const current = await pool.query(
      `SELECT 1 FROM billing_communications m JOIN billing_orders o ON o.id=m.order_id
       WHERE m.id=$1 AND m.attempts=$2 AND ${eligible}`,
      [row.id, row.attempts],
    );
    if (!current.rowCount) continue;
    const response = await sender.send({
      idempotencyKey: "billing-" + row.id,
      to: email,
      subject: row.subject,
      text: row.body,
      headers: {},
      html:
        "<p>" +
        row.body
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;")
          .replaceAll("\n", "<br>") +
        "</p>",
    });
    if (response.isOk())
      await pool.query(
        "UPDATE billing_communications SET provider_message_id=$2,accepted_at=now(),next_attempt=NULL WHERE id=$1",
        [row.id, response.value.providerMessageId],
      );
    else if (!response.error.retryable || row.attempts >= 6)
      await pool.query("UPDATE billing_communications SET next_attempt=NULL WHERE id=$1", [row.id]);
  }
}

// Poll only recently accepted messages. The observed time is not the delivery time.
export async function observeBillingMail(
  pool: Pool,
  lookup: (id: string) => Promise<string | null>,
) {
  const batch = await pool.query(`SELECT m.id,m.provider_message_id FROM billing_communications m
 LEFT JOIN LATERAL (SELECT event,observed_at FROM billing_delivery_observations WHERE communication_id=m.id ORDER BY observed_at DESC LIMIT 1) last ON true
 WHERE m.accepted_at BETWEEN now()-interval '48 hours' AND now()-interval '1 minute'
 AND m.provider_message_id IS NOT NULL AND (last.observed_at IS NULL OR
 (last.observed_at<now()-interval '1 hour' AND last.event IN ('sent','queued','scheduled','delivery_delayed','unknown')))
 ORDER BY last.observed_at NULLS FIRST, m.accepted_at LIMIT 2`);
  for (const row of batch.rows) {
    const event = await lookup(z.string().parse(row.provider_message_id));
    await pool.query(
      "INSERT INTO billing_delivery_observations(communication_id,event) VALUES($1,$2)",
      [row.id, event ?? "unknown"],
    );
  }
}

// Remove identifying evidence after 540 days. Preserve unresolved cases and financial records.
export async function purgeOldEvidence(pool: Pool) {
  await runInPgAtomicScope(pool, async () => {
    const db = getPgExecutor(pool);
    await db.query("SET LOCAL futrob.billing_purge='on'");
    const ids =
      await db.query(`SELECT o.id FROM billing_orders o JOIN billing_purchase_consents c ON c.order_id=o.id
 WHERE o.phase='closed' AND o.created_at<now()-interval '540 days'
 AND NOT EXISTS(SELECT 1 FROM billing_dispute_evidence x WHERE x.order_id=o.id AND x.kind='subscription' AND x.recorded_at>now()-interval '540 days')
 AND NOT EXISTS(SELECT 1 FROM billing_current_disputes d WHERE d.order_id=o.id AND d.status IN ('open','review'))
 LIMIT 100`);
    await db.query(`DELETE FROM billing_dispute_evidence x WHERE x.order_id IS NULL AND x.recorded_at<now()-interval '540 days'
 AND NOT EXISTS(SELECT 1 FROM billing_current_disputes d WHERE d.provider=x.provider AND d.external_id=x.external_id AND d.status IN ('open','review'))`);
    if (!ids.rowCount) return;
    const values = [ids.rows.map((r) => z.string().parse(r.id))];
    await db.query(
      "DELETE FROM billing_delivery_observations WHERE communication_id IN (SELECT id FROM billing_communications WHERE order_id=ANY($1))",
      values,
    );
    await db.query("DELETE FROM billing_communications WHERE order_id=ANY($1)", values);
    await db.query("DELETE FROM billing_service_usage_evidence WHERE order_id=ANY($1)", values);
    await db.query("DELETE FROM billing_dispute_evidence WHERE order_id=ANY($1)", values);
    await db.query("DELETE FROM billing_purchase_consents WHERE order_id=ANY($1)", values);
  });
}
