import {
  assignOrganizationPlanRequestSchema,
  assignPlayerPlusSchema,
  disputeCommandSchema,
  requestOrganizationPlanRequestSchema,
  type DisputeRow,
  type GetOrganizationPlanResponse,
  type SubscriptionState,
  type PlanChange,
} from "@futrob/api-contracts";
import { z } from "zod";
import {
  freePlanFixture,
  publicPlansFixture,
} from "@/modules/billing/presentation/organization-plan.fixtures.ts";
import type { Profile, Seed } from "./session.tsx";

const recorded = "2026-11-04T15:00:00.000Z";
const organizationId = "org-story";
const payment = {
  enabled: false,
  provider: null,
  contactVerified: false,
  order: null,
  receipts: [],
  publicKey: null,
};
export const scheduled = {
  deletion: {
    status: "scheduled",
    requestedAt: recorded,
    scheduledFor: "2026-12-04T15:00:00.000Z",
  },
  blockers: [],
} as const;
function stateOf(
  state:
    | { status: "past_due" | "active" | "canceled" }
    | { status: "trialing"; trialEndsAt: string },
): SubscriptionState {
  if (state.status === "past_due") return { status: state.status, pastDueSince: recorded };
  if (state.status === "canceled") return { status: state.status, canceledAt: recorded };
  if (state.status === "trialing") return state;
  return { status: "active" };
}

function billingCases() {
  const rows: DisputeRow[] = [
    {
      provider: "stripe",
      externalId: "demo_01",
      amount: 2900,
      currency: "USD",
      reference: "Liga Norte",
      reason: "Pago no reconocido",
      status: "open",
      submitted: false,
      recorded,
      deadline: null,
    },
  ];
  const notes = new Map<string, string>();
  return (body: string) => {
    const command = disputeCommandSchema.parse(JSON.parse(body));
    if (command.action === "list") return { kind: "list", cases: rows, more: false };
    const key = command.provider + "/" + command.externalId;
    const row = rows.find(
      (x) => x.provider === command.provider && x.externalId === command.externalId,
    );
    if (command.action === "record") {
      const { provider, externalId, currency, amount, reference, reason, deadline, status } =
        command;
      const next: DisputeRow = {
        provider,
        externalId,
        currency,
        amount,
        reference,
        reason,
        recorded,
        deadline: deadline ?? null,
        status: status === "refund" ? "closed" : status,
        submitted: false,
      };
      if (row) Object.assign(row, next);
      else rows.unshift(next);
    } else if (row) {
      if (command.action === "report")
        return {
          kind: "report",
          text: [row.reason, row.reference, notes.get(key)].filter(Boolean).join("\n"),
          digest: "1".repeat(64),
          canSubmit: !row.submitted && row.status === "open",
          recommendation: row.status === "open" ? "defend" : "resolved",
        };
      if (command.action === "note") notes.set(key, command.detail);
      if (command.action === "submit") {
        row.submitted = true;
        row.status = "review";
      }
      if (command.action === "pdf") return { kind: "pdf", base64: reportPdf(row) };
    }
    return { kind: "saved" };
  };
}

// A local one-page example for the evidence download, without transmitting a case.
function reportPdf(row: DisputeRow) {
  const line =
    "BT /F 14 Tf 50 740 Td (Futrob - DEMO - " +
    row.externalId.replace(/[^a-zA-Z0-9_.-]/g, "_") +
    " - " +
    row.currency +
    " " +
    row.amount / 100 +
    ") Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + line.length + " >>\nstream\n" + line + "\nendstream",
  ];
  let data = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const start = data.length;
    data += i + 1 + " 0 obj\n" + object + "\nendobj\n";
    return String(start).padStart(10, "0") + " 00000 n \n";
  });
  return btoa(
    data +
      "xref\n0 6\n0000000000 65535 f \n" +
      offsets.join("") +
      "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" +
      data.length +
      "\n%%EOF",
  );
}

