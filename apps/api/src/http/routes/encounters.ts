import { z } from "zod";
import {
  encounterProviderSyncSchema,
  encounterScheduleSnapshotSchema,
  encounterViewSchema,
  listCompetitionEncountersResponseSchema,
  listEncounterCandidatesResponseSchema,
  requestEncounterProviderSyncResponseSchema,
} from "@futrob/api-contracts";
import type { ProviderSyncSummary } from "@futrob/game-data";
import { OfficialSelectionForbidden } from "@futrob/results";
import {
  asFixtureStageId,
  ENCOUNTER_PERMISSION,
  encounterStartOf,
  officialMatchSchedules,
  type EncounterScheduleSnapshot,
} from "@futrob/scheduling";
import {
  asCompetitionId,
  asEncounterId,
  asOrganizationId,
  asTeamId,
  compareTime,
} from "@futrob/shared-kernel";
import type { Hono } from "hono";
import type { AppDeps } from "@/app.ts";
import { apiErrorResponse, failureToHttp } from "@/http/errors.ts";
import { competitionEncountersDto, encounterViewDto } from "@/http/mappers/next-encounter.ts";
import { createServiceOpenApiRouter } from "@/http/openapi/router.ts";
import { currentRequestCorrelation } from "@/context/request-correlation.ts";
import {
  getEncounterProviderSyncRoute,
  getEncounterScheduleSnapshotRoute,
  getEncounterViewRoute,
  listCompetitionEncountersRoute,
  listEncounterCandidatesRoute,
  requestEncounterProviderSyncRoute,
  upsertEncounterScheduleSnapshotRoute,
} from "@/http/openapi/routes/encounters.ts";
import {
  compareLex,
  decodeCursorToken,
  encodeCursorToken,
  invalidCursorResponse,
  paginateOrderedItems,
} from "@/http/routes/cursor-pagination.ts";
import { jsonResponse } from "@/utils/http-response.ts";

const competitionEncounterCursorSchema = z.object({
  v: z.literal(1),
  organizationId: z.string().min(1),
  competitionId: z.string().min(1),
  scheduledStartAt: z.string().datetime(),
  stageOrder: z.number().int(),
  roundNumber: z.number().int(),
  encounterId: z.string().min(1),
});

/**
 * The Encounter start is derived from the same slot read as `officialMatches`: an
 * application writes every slot in one transaction, so a reschedule committing between
 * the Encounter read and the slot read cannot pair an old start with new slots.
 */
async function scheduleSnapshotResponse(
  deps: AppDeps,
  encounter: EncounterScheduleSnapshot,
): Promise<Response> {
  const schedules = officialMatchSchedules(
    encounter,
    await deps.modules.scheduling.officialMatches.listByEncounter(encounter.encounterId),
  );
  const scheduledStartAt = encounterStartOf(schedules) ?? encounter.scheduledStartAt;
  return jsonResponse(
    encounterScheduleSnapshotSchema.parse({
      ...encounter,
      scheduledStartAt: scheduledStartAt.toISOString(),
      homeExternalClubId: null,
      awayExternalClubId: null,
      providerKey: null,
      officialMatches: schedules.map((schedule) => ({
        officialSlot: schedule.slot,
        scheduledStartAt: schedule.scheduledStartAt.toISOString(),
      })),
    }),
  );
}

