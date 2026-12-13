import { CHECKOUT_VERSION } from "../../domain/policies/checkout-consent.ts";
import type {
  ActorId,
  AuthorizationPort,
  ClockPort,
  IdGeneratorPort,
  OrganizationId,
} from "@futrob/shared-kernel";
import type {
  PaymentProviderPort,
  PaymentOrder,
  PaymentStore,
  CardRegistration,
  PaidPlan,
  Processor,
  PaymentSnapshot,
} from "../../domain/ports/payment-provider.port.ts";
import type {
  PlanChangeAuditRepository,
  SubscriptionRepository,
} from "../../domain/ports/subscription.repository.ts";
import type { PlanRequestRepository } from "../../domain/ports/plan-request.repository.ts";
import type { SubscriptionState } from "../../domain/entities/subscription.ts";
import { BILLING_PERMISSION } from "../../domain/policies/billing-permissions.ts";
import {
  BillingForbidden,
  CheckoutDeclined,
  InvalidSubscription,
  PaymentProviderUnavailable,
} from "../../domain/errors/billing.errors.ts";

export interface PaymentSettings {
  routes: Readonly<Record<string, Processor>>;
  providers: Partial<Record<Processor, PaymentProviderPort>>;
}
export type PaymentCommand =
  | { action: "status"; country: string }
  | {
      action: "checkout";
      country: string;
      plan: PaidPlan;
      accepted: true;
      version: string;
      locale: "es" | "en";
      clientIp?: string;
      userAgent?: string;
      card?: CardRegistration;
    }
  | { action: "portal" | "cancel" | "refresh"; orderId: string };
function conflict(): never {
  throw new InvalidSubscription({
    code: "billing.invalid_subscription",
    message: "Payment order conflicts with the current subscription",
  });
}
function unavailable(): never {
  throw new PaymentProviderUnavailable({
    code: "billing.payment_provider_unavailable",
    message: "Provider unavailable",
  });
}

function canCancel(order: PaymentOrder): boolean {
  if (order.subscription)
    return (
      order.provider === "culqi" ||
      (order.provider === "paddle" && (!order.ending || order.phase === "past_due"))
    );
  return !!order.checkout && order.provider !== "culqi";
}

