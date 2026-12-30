import type { PaymentStore } from "../../domain/ports/payment-provider.port.ts";
import {
  err,
  ok,
  type ActorId,
  type AuthorizationPort,
  type ClockPort,
  type IdGeneratorPort,
  type OrganizationId,
  type TransactionPort,
} from "@futrob/shared-kernel";
import type {
  ActorSubscription,
  PlanChangeAuditEntry,
} from "../../domain/entities/subscription.ts";
import {
  BillingForbidden,
  InvalidSubscription,
  PaymentProviderUnavailable,
} from "../../domain/errors/billing.errors.ts";
import { BILLING_PERMISSION } from "../../domain/policies/billing-permissions.ts";
import type {
  SubscriptionRepository,
  PlanChangeAuditRepository,
} from "../../domain/ports/subscription.repository.ts";

import type {
  ResolveActorEntitlementsUseCase,
  ResolveOrganizationEntitlementsUseCase,
} from "../resolve-entitlements/resolve-entitlements.use-case.ts";

type StoreCheckoutCommand =
  | { action: "reserve" }
  | { action: "renew" | "release"; reservationId: string };

// Keep a crashed device from blocking checkout indefinitely. Live paywalls renew every five minutes.
const CHECKOUT_LEASE_MS = 30 * 60 * 1000;

export interface PlayerPlusStore extends SubscriptionRepository {
  withActorLock<T>(id: ActorId, fn: () => Promise<T>): Promise<T>;
  storeCustomer(id: ActorId): Promise<string | null>;
  ensureStoreCustomer(id: ActorId): Promise<string | null>;
  storeCheckout(id: ActorId, now: Date): Promise<string | null>;
  saveStoreCheckout(id: ActorId, checkout: { id: string; expiresAt: Date } | null): Promise<void>;
  optedIn(id: ActorId): Promise<boolean>;
  setOptIn(id: ActorId, enabled: boolean, now: Date): Promise<void>;
  actorExists(id: ActorId): Promise<boolean>;
}

interface PlayerStoreStatus {
  readonly active: boolean;
  readonly renewalPending: boolean;
  readonly renewalStore?: "play_store" | "app_store";
}

export interface PlayerStorePort {
  readonly sandbox: boolean;
  status(customer: string, now: Date): Promise<PlayerStoreStatus>;
}

// A paused subscription can resume billing even while access is suspended.
export function storeBlocksPurchase(status: PlayerStoreStatus): boolean {
  return status.active || status.renewalPending;
}

function pausedStore(status: PlayerStoreStatus | null) {
  if (!status || status.active || !status.renewalPending) return {};
  return { pausedStore: status.renewalStore ?? ("customer_center" as const) };
}

export async function mobileStoreStatus(
  store: PlayerStorePort | undefined,
  subscriptions: PlayerPlusStore,
  actor: ActorId,
  clock: ClockPort,
) {
  if (!store) return null;
  const customer = await subscriptions.storeCustomer(actor);
  return customer === null ? null : store.status(customer, clock.now());
}

interface Dependencies {
  mobileStore?: PlayerStorePort;
  payments?: Pick<PaymentStore, "current">;
  subscriptions: PlayerPlusStore;
  clock: ClockPort;
  ids: IdGeneratorPort;
  authorization: AuthorizationPort;
  transaction: TransactionPort;
  audit: Pick<PlanChangeAuditRepository, "append"> & {
    listForActor(id: ActorId, limit: number): Promise<readonly PlanChangeAuditEntry[]>;
  };
  personal: ResolveActorEntitlementsUseCase;
  organizations: ResolveOrganizationEntitlementsUseCase;
  createdAndOrganized(actorId: ActorId): Promise<readonly OrganizationId[]>;
}

/** Consent is account-wide. Never convert a sponsored benefit into a personal subscription. */
export class PlayerPlus {
  constructor(private readonly deps: Dependencies) {}
  private async eligible(actorId: ActorId) {
    for (const id of await this.deps.createdAndOrganized(actorId)) {
      const { plan } = await this.deps.organizations.execute(id);
      if (plan.key === "pro" || plan.key === "league") return true;
    }
    return false;
  }
  async read(actorId: ActorId) {
    const [rights, optedIn, eligible] = await Promise.all([
      this.deps.personal.execute(actorId),
      this.deps.subscriptions.optedIn(actorId),
      this.eligible(actorId),
    ]);
    const status = rights.playerPremiumInsights ? null : await this.readStoreStatus(actorId);
    const personal = rights.playerPremiumInsights || Boolean(status?.active);
    return {
      personal,
      eligible,
      optedIn,
      active: personal || (eligible && optedIn),
      ...pausedStore(status),
    };
  }

  private async readStoreStatus(actorId: ActorId) {
    const { mobileStore, subscriptions, clock } = this.deps;
    try {
      return await mobileStoreStatus(mobileStore, subscriptions, actorId, clock);
    } catch (cause) {
      // Keep independently granted access available during a store outage.
      if (cause instanceof PaymentProviderUnavailable) return null;
      throw cause;
    }
  }

