import { verifiedActorEmail } from "@/adapters/identity/actor-contact.reader.ts";
import { evidencePdf } from "@/adapters/billing/payments/report-pdf.ts";
import { PostgresCases } from "@/adapters/billing/payments/cases.ts";
import { billingActivity } from "@/adapters/notifications/billing-activity.ts";
import { RequirePremiumAnalyticsUseCase } from "@futrob/analytics";
import {
  ManageDisputes,
  PaymentsUseCase,
  type PaymentSettings,
  type PlayerStorePort,
  PlayerPlus,
  AssignOrganizationPlanUseCase,
  CancelOrganizationPlanRequestUseCase,
  CheckOrganizationFeatureUseCase,
  ConsumeOrganizationQuotaUseCase,
  GetOrganizationEntitlementsUseCase,
  GetOrganizationPlanUseCase,
  ListOrganizationPlansUseCase,
  ListPendingPlanRequestsUseCase,
  ReleaseOrganizationQuotaUseCase,
  RequestOrganizationPlanUseCase,
  ResolveActorEntitlementsUseCase,
  ResolveOrganizationEntitlementsUseCase,
} from "@futrob/billing";
import type {
  AuthorizationPort,
  ClockPort,
  IdGeneratorPort,
  TransactionPort,
} from "@futrob/shared-kernel";
import type { ActiveCompetitionCount } from "@/adapters/competitions/active-competition-count.query.ts";
import type {
  MembershipRepository,
  OrganizationRepository,
  StaffSeatHoldersPort,
} from "@futrob/organizations";
import type { Pool } from "pg";
import { PendingPlanRequestsQuery } from "@/application/billing/pending-plan-requests.query.ts";
import { OrganizationPlanUsageQuery } from "@/application/billing/organization-plan-usage.query.ts";
import {
  BillingCompetitionPlanLimits,
  BillingAutomaticProviderSyncAccess,
  BillingPerformanceRankingAccess,
  BillingPremiumAnalyticsAccess,
  BillingProviderSyncQuota,
  BillingStaffSeatLimit,
} from "@/adapters/billing/plan-limit.bridges.ts";
import {
  InMemoryPlanCatalog,
  PLAN_CATALOG_CACHE_TTL_MS,
  PostgresPlanCatalog,
} from "@/adapters/billing/plan-catalog.ts";
import {
  InMemoryPlanRequestRepository,
  PostgresPlanRequestRepository,
} from "@/adapters/billing/plan-requests.ts";
import { InMemoryQuotaLedger, PostgresQuotaLedger } from "@/adapters/billing/quota-ledger.ts";
import {
  InMemoryPlanChangeAuditRepository,
  InMemorySubscriptionRepository,
  PostgresPlanChangeAuditRepository,
  PostgresSubscriptionRepository,
} from "@/adapters/billing/subscriptions.ts";

