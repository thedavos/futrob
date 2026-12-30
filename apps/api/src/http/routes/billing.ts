import {
  PaymentProviderUnavailable,
  BillingForbidden,
  CheckoutDeclined,
  InvalidSubscription,
} from "@futrob/billing";
import { bodyLimit } from "hono/body-limit";
import type { Hono } from "hono";
import {
  playerPlusDetailsSchema,
  playerStoreSchema,
  assignOrganizationPlanResponseSchema,
  paymentResultSchema,
  playerPaymentResultSchema,
  disputeResultSchema,
  getOrganizationEntitlementsResponseSchema,
  getOrganizationPlanResponseSchema,
  listPlanRequestsResponseSchema,
  listPublicPlansResponseSchema,
  requestOrganizationPlanResponseSchema,
} from "@futrob/api-contracts";
import type { OrganizationSubscription, RequestedSubscriptionState } from "@futrob/billing";
import { asActorId, asOrganizationId } from "@futrob/shared-kernel";
import type { AppDeps } from "@/app.ts";
import { failureToHttp } from "@/http/errors.ts";
import {
  planChangeDto,
  stateDto,
  organizationPlanDto,
  planRequestDto,
  subscriptionDto,
} from "@/http/mappers/billing.ts";
import { createOpenApiRouter, createServiceOpenApiRouter } from "@/http/openapi/router.ts";
import {
  getPlayerPlusRoute,
  getPlayerPlanRoute,
  openPlayerStoreRoute,
  storeCheckoutRoute,
  setPlayerOptInRoute,
  assignPlayerPlusRoute,
  assignOrganizationPlanRoute,
  paymentCommandRoute,
  playerPaymentRoute,
  disputeRoute,
  paymentHookRoute,
  cancelOrganizationPlanRequestRoute,
  getOrganizationEntitlementsRoute,
  getOrganizationPlanRoute,
  listPlanRequestsRoute,
  listPublicPlansRoute,
  requestOrganizationPlanRoute,
} from "@/http/openapi/routes/billing.ts";
import { jsonResponse, publicJsonResponse } from "@/utils/http-response.ts";

/** Anonymous pricing catalog; registered beside the public portal, before service auth. */
export function registerPublicBillingRoutes(app: Hono, deps: AppDeps): void {
  const anonymous = createOpenApiRouter();
  anonymous.openapi(listPublicPlansRoute, async () => {
    const plans = await deps.modules.billing.useCases.listPlans.execute();
    return publicJsonResponse(
      listPublicPlansResponseSchema.parse({
        plans: plans.map(({ key, version, entitlements }) => ({ key, version, entitlements })),
      }),
    );
  });
  anonymous.use("/billing/webhooks/:processor", bodyLimit({ maxSize: 512 * 1024 }));
  anonymous.openapi(paymentHookRoute, async (c) => {
    const { processor } = c.req.valid("param");
    const payments = deps.modules.billing.payments;
    if (!payments || !(processor === "stripe" || processor === "paddle"))
      return failureToHttp({ code: "billing.forbidden" }, 401);
    const signature = c.req.header(processor + "-signature");
    if (!signature) return failureToHttp({ code: "billing.forbidden" }, 401);
    try {
      if (!(await payments.notify(processor, await c.req.text(), signature)))
        return failureToHttp({ code: "billing.forbidden" }, 401);
      return new Response(null, { status: 204 });
    } catch {
      return failureToHttp({ code: "billing.payment_provider_unavailable" }, 503);
    }
  });
  app.route("/", anonymous);
}

