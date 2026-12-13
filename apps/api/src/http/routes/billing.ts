import type { Hono } from "hono";
import {
  playerPlusDetailsSchema,
  assignOrganizationPlanResponseSchema,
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
  setPlayerOptInRoute,
  assignPlayerPlusRoute,
  assignOrganizationPlanRoute,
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
  app.route("/", anonymous);
}

export function registerBillingRoutes(app: Hono, deps: AppDeps): void {
  const { billing } = deps.modules;
  const secured = createServiceOpenApiRouter(deps);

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