import { PostgresPaymentStore } from "@/adapters/billing/payments/store.ts";
export function createBillingModule(
  pool: Pool | undefined,
  authorization: AuthorizationPort,
  shared: {
    readonly transaction: TransactionPort;
    readonly clock: ClockPort;
    readonly ids: IdGeneratorPort;
    /** Without it the catalog is read on every call. */
    readonly payments?: PaymentSettings;
    readonly mobileStore?: PlayerStorePort;
    readonly cachePlanCatalog?: boolean;
  },
) {
  const deps = { pool, authorization, ...shared };
  const catalog = deps.pool
    ? new PostgresPlanCatalog(
        deps.pool,
        shared.cachePlanCatalog
          ? { cacheTtlMs: PLAN_CATALOG_CACHE_TTL_MS, clock: deps.clock }
          : null,
      )
    : new InMemoryPlanCatalog();
  const subscriptions = deps.pool
    ? new PostgresSubscriptionRepository(deps.pool)
    : new InMemorySubscriptionRepository();
  const audit = deps.pool
    ? new PostgresPlanChangeAuditRepository(deps.pool)
    : new InMemoryPlanChangeAuditRepository();
  const requests = deps.pool
    ? new PostgresPlanRequestRepository(deps.pool)
    : new InMemoryPlanRequestRepository();
  const ledger = deps.pool ? new PostgresQuotaLedger(deps.pool) : new InMemoryQuotaLedger();
  const resolve = new ResolveOrganizationEntitlementsUseCase({
    catalog,
    subscriptions,
    clock: deps.clock,
  });
  const checkFeature = new CheckOrganizationFeatureUseCase(resolve);
  const consumeQuota = new ConsumeOrganizationQuotaUseCase({
    resolve,
    ledger,
    clock: deps.clock,
  });
  const releaseQuota = new ReleaseOrganizationQuotaUseCase(ledger);
  const premiumAnalyticsAccess = new BillingPremiumAnalyticsAccess(resolve);

  const store = pool
    ? new PostgresPaymentStore(pool, (actor) => verifiedActorEmail(pool, actor))
    : undefined;
  return {
    disputes: pool
      ? new ManageDisputes({
          evidencePdf,
          authorization,
          clock: shared.clock,
          settings: shared.payments,
          cases: new PostgresCases(pool, (...args) => billingActivity(pool, ...args)),
        })
      : null,
    payments:
      store && shared.payments
        ? new PaymentsUseCase({
            ...deps,
            settings: shared.payments,
            store,
            subscriptions,
            audit,
            requests,
          })
        : null,
    playerDeps: {
      mobileStore: shared.mobileStore,
      payments: store,
      subscriptions,
      audit,
      clock: deps.clock,
      ids: deps.ids,
      transaction: deps.transaction,
      authorization,
    },
    audit,
    useCases: {
      resolveOrganizationEntitlements: resolve,
      resolveActorEntitlements: new ResolveActorEntitlementsUseCase({
        catalog,
        subscriptions,
        clock: deps.clock,
      }),
      checkFeature,
      consumeQuota,
      releaseQuota,
      listPlans: new ListOrganizationPlansUseCase(catalog),
      getOrganizationPlan: new GetOrganizationPlanUseCase({
        authorization: deps.authorization,
        resolve,
        ledger,
        audit,
        requests,
        clock: deps.clock,
      }),
      getOrganizationEntitlements: new GetOrganizationEntitlementsUseCase({
        authorization: deps.authorization,
        resolve,
      }),
      assignOrganizationPlan: new AssignOrganizationPlanUseCase({
        payments: store,
        authorization: deps.authorization,
        catalog,
        subscriptions,
        audit,
        requests,
        transaction: deps.transaction,
        clock: deps.clock,
        ids: deps.ids,
      }),
      requestOrganizationPlan: new RequestOrganizationPlanUseCase({
        authorization: deps.authorization,
        catalog,
        resolve,
        subscriptions,
        requests,
        transaction: deps.transaction,
        clock: deps.clock,
        ids: deps.ids,
      }),
      cancelOrganizationPlanRequest: new CancelOrganizationPlanRequestUseCase({
        authorization: deps.authorization,
        subscriptions,
        requests,
        transaction: deps.transaction,
        clock: deps.clock,
      }),
      listPendingPlanRequests: new ListPendingPlanRequestsUseCase({
        authorization: deps.authorization,
        requests,
      }),
      /** Gate prepared for analytics use cases; nothing consumes it yet (ADR-0025). */
      requirePremiumAnalytics: new RequirePremiumAnalyticsUseCase(premiumAnalyticsAccess),
    },
    /** Ports each consumer context declared, implemented over billing. */
    planLimits: {
      competitions: new BillingCompetitionPlanLimits(resolve),
      staffSeats: new BillingStaffSeatLimit(resolve),
      providerSyncQuota: new BillingProviderSyncQuota({
        consume: consumeQuota,
        release: releaseQuota,
      }),
      automaticProviderSync: new BillingAutomaticProviderSyncAccess(checkFeature),
      performanceRanking: new BillingPerformanceRankingAccess(checkFeature),
      premiumAnalytics: premiumAnalyticsAccess,
    },
  };
}

export type BillingModule = ReturnType<typeof createBillingModule>;

/** Adds the plan page query, whose counts come from contexts created after billing. */
export function withPlanUsage(
  billing: BillingModule,
  activeCompetitions: ActiveCompetitionCount,
  {
    staffSeatHolders,
    memberships,
    organizations,
  }: {
    readonly memberships: Pick<MembershipRepository, "findByActor">;
    readonly staffSeatHolders: Pick<StaffSeatHoldersPort, "listHolders">;
    readonly organizations: Pick<OrganizationRepository, "getByIds">;
  },
) {
  return {
    ...billing,
    playerPlus: new PlayerPlus({
      ...billing.playerDeps,
      personal: billing.useCases.resolveActorEntitlements,
      organizations: billing.useCases.resolveOrganizationEntitlements,
      async createdAndOrganized(actorId) {
        const ids = (await memberships.findByActor(actorId))
          .filter((m) => m.role === "organizer")
          .map((m) => m.organizationId);
        if (!ids.length) return [];
        return (await organizations.getByIds(ids))
          .filter((o) => o.createdByActorId === actorId)
          .map((o) => o.id);
      },
    }),
    planUsage: new OrganizationPlanUsageQuery({
      plan: billing.useCases.getOrganizationPlan,
      activeCompetitions,
      staffSeatHolders,
    }),
    pendingPlanRequests: new PendingPlanRequestsQuery({
      pending: billing.useCases.listPendingPlanRequests,
      organizations,
    }),
  };
}
