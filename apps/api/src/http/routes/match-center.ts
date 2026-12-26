import type { Hono } from "hono";
import {
  getMatchCenterResponseSchema,
  listEncounterCandidatesResponseSchema,
  listScheduleChangeRequestsResponseSchema,
  type ListEncounterCandidatesResponse,
} from "@futrob/api-contracts";
import type { ProviderSyncSummary } from "@futrob/game-data";
import {
  CandidateDataUnavailable,
  OfficialSelectionForbidden,
  RESULT_PERMISSION,
  type ListEncounterCandidatesOutput,
} from "@futrob/results";
import { ENCOUNTER_PERMISSION } from "@futrob/scheduling";
import { asEncounterId, asOrganizationId, asTeamId } from "@futrob/shared-kernel";
import type { AppDeps } from "@/app.ts";
import { apiErrorResponse } from "@/http/errors.ts";
import { encounterViewDto } from "@/http/mappers/next-encounter.ts";
import { toOfficialSelectionViewDto } from "@/http/mappers/official-selection.ts";
import { toScheduleChangeListResponse } from "@/http/mappers/schedule-change-request.ts";
import { createServiceOpenApiRouter } from "@/http/openapi/router.ts";
import { getMatchCenterRoute } from "@/http/openapi/routes/encounters.ts";
import { jsonResponse } from "@/utils/http-response.ts";

const ADMINISTRATIVE_VOCABULARY = { administrative: true } as const;

export function registerMatchCenterRoutes(app: Hono, deps: AppDeps): void {
  const secured = createServiceOpenApiRouter(deps);

  secured.openapi(getMatchCenterRoute, async (c) => {
    const actorId = c.get("actorId");
    const params = c.req.valid("param");
    const organizationId = asOrganizationId(params.organizationId);
    const encounterId = asEncounterId(params.encounterId);
    const notFound = () =>
      apiErrorResponse(404, {
        code: "scheduling.encounter_not_found",
        messageKey: "errors.scheduling.encounter_not_found",
      });

    const encounter = await deps.modules.scheduling.encounters.findById(encounterId);
    if (!encounter || encounter.organizationId !== organizationId) {
      return notFound();
    }

    const readDecision = await deps.modules.authorization.port.decide({
      actorId,
      permission: ENCOUNTER_PERMISSION.read,
      scope: {
        organizationId: encounter.organizationId,
        competitionId: encounter.competitionId,
        encounterId: encounter.encounterId,
      },
    });
    if (!readDecision.allowed) return notFound();

    const view = await deps.modules.getEncounterView.execute(encounter);
    if (!view) return notFound();

    const homeTeamId = asTeamId(view.home.teamId);
    const awayTeamId = asTeamId(view.away.teamId);
    const competitionId = encounter.competitionId;

    const accessBatch = await deps.modules.authorization.getEffectiveAccessBatch.execute({
      actorId,
      requests: [
        {
          scope: { organizationId, competitionId, teamId: homeTeamId, encounterId },
          permissions: [RESULT_PERMISSION.officialSelectionPropose],
        },
        {
          scope: { organizationId, competitionId, teamId: awayTeamId, encounterId },
          permissions: [RESULT_PERMISSION.officialSelectionPropose],
        },
        {
          scope: { organizationId, competitionId, encounterId },
          permissions: [RESULT_PERMISSION.resultApprove],
        },
      ],
    });

    const homeCanPropose = accessBatch[0]?.permissions.some((p) => p.allowed) === true;
    const awayCanPropose = accessBatch[1]?.permissions.some((p) => p.allowed) === true;
    const canApproveResults = accessBatch[2]?.permissions.some((p) => p.allowed) === true;

    const commands = deps.modules.officialSelection;

    const [
      candidatesResult,
      scheduleChangesResult,
      homeSelectionResult,
      awaySelectionResult,
      operatorSelectionResult,
      competition,
    ] = await Promise.all([
      deps.modules.results.listEncounterCandidates.execute({
        actorId,
        organizationId,
        encounterId,
      }),
      deps.modules.scheduling.listScheduleChangeRequests.execute({
        actorId,
        encounterId,
      }),
      homeCanPropose
        ? commands.get.execute({ actorId, organizationId, encounterId, actingTeamId: homeTeamId })
        : Promise.resolve(null),
      awayCanPropose
        ? commands.get.execute({ actorId, organizationId, encounterId, actingTeamId: awayTeamId })
        : Promise.resolve(null),
      canApproveResults
        ? commands.get.execute({ actorId, organizationId, encounterId })
        : Promise.resolve(null),
      deps.modules.competitions.repository.findById(organizationId, competitionId),
    ]);

    const candidatesSection = (() => {
      if (candidatesResult.isErr()) {
        if (OfficialSelectionForbidden.is(candidatesResult.error)) {
          return { status: "forbidden" as const };
        }
        if (CandidateDataUnavailable.is(candidatesResult.error)) {
          return { status: "unavailable" as const };
        }
        return { status: "forbidden" as const };
      }
      const data = candidatesDto(candidatesResult.value);
      return { status: "ready" as const, data };
    })();

    const scheduleChangesSection = scheduleChangesResult.isOk()
      ? {
          status: "ready" as const,
          data: listScheduleChangeRequestsResponseSchema.parse(
            toScheduleChangeListResponse(scheduleChangesResult.value),
          ),
        }
      : { status: "forbidden" as const };

    const mapSelection = (outcome: typeof homeSelectionResult) => {
      if (outcome === null) return { status: "not_applicable" as const };
      if (outcome.isErr()) return { status: "forbidden" as const };
      return {
        status: "ready" as const,
        data: toOfficialSelectionViewDto(outcome.value, ADMINISTRATIVE_VOCABULARY),
      };
    };

    const providerSync =
      candidatesSection.status === "ready" && candidatesSection.data.status === "ready"
        ? await deps.modules.gameData.encounterProviderSync
            .status({ actorId, encounterId })
            .then((result) => (result.isOk() ? providerSyncDto(result.value) : null))
            .catch(() => null)
        : null;

    return jsonResponse(
      getMatchCenterResponseSchema.parse({
        encounter: encounterViewDto(view),
        candidates: candidatesSection,
        scheduleChanges: scheduleChangesSection,
        providerSync,
        access: {
          homeCanPropose,
          awayCanPropose,
          canApproveResults,
        },
        teamSelections: {
          home: mapSelection(homeSelectionResult),
          away: mapSelection(awaySelectionResult),
        },
        operatorSelection: mapSelection(operatorSelectionResult),
        resultSource: competition?.competition.resultSource,
        manualPlayerStatsEnabled: competition?.competition.manualPlayerStatsEnabled,
      }),
    );
  });

  app.route("/", secured);
}

function candidatesDto(value: ListEncounterCandidatesOutput): ListEncounterCandidatesResponse {
  if (value.status !== "ready") {
    return listEncounterCandidatesResponseSchema.parse(value);
  }
  return listEncounterCandidatesResponseSchema.parse({
    ...value,
    window: {
      from: value.window.from.toISOString(),
      to: value.window.to.toISOString(),
    },
    windows: value.windows.map((window) => ({
      from: window.from.toISOString(),
      to: window.to.toISOString(),
    })),
    candidates: value.candidates.map((candidate) => ({
      ...candidate,
      occurredAt: candidate.occurredAt.toISOString(),
    })),
  });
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