export function createFlowApi(profile: Profile, seed: Seed) {
  const disputes = billingCases();
  const plans = new Map<string, GetOrganizationPlanResponse>();
  const plus = new Map<string, { state: SubscriptionState; recentChanges: PlanChange[] }>();
  let deletion = false;
  let email = true;
  let layout = "navigation";
  plans.set(organizationId, {
    ...freePlanFixture,
    organizationId,
    pendingRequest: profile === "Admin" ? { planKey: "pro", requestedAt: recorded } : null,
  });
  return (url: URL, method: string, body: string): Response => {
    const path = url.pathname;

    if (path.endsWith("/authorization/effective-access")) {
      const permissions = url.searchParams.get("permissions")?.split(",") ?? [];
      const org = url.searchParams.get("organizationId");
      const allowed =
        seed !== "denied" &&
        org === organizationId &&
        (profile === "Organizer" || profile === "Admin" || seed === "new");
      return Response.json({
        actorId: "actor-story",
        scope: org ? { organizationId: org } : {},
        roles: [],
        permissions: permissions.map((permission) => ({
          permission,
          allowed,
          decidedAt: "organization",
        })),
      });
    }
    if (path.endsWith("/public/plans")) return Response.json({ plans: publicPlansFixture });
    if (
      path.endsWith("/billing/payments") ||
      (path.endsWith("/players/me/plan") && method === "POST")
    )
      return Response.json(payment);
    if (path.endsWith("/players/me/plan"))
      return Response.json({ active: true, personal: true, eligible: false, optedIn: false });
    if (path.endsWith("/billing/disputes")) return Response.json(disputes(body));
    if (path.endsWith("/billing/player-plus")) {
      if (method === "PUT") {
        const input = assignPlayerPlusSchema.parse(JSON.parse(body));
        const state = stateOf(input.state);
        const previous = plus.get(input.actorId);
        const recentChanges = previous?.recentChanges ?? [];
        const planKey = "player_premium";
        plus.set(input.actorId, {
          state,
          recentChanges: [
            {
              id: String(recentChanges.length),
              changedByActorId: "admin",
              before: previous ? { planKey, state: previous.state } : null,
              after: { planKey, state },
              reason: input.reason,
              occurredAt: recorded,
            },
            ...recentChanges,
          ],
        });
        return Response.json({ saved: true });
      }
      const current = plus.get(url.searchParams.get("actorId") ?? "");
      return Response.json({
        state: current?.state ?? null,
        personal: current?.state.status === "active",
        recentChanges: current?.recentChanges ?? [],
      });
    }
    if (path.endsWith("/billing/plan-requests"))
      return Response.json({
        requests: Array.from(plans.values()).flatMap((plan) =>
          plan.pendingRequest
            ? [
                {
                  ...plan.pendingRequest,
                  organizationId: plan.organizationId,
                  organizationName: "Liga Norte",
                },
              ]
            : [],
        ),
      });
    const org = path.match(/organizations\/([^/]+)\/billing\/plan(-request)?$/)?.[1];
    if (org) {
      const current = plans.get(org) ?? { ...freePlanFixture, organizationId: org };
      if (method === "GET") return Response.json(current);
      if (path.endsWith("-request")) {
        const request =
          method === "DELETE"
            ? null
            : {
                ...requestOrganizationPlanRequestSchema.parse(JSON.parse(body)),
                requestedAt: recorded,
              };
        plans.set(org, { ...current, pendingRequest: request });
        return Response.json({ organizationId: org, request });
      }
      const input = assignOrganizationPlanRequestSchema.parse(JSON.parse(body));
      const subscription = {
        planKey: input.planKey,
        state: stateOf(input.state),
        updatedAt: recorded,
      };
      const before = current.subscription;
      plans.set(org, {
        ...current,
        source: "subscription",
        subscription,
        pendingRequest: null,
        plan:
          publicPlansFixture.find(
            (p) => p.key === input.planKey && input.state.status !== "canceled",
          ) ?? freePlanFixture.plan,
        recentChanges: [
          {
            id: String(current.recentChanges.length),
            before: before ? { planKey: before.planKey, state: before.state } : null,
            after: { planKey: input.planKey, state: subscription.state },
            changedByActorId: "admin",
            reason: input.reason,
            occurredAt: recorded,
          },
          ...current.recentChanges,
        ],
      });
      return Response.json({ organizationId: org, subscription });
    }
    if (path.endsWith("/notifications/email-preferences")) {
      if (method === "PUT")
        email = z
          .object({ nonCriticalEmail: z.boolean() })
          .parse(JSON.parse(body)).nonCriticalEmail;
      return Response.json({ locale: "es", nonCriticalEmail: email });
    }
    if (path.endsWith("/identity/preferences")) {
      if (method === "PUT")
        layout = z.object({ sidebarLayout: z.string() }).parse(JSON.parse(body)).sidebarLayout;
      return Response.json({ sidebarLayout: layout });
    }
    if (path.endsWith("/identity/account/deletion")) {
      if (method !== "GET") deletion = method !== "DELETE";
      return Response.json(deletion ? scheduled : { deletion: { status: "active" }, blockers: [] });
    }
    return Response.json({ code: "story.unhandled" }, { status: 404 });
  };
}
