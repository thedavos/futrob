import type { Hono } from "hono";
import {
  listOrganizationInvitationsResponseSchema,
  listOrganizationMembersResponseSchema,
  acceptInvitationResponseSchema,
  previewInvitationResponseSchema,
  redeemInvitationResponseSchema,
  createInvitationResponseSchema,
  createOrganizationResponseSchema,
  listMyMembershipsResponseSchema,
  organizationNameAvailabilityResponseSchema,
  organizationProfileSchema,
  organizationSlugAvailabilityResponseSchema,
  resolvePostAuthDestinationResponseSchema,
} from "@futrob/api-contracts";
import {
  InvitationInvalid,
  resolvePostAuthDestination,
  type OrganizationInvitation,
} from "@futrob/organizations";
import { asOrganizationId } from "@futrob/shared-kernel";
import type { AppDeps } from "@/app.ts";
import { failureToHttp, validationErrorResponse } from "@/http/errors.ts";
import { createServiceOpenApiRouter } from "@/http/openapi/router.ts";
import {
  acceptOrganizationInvitationRoute,
  previewInvitationRoute,
  redeemInvitationRoute,
  checkOrganizationNameAvailabilityRoute,
  checkOrganizationSlugAvailabilityRoute,
  createOrganizationInvitationRoute,
  createOrganizationRoute,
  getOrganizationProfileRoute,
  listOrganizationInvitationsRoute,
  listOrganizationMembersRoute,
  listMyOrganizationsRoute,
  resolvePostAuthDestinationRoute,
  revokeOrganizationInvitationRoute,
  setOrganizationLogoRoute,
  updateOrganizationProfileRoute,
} from "@/http/openapi/routes/organizations.ts";
import { jsonResponse } from "@/utils/http-response.ts";
import {
  decodeInvitationCursor,
  encodeInvitationCursor,
} from "./organization-invitation-cursor.ts";
import { membershipDto, organizationProfileDto } from "./organization-dto.ts";

