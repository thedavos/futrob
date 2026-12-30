import {
  playerPlusQuerySchema,
  playerPlusDetailsSchema,
  playerPlanSchema,
  playerStoreSchema,
  storeCheckoutCommandSchema,
  storeCheckoutResultSchema,
  playerPaymentCommandSchema,
  playerPaymentResultSchema,
  playerOptInSchema,
  assignPlayerPlusSchema,
  playerAssignmentResultSchema,
} from "@futrob/api-contracts";
import { namedSchema } from "@/http/openapi/named-schema.ts";
import {
  DisputeCommand,
  DisputeResult,
  PaymentCommand,
  PaymentResult,
  AssignOrganizationPlanRequest,
  AssignOrganizationPlanResponse,
  GetOrganizationEntitlementsResponse,
  GetOrganizationPlanResponse,
  ListPlanRequestsResponse,
  ListPublicPlansResponse,
  RequestOrganizationPlanRequest,
  RequestOrganizationPlanResponse,
} from "@/http/openapi/components.ts";
import { defineRoute } from "@/http/openapi/define-route.ts";
import { pathParams } from "@/http/openapi/path-params.ts";

export const listPublicPlansRoute = defineRoute({
  method: "get",
  path: "/public/plans",
  operationId: "listPublicPlans",
  tags: ["billing"],
  summary: "Read the organization plan catalog for the pricing page",
  description:
    "Anonymous. Limits, quotas and features come from the catalog data; `null` means unlimited.",
  public: true,
  success: { status: 200, description: "Plans in upgrade order", schema: ListPublicPlansResponse },
});

export const getOrganizationPlanRoute = defineRoute({
  method: "get",
  path: "/organizations/{organizationId}/billing/plan",
  operationId: "getOrganizationPlan",
  tags: ["billing"],
  summary: "Read the organization's effective plan, quota usage and recent plan changes",
  params: pathParams(["organizationId"]),
  success: { status: 200, description: "Effective plan", schema: GetOrganizationPlanResponse },
  errors: [401, 403, 404],
});

export const getOrganizationEntitlementsRoute = defineRoute({
  method: "get",
  path: "/organizations/{organizationId}/billing/entitlements",
  operationId: "getOrganizationEntitlements",
  tags: ["billing"],
  summary: "Read what the organization's plan includes, for hiding what does not apply",
  params: pathParams(["organizationId"]),
  success: {
    status: 200,
    description: "Entitlements of the effective plan",
    schema: GetOrganizationEntitlementsResponse,
  },
  errors: [401, 403, 404],
});

export const assignOrganizationPlanRoute = defineRoute({
  method: "put",
  path: "/organizations/{organizationId}/billing/plan",
  operationId: "assignOrganizationPlan",
  tags: ["billing"],
  summary: "Assign a plan by hand (platform superuser, Phase 0 without payments)",
  description: "Every change is audited with the previous and new plan and the reason.",
  params: pathParams(["organizationId"]),
  body: AssignOrganizationPlanRequest,
  success: {
    status: 200,
    description: "Stored subscription",
    schema: AssignOrganizationPlanResponse,
  },
  errors: [400, 401, 403, 404],
});

export const requestOrganizationPlanRoute = defineRoute({
  method: "put",
  path: "/organizations/{organizationId}/billing/plan-request",
  operationId: "requestOrganizationPlan",
  tags: ["billing"],
  summary: "Ask for a paid plan (organizer, manual purchase without payments)",
  description:
    "Stores the organization's single open request; repeating it keeps one and asking for another plan replaces it. It never changes the plan: a platform superuser assigns it after billing happens outside the product.",
  params: pathParams(["organizationId"]),
  body: RequestOrganizationPlanRequest,
  success: { status: 200, description: "Open request", schema: RequestOrganizationPlanResponse },
  errors: [400, 401, 403, 404],
});

export const cancelOrganizationPlanRequestRoute = defineRoute({
  method: "delete",
  path: "/organizations/{organizationId}/billing/plan-request",
  operationId: "cancelOrganizationPlanRequest",
  tags: ["billing"],
  summary: "Withdraw the organization's open plan request",
  description: "Succeeds when no request is open.",
  params: pathParams(["organizationId"]),
  success: { status: 204, description: "Request withdrawn or none open" },
  errors: [401, 403, 404],
});

export const listPlanRequestsRoute = defineRoute({
  method: "get",
  path: "/billing/plan-requests",
  operationId: "listPlanRequests",
  tags: ["billing"],
  summary: "List organizations waiting for a plan (platform superuser)",
  success: {
    status: 200,
    description: "Open requests, oldest first",
    schema: ListPlanRequestsResponse,
  },
  errors: [401, 403],
});

