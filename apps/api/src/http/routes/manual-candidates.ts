import type { Hono } from "hono";
import {
  captureManualCandidatesResponseSchema,
  listManualCandidatesResponseSchema,
  type ManualCandidateDto,
} from "@futrob/api-contracts";
import type { CaptureManualMatchesError, ManualMatchCapture } from "@futrob/game-data";
import type { CandidateDataUnavailable } from "@futrob/results";
import { asEncounterId, asOrganizationId, asTeamId } from "@futrob/shared-kernel";
import type { AppDeps } from "@/app.ts";
import { failureToHttp } from "@/http/errors.ts";
import { createServiceOpenApiRouter } from "@/http/openapi/router.ts";
import {
  captureManualCandidatesRoute,
  listManualCandidatesRoute,
} from "@/http/openapi/routes/encounters.ts";
import { jsonResponse } from "@/utils/http-response.ts";

/** Keyed by the error union, so a new failure does not compile until it has a status. */
const MANUAL_CANDIDATE_ERROR_STATUS = {
  "game_data.manual_capture_encounter_not_found": 404,
  "game_data.manual_capture_forbidden": 403,
  "game_data.encounter_result_source_not_manual": 409,
  "game_data.manual_player_stats_disabled": 409,
  "game_data.manual_capture_slot_not_started": 409,
  "game_data.manual_capture_invalid_slots": 400,
  "game_data.manual_capture_invalid_score": 400,
  "game_data.manual_capture_invalid_player": 400,
  "game_data.manual_capture_invalid_stats": 400,
  "game_data.manual_capture_invalid_totals": 400,
  "results.candidate_data_unavailable": 503,
} as const satisfies Record<(CaptureManualMatchesError | CandidateDataUnavailable)["code"], number>;

/** Results typed in for competitions with a manual source; they only create candidates. */
export function registerManualCandidateRoutes(app: Hono, deps: AppDeps): void {
  const secured = createServiceOpenApiRouter(deps);

  secured.openapi(captureManualCandidatesRoute, async (c) => {
    const params = c.req.valid("param");
    const body = c.req.valid("json");
    const captured = await deps.modules.gameData.captureManualCandidates.execute({
      actorId: c.get("actorId"),
      organizationId: asOrganizationId(params.organizationId),
      encounterId: asEncounterId(params.encounterId),
      actingTeamId: body.actingTeamId ? asTeamId(body.actingTeamId) : null,
      slots: body.slots.map((slot) => ({
        ...slot,
        players: slot.players?.map((line) => ({ ...line, teamId: asTeamId(line.teamId) })),
      })),
    });
    if (captured.isErr()) {
      return failureToHttp(captured.error, MANUAL_CANDIDATE_ERROR_STATUS[captured.error.code]);
    }
    return jsonResponse(
      captureManualCandidatesResponseSchema.parse({ candidates: captured.value.map(candidateDto) }),
    );
  });

  secured.openapi(listManualCandidatesRoute, async (c) => {
    const params = c.req.valid("param");
    const listed = await deps.modules.gameData.listManualCaptures.execute({
      actorId: c.get("actorId"),
      organizationId: asOrganizationId(params.organizationId),
      encounterId: asEncounterId(params.encounterId),
    });
    if (listed.isErr()) {
      return failureToHttp(listed.error, MANUAL_CANDIDATE_ERROR_STATUS[listed.error.code]);
    }
    const { encounter, captures, rosters } = listed.value;
    return jsonResponse(
      listManualCandidatesResponseSchema.parse({
        encounterId: encounter.encounterId,
        playerStatsEnabled: encounter.playerStatsEnabled,
        slots: encounter.slots.map((slot) => ({
          officialSlot: slot.officialSlot,
          scheduledStartAt: slot.scheduledStartAt.toISOString(),
        })),
        home: { ...encounter.home, roster: rosters.home },
        away: { ...encounter.away, roster: rosters.away },
        candidates: captures.map(candidateDto),
      }),
    );
  });

  app.route("/", secured);
}

function candidateDto(capture: ManualMatchCapture): ManualCandidateDto {
  return {
    reference: { providerKey: "manual", externalId: capture.id },
    officialSlot: capture.officialSlot,
    home: capture.home,
    away: capture.away,
    players: [...capture.players],
    occurredAt: capture.occurredAt.toISOString(),
    capturedByActorId: capture.capturedByActorId,
    capturedByTeamId: capture.capturedByTeamId,
    capturedAt: capture.createdAt.toISOString(),
  };
}