export function registerBillingRoutes(app: Hono, deps: AppDeps): void {
  const { billing } = deps.modules;
  const secured = createServiceOpenApiRouter(deps);

  secured.openapi(disputeRoute, async (c) => {
    if (c.get("authMode") !== "bff") return failureToHttp({ code: "billing.forbidden" }, 403);
    if (!billing.disputes)
      return failureToHttp({ code: "billing.payment_provider_unavailable" }, 503);
    try {
      const response = await billing.disputes.execute(c.get("actorId"), c.req.valid("json"));
      return jsonResponse(disputeResultSchema.parse(response));
    } catch (error) {
      if (error instanceof BillingForbidden) return failureToHttp(error, 403);
      if (error instanceof InvalidSubscription) return failureToHttp(error, 409);
      return failureToHttp({ code: "billing.payment_provider_unavailable" }, 503);
    }
  });
  secured.openapi(paymentCommandRoute, async (c) => {
    const input = c.req.valid("json");
    if (c.get("authMode") !== "bff") return failureToHttp({ code: "billing.forbidden" }, 403);
    if (!billing.payments) {
      if (input.action === "status")
        return jsonResponse({
          enabled: false,
          provider: null,
          publicKey: null,
          order: null,
          receipts: [],
        });
      return failureToHttp({ code: "billing.payment_provider_unavailable" }, 503);
    }
    try {
      const output = await billing.payments.execute(
        c.get("actorId"),
        asOrganizationId(c.req.valid("param").organizationId),
        input,
      );
      return jsonResponse(paymentResultSchema.parse(output));
    } catch (error) {
      if (error instanceof BillingForbidden) return failureToHttp(error, 403);
      if (error instanceof InvalidSubscription) return failureToHttp(error, 409);
      if (error instanceof CheckoutDeclined) return failureToHttp(error, 400);
      return failureToHttp({ code: "billing.payment_provider_unavailable" }, 503);
    }
  });
  secured.openapi(playerPaymentRoute, async (c) => {
    if (c.get("authMode") !== "bff") return failureToHttp({ code: "billing.forbidden" }, 403);
    const actorId = c.get("actorId");
    const input = c.req.valid("json");
    try {
      if (!billing.payments) {
        if (input.action === "status")
          return jsonResponse(
            playerPaymentResultSchema.parse({
              enabled: false,
              provider: null,
              publicKey: null,
              order: null,
              receipts: [],
            }),
          );
        return failureToHttp({ code: "billing.payment_provider_unavailable" }, 503);
      }
      const result = await billing.payments.executePersonal(actorId, input);
      return jsonResponse(playerPaymentResultSchema.parse(result));
    } catch (error) {
      if (error instanceof InvalidSubscription) return failureToHttp(error, 409);
      if (error instanceof CheckoutDeclined) return failureToHttp(error, 400);
      return failureToHttp({ code: "billing.payment_provider_unavailable" }, 503);
    }
  });
  secured.openapi(openPlayerStoreRoute, async (c) => {
    try {
      const actorId = c.get("actorId");
      const account = await deps.modules.accountDeletion.accounts.findState(actorId);
      const store = await billing.playerPlus.openStore(actorId, account.kind === "active");
      if (store) return jsonResponse(playerStoreSchema.parse(store));
    } catch (cause) {
      if (!(cause instanceof PaymentProviderUnavailable)) throw cause;
    }
    return failureToHttp({ code: "billing.payment_provider_unavailable" }, 503);
  });
  secured.openapi(storeCheckoutRoute, async (c) => {
    try {
      const actorId = c.get("actorId");
      const account = await deps.modules.accountDeletion.accounts.findState(actorId);
      const result = await billing.playerPlus.storeCheckout(
        actorId,
        account.kind === "active",
        c.req.valid("json"),
      );
      return result
        ? jsonResponse(result)
        : failureToHttp({ code: "billing.invalid_subscription" }, 409);
    } catch (cause) {
      if (!(cause instanceof PaymentProviderUnavailable)) throw cause;
      return failureToHttp({ code: "billing.payment_provider_unavailable" }, 503);
    }
  });
  secured.openapi(getPlayerPlanRoute, async (c) =>
    jsonResponse(await billing.playerPlus.read(c.get("actorId"))),
  );
  secured.openapi(setPlayerOptInRoute, async (c) => {
    const result = await billing.playerPlus.setOptIn(c.get("actorId"), c.req.valid("json").enabled);
    return result.isOk() ? jsonResponse(result.value) : failureToHttp(result.error);
  });
  secured.openapi(getPlayerPlusRoute, async (c) => {
    const result = await billing.playerPlus.inspect(
      c.get("actorId"),
      asActorId(c.req.valid("query").actorId),
    );
    if (result.isErr()) return failureToHttp(result.error);
    const { state, personal, recentChanges } = result.value;
    return jsonResponse(
      playerPlusDetailsSchema.parse({
        state: state ? stateDto(state) : null,
        personal,
        recentChanges: recentChanges.map(planChangeDto),
      }),
    );
  });
  secured.openapi(assignPlayerPlusRoute, async (c) => {
    const { actorId, state, reason } = c.req.valid("json");
    const result = await billing.playerPlus.assign(
      c.get("actorId"),
      asActorId(actorId),
      state,
      reason,
    );
    return result.isOk() ? jsonResponse({ saved: true }) : failureToHttp(result.error);
  });

  secured.openapi(getOrganizationPlanRoute, async (c) => {
    const result = await billing.planUsage.execute({
      actorId: c.get("actorId"),
      organizationId: asOrganizationId(c.req.valid("param").organizationId),
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(getOrganizationPlanResponseSchema.parse(organizationPlanDto(result.value)));
  });

  secured.openapi(getOrganizationEntitlementsRoute, async (c) => {
    const result = await billing.useCases.getOrganizationEntitlements.execute({
      actorId: c.get("actorId"),
      organizationId: asOrganizationId(c.req.valid("param").organizationId),
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(getOrganizationEntitlementsResponseSchema.parse(result.value));
  });

  secured.openapi(assignOrganizationPlanRoute, async (c) => {
    const organizationId = asOrganizationId(c.req.valid("param").organizationId);
    const body = c.req.valid("json");
    const state: RequestedSubscriptionState =
      body.state.status === "trialing"
        ? { status: "trialing", trialEndsAt: new Date(body.state.trialEndsAt) }
        : body.state;
    const result = await billing.useCases.assignOrganizationPlan.execute({
      actorId: c.get("actorId"),
      organizationId,
      planKey: body.planKey,
      state,
      reason: body.reason,
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(assignedDto(organizationId, result.value));
  });

  secured.openapi(requestOrganizationPlanRoute, async (c) => {
    const organizationId = asOrganizationId(c.req.valid("param").organizationId);
    const result = await billing.useCases.requestOrganizationPlan.execute({
      actorId: c.get("actorId"),
      organizationId,
      planKey: c.req.valid("json").planKey,
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(
      requestOrganizationPlanResponseSchema.parse({
        organizationId,
        request: planRequestDto(result.value),
      }),
    );
  });

  secured.openapi(cancelOrganizationPlanRequestRoute, async (c) => {
    const result = await billing.useCases.cancelOrganizationPlanRequest.execute({
      actorId: c.get("actorId"),
      organizationId: asOrganizationId(c.req.valid("param").organizationId),
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return new Response(null, { status: 204 });
  });

  secured.openapi(listPlanRequestsRoute, async (c) => {
    const result = await billing.pendingPlanRequests.execute({ actorId: c.get("actorId") });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(
      listPlanRequestsResponseSchema.parse({
        requests: result.value.map(({ request, organizationName }) => ({
          organizationId: request.organizationId,
          organizationName,
          ...planRequestDto(request),
        })),
      }),
    );
  });

  app.route("/", secured);
}

function assignedDto(organizationId: string, subscription: OrganizationSubscription) {
  return assignOrganizationPlanResponseSchema.parse({
    organizationId,
    subscription: subscriptionDto(subscription),
  });
}
