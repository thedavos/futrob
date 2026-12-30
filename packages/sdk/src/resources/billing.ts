import {
  playerPlanSchema,
  playerStoreSchema,
  storeCheckoutCommandSchema,
  storeCheckoutResultSchema,
  type StoreCheckoutCommand,
  playerPaymentCommandSchema,
  playerPaymentResultSchema,
  type PlayerPaymentCommandInput,
  playerOptInSchema,
  playerPlusQuerySchema,
  playerPlusDetailsSchema,
  assignPlayerPlusSchema,
  playerAssignmentResultSchema,
  type AssignPlayerPlus,
  assignOrganizationPlanRequestSchema,
  paymentCommandSchema,
  disputeCommandSchema,
  disputeResultSchema,
  type DisputeCommand,
  paymentResultSchema,
  type PaymentCommandInput,
  assignOrganizationPlanResponseSchema,
  getOrganizationEntitlementsResponseSchema,
  getOrganizationPlanResponseSchema,
  listPlanRequestsResponseSchema,
  listPublicPlansResponseSchema,
  requestOrganizationPlanRequestSchema,
  requestOrganizationPlanResponseSchema,
  type AssignOrganizationPlanRequest,
  type AssignOrganizationPlanResponse,
  type GetOrganizationEntitlementsResponse,
  type GetOrganizationPlanResponse,
  type ListPlanRequestsResponse,
  type ListPublicPlansResponse,
  type RequestOrganizationPlanRequest,
  type RequestOrganizationPlanResponse,
} from "@futrob/api-contracts";
import type { HttpClient, RequestOptions } from "../http.ts";
import { apiPath } from "../internal/path.ts";

/** Codes that mean "the plan does not include this" (HTTP 402, ADR-0025). */
export const PLAN_GATED_ERROR_CODES = [
  "billing.quota_exhausted",
  "billing.feature_not_in_plan",
  "competitions.plan_limit_reached",
  "competitions.format_not_in_plan",
  "organizations.staff_limit_reached",
  "game_data.sync_quota_exhausted",
  "statistics.performance_ranking_not_in_plan",
  "analytics.premium_not_in_plan",
] as const;

export type PlanGatedErrorCode = (typeof PLAN_GATED_ERROR_CODES)[number];

export function isPlanGatedErrorCode(code: string): code is PlanGatedErrorCode {
  return PLAN_GATED_ERROR_CODES.some((gated) => gated === code);
}

