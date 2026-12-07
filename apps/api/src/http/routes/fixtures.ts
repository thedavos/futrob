import {
  fixturePlanSchema,
  getCurrentCompetitionFixtureResponseSchema,
  previewCompetitionFixtureResponseSchema,
  type GenerateCompetitionFixtureRequest,
} from "@futrob/api-contracts";
import {
  asCompetitionId,
  asEncounterId,
  asOrganizationId,
  asTeamId,
  type ActorId,
} from "@futrob/shared-kernel";
import type { Hono } from "hono";
import type { AppDeps } from "@/app.ts";
import { currentRequestCorrelation } from "@/context/request-correlation.ts";
import { failureToHttp } from "@/http/errors.ts";
import { fixturePlanDto } from "@/http/mappers/fixture.ts";
import { createServiceOpenApiRouter } from "@/http/openapi/router.ts";
import {
  closeSwissRoundRoute,
  editFixtureEncounterRoute,
  withdrawSwissTeamRoute,
  generateCompetitionFixtureRoute,
  getCompetitionFixtureRoute,
  getCurrentCompetitionFixtureRoute,
  previewCompetitionFixtureRoute,
  resolveFixtureTieRoute,
} from "@/http/openapi/routes/fixtures.ts";
import { jsonResponse } from "@/utils/http-response.ts";

