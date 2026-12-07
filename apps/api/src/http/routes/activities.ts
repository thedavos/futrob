import type { Hono } from "hono";
import { listActivitiesResponseSchema, type ActivityEntryDto } from "@futrob/api-contracts";
import type { ActivityAudienceScope, ActivityEntry } from "@futrob/notifications";
import { RESULT_PERMISSION } from "@futrob/results";
import {
  asOrganizationId,
  type ActorId,
  type CompetitionId,
  type OrganizationId,
} from "@futrob/shared-kernel";
import type { AppDeps } from "@/app.ts";
import { failureToHttp } from "@/http/errors.ts";
import { createServiceOpenApiRouter } from "@/http/openapi/router.ts";
import {
  listMyActivitiesRoute,
  listOrganizationActivitiesRoute,
} from "@/http/openapi/routes/notifications.ts";
import { requireApiPermission } from "@/http/require-api-permission.ts";
import { jsonResponse } from "@/utils/http-response.ts";

function activityDto(entry: ActivityEntry): ActivityEntryDto {
  return {
    id: entry.id,
    organizationId: entry.organizationId,
    competitionId: entry.competitionId,
    audience: entry.audience,
    kind: entry.kind,
    status: entry.status,
    requiresAction: entry.requiresAction,
    resourceType: entry.resourceType,
    resourceId: entry.resourceId,
    subject: entry.subject,
    openedAt: entry.openedAt.toISOString(),
    closedAt: entry.closedAt?.toISOString() ?? null,
    expiresAt: entry.expiresAt?.toISOString() ?? null,
    lastEventAt: entry.lastEventAt.toISOString(),
  };
}

/** Competitions the organization feed authorizes per batch while it walks the catalog. */
const FEED_COMPETITION_PAGE = 500;

/**
 * Activity feeds. The organization feed is for operators: it lists what they can act on,
 * so it needs `encounters.results.approve`. An organization operator reads every row; staff
 * of a competition, or an operator denied in one, read only the competitions where they hold it.
 * The personal feed lists the actor's own rows and those of the Teams the actor
 * represents as captain or vice-captain.
 */
export function registerActivityRoutes(app: Hono, deps: AppDeps): void {
  const secured = createServiceOpenApiRouter(deps);

  /**
   * Teams the actor speaks for, each only in the competition where the roster gives that
   * authority (ADR-0017): captain of a Team in one league is not its captain in another.
   */
  async function representedTeams(actorId: ActorId): Promise<readonly ActivityAudienceScope[]> {
    const { teams } = deps.modules;
    const details = await teams.getPlayerProfile.execute({ actorId });
    if (!details.profile) return [];
    const memberships = await teams.listRostersForPlayer.execute({
      playerProfileId: details.profile.id,
    });
    return memberships
      .filter((membership) => membership.role !== "player")
      .map((membership) => ({
        audience: "team" as const,
        audienceId: membership.teamId,
        competitionId: membership.competitionId,
      }));
  }

  /** The organization rows the actor may read, or none when it holds the permission nowhere. */
  async function organizationAudiences(
    actorId: ActorId,
    organizationId: OrganizationId,
  ): Promise<readonly ActivityAudienceScope[]> {
    const permission = RESULT_PERMISSION.resultApprove;
    const authorization = deps.modules.authorization.port;
    const organization = await authorization.decide({
      actorId,
      permission,
      scope: { organizationId },
    });
    // Every competition is decided: a deny or a competition-only grant can sit anywhere in it.
    const allowed: CompetitionId[] = [];
    let denied = false;
    let after: CompetitionId | undefined;
    for (;;) {
      const page = await deps.modules.competitions.repository.listNamesByOrganization(
        organizationId,
        FEED_COMPETITION_PAGE,
        after,
      );
      const decisions = await authorization.decideEach({
        actorId,
        permission,
        scopes: page.map((competition) => ({ organizationId, competitionId: competition.id })),
      });
      page.forEach((competition, index) => {
        if (decisions[index]?.allowed) allowed.push(competition.id);
        else denied = true;
      });
      if (page.length < FEED_COMPETITION_PAGE) break;
      after = page[page.length - 1]?.id;
    }
    if (organization.allowed && !denied) {
      return [{ audience: "organization" as const, audienceId: organizationId }];
    }
    return allowed.map((competitionId) => ({
      audience: "organization" as const,
      audienceId: organizationId,
      competitionId,
    }));
  }

  secured.openapi(listOrganizationActivitiesRoute, async (c) => {
    const actorId = c.get("actorId");
    const organizationId = asOrganizationId(c.req.valid("param").organizationId);
    const audiences = await organizationAudiences(actorId, organizationId);
    if (audiences.length === 0) {
      const forbidden = await requireApiPermission(deps, {
        actorId,
        permission: RESULT_PERMISSION.resultApprove,
        scope: { organizationId },
      });
      if (forbidden) return forbidden;
    }
    const filters = c.req.valid("query");
    const result = await deps.modules.notifications.listActivities.execute({
      audiences,
      ...filters,
      organizationId,
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(
      listActivitiesResponseSchema.parse({
        activities: result.value.items.map(activityDto),
        nextCursor: result.value.nextCursor ?? null,
      }),
    );
  });

  secured.openapi(listMyActivitiesRoute, async (c) => {
    const actorId = c.get("actorId");
    const { organizationId, ...filters } = c.req.valid("query");
    const result = await deps.modules.notifications.listActivities.execute({
      audiences: [{ audience: "actor", audienceId: actorId }, ...(await representedTeams(actorId))],
      ...filters,
      organizationId: organizationId ? asOrganizationId(organizationId) : undefined,
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(
      listActivitiesResponseSchema.parse({
        activities: result.value.items.map(activityDto),
        nextCursor: result.value.nextCursor ?? null,
      }),
    );
  });

  app.route("/", secured);
}