export class PaymentsUseCase {
  constructor(
    private readonly deps: {
      settings: PaymentSettings;
      store: PaymentStore;
      authorization: AuthorizationPort;
      clock: ClockPort;
      ids: IdGeneratorPort;
      subscriptions: SubscriptionRepository;
      audit: PlanChangeAuditRepository;
      requests: PlanRequestRepository;
    },
  ) {}
  private provider(key: Processor) {
    return this.deps.settings.providers[key] ?? unavailable();
  }
  async execute(actorId: ActorId, organizationId: OrganizationId, input: PaymentCommand) {
    const { authorization, settings, store, subscriptions } = this.deps;
    const permission = BILLING_PERMISSION.plansRequest;
    if (!(await authorization.decide({ actorId, permission, scope: { organizationId } })).allowed)
      throw new BillingForbidden({
        code: "billing.forbidden",
        message: "Organizer required",
        permission,
      });
    if (input.action === "status") {
      const order = await store.current(organizationId);
      const key = order?.provider ?? settings.routes[input.country] ?? settings.routes["*"];
      const provider = key ? this.provider(key) : null;
      return {
        enabled: true,
        contactVerified: !!(await store.verifiedEmail(actorId)),
        provider: key ?? null,
        publicKey: provider?.publicKey ?? null,
        order: order
          ? {
              id: order.id,
              plan: order.plan,
              phase: order.phase,
              ending: order.ending,
              paidUntil: order.paidUntil?.toISOString() ?? null,
              canManage: !!order.customer && !!provider?.createCustomerPortalSession,
              canCancel: !!provider?.cancel && canCancel(order),
              url: order.url,
            }
          : null,
        receipts: (await store.receipts(organizationId)).map((r) => ({
          ...r,
          paidAt: r.paidAt.toISOString(),
        })),
      };
    }
    if (input.action === "checkout") {
      const provider = this.provider(
        settings.routes[input.country] ?? settings.routes["*"] ?? unavailable(),
      );
      if (!input.accepted || input.version !== CHECKOUT_VERSION) conflict();
      if ((provider.key === "culqi") !== !!input.card) conflict();
      const order: PaymentOrder = {
        id: this.deps.ids.generate(),
        organizationId,
        provider: provider.key,
        plan: input.plan,
        price: provider.prices[input.plan],
        country: input.country,
        phase: "creating",
        checkout: null,
        url: null,
        customer: null,
        subscription: null,
        paidUntil: null,
        ending: false,
      };
      // Durable reservation protects non-idempotent provider calls, even across a process crash.
      await subscriptions.withOrganizationLock(organizationId, async () => {
        if (await store.current(organizationId)) conflict();
        await store.reserve(order, {
          actorId,
          acceptedAt: this.deps.clock.now(),
          locale: input.locale,
          clientIp: input.clientIp,
          userAgent: input.userAgent,
        });
      });
      try {
        const session = await provider.createCheckoutSession(order, input.card);
        await store.save({ ...order, ...session, phase: "pending" });
        return { url: session.url };
      } catch (error) {
        if (error instanceof CheckoutDeclined) await store.save({ ...order, phase: "closed" });
        throw error;
      }
    }
    if (input.action === "refresh") {
      await this.sync(organizationId, input.orderId);
      return { url: null };
    }
    const order = await store.current(organizationId);
    if (!order || order.id !== input.orderId) conflict();
    const provider = this.provider(order.provider);
    if (input.action === "portal" && order.customer && provider.createCustomerPortalSession)
      return { url: await provider.createCustomerPortalSession(order) };
    if (input.action === "cancel" && provider.cancel && canCancel(order)) {
      await provider.cancel(order);
      // Culqi returns a definitive deletion result and the resource may no longer exist.
      if (order.provider === "culqi") {
        await subscriptions.withOrganizationLock(organizationId, async () => {
          const current = await store.current(organizationId);
          if (current?.id === order.id) await this.apply(current, { phase: "closed" });
        });
      } else {
        await this.sync(organizationId, order.id);
        if (order.provider === "paddle") {
          // A successful POST alone does not confirm that retries have stopped.
          const updated = await store.current(organizationId);
          if (updated?.id === order.id && !(updated.phase === "active" && updated.ending))
            unavailable();
        }
      }
      return { url: null };
    }
    return conflict();
  }
  async notify(key: Processor, body: string, signature: string) {
    const event = this.deps.settings.providers[key]?.notification?.(
      body,
      signature,
      this.deps.clock.now(),
    );
    if (!event) return false;
    await this.deps.store.notify(key, event.event, event.order, event.notice);
    return true;
  }
  async reconcile(onFailure: () => void) {
    const due = await this.deps.store.due();
    for (const id of due) {
      try {
        await this.sync(id);
      } catch {
        onFailure();
      }
    }
  }
  async sync(id: OrganizationId, expected?: string) {
    const { store, subscriptions } = this.deps;
    const order = await store.current(id);
    if (!order || order.phase === "creating" || (expected && expected !== order.id)) return;
    const snapshot = await this.provider(order.provider).inspect(order);
    // Compare-and-set after network I/O so a delayed response cannot overwrite newer state.
    await subscriptions.withOrganizationLock(id, async () => {
      const current = await store.current(id);
      if (
        !current ||
        current.id !== order.id ||
        current.phase !== order.phase ||
        current.paidUntil?.getTime() !== order.paidUntil?.getTime() ||
        current.ending !== order.ending ||
        current.subscription !== order.subscription ||
        current.price !== order.price
      )
        return;
      await this.apply(current, snapshot);
    });
  }
  private async apply(order: PaymentOrder, s: PaymentSnapshot) {
    const { store, subscriptions, clock, ids, audit, requests } = this.deps;
    if (order.subscription && s.subscription && order.subscription !== s.subscription) conflict();
    if (order.customer && s.customer && order.customer !== s.customer) conflict();
    if (s.phase === "pending" && order.phase !== "pending") conflict();
    const next = {
      ...order,
      ...s,
      url: s.phase === "pending" && !s.subscription ? order.url : null,
    };
    if (s.phase === "active") {
      if (!s.paidUntil || !s.receipt || !s.price || !s.subscription) conflict();
      if (s.receipt.amount <= 0) {
        const prices = this.provider(order.provider).prices;
        if (
          s.receipt.amount !== 0 ||
          !s.receipt.settledByCredit ||
          !order.paidUntil ||
          !order.subscription ||
          (s.price !== prices.pro && s.price !== prices.league)
        )
          conflict();
      }
      if (order.paidUntil && s.paidUntil < order.paidUntil) conflict();
      if (!order.paidUntil && s.price !== order.price) conflict();
      if (s.price !== order.price) {
        const prices = this.provider(order.provider).prices;
        next.plan =
          prices.pro === s.price ? "pro" : prices.league === s.price ? "league" : conflict();
      }
    }
    if (s.phase === "past_due" && !order.paidUntil) next.phase = "pending";
    await store.save(next, s.receipt);
    if (next.phase === "pending" || (!order.paidUntil && next.phase === "closed")) return;
    const now = clock.now();
    const id = order.organizationId;
    const before = await subscriptions.findForOrganization(id);
    const state: SubscriptionState =
      next.phase === "closed"
        ? { status: "canceled", canceledAt: now }
        : next.phase === "past_due"
          ? {
              status: "past_due",
              pastDueSince: before?.state.status === "past_due" ? before.state.pastDueSince : now,
            }
          : { status: "active" };
    if (
      before?.state.status === state.status &&
      before.planKey === next.plan &&
      before.paidUntil?.getTime() === next.paidUntil?.getTime()
    )
      return;
    const subject = { type: "organization" as const, organizationId: id };
    await subscriptions.save({
      id: before?.id ?? ids.generate(),
      subject,
      planKey: next.plan,
      state,
      createdAt: before?.createdAt ?? now,
      updatedAt: now,
      paidUntil: next.paidUntil,
    });
    await audit.append({
      id: ids.generate(),
      subject,
      changedByActorId: null,
      before: before ? { planKey: before.planKey, state: before.state } : null,
      after: { planKey: next.plan, state },
      reason: order.provider + " / " + state.status,
      occurredAt: now,
    });
    if (state.status === "active") {
      const pending = await requests.findPendingForOrganization(id);
      if (pending)
        await requests.save({
          ...pending,
          status: pending.planKey === next.plan ? "fulfilled" : "canceled",
          resolvedAt: now,
        });
    }
  }
}
