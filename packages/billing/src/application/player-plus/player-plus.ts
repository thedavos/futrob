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
  | { action: "reserve"; attemptId?: string }
  | { action: "renew" | "release"; reservationId: string };

// Keep a crashed device from blocking checkout indefinitely. Live paywalls renew every five minutes.
const CHECKOUT_LEASE_MS = 30 * 60 * 1000;

export interface PlayerPlusStore extends SubscriptionRepository {
  withActorLock<T>(id: ActorId, fn: () => Promise<T>): Promise<T>;
  ensureStoreCustomer(id: ActorId): Promise<string | null>;
  storeSnapshot(
    id: ActorId,
    now: Date,
  ): Promise<{
    customer: string | null;
    held: string | null;
    releaseVersion: number;
  }>;
  saveStoreCheckout(id: ActorId, checkout: { id: string; expiresAt: Date } | null): Promise<void>;
  optedIn(id: ActorId): Promise<boolean>;
  setOptIn(id: ActorId, enabled: boolean, now: Date): Promise<void>;
  actorExists(id: ActorId, requireActive?: boolean): Promise<boolean>;
}

interface PlayerStoreStatus {
  /** Environment the store must use for this account. The server decides it, never the client. */
  readonly sandbox: boolean;
  readonly active: boolean;
  readonly renewalPending: boolean;
  readonly renewalStore?: "play_store" | "app_store";
}

export interface PlayerStorePort {
  status(customer: string, now: Date, actorId: ActorId): Promise<PlayerStoreStatus>;
}

function pausedStore(status: PlayerStoreStatus | null) {
  if (!status || status.active || !status.renewalPending) return {};
  return { pausedStore: status.renewalStore ?? ("customer_center" as const) };
}

// Lookup can take seconds. Never carry a transaction or an actor lock across the network.
export async function inspectPlayerStore(
  {
    mobileStore,
    subscriptions,
    clock,
  }: Pick<Dependencies, "mobileStore" | "subscriptions" | "clock">,
  actorId: ActorId,
  customerMode: "existing" | "ensure",
) {
  const checkedAt = clock.now();
  const snapshot = await subscriptions.storeSnapshot(actorId, checkedAt);
  const customer =
    snapshot.customer ??
    (customerMode === "ensure" && mobileStore
      ? await subscriptions.ensureStoreCustomer(actorId)
      : null);
  const status =
    customer && mobileStore ? await mobileStore.status(customer, checkedAt, actorId) : null;
  return { customer, checkedAt, status, releaseVersion: snapshot.releaseVersion };
}

type StoreCheck = Awaited<ReturnType<typeof inspectPlayerStore>>;

// Both checkouts re-read local ownership and competing leases under the same actor lock.
// Include leases that were still live when the provider lookup started.
export async function storeAllowsCheckout(
  subscriptions: PlayerPlusStore,
  actorId: ActorId,
  check: StoreCheck,
  attemptId?: string,
) {
  if (check.status?.active || check.status?.renewalPending) return false;
  const current = await subscriptions.storeSnapshot(actorId, check.checkedAt);
  // A restore may have opened and released a lease entirely during the lookup.
  if (current.customer !== check.customer || current.releaseVersion !== check.releaseVersion)
    return false;
  return current.held === null || current.held === attemptId;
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
    if (!this.deps.mobileStore) return null;
    try {
      return (await inspectPlayerStore(this.deps, actorId, "existing")).status;
    } catch (cause) {
      // Keep independently granted access available during a store outage.
      if (cause instanceof PaymentProviderUnavailable) return null;
      throw cause;
    }
  }

  private async canReserve(actorId: ActorId, check: StoreCheck, attemptId?: string) {
    const { subscriptions, payments, personal } = this.deps;
    return (
      Boolean(check.customer && check.status) &&
      (await storeAllowsCheckout(subscriptions, actorId, check, attemptId)) &&
      !(await payments?.current({ type: "actor", actorId })) &&
      !(await personal.execute(actorId)).playerPremiumInsights &&
      !(await this.eligible(actorId))
    );
  }

  async openStore(actorId: ActorId, accountActive: boolean) {
    if (!this.deps.mobileStore) return null;
    const check = await inspectPlayerStore(this.deps, actorId, "ensure");
    if (!check.customer || !check.status) return null;
    return {
      appUserId: check.customer,
      sandbox: check.status.sandbox,
      active: check.status.active,
      ...pausedStore(check.status),
      canPurchase: accountActive && (await this.canReserve(actorId, check)),
    };
  }

  async storeCheckout(actorId: ActorId, accountActive: boolean, command: StoreCheckoutCommand) {
    const { subscriptions, clock, ids } = this.deps;
    if (!accountActive && command.action !== "release") return null;
    const check =
      command.action === "reserve" ? await inspectPlayerStore(this.deps, actorId, "ensure") : null;
    return subscriptions.withActorLock(actorId, async () => {
      if (command.action !== "release" && !(await subscriptions.actorExists(actorId, true)))
        return null;
      let reservationId: string;
      if (command.action === "reserve") {
        if (!check || !(await this.canReserve(actorId, check, command.attemptId))) return null;
        // A lost response can be replayed only by the same attempt on the same account.
        reservationId = command.attemptId ?? ids.generate();
      } else {
        const { held: current } = await subscriptions.storeSnapshot(actorId, clock.now());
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