const playerPlan = namedSchema("PlayerPlan", playerPlanSchema);
export const openPlayerStoreRoute = defineRoute({
  method: "post",
  path: "/players/me/plan/store",
  operationId: "openPlayerStore",
  tags: ["billing"],
  summary: "Open or refresh the signed-in player's store identity and verified subscription",
  success: {
    status: 200,
    description: "Store customer and purchase eligibility",
    schema: namedSchema("PlayerStore", playerStoreSchema),
  },
  errors: [401, 503],
});
export const storeCheckoutRoute = defineRoute({
  method: "put",
  path: "/players/me/plan/store",
  operationId: "playerStoreCheckout",
  tags: ["billing"],
  summary: "Reserve, renew or release the signed-in player's native checkout",
  body: namedSchema("StoreCheckoutCommand", storeCheckoutCommandSchema),
  success: {
    status: 200,
    description: "Current native checkout reservation",
    schema: namedSchema("StoreCheckoutResult", storeCheckoutResultSchema),
  },
  errors: [400, 401, 409, 503],
});
export const getPlayerPlanRoute = defineRoute({
  method: "get",
  path: "/players/me/plan",
  operationId: "getPlayerPlan",
  tags: ["billing"],
  summary: "Read personal and included Player Plus access",
  success: { status: 200, description: "My plan", schema: playerPlan },
  errors: [401],
});
export const setPlayerOptInRoute = defineRoute({
  method: "put",
  path: "/players/me/plan",
  operationId: "setPlayerOptIn",
  tags: ["billing"],
  summary: "Enable or disable the creator benefit for this account",
  body: namedSchema("PlayerOptIn", playerOptInSchema),
  success: { status: 200, description: "My plan", schema: playerPlan },
  errors: [400, 401, 403],
});
export const getPlayerPlusRoute = defineRoute({
  method: "get",
  path: "/billing/player-plus",
  operationId: "getPlayerPlus",
  tags: ["billing"],
  summary: "Read a personal subscription and its ten most recent changes as platform superuser",
  query: playerPlusQuerySchema,
  success: {
    status: 200,
    description: "Personal subscription and audit",
    schema: namedSchema("PlayerPlusDetails", playerPlusDetailsSchema),
  },
  errors: [400, 401, 403],
});
export const assignPlayerPlusRoute = defineRoute({
  method: "put",
  path: "/billing/player-plus",
  operationId: "assignPlayerPlus",
  tags: ["billing"],
  summary: "Manage a personal subscription as platform superuser",
  body: namedSchema("AssignPlayerPlus", assignPlayerPlusSchema),
  success: {
    status: 200,
    description: "Assignment saved",
    schema: namedSchema("PlayerAssignmentResult", playerAssignmentResultSchema),
  },
  errors: [400, 401, 403],
});

export const playerPaymentRoute = defineRoute({
  method: "post",
  path: "/players/me/plan",
  operationId: "managePlayerPayment",
  tags: ["billing"],
  summary: "Manage my monthly Player Plus checkout and receipts on web",
  body: namedSchema("PlayerPaymentCommand", playerPaymentCommandSchema),
  success: {
    status: 200,
    description: "Personal billing status or checkout result",
    schema: namedSchema("PlayerPaymentResult", playerPaymentResultSchema),
  },
  errors: [400, 401, 403, 409, 503],
});
export const paymentCommandRoute = defineRoute({
  method: "post",
  path: "/organizations/{organizationId}/billing/payments",
  operationId: "manageBillingPayment",
  tags: ["billing"],
  summary: "Organizer web checkout, receipts, synchronization and management",
  params: pathParams(["organizationId"]),
  body: PaymentCommand,
  success: { status: 200, description: "Payment status or session", schema: PaymentResult },
  errors: [400, 401, 403, 409, 503],
});
export const paymentHookRoute = defineRoute({
  method: "post",
  path: "/billing/webhooks/{processor}",
  operationId: "billingPaymentNotification",
  tags: ["billing"],
  summary: "Signed Stripe or Paddle notification (raw JSON)",
  public: true,
  params: pathParams(["processor"]),
  success: { status: 204, description: "Notification accepted" },
  errors: [400, 401, 503],
});

export const disputeRoute = defineRoute({
  method: "post",
  path: "/billing/disputes",
  operationId: "manageBillingDispute",
  tags: ["billing"],
  summary: "Platform superuser dispute register, evidence review and approved submission",
  body: DisputeCommand,
  success: {
    status: 200,
    description: "Dispute register, evidence or action result",
    schema: DisputeResult,
  },
  errors: [400, 401, 403, 409, 503],
});
