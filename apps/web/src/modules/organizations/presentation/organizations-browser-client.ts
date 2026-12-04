import type {
  AcceptInvitationRequest,
  ChangeOrganizationRoleRequest,
  CreateCompetitionInvitationRequest,
  CreateOrganizationInvitationRequest,
  CreateOrganizationRequest,
  ListOrganizationInvitationsQuery,
  OrganizationNameAvailabilityRequest,
  OrganizationSlugAvailabilityRequest,
  PostAuthDestinationDto,
  SetOrganizationLogoRequest,
  UpdateOrganizationProfileRequest,
} from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { z } from "zod";
import { readBrowserApiError } from "@/shared/infrastructure/http/browser-api-error.ts";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";

const uploadedLogoSchema = z.object({ key: z.string().min(1) });

const organizations = () => browserSdkClient().organizations;

/**
 * Organization reads and writes through the shared browser SDK (web BFF); errors arrive as
 * `FutrobApiError`. Storybook swaps this module for `organizations-story-client.ts`.
 */
export const organizationsBrowserClient = {
  listMembers: (organizationId: string, options: { readonly signal?: AbortSignal } = {}) =>
    organizations().listMembers(organizationId, { signal: options.signal }),
  changeMemberRole: (
    organizationId: string,
    actorId: string,
    input: ChangeOrganizationRoleRequest,
  ) => browserSdkClient().authorization.changeOrganizationRole(organizationId, actorId, input),
  listMemberGrants: (
    organizationId: string,
    actorId: string,
    options: { readonly signal?: AbortSignal } = {},
  ) =>
    browserSdkClient().authorization.listGrants(
      {
        organizationId,
        scopeType: "organization",
        scopeId: organizationId,
        targetActorId: actorId,
      },
      { signal: options.signal },
    ),
  createOrganizationInvitation: (
    organizationId: string,
    input: CreateOrganizationInvitationRequest,
  ) => organizations().createInvitation(organizationId, input),
  listInvitations: (
    organizationId: string,
    query: ListOrganizationInvitationsQuery,
    options: { readonly signal?: AbortSignal } = {},
  ) => organizations().listInvitations(organizationId, query, { signal: options.signal }),
  revokeInvitation: (organizationId: string, invitationId: string) =>
    organizations().revokeInvitation(organizationId, invitationId),
  listMine: () => organizations().listMine(),
  resolvePostAuthDestination: () => organizations().resolvePostAuthDestination(),
  create: (input: CreateOrganizationRequest) => organizations().create(input),
  checkNameAvailability: (input: OrganizationNameAvailabilityRequest) =>
    organizations().checkNameAvailability(input),
  checkSlugAvailability: (input: OrganizationSlugAvailabilityRequest) =>
    organizations().checkSlugAvailability(input),
  getProfile: (organizationId: string) => organizations().get(organizationId),
  updateProfile: (organizationId: string, input: UpdateOrganizationProfileRequest) =>
    organizations().updateProfile(organizationId, input),
  setLogo: (organizationId: string, input: SetOrganizationLogoRequest) =>
    organizations().setLogo(organizationId, input),
  /** Raw image upload: the SDK speaks JSON, so the binary body goes through `fetch`. */
  async uploadLogo(
    organizationId: string,
    uploadKey: string,
    file: File,
  ): Promise<{ readonly key: string }> {
    const response = await fetch(
      `/api/v1/organizations/${encodeURIComponent(organizationId)}/logo/${encodeURIComponent(uploadKey)}`,
      {
        method: "PUT",
        credentials: "include",
        headers: { Accept: "application/json", "Content-Type": file.type },
        body: file,
      },
    );
    const raw: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = readBrowserApiError(response, raw, "media.upload_failed");
      throw new FutrobApiError({
        status: response.status,
        body: {
          code: error.code,
          messageKey: `errors.${error.code}`,
          requestId: error.requestId,
          retryAfterSeconds: error.retryAfterSeconds,
        },
      });
    }
    return uploadedLogoSchema.parse(raw);
  },
  acceptInvitation: (input: AcceptInvitationRequest) =>
    browserSdkClient().competitions.acceptInvitation(input),
  createCompetitionInvitation: (
    organizationId: string,
    competitionId: string,
    input: CreateCompetitionInvitationRequest,
  ) => organizations().createCompetitionInvitation(organizationId, competitionId, input),
};

export function pathForPostAuthDestination(destination: PostAuthDestinationDto): string {
  switch (destination.kind) {
    case "onboarding":
      return "/onboarding";
    case "personal":
      return "/player";
    case "organization":
      return `/orgs/${destination.organizationId}`;
    case "organizationPicker":
      return "/orgs";
  }
}