export function registerFixtureRoutes(app: Hono, deps: AppDeps): void {
  const secured = createServiceOpenApiRouter(deps);

  secured.openapi(generateCompetitionFixtureRoute, async (c) => {
    const result = await deps.modules.audit.commands.generateFixture.execute(
      generationInput(c.get("actorId"), c.req.valid("param"), c.req.valid("json")),
    );
    if (result.isErr()) return failureToHttp(result.error);
    return jsonResponse(fixturePlanSchema.parse(fixturePlanDto(result.value)));
  });

  secured.openapi(previewCompetitionFixtureRoute, async (c) => {
    const result = await deps.modules.previewCompetitionFixture.execute(
      generationInput(c.get("actorId"), c.req.valid("param"), c.req.valid("json")),
    );
    if (result.isErr()) return failureToHttp(result.error);
    return jsonResponse(
      previewCompetitionFixtureResponseSchema.parse({
        fixture: fixturePlanDto(result.value.fixture),
        teams: result.value.teams,
      }),
    );
  });

  secured.openapi(getCurrentCompetitionFixtureRoute, async (c) => {
    const params = c.req.valid("param");
    const result = await deps.modules.getCurrentCompetitionFixture.execute({
      actorId: c.get("actorId"),
      organizationId: asOrganizationId(params.organizationId),
      competitionId: asCompetitionId(params.competitionId),
    });
    if (result.isErr()) return failureToHttp(result.error);
    return jsonResponse(
      getCurrentCompetitionFixtureResponseSchema.parse({
        fixture: result.value.fixture ? fixturePlanDto(result.value.fixture) : null,
        teams: result.value.teams,
      }),
    );
  });

  secured.openapi(getCompetitionFixtureRoute, async (c) => {
    const params = c.req.valid("param");
    const result = await deps.modules.scheduling.getFixture.execute({
      actorId: c.get("actorId"),
      organizationId: asOrganizationId(params.organizationId),
      competitionId: asCompetitionId(params.competitionId),
      fixturePlanId: params.fixturePlanId,
    });
    if (result.isErr()) return failureToHttp(result.error);
    return jsonResponse(fixturePlanSchema.parse(fixturePlanDto(result.value)));
  });

  secured.openapi(editFixtureEncounterRoute, async (c) => {
    const parsed = c.req.valid("json");
    const params = c.req.valid("param");
    const result = await deps.modules.scheduling.editFixtureEncounter.execute({
      actorId: c.get("actorId"),
      organizationId: asOrganizationId(params.organizationId),
      competitionId: asCompetitionId(params.competitionId),
      fixturePlanId: params.fixturePlanId,
      encounterId: asEncounterId(params.encounterId),
      reason: parsed.reason,
      requestId: parsed.requestId ?? currentRequestCorrelation()?.requestId ?? crypto.randomUUID(),
      scheduledStartAt: parsed.scheduledStartAt ? new Date(parsed.scheduledStartAt) : undefined,
      homeTeamId: parsed.homeTeamId && parsed.awayTeamId ? asTeamId(parsed.homeTeamId) : undefined,
      awayTeamId: parsed.homeTeamId && parsed.awayTeamId ? asTeamId(parsed.awayTeamId) : undefined,
    });
    if (result.isErr()) return failureToHttp(result.error);
    return jsonResponse(fixturePlanSchema.parse(fixturePlanDto(result.value)));
  });

  secured.openapi(withdrawSwissTeamRoute, async (c) => {
    const parsed = c.req.valid("json");
    const params = c.req.valid("param");
    const result = await deps.modules.swissRoundCommands.withdraw.execute({
      actorId: c.get("actorId"),
      organizationId: asOrganizationId(params.organizationId),
      competitionId: asCompetitionId(params.competitionId),
      fixturePlanId: params.fixturePlanId,
      teamId: asTeamId(parsed.teamId),
      reason: parsed.reason,
      requestId: parsed.requestId ?? currentRequestCorrelation()?.requestId ?? crypto.randomUUID(),
    });
    if (result.isErr()) return failureToHttp(result.error);
    return jsonResponse(fixturePlanSchema.parse(fixturePlanDto(result.value)));
  });

  secured.openapi(closeSwissRoundRoute, async (c) => {
    const parsed = c.req.valid("json");
    const params = c.req.valid("param");
    const result = await deps.modules.swissRoundCommands.closeRound.execute({
      actorId: c.get("actorId"),
      organizationId: asOrganizationId(params.organizationId),
      competitionId: asCompetitionId(params.competitionId),
      fixturePlanId: params.fixturePlanId,
      // A number no round has falls out as scheduling.swiss_round_not_current.
      roundNumber: Number(params.roundNumber),
      reason: parsed.reason,
      requestId: parsed.requestId ?? currentRequestCorrelation()?.requestId ?? crypto.randomUUID(),
    });
    if (result.isErr()) return failureToHttp(result.error);
    return jsonResponse(fixturePlanSchema.parse(fixturePlanDto(result.value)));
  });

  secured.openapi(resolveFixtureTieRoute, async (c) => {
    const parsed = c.req.valid("json");
    const params = c.req.valid("param");
    const result = await deps.modules.fixtureTieCommands.resolve.execute({
      actorId: c.get("actorId"),
      organizationId: asOrganizationId(params.organizationId),
      competitionId: asCompetitionId(params.competitionId),
      fixturePlanId: params.fixturePlanId,
      encounterId: asEncounterId(params.encounterId),
      side: parsed.side,
      teamId: parsed.teamId === null ? null : asTeamId(parsed.teamId),
      reason: parsed.reason,
      requestId: parsed.requestId ?? currentRequestCorrelation()?.requestId ?? crypto.randomUUID(),
    });
    if (result.isErr()) return failureToHttp(result.error);
    return jsonResponse(fixturePlanSchema.parse(fixturePlanDto(result.value)));
  });

  app.route("/", secured);
}

function generationInput(
  actorId: ActorId,
  params: Readonly<Record<string, string>>,
  parsed: GenerateCompetitionFixtureRequest,
) {
  return {
    actorId,
    organizationId: asOrganizationId(params.organizationId),
    competitionId: asCompetitionId(params.competitionId),
    generationVersion: parsed.generationVersion,
    startsAt: new Date(parsed.startsAt),
    roundIntervalDays: parsed.roundIntervalDays,
    homeAndAway: parsed.homeAndAway,
    requestId: currentRequestCorrelation()?.requestId,
    seed: parsed.seed?.map(asTeamId),
    groups: parsed.groups,
    playoffs: parsed.playoffs,
    swiss: parsed.swiss,
  };
}
