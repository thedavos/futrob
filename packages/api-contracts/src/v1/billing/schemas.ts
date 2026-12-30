import { z } from "zod";

/** Billing wire contract (ADR-0025). `null` limits and amounts mean unlimited. */
export const organizationPlanKeySchema = z.enum(["free", "pro", "league"]);
export type OrganizationPlanKey = z.infer<typeof organizationPlanKeySchema>;

const planLimitSchema = z.number().int().nonnegative().nullable();

export const organizationEntitlementsSchema = z
  .object({
    limits: z
      .object({
        activeCompetitions: planLimitSchema,
        teamsPerCompetition: planLimitSchema,
        staffMembers: planLimitSchema,
      })
      .strict(),
    quotas: z
      .object({
        provider_sync_jobs: z
          .object({
            amount: planLimitSchema,
            period: z.literal("calendar_month_utc"),
            fairUse: z.boolean(),
          })
          .strict(),
      })
      .strict(),
    features: z
      .object({
        competitionFormats: z.array(z.string()),
        automaticProviderSync: z.boolean(),
        priorityProviderSync: z.boolean(),
        performanceRanking: z.boolean(),
        premiumAnalytics: z.boolean(),
        organizerAnalytics: z.enum(["none", "basic", "full"]),
        portalBranding: z.enum(["futrob", "logo_colors", "advanced"]),
        notificationChannels: z.array(z.enum(["web", "email", "announcements"])),
      })
      .strict(),
  })
  .strict();
export type OrganizationEntitlements = z.infer<typeof organizationEntitlementsSchema>;

export const organizationPlanSchema = z
  .object({
    key: organizationPlanKeySchema,
    version: z.number().int().positive(),
    entitlements: organizationEntitlementsSchema,
  })
  .strict();
export type OrganizationPlan = z.infer<typeof organizationPlanSchema>;

export const subscriptionStateSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("active") }).strict(),
  z.object({ status: z.literal("trialing"), trialEndsAt: z.iso.datetime() }).strict(),
  z.object({ status: z.literal("past_due"), pastDueSince: z.iso.datetime() }).strict(),
  z.object({ status: z.literal("canceled"), canceledAt: z.iso.datetime() }).strict(),
]);
export type SubscriptionState = z.infer<typeof subscriptionStateSchema>;

export const organizationSubscriptionSchema = z
  .object({
    planKey: organizationPlanKeySchema,
    state: subscriptionStateSchema,
    updatedAt: z.iso.datetime(),
  })
  .strict();

export const quotaUsageSchema = z
  .object({
    quota: z.literal("provider_sync_jobs"),
    used: z.number().int().nonnegative(),
    limit: planLimitSchema,
    fairUse: z.boolean(),
    periodKey: z.string().regex(/^\d{4}-\d{2}$/),
    resetsAt: z.iso.datetime(),
  })
  .strict();
export type QuotaUsage = z.infer<typeof quotaUsageSchema>;

const planChangeSnapshotSchema = z
  .object({ planKey: z.string(), state: subscriptionStateSchema })
  .strict();

export const planChangeSchema = z
  .object({
    id: z.string(),
    changedByActorId: z.string(),
    before: planChangeSnapshotSchema.nullable(),
    after: planChangeSnapshotSchema,
    reason: z.string(),
    occurredAt: z.iso.datetime(),
  })
  .strict();
export type PlanChange = z.infer<typeof planChangeSchema>;

/** Paid plans an organizer can ask for; `free` is never purchased. */
export const requestablePlanKeySchema = z.enum(["pro", "league"]);
export type RequestablePlanKey = z.infer<typeof requestablePlanKeySchema>;

export const organizationPlanRequestSchema = z
  .object({
    planKey: requestablePlanKeySchema,
    requestedAt: z.iso.datetime(),
  })
  .strict();

export const getOrganizationPlanResponseSchema = z
  .object({
    organizationId: z.string(),
    plan: organizationPlanSchema,
    /** `fallback` when no live subscription grants a plan and free applies. */
    source: z.enum(["subscription", "fallback"]),
    subscription: organizationSubscriptionSchema.nullable(),
    quotas: z.array(quotaUsageSchema),
    /** Current counts against the plan's limits. */
    usage: z
      .object({
        activeCompetitions: z.number().int().nonnegative(),
        staffMembers: z.number().int().nonnegative(),
      })
      .strict(),
    recentChanges: z.array(planChangeSchema),
    /** The organization's open request for a paid plan; the plan above is unchanged by it. */
    pendingRequest: organizationPlanRequestSchema.nullable(),
  })
  .strict();
export type GetOrganizationPlanResponse = z.infer<typeof getOrganizationPlanResponseSchema>;

export const getOrganizationEntitlementsResponseSchema = z
  .object({
    organizationId: z.string(),
    planKey: organizationPlanKeySchema,
    entitlements: organizationEntitlementsSchema,
  })
  .strict();
