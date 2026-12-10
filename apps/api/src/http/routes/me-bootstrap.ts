import type { Hono } from "hono";
import {
  effectiveAccessSchema,
  getMeBootstrapResponseSchema,
  permissionSchema,
  type GetMeBootstrapResponse,
} from "@futrob/api-contracts";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { resolvePostAuthDestination } from "@futrob/organizations";
import {
  asCompetitionId,
  asOrganizationId,
  asTeamId,
  type OrganizationId,
  type Permission,
  type TeamId,
} from "@futrob/shared-kernel";
import type { AppDeps } from "@/app.ts";
import { failureToHttp } from "@/http/errors.ts";
import { competitionDto } from "@/http/mappers/competition.ts";
import {
  playerExternalClubAssociationDto,
  playerGameAccountDto,
  playerProfileDto,
} from "@/http/mappers/player.ts";
import { playerTeamMembershipDto } from "@/http/mappers/team.ts";
import { createServiceOpenApiRouter } from "@/http/openapi/router.ts";
import { getMeBootstrapRoute } from "@/http/openapi/routes/identity.ts";
import { accountDeletionStatusDto } from "@/http/routes/account-deletion.ts";
import { membershipDto } from "@/http/routes/organization-dto.ts";
import { jsonResponse } from "@/utils/http-response.ts";