export function createBillingResource(http: HttpClient) {
  return {
    async dispute(input: DisputeCommand, options: RequestOptions = {}) {
      return http.request({
        path: apiPath("billing", "disputes"),
        method: "POST",
        body: disputeCommandSchema.parse(input),
        options,
        parse: (data) => disputeResultSchema.parse(data),
      });
    },
    async payment(
      organizationId: string,
      input: PaymentCommandInput,
      options: RequestOptions = {},
    ) {
      return http.request({
        path: apiPath("organizations", organizationId, "billing", "payments"),
        method: "POST",
        body: paymentCommandSchema.parse(input),
        options,
        parse: (data) => paymentResultSchema.parse(data),
      });
    },
    async playerPayment(input: PlayerPaymentCommandInput, options: RequestOptions = {}) {
      return http.request({
        path: apiPath("players", "me", "plan"),
        method: "POST",
        body: playerPaymentCommandSchema.parse(input),
        options,
        parse: (data) => playerPaymentResultSchema.parse(data),
      });
    },
    async openPlayerStore(options: RequestOptions = {}) {
      return http.request({
        path: apiPath("players", "me", "plan", "store"),
        method: "POST",
        options,
        parse: (data) => playerStoreSchema.parse(data),
      });
    },
    async playerStoreCheckout(input: StoreCheckoutCommand, options: RequestOptions = {}) {
      return http.request({
        path: apiPath("players", "me", "plan", "store"),
        method: "PUT",
        body: storeCheckoutCommandSchema.parse(input),
        options,
        parse: (data) => storeCheckoutResultSchema.parse(data),
      });
    },
    async getPlayerPlan(options: RequestOptions = {}) {
      return http.request({
        path: apiPath("players", "me", "plan"),
        method: "GET",
        options,
        parse: (data) => playerPlanSchema.parse(data),
      });
    },
    async setPlayerOptIn(enabled: boolean, options: RequestOptions = {}) {
      return http.request({
        path: apiPath("players", "me", "plan"),
        method: "PUT",
        body: playerOptInSchema.parse({ enabled }),
        options,
        parse: (data) => playerPlanSchema.parse(data),
      });
    },
    async getPlayerPlus(actorId: string, options: RequestOptions = {}) {
      const parameters = new URLSearchParams(playerPlusQuerySchema.parse({ actorId }));
      return http.request({
        path: `${apiPath("billing", "player-plus")}?${parameters}`,
        method: "GET",
        options,
        parse: (data) => playerPlusDetailsSchema.parse(data),
      });
    },
    async assignPlayerPlus(input: AssignPlayerPlus, options: RequestOptions = {}) {
      return http.request({
        path: apiPath("billing", "player-plus"),
        method: "PUT",
        body: assignPlayerPlusSchema.parse(input),
        options,
        parse: (data) => playerAssignmentResultSchema.parse(data),
      });
    },
    /** Anonymous pricing catalog; works on a client without `getAccessToken`. */
    async listPublicPlans(options: RequestOptions = {}): Promise<ListPublicPlansResponse> {
      return http.request({
        path: apiPath("public", "plans"),
        method: "GET",
        options,
        parse: (data) => listPublicPlansResponseSchema.parse(data),
      });
    },
    async getOrganizationPlan(
      organizationId: string,
      options: RequestOptions = {},
    ): Promise<GetOrganizationPlanResponse> {
      return http.request({
        path: apiPath("organizations", organizationId, "billing", "plan"),
        method: "GET",
        options,
        parse: (data) => getOrganizationPlanResponseSchema.parse(data),
      });
    },
    async getOrganizationEntitlements(
      organizationId: string,
      options: RequestOptions = {},
    ): Promise<GetOrganizationEntitlementsResponse> {
      return http.request({
        path: apiPath("organizations", organizationId, "billing", "entitlements"),
        method: "GET",
        options,
        parse: (data) => getOrganizationEntitlementsResponseSchema.parse(data),
      });
    },
    /** Platform superuser only; every change is audited. */
    async assignOrganizationPlan(
      organizationId: string,
      input: AssignOrganizationPlanRequest,
      options: RequestOptions = {},
    ): Promise<AssignOrganizationPlanResponse> {
      return http.request({
        path: apiPath("organizations", organizationId, "billing", "plan"),
        method: "PUT",
        body: assignOrganizationPlanRequestSchema.parse(input),
        options,
        parse: (data) => assignOrganizationPlanResponseSchema.parse(data),
      });
    },
    /** Organizer: ask for a paid plan. Never changes the plan; a superuser assigns it. */
    async requestOrganizationPlan(
      organizationId: string,
      input: RequestOrganizationPlanRequest,
      options: RequestOptions = {},
    ): Promise<RequestOrganizationPlanResponse> {
      return http.request({
        path: apiPath("organizations", organizationId, "billing", "plan-request"),
        method: "PUT",
        body: requestOrganizationPlanRequestSchema.parse(input),
        options,
        parse: (data) => requestOrganizationPlanResponseSchema.parse(data),
      });
    },
    /** Organizer: withdraw the open request; succeeds when none is open. */
    async cancelOrganizationPlanRequest(
      organizationId: string,
      options: RequestOptions = {},
    ): Promise<void> {
      return http.request({
        path: apiPath("organizations", organizationId, "billing", "plan-request"),
        method: "DELETE",
        options,
        parse: () => undefined,
      });
    },
    /** Platform superuser only: organizations waiting for a plan, oldest first. */
    async listPlanRequests(options: RequestOptions = {}): Promise<ListPlanRequestsResponse> {
      return http.request({
        path: apiPath("billing", "plan-requests"),
        method: "GET",
        options,
        parse: (data) => listPlanRequestsResponseSchema.parse(data),
      });
    },
  };
}

export type BillingResource = ReturnType<typeof createBillingResource>;