export function registerOrganizationRoutes(app: Hono, deps: AppDeps): void {
  const { identity, organizations } = deps.modules;
  const secured = createServiceOpenApiRouter(deps);

  secured.openapi(checkOrganizationNameAvailabilityRoute, async (c) => {
    return jsonResponse(
      organizationNameAvailabilityResponseSchema.parse(
        await organizations.checkOrganizationName.execute(c.req.valid("json")),
      ),
    );
  });

  secured.openapi(listMyOrganizationsRoute, async (c) => {
    const actorId = c.get("actorId");
    const memberships = await organizations.listMembershipsForActor.execute({ actorId });
    const body = listMyMembershipsResponseSchema.parse({
      memberships: memberships.map(membershipDto),
    });
    return jsonResponse(body);
  });

  secured.openapi(resolvePostAuthDestinationRoute, async (c) => {
    const actorId = c.get("actorId");
    const onboarding = await identity.getOnboardingStatus.execute({ actorId });
    const memberships = onboarding.completed
      ? await organizations.listMembershipsForActor.execute({ actorId })
      : [];
    const destination = resolvePostAuthDestination(memberships, onboarding.completed);
    const body = resolvePostAuthDestinationResponseSchema.parse({
      destination:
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
            : { kind: destination.kind },
      memberships: memberships.map(membershipDto),
    });
    return jsonResponse(body);
  });

  secured.openapi(createOrganizationRoute, async (c) => {
    const actorId = c.get("actorId");
    const body = c.req.valid("json");

    const result = await organizations.createOrganization.execute({
      name: body.name,
      actorId,
      timeZone: body.timeZone,
      slug: body.slug,
      // Namespaced so a client can never replay another actor's key (e.g. onboarding's).
      creationKey: body.creationKey ? `organization:${actorId}:${body.creationKey}` : undefined,
    });
    if (!result.isOk()) {
      return failureToHttp(result.error);
    }

    return jsonResponse(
      createOrganizationResponseSchema.parse({
        ...organizationProfileDto(result.value.organization),
        role: result.value.role,
      }),
      201,
    );
  });

  secured.openapi(checkOrganizationSlugAvailabilityRoute, async (c) => {
    const body = c.req.valid("json");
    return jsonResponse(
      organizationSlugAvailabilityResponseSchema.parse(
        await organizations.checkOrganizationSlug.execute({
          slug: body.slug,
          organizationId: body.organizationId ? asOrganizationId(body.organizationId) : undefined,
        }),
      ),
    );
  });

  secured.openapi(listOrganizationMembersRoute, async (c) => {
    const result = await organizations.listOrganizationMembers.execute({
      organizationId: asOrganizationId(c.req.valid("param").organizationId),
      actorId: c.get("actorId"),
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(
      listOrganizationMembersResponseSchema.parse({
        members: result.value.members.map((member) => ({
          ...member,
          joinedAt: member.joinedAt.toISOString(),
          access:
            member.access.kind === "assigned" || member.access.kind === "inherited-with-restriction"
              ? {
                  kind: member.access.kind,
                  competitions: member.access.competitions.map(
                    ({ competitionId, ...assignment }) => ({ id: competitionId, ...assignment }),
                  ),
                }
              : member.access,
        })),
      }),
    );
  });

  secured.openapi(getOrganizationProfileRoute, async (c) => {
    const result = await organizations.getOrganizationProfile.execute({
      organizationId: asOrganizationId(c.req.valid("param").organizationId),
      actorId: c.get("actorId"),
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(organizationProfileSchema.parse(organizationProfileDto(result.value)));
  });

  secured.openapi(updateOrganizationProfileRoute, async (c) => {
    const result = await organizations.updateOrganizationProfile.execute({
      organizationId: asOrganizationId(c.req.valid("param").organizationId),
      actorId: c.get("actorId"),
      ...c.req.valid("json"),
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(organizationProfileSchema.parse(organizationProfileDto(result.value)));
  });

  secured.openapi(setOrganizationLogoRoute, async (c) => {
    const result = await organizations.setOrganizationLogo.execute({
      organizationId: asOrganizationId(c.req.valid("param").organizationId),
      actorId: c.get("actorId"),
      logo: c.req.valid("json").logo,
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(organizationProfileSchema.parse(organizationProfileDto(result.value)));
  });

  secured.openapi(createOrganizationInvitationRoute, async (c) => {
    const actorId = c.get("actorId");
    const body = c.req.valid("json");

    const result = await organizations.createInvitation.execute({
      organizationId: asOrganizationId(c.req.valid("param").organizationId),
      role: body.role,
      invitedByActorId: actorId,
      email: body.email,
      expiresInMs: body.expiresInMs,
      redeemPolicy: body.redeemPolicy,
      maxRedemptions: body.maxRedemptions,
    });
    if (!result.isOk()) {
      return failureToHttp(result.error);
    }

    return jsonResponse(
      createInvitationResponseSchema.parse({
        invitationId: result.value.invitationId,
        competitionId: null,
        token: result.value.token,
        expiresAt: result.value.expiresAt.toISOString(),
        redeemPolicy: result.value.redeemPolicy,
        maxRedemptions: result.value.maxRedemptions,
      }),
      201,
    );
  });

  secured.openapi(listOrganizationInvitationsRoute, async (c) => {
    const { status, cursor } = c.req.valid("query");
    const after = cursor === undefined ? undefined : decodeInvitationCursor(cursor, status);
    if (after === null) {
      return validationErrorResponse([
        { code: "custom", path: ["cursor"], message: "cursor is not a cursor for this list" },
      ]);
    }
    const result = await organizations.listOrganizationInvitations.execute({
      organizationId: asOrganizationId(c.req.valid("param").organizationId),
      actorId: c.get("actorId"),
      status,
      after,
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return jsonResponse(
      listOrganizationInvitationsResponseSchema.parse({
        invitations: result.value.invitations.map(organizationInvitationDto),
        nextCursor: result.value.next ? encodeInvitationCursor(result.value.next, status) : null,
      }),
    );
  });

  secured.openapi(revokeOrganizationInvitationRoute, async (c) => {
    const params = c.req.valid("param");
    const result = await organizations.revokeOrganizationInvitation.execute({
      organizationId: asOrganizationId(params.organizationId),
      actorId: c.get("actorId"),
      invitationId: params.invitationId,
    });
    if (!result.isOk()) return failureToHttp(result.error);
    return new Response(null, { status: 204 });
  });

  secured.openapi(acceptOrganizationInvitationRoute, async (c) => {
    const actorId = c.get("actorId");
    const body = c.req.valid("json");

    const result = await organizations.acceptInvitation.execute({
      token: body.token,
      actorId,
    });
    if (!result.isOk()) {
      return failureToHttp(result.error);
    }

    return jsonResponse(
      acceptInvitationResponseSchema.parse({
        organizationId: result.value.organizationId,
        organizationName: result.value.organizationName,
        role: result.value.role,
        competitionId: result.value.competitionId,
        competitionRole: result.value.competitionRole,
      }),
    );
  });

  secured.openapi(previewInvitationRoute, async (c) => {
    const body = c.req.valid("json");
    const inspected = await organizations.inspectInvitation.execute({
      actorId: c.get("actorId"),
      token: body.token,
    });
    if (!inspected.isOk()) {
      return failureToHttp(
        inspected.error,
        invitationRedemptionConflictStatus(inspected.error.code),
      );
    }

    if (inspected.value.kind === "competition") {
      const draft = await deps.modules.competitions.getDraft.execute({
        organizationId: inspected.value.organizationId,
        competitionId: inspected.value.competitionId,
      });
      if (!draft) {
        return failureToHttp(
          new InvitationInvalid({
            code: "organizations.invitation_invalid",
            message: "Invitation competition is unavailable",
          }),
          409,
        );
      }
      return jsonResponse(
        previewInvitationResponseSchema.parse({
          kind: "competition",
          organizationId: inspected.value.organizationId,
          organizationName: inspected.value.organizationName,
          competitionId: inspected.value.competitionId,
          competitionName: draft.competition.name,
          competitionRole: inspected.value.competitionRole,
          expiresAt: inspected.value.expiresAt.toISOString(),
        }),
      );
    }

    return jsonResponse(
      previewInvitationResponseSchema.parse({
        kind: "organization",
        organizationId: inspected.value.organizationId,
        organizationName: inspected.value.organizationName,
        role: inspected.value.role,
        expiresAt: inspected.value.expiresAt.toISOString(),
      }),
    );
  });

  secured.openapi(redeemInvitationRoute, async (c) => {
    const body = c.req.valid("json");
    const result = await deps.modules.competitionInvitations.acceptAny({
      actorId: c.get("actorId"),
      token: body.token,
    });
    if (!result.isOk()) {
      return failureToHttp(result.error, invitationRedemptionConflictStatus(result.error.code));
    }

    if (result.value.kind === "competition") {
      const { invitation, competitionId, competitionName } = result.value;
      return jsonResponse(
        redeemInvitationResponseSchema.parse({
          organizationId: invitation.organizationId,
          organizationName: invitation.organizationName,
          role: invitation.role,
          competitionId,
          competitionName,
          competitionRole: invitation.competitionRole,
          destination: {
            kind: "competition",
            organizationId: invitation.organizationId,
            competitionId,
          },
        }),
      );
    }

    const { invitation } = result.value;
    return jsonResponse(
      redeemInvitationResponseSchema.parse({
        organizationId: invitation.organizationId,
        organizationName: invitation.organizationName,
        role: invitation.role,
        competitionId: null,
        competitionName: null,
        competitionRole: null,
        destination: {
          kind: "organization",
          organizationId: invitation.organizationId,
        },
      }),
    );
  });

  app.route("/", secured);
}

function invitationRedemptionConflictStatus(code: string): number | undefined {
  return code === "organizations.invitation_invalid" ||
    code === "organizations.invitation_exhausted"
    ? 409
    : undefined;
}

function organizationInvitationDto(invitation: OrganizationInvitation) {
  return {
    id: invitation.id,
    role: invitation.role,
    email: invitation.email ?? null,
    status: invitation.status,
    redeemPolicy: invitation.redeemPolicy,
    maxRedemptions: invitation.maxRedemptions,
    redeemedCount: invitation.redeemedCount,
    createdAt: invitation.createdAt.toISOString(),
    expiresAt: invitation.expiresAt.toISOString(),
  };
}