export function registerMeBootstrapRoutes(app: Hono, deps: AppDeps): void {
  const secured = createServiceOpenApiRouter(deps);

  secured.openapi(getMeBootstrapRoute, async (c) => {
    const actorId = c.get("actorId");
    const query = c.req.valid("query");
    const {
      accountDeletion,
      authorization,
      competitions,
      gameData,
      identity,
      organizations,
      teams,
    } = deps.modules;

    const [deletionResult, onboarding, preferences, memberships, playerDetails] = await Promise.all(
      [
        accountDeletion.get.execute({ actorId }),
        identity.getOnboardingStatus.execute({ actorId }),
        identity.getActorPreferences.execute({ actorId }),
        organizations.listMembershipsForActor.execute({ actorId }),
        teams.getPlayerProfile.execute({ actorId }),
      ],
    );

    if (!deletionResult.isOk()) {
      return failureToHttp(deletionResult.error, 404);
    }

    const deletion = accountDeletionStatusDto(deletionResult.value);
    const membershipsForDestination = onboarding.completed ? memberships : [];
    const destination = resolvePostAuthDestination(membershipsForDestination, onboarding.completed);
    const postAuthDestination =
      destination.kind === "organizationPicker"
        ? {
            kind: destination.kind,
            memberships: destination.memberships.map(membershipDto),
          }
        : destination.kind === "organization"
          ? {
              kind: destination.kind,
              organizationId: destination.organizationId,
            }
          : { kind: destination.kind };

    const isScheduledForDeletion = deletion.deletion.status === "scheduled";

    const staffOrgIds = isScheduledForDeletion
      ? []
      : memberships
          .filter((membership) => membership.role === "organizer" || membership.role === "staff")
          .map((membership) => membership.organizationId);

    const hasInitialScope =
      query.organizationId !== undefined ||
      query.competitionId !== undefined ||
      query.teamId !== undefined;

    const [
      accessibleCompetitions,
      rosterMemberships,
      activeTeam,
      orgCompetitionDecisions,
      externalClubs,
    ] = await Promise.all([
      isScheduledForDeletion
        ? Promise.resolve([])
        : authorization.listAccessibleCompetitions.execute({ actorId }),
      isScheduledForDeletion || !playerDetails.profile
        ? Promise.resolve([])
        : teams.listRostersForPlayer.execute({ playerProfileId: playerDetails.profile.id }),
      isScheduledForDeletion || !playerDetails.profile
        ? Promise.resolve(null)
        : teams.getActiveTeam.execute({ actorId }),
      staffOrgIds.length > 0
        ? authorization.port.decideEach({
            actorId,
            permission: COMPETITION_PERMISSION.read,
            scopes: staffOrgIds.map((organizationId) => ({ organizationId })),
          })
        : Promise.resolve([]),
      isScheduledForDeletion
        ? Promise.resolve(playerDetails.externalClubs)
        : Promise.all(
            playerDetails.externalClubs.map(async (club) => {
              if (club.imageUrl) return club;
              const resolved = await gameData.getExternalClub.execute(club.providerKey, {
                externalClubId: club.externalClubId,
                platform: club.platform,
                gameEdition: club.gameEdition,
              });
              if (!resolved.isOk() || !resolved.value.imageUrl) return club;
              const associated = await teams.associatePlayerExternalClub.execute({
                playerProfileId: club.playerProfileId,
                club: resolved.value,
              });
              return associated.isOk() ? associated.value : club;
            }),
          ),
    ]);

    const resolvedInitialTeamId =
      query.teamId !== undefined
        ? asTeamId(query.teamId)
        : query.competitionId !== undefined
          ? (rosterMemberships.find(
              (membership) =>
                membership.competitionId === query.competitionId &&
                membership.id === activeTeam?.rosterMembershipId,
            )?.teamId ??
            rosterMemberships.find((membership) => membership.competitionId === query.competitionId)
              ?.teamId)
          : undefined;

    const allowedOrgIds = staffOrgIds.filter(
      (_, index) => orgCompetitionDecisions[index]?.allowed === true,
    );

    // Group teamIds by organizationId to reuse batched `teams.findByIds` (#405).
    const teamIdsByOrg = new Map<OrganizationId, TeamId[]>();
    for (const membership of rosterMemberships) {
      const list = teamIdsByOrg.get(membership.organizationId);
      if (list) list.push(membership.teamId);
      else teamIdsByOrg.set(membership.organizationId, [membership.teamId]);
    }

    const [orgCompetitionLists, competitionNames, teamBuckets, initialAccess] = await Promise.all([
      Promise.all(
        allowedOrgIds.map(async (organizationId) => ({
          organizationId,
          competitions: await competitions.listByOrganization.execute({ organizationId }),
        })),
      ),
      rosterMemberships.length > 0
        ? competitions.repository.findNamesByIds(
            rosterMemberships.map((membership) => ({
              organizationId: membership.organizationId,
              competitionId: membership.competitionId,
            })),
          )
        : Promise.resolve(new Map<string, string>()),
      Promise.all(
        [...teamIdsByOrg.entries()].map(async ([organizationId, teamIds]) => ({
          organizationId,
          teams: await teams.repositories.teams.findByIds(organizationId, teamIds),
        })),
      ),
      hasInitialScope && !isScheduledForDeletion
        ? authorization.getEffectiveAccess.execute({
            actorId,
            scope: {
              organizationId: query.organizationId
                ? asOrganizationId(query.organizationId)
                : undefined,
              competitionId: query.competitionId ? asCompetitionId(query.competitionId) : undefined,
              teamId: resolvedInitialTeamId,
            },
            permissions: query.permissions?.map((value) => {
              // SAFETY: `permissionSchema` validates against the exact domain Permission literal union.
              return permissionSchema.parse(value) as Permission;
            }),
          })
        : Promise.resolve(undefined),
    ]);

    const teamByKey = new Map<string, (typeof teamBuckets)[number]["teams"][number]>();
    for (const bucket of teamBuckets) {
      for (const team of bucket.teams) {
        teamByKey.set(`${bucket.organizationId}:${team.id}`, team);
      }
    }

    const myTeamsList = [];
    for (const membership of rosterMemberships) {
      const team = teamByKey.get(`${membership.organizationId}:${membership.teamId}`);
      if (!team) continue;
      myTeamsList.push(
        playerTeamMembershipDto({
          membership,
          team,
          competitionName: competitionNames.get(membership.competitionId) ?? null,
          active: activeTeam?.rosterMembershipId === membership.id,
        }),
      );
    }

    const bootstrapPayload: GetMeBootstrapResponse = {
      deletion,
      onboarding: {
        ...onboarding,
        completedAt: onboarding.completedAt?.toISOString() ?? null,
      },
      preferences,
      postAuthDestination,
      memberships: memberships.map(membershipDto),
      accessibleCompetitions: accessibleCompetitions.map((item) => ({
        competition: competitionDto(item.competition),
        role: item.role,
      })),
      organizationCompetitions: orgCompetitionLists.map((group) => ({
        organizationId: group.organizationId,
        competitions: group.competitions.map(competitionDto),
      })),
      player: {
        profile: playerDetails.profile ? playerProfileDto(playerDetails.profile) : null,
        gameAccounts: playerDetails.gameAccounts.map(playerGameAccountDto),
        externalClubs: externalClubs.map(playerExternalClubAssociationDto),
      },
      teams: {
        teams: myTeamsList,
        activeRosterMembershipId: activeTeam?.rosterMembershipId ?? null,
      },
    };
    if (hasInitialScope) {
      bootstrapPayload.initialAccess = initialAccess
        ? effectiveAccessSchema.parse(initialAccess)
        : null;
    }

    return jsonResponse(getMeBootstrapResponseSchema.parse(bootstrapPayload));
  });

  app.route("/", secured);
}
