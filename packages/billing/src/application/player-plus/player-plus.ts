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
import { BillingForbidden, InvalidSubscription } from "../../domain/errors/billing.errors.ts";
import { BILLING_PERMISSION } from "../../domain/policies/billing-permissions.ts";
import type {
  SubscriptionRepository,
  PlanChangeAuditRepository,
} from "../../domain/ports/subscription.repository.ts";

import type {
  ResolveActorEntitlementsUseCase,
  ResolveOrganizationEntitlementsUseCase,
} from "../resolve-entitlements/resolve-entitlements.use-case.ts";

export interface PlayerPlusStore extends SubscriptionRepository {
  withActorLock<T>(id: ActorId, fn: () => Promise<T>): Promise<T>;
  optedIn(id: ActorId): Promise<boolean>;
  setOptIn(id: ActorId, enabled: boolean, now: Date): Promise<void>;
  actorExists(id: ActorId): Promise<boolean>;
}

interface Dependencies {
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
    const personal = rights.playerPremiumInsights;
    return { personal, eligible, optedIn, active: personal || (eligible && optedIn) };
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