export type GetOrganizationEntitlementsResponse = z.infer<
  typeof getOrganizationEntitlementsResponseSchema
>;

export const requestedSubscriptionStateSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("active") }).strict(),
  z.object({ status: z.literal("trialing"), trialEndsAt: z.iso.datetime() }).strict(),
  z.object({ status: z.literal("past_due") }).strict(),
  z.object({ status: z.literal("canceled") }).strict(),
]);

export const assignOrganizationPlanRequestSchema = z
  .object({
    planKey: organizationPlanKeySchema,
    state: requestedSubscriptionStateSchema,
    reason: z.string().trim().min(1).max(500),
  })
  .strict();
export type AssignOrganizationPlanRequest = z.infer<typeof assignOrganizationPlanRequestSchema>;

export const assignOrganizationPlanResponseSchema = z
  .object({
    organizationId: z.string(),
    subscription: organizationSubscriptionSchema,
  })
  .strict();
export type AssignOrganizationPlanResponse = z.infer<typeof assignOrganizationPlanResponseSchema>;

export const listPublicPlansResponseSchema = z
  .object({ plans: z.array(organizationPlanSchema) })
  .strict();
export type ListPublicPlansResponse = z.infer<typeof listPublicPlansResponseSchema>;

export const requestOrganizationPlanRequestSchema = z
  .object({ planKey: requestablePlanKeySchema })
  .strict();
export type RequestOrganizationPlanRequest = z.infer<typeof requestOrganizationPlanRequestSchema>;

export const requestOrganizationPlanResponseSchema = z
  .object({ organizationId: z.string(), request: organizationPlanRequestSchema })
  .strict();
export type RequestOrganizationPlanResponse = z.infer<typeof requestOrganizationPlanResponseSchema>;

/** Superuser queue: organizations waiting for a plan to be assigned. */
export const listPlanRequestsResponseSchema = z
  .object({
    requests: z.array(
      z
        .object({
          organizationId: z.string(),
          organizationName: z.string(),
          planKey: requestablePlanKeySchema,
          requestedAt: z.iso.datetime(),
        })
        .strict(),
    ),
  })
  .strict();
export type ListPlanRequestsResponse = z.infer<typeof listPlanRequestsResponseSchema>;

const country = z.string().regex(/^[A-Z]{2}$/);
const orderId = z.string().min(1).max(128);
const hostedUrl = z.url({ protocol: /^https$/ }).nullable();
const readPayment = z.strictObject({ action: z.literal("status"), country });
const checkout = z.strictObject({
  action: z.literal("checkout"),
  accepted: z.literal(true),
  locale: z.enum(["es", "en"]),
  version: z.string().max(32),
  clientIp: z.union([z.ipv4(), z.ipv6()]).optional(),
  userAgent: z.string().max(384).optional(),
  country,
  plan: requestablePlanKeySchema,
  card: z
    .strictObject({
      accepted: z.literal(true),
      token: z
        .string()
        .regex(/^tkn_(test|live)_[A-Za-z0-9]+$/)
        .max(128),
      email: z.email().max(254),
      first_name: z.string().trim().min(2).max(50),
      last_name: z.string().trim().min(2).max(50),
      address: z.string().trim().min(5).max(100),
      address_city: z.string().trim().min(2).max(50),
      phone_number: z.string().regex(/^\d{6,15}$/),
    })
    .optional(),
});
const orderActions = [
  z.strictObject({ action: z.literal("portal"), orderId }),
  z.strictObject({ action: z.literal("cancel"), orderId }),
  z.strictObject({ action: z.literal("refresh"), orderId }),
] as const;
export const paymentCommandSchema = z.discriminatedUnion("action", [
  readPayment,
  checkout,
  ...orderActions,
]);
export const playerPaymentCommandSchema = z.discriminatedUnion("action", [
  readPayment,
  checkout.extend({ plan: z.literal("player_premium") }),
  ...orderActions,
]);
const paymentOrder = z.strictObject({
  id: orderId,
  plan: requestablePlanKeySchema,
  phase: z.enum(["creating", "pending", "active", "past_due", "closed"]),
  ending: z.boolean(),
  paidUntil: z.iso.datetime().nullable(),
  canManage: z.boolean(),
  canCancel: z.boolean(),
  url: hostedUrl,
});
export const paymentStatusSchema = z.strictObject({
  enabled: z.boolean(),
  contactVerified: z.boolean().optional(),
  provider: z.enum(["stripe", "paddle", "culqi"]).nullable(),
  publicKey: z.string().nullable(),
  order: paymentOrder.nullable(),
  receipts: z.array(
    z.strictObject({
      reference: z.string(),
      amount: z.number().int(),
      currency: z.string(),
      paidAt: z.iso.datetime(),
    }),
  ),
});
export const playerPaymentStatusSchema = paymentStatusSchema.extend({
  order: paymentOrder.extend({ plan: z.literal("player_premium") }).nullable(),
});
export const playerPaymentResultSchema = z.union([
  playerPaymentStatusSchema,
  z.strictObject({ url: hostedUrl }),
]);
export type PlayerPaymentCommandInput = z.infer<typeof playerPaymentCommandSchema>;
export type PlayerPaymentStatus = z.infer<typeof playerPaymentStatusSchema>;
export const paymentResultSchema = z.union([
  paymentStatusSchema,
  z.strictObject({ url: hostedUrl }),
]);
export type PaymentCommandInput = z.infer<typeof paymentCommandSchema>;
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;

