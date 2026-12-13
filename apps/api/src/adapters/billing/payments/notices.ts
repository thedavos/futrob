import type { PaymentNotice, Processor } from "@futrob/billing";
import type { ActorId } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { z } from "zod";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

const key = z.string().regex(/^[\w-]+$/);
const amount = z.coerce.number().int().nonnegative();
const currency = z
  .string()
  .length(3)
  .transform((c) => c.toUpperCase());
export function parseNotice(provider: Processor, body: string): PaymentNotice | undefined {
  const payload: unknown = JSON.parse(body);
  if (provider === "stripe") {
    const type = z.object({ type: z.string().optional() }).parse(payload).type;
    if (!type?.startsWith("charge.dispute.") && !type?.startsWith("refund.")) return;
    const data = z
      .object({
        id: key,
        created: z.number(),
        data: z.object({
          object: z.object({
            id: key,
            amount,
            currency,
            charge: key.nullish(),
            payment_intent: key.nullish(),
            reason: z.string().nullish(),
            status: z.string().nullish(),
            evidence_details: z.object({ due_by: z.number().nullish() }).optional(),
          }),
        }),
      })
      .parse(payload);
    const d = data.data.object;
    const refund = type.startsWith("refund.");
    const state = d.status ?? "unknown";
    return {
      kind: refund ? "refund" : "dispute",
      provider,
      externalId: d.id,
      eventId: data.id,
      amount: d.amount,
      currency: d.currency,
      charge: d.charge ?? undefined,
      intent: d.payment_intent ?? undefined,
      occurred: new Date(data.created * 1000),
      reason: d.reason ?? type,
      providerStatus: state,
      deadline: d.evidence_details?.due_by ? new Date(d.evidence_details.due_by * 1000) : undefined,
      status: refund
        ? state
        : state === "won" || state === "lost"
          ? state
          : state === "warning_closed"
            ? "closed"
            : ["needs_response", "warning_needs_response", "appeal_needs_response"].includes(state)
              ? "open"
              : "review",
    };
  }
  if (provider !== "paddle") return;
  const event = z.object({ event_type: z.string().optional() }).parse(payload);
  if (!event.event_type?.startsWith("adjustment.")) return;
  const { event_id, occurred_at, data } = z
    .object({
      event_id: key,
      occurred_at: z.coerce.date(),
      data: z.object({
        id: key,
        transaction_id: key,
        action: z.string(),
        status: z.string(),
        reason: z.string().nullish(),
        currency_code: currency,
        totals: z.object({ total: amount }),
      }),
    })
    .parse(payload);
  if (!["refund", "chargeback", "chargeback_reverse", "chargeback_warning"].includes(data.action))
    return;
  const refund = data.action === "refund";
  return {
    provider,
    eventId: event_id,
    externalId: refund ? data.id : data.transaction_id,
    reference: data.transaction_id,
    kind: refund ? "refund" : "dispute",
    status: refund
      ? data.status
      : data.action === "chargeback_reverse"
        ? "won"
        : data.action === "chargeback_warning"
          ? "open"
          : "review",
    amount: data.totals.total,
    currency: data.currency_code,
    occurred: occurred_at,
    reason: data.reason ?? data.action,
  };
}

export async function recordNotice(pool: Pool, n: PaymentNotice, actor: ActorId | null = null) {
  const columns = [
    n.provider,
    n.eventId,
    n.externalId,
    n.occurred,
    n.reference,
    n.intent,
    n.charge,
    n.amount,
    n.currency,
    n.status,
    actor,
  ];
  if (n.kind === "refund")
    await getPgExecutor(pool).query(
      `INSERT INTO billing_refunds
 (provider,event_id,external_id,created_at,reference,payment_intent,charge_id,amount,currency,status,actor_id)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING`,
      columns,
    );
  else
    await getPgExecutor(pool).query(
      `INSERT INTO billing_disputes
 (provider,event_id,external_id,created_at,reference,payment_intent,charge_id,amount,currency,status,actor_id,reason,deadline,provider_status)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) ON CONFLICT DO NOTHING`,
      [...columns, n.reason, n.deadline, n.providerStatus],
    );
}