  async openStore(actorId: ActorId, accountActive: boolean) {
    const { mobileStore, subscriptions, payments, personal, clock } = this.deps;
    if (!mobileStore) return null;
    const appUserId = await subscriptions.ensureStoreCustomer(actorId);
    if (!appUserId) return null;
    const status = await mobileStore.status(appUserId, clock.now());
    // Reservation runs on one transaction connection. Stop at the first purchase blocker.
    const canPurchase =
      accountActive &&
      !storeBlocksPurchase(status) &&
      !(await subscriptions.storeCheckout(actorId, clock.now())) &&
      !(await payments?.current({ type: "actor", actorId })) &&
      !(await personal.execute(actorId)).playerPremiumInsights &&
      !(await this.eligible(actorId));
    return {
      appUserId,
      sandbox: mobileStore.sandbox,
      active: status.active,
      ...pausedStore(status),
      canPurchase,
    };
  }

  async storeCheckout(actorId: ActorId, accountActive: boolean, command: StoreCheckoutCommand) {
    const { subscriptions, clock, ids } = this.deps;
    return subscriptions.withActorLock(actorId, async () => {
      if (!accountActive && command.action !== "release") return null;
      let reservationId: string;
      if (command.action === "reserve") {
        const store = await this.openStore(actorId, accountActive);
        if (!store?.canPurchase) return null;
        reservationId = ids.generate();
      } else {
        const current = await subscriptions.storeCheckout(actorId, clock.now());
        if (current !== command.reservationId) return null;
        if (command.action === "release") {
          await subscriptions.saveStoreCheckout(actorId, null);
          return { reservationId: null };
        }
        reservationId = current;
      }
      await subscriptions.saveStoreCheckout(actorId, {
        id: reservationId,
        expiresAt: new Date(clock.now().getTime() + CHECKOUT_LEASE_MS),
      });
      return { reservationId };
    });
  }

  async setOptIn(actorId: ActorId, enabled: boolean) {
    if (enabled && !(await this.eligible(actorId))) {
      return err(
        new BillingForbidden({
          code: "billing.forbidden",
          message: "Only the active organizer who created a Pro or League organization qualifies",
          permission: BILLING_PERMISSION.read,
        }),
      );
    }
    await this.deps.subscriptions.setOptIn(actorId, enabled, this.deps.clock.now());
    return ok(await this.read(actorId));
  }

  private async checkOperator(operator: ActorId) {
    const permission = BILLING_PERMISSION.plansAssign;
    const decision = await this.deps.authorization.decide({
      actorId: operator,
      permission,
      scope: {},
    });
    return decision.allowed
      ? null
      : new BillingForbidden({
          code: "billing.forbidden",
          message: "Only a platform superuser can manage plans",
          permission,
        });
  }

  private invalidAccount() {
    return new InvalidSubscription({
      code: "billing.invalid_subscription",
      message: "A valid account and reason are required",
    });
  }

  async inspect(operator: ActorId, actorId: ActorId) {
    const denied = await this.checkOperator(operator);
    if (denied) return err(denied);
    const { subscriptions, personal, audit } = this.deps;
    return subscriptions.withActorLock(actorId, async () => {
      if (!(await subscriptions.actorExists(actorId))) return err(this.invalidAccount());
      const subscription = await subscriptions.findForActor(actorId);
      const rights = await personal.execute(actorId);
      const recentChanges = await audit.listForActor(actorId, 10);
      return ok({
        state: subscription?.state ?? null,
        personal: rights.playerPremiumInsights,
        recentChanges,
      });
    });
  }

  async assign(
    operator: ActorId,
    actorId: ActorId,
    requested: { status: "active" | "past_due" | "canceled" },
    reason: string,
  ) {
    const { subscriptions, clock, ids, audit, transaction } = this.deps;
    const denied = await this.checkOperator(operator);
    if (denied) return err(denied);
    if (!reason.trim() || reason.trim().length > 500) return err(this.invalidAccount());
    return subscriptions.withActorLock(actorId, () =>
      transaction.runInTransaction(async () => {
        if (!(await subscriptions.actorExists(actorId))) return err(this.invalidAccount());
        if (await this.deps.payments?.current({ type: "actor", actorId }))
          return err(
            new InvalidSubscription({
              code: "billing.invalid_subscription",
              message: "Manage this subscription through its payment provider",
            }),
          );
        const now = clock.now();
        const before = await subscriptions.findForActor(actorId);
        if (!before && requested.status === "canceled") return ok(null);
        if (before?.state.status === requested.status) return ok(null);
        const subscription: ActorSubscription = {
          id: before?.id ?? ids.generate(),
          subject: { type: "actor", actorId },
          planKey: "player_premium",
          createdAt: before?.createdAt ?? now,
          updatedAt: now,
          state:
            requested.status === "past_due"
              ? { status: "past_due", pastDueSince: now }
              : requested.status === "canceled"
                ? { status: "canceled", canceledAt: now }
                : { status: "active" },
        };
        await subscriptions.save(subscription);
        await audit.append({
          id: ids.generate(),
          subject: subscription.subject,
          changedByActorId: operator,
          before: before ? { planKey: before.planKey, state: before.state } : null,
          after: { planKey: subscription.planKey, state: subscription.state },
          reason: reason.trim(),
          occurredAt: now,
        });
        return ok(null);
      }),
    );
  }
}