const caseKey = {
  provider: z.enum(["stripe", "paddle", "culqi"]),
  externalId: z.string().regex(/^[\w-]{1,128}$/),
};
const caseState = z.enum(["open", "review", "won", "lost", "closed"]);
const caseAmount = {
  currency: z.string().regex(/^[A-Z]{3}$/),
  amount: z.number().int().nonnegative(),
};
export const disputeCommandSchema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("list"), offset: z.number().int().nonnegative().default(0) }),
  z.strictObject({ action: z.literal("report"), ...caseKey }),
  z.strictObject({ action: z.literal("pdf"), ...caseKey }),
  z.strictObject({
    action: z.literal("submit"),
    ...caseKey,
    approved: z.literal(true),
    digest: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  z.strictObject({
    action: z.literal("record"),
    ...caseKey,
    ...caseAmount,
    reference: z.string().trim().min(1).max(150),
    reason: z.string().trim().min(1).max(300),
    status: z.union([caseState, z.literal("refund")]),
    deadline: z.iso.datetime().optional(),
  }),
  z.strictObject({
    action: z.literal("note"),
    ...caseKey,
    detail: z.string().trim().min(1).max(1000),
  }),
]);
export const disputeRowSchema = z.strictObject({
  ...caseKey,
  ...caseAmount,
  reason: z.string(),
  status: caseState,
  deadline: z.iso.datetime().nullable(),
  reference: z.string().nullable(),
  submitted: z.boolean(),
  recorded: z.iso.datetime(),
});
export const disputeResultSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("list"), cases: z.array(disputeRowSchema), more: z.boolean() }),
  z.strictObject({
    kind: z.literal("report"),
    text: z.string(),
    digest: z.string(),
    canSubmit: z.boolean(),
    recommendation: z.enum(["review", "refunded", "defend", "resolved"]),
  }),
  z.strictObject({ kind: z.literal("pdf"), base64: z.string() }),
  z.strictObject({ kind: z.literal("saved") }),
]);
export type DisputeCommand = z.infer<typeof disputeCommandSchema>;
export type DisputeRow = z.infer<typeof disputeRowSchema>;
export type DisputeResult = z.infer<typeof disputeResultSchema>;
const pausedStoreSchema = z.enum(["play_store", "app_store", "customer_center"]).optional();
const reservationId = z.string().min(1).max(160);
export const storeCheckoutCommandSchema = z.union([
  z.strictObject({ action: z.literal("reserve"), attemptId: z.uuidv4().optional() }),
  z.strictObject({ action: z.enum(["renew", "release"]), reservationId }),
]);
export type StoreCheckoutCommand = z.infer<typeof storeCheckoutCommandSchema>;
export const storeCheckoutResultSchema = z.strictObject({
  reservationId: reservationId.nullable(),
});
export const playerStoreSchema = z.strictObject({
  appUserId: z.string().min(1),
  sandbox: z.boolean(),
  active: z.boolean(),
  canPurchase: z.boolean(),
  pausedStore: pausedStoreSchema,
});
export type PlayerStore = z.infer<typeof playerStoreSchema>;

export const playerPlanSchema = z
  .object({
    personal: z.boolean(),
    pausedStore: pausedStoreSchema,
    eligible: z.boolean(),
    optedIn: z.boolean(),
    active: z.boolean(),
  })
  .strict();
export type PlayerPlan = z.infer<typeof playerPlanSchema>;
export const playerOptInSchema = z.object({ enabled: z.boolean() }).strict();
export const playerPlusQuerySchema = z
  .object({ actorId: z.string().trim().min(1).max(160) })
  .strict();
export const playerPlusDetailsSchema = z
  .object({
    state: subscriptionStateSchema.nullable(),
    personal: z.boolean(),
    recentChanges: z.array(planChangeSchema),
  })
  .strict();
export const assignPlayerPlusSchema = playerPlusQuerySchema
  .extend({
    state: z.object({ status: z.enum(["active", "past_due", "canceled"]) }).strict(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();
export type AssignPlayerPlus = z.infer<typeof assignPlayerPlusSchema>;
export const playerAssignmentResultSchema = z.object({ saved: z.literal(true) });