export function registerEncounterRoutes(app: Hono, deps: AppDeps): void {
  const secured = createServiceOpenApiRouter(deps);

  secured.openapi(listEncounterCandidatesRoute, async (c) => {
    const encounterId = asEncounterId(c.req.valid("param").encounterId);
    const encounter = await deps.modules.scheduling.encounters.findById(encounterId);
    if (!encounter) {
      return apiErrorResponse(404, {
        code: "results.encounter_not_found",
        messageKey: "errors.results.encounter_not_found",
      });
    }

    const result = await deps.modules.results.listEncounterCandidates.execute({
      actorId: c.get("actorId"),
      organizationId: encounter.organizationId,
      encounterId,
    });
    if (result.isErr()) {
      if (OfficialSelectionForbidden.is(result.error)) {
        return apiErrorResponse(404, {
          code: "results.encounter_not_found",
          messageKey: "errors.results.encounter_not_found",
        });
      }
      return failureToHttp(result.error);
    }

    switch (result.value.status) {
      case "ready":
        return jsonResponse(
          listEncounterCandidatesResponseSchema.parse({
            ...result.value,
            window: {
              from: result.value.window.from.toISOString(),
              to: result.value.window.to.toISOString(),
            },
            windows: result.value.windows.map((window) => ({
              from: window.from.toISOString(),
              to: window.to.toISOString(),
            })),
            candidates: result.value.candidates.map((candidate) => ({
              ...candidate,
              occurredAt: candidate.occurredAt.toISOString(),
            })),
          }),
        );
      case "clubs_not_connected":
      case "provider_mismatch":
        return jsonResponse(listEncounterCandidatesResponseSchema.parse(result.value));
      default: {
        const exhaustive: never = result.value;
        return exhaustive;
      }
    }
  });

  secured.openapi(requestEncounterProviderSyncRoute, async (c) => {
    const requested = await deps.modules.gameData.encounterProviderSync.request({
      actorId: c.get("actorId"),
      encounterId: asEncounterId(c.req.valid("param").encounterId),
      requestId: currentRequestCorrelation()?.requestId ?? crypto.randomUUID(),
    });
    if (!requested.isOk()) return failureToHttp(requested.error);
    return jsonResponse(
      requestEncounterProviderSyncResponseSchema.parse({
        sync: providerSyncDto(requested.value.summary),
        jobs: requested.value.jobs,
        quotaExhausted: requested.value.quotaExhausted && {
          code: requested.value.quotaExhausted.code,
          planLimit: "provider_sync_jobs",
          max: requested.value.quotaExhausted.max,
          used: requested.value.quotaExhausted.used,
          resetsAt: requested.value.quotaExhausted.resetsAt.toISOString(),
        },
      }),
      202,
    );
  });

  secured.openapi(getEncounterProviderSyncRoute, async (c) => {
    const status = await deps.modules.gameData.encounterProviderSync.status({
      actorId: c.get("actorId"),
      encounterId: asEncounterId(c.req.valid("param").encounterId),
    });
    if (!status.isOk()) return failureToHttp(status.error);
    return jsonResponse(encounterProviderSyncSchema.parse(providerSyncDto(status.value)));
  });

  secured.openapi(getEncounterViewRoute, async (c) => {
    const params = c.req.valid("param");
    const notFound = () =>
      apiErrorResponse(404, {
        code: "scheduling.encounter_not_found",
        messageKey: "errors.scheduling.encounter_not_found",
      });
    const encounter = await deps.modules.scheduling.encounters.findById(
      asEncounterId(params.encounterId),
    );
    if (!encounter || encounter.organizationId !== params.organizationId) {
      return notFound();
    }
    const decision = await deps.modules.authorization.port.decide({
      actorId: c.get("actorId"),
      permission: ENCOUNTER_PERMISSION.read,
      scope: {
        organizationId: encounter.organizationId,
        competitionId: encounter.competitionId,
        encounterId: encounter.encounterId,
      },
    });
    if (!decision.allowed) return notFound();
    const view = await deps.modules.getEncounterView.execute(encounter);
    if (!view) return notFound();
    return jsonResponse(encounterViewSchema.parse(encounterViewDto(view)));
  });

  secured.openapi(listCompetitionEncountersRoute, async (c) => {
    const params = c.req.valid("param");
    const query = c.req.valid("query");
    const list = await deps.modules.listCompetitionEncounters.execute({
      actorId: c.get("actorId"),
      organizationId: asOrganizationId(params.organizationId),
      competitionId: asCompetitionId(params.competitionId),
    });
    if (!list) {
      return apiErrorResponse(404, {
        code: "competitions.not_found",
        messageKey: "errors.competitions.not_found",
      });
    }
    const page = paginateOrderedItems({
      items: list.encounters,
      limit: query.limit,
      cursor: query.cursor,
      keyOf: (encounter) => ({
        scheduledStartAt: encounter.scheduledStartAt,
        stageOrder: encounter.round.stage.order,
        roundNumber: encounter.round.number,
        encounterId: encounter.encounterId,
      }),
      compareKey: (left, right) =>
        compareTime(left.scheduledStartAt, right.scheduledStartAt) ||
        left.stageOrder - right.stageOrder ||
        left.roundNumber - right.roundNumber ||
        compareLex(left.encounterId, right.encounterId),
      decodeCursor: (raw) => {
        const parsed = decodeCursorToken(raw, competitionEncounterCursorSchema);
        if (
          !parsed ||
          parsed.organizationId !== params.organizationId ||
          parsed.competitionId !== params.competitionId
        ) {
          return null;
        }
        return {
          scheduledStartAt: new Date(parsed.scheduledStartAt),
          stageOrder: parsed.stageOrder,
          roundNumber: parsed.roundNumber,
          encounterId: asEncounterId(parsed.encounterId),
        };
      },
      encodeCursor: (key) =>
        encodeCursorToken({
          v: 1,
          organizationId: params.organizationId,
          competitionId: params.competitionId,
          scheduledStartAt: key.scheduledStartAt.toISOString(),
          stageOrder: key.stageOrder,
          roundNumber: key.roundNumber,
          encounterId: key.encounterId,
        }),
    });
    if (page.kind === "invalid_cursor") return invalidCursorResponse();
    const dto = competitionEncountersDto({
      competition: list.competition,
      encounters: page.items,
    });
    const payload: ReturnType<typeof competitionEncountersDto> & { nextCursor?: string | null } = {
      ...dto,
    };
    if (page.kind === "paginated") payload.nextCursor = page.nextCursor;
    return jsonResponse(listCompetitionEncountersResponseSchema.parse(payload));
  });

  secured.openapi(getEncounterScheduleSnapshotRoute, async (c) => {
    const encounter = await deps.modules.scheduling.encounters.findById(
      asEncounterId(c.req.valid("param").encounterId),
    );
    if (!encounter) {
      return apiErrorResponse(404, {
        code: "scheduling.encounter_not_found",
        messageKey: "errors.scheduling.encounter_not_found",
      });
    }
    const decision = await deps.modules.authorization.port.decide({
      actorId: c.get("actorId"),
      permission: ENCOUNTER_PERMISSION.read,
      scope: {
        organizationId: encounter.organizationId,
        competitionId: encounter.competitionId,
        encounterId: encounter.encounterId,
      },
    });
    if (!decision.allowed) {
      return apiErrorResponse(404, {
        code: "scheduling.encounter_not_found",
        messageKey: "errors.scheduling.encounter_not_found",
      });
    }
    return scheduleSnapshotResponse(deps, encounter);
  });

  secured.openapi(
    upsertEncounterScheduleSnapshotRoute,
    async (c) => {
      const parsed = c.req.valid("json");
      const result = await deps.modules.scheduling.upsertEncounterSchedule.execute({
        actorId: c.get("actorId"),
        snapshot: {
          encounterId: asEncounterId(c.req.valid("param").encounterId),
          organizationId: asOrganizationId(parsed.organizationId),
          competitionId: asCompetitionId(parsed.competitionId),
          stageId: asFixtureStageId(parsed.stageId),
          homeTeamId: asTeamId(parsed.homeTeamId),
          awayTeamId: asTeamId(parsed.awayTeamId),
          scheduledStartAt: new Date(parsed.scheduledStartAt),
          officialMatchCount: parsed.officialMatchCount,
        },
      });
      if (result.isErr()) return failureToHttp(result.error);
      return scheduleSnapshotResponse(deps, result.value);
    },
    (result) => {
      if (!result.success) {
        return apiErrorResponse(400, {
          code: "api.validation_failed",
          messageKey: "errors.api.validation_failed",
        });
      }
    },
  );

  app.route("/", secured);
}

function providerSyncDto(summary: ProviderSyncSummary) {
  switch (summary.state) {
    case "idle":
      return summary;
    case "syncing":
      return {
        ...summary,
        lastCompletedAt: summary.lastCompletedAt?.toISOString() ?? null,
        nextRetryAt: summary.nextRetryAt?.toISOString() ?? null,
      };
    case "succeeded":
    case "failed":
      return {
        ...summary,
        lastCompletedAt: summary.lastCompletedAt.toISOString(),
        cooldownUntil: summary.cooldownUntil?.toISOString() ?? null,
      };
    default: {
      const exhaustive: never = summary;
      return exhaustive;
    }
  }
}
