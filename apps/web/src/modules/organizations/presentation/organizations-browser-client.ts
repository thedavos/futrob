import type {
  AcceptInvitationRequest,
  AuthorizationScopeDto,
  ChangeOrganizationRoleRequest,
  CreateCompetitionInvitationRequest,
  CreateOrganizationInvitationRequest,
  CreateOrganizationRequest,
  ListOrganizationInvitationsQuery,
  OrganizationNameAvailabilityRequest,
  OrganizationSlugAvailabilityRequest,
  SetOrganizationLogoRequest,
  UpdateOrganizationProfileRequest,
  UpsertAccessGrantRequest,
} from "@futrob/api-contracts";
import { FutrobApiError } from "@futrob/sdk";
import { z } from "zod";
import { readBrowserApiError } from "@/shared/infrastructure/http/browser-api-error.ts";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";
import { MAX_LOGO_EDGE, shrinkImage } from "@/shared/infrastructure/media/shrink-image.ts";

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
  /** Every grant the member holds in the organization, at any scope. */
  listMemberGrants: (
    organizationId: string,
    actorId: string,
    options: { readonly signal?: AbortSignal } = {},
  ) =>
    browserSdkClient().authorization.listMemberGrants(organizationId, actorId, {
      signal: options.signal,
    }),
  upsertGrant: (input: UpsertAccessGrantRequest) =>
    browserSdkClient().authorization.upsertGrant(input),
  revokeGrant: (grantId: string, scope: AuthorizationScopeDto) =>
    browserSdkClient().authorization.deleteGrant(grantId, scope),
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
    const image = await shrinkImage(file, MAX_LOGO_EDGE);
    const response = await fetch(
      `/api/v1/organizations/${encodeURIComponent(organizationId)}/logo/${encodeURIComponent(uploadKey)}`,
      {
        method: "PUT",
        credentials: "include",
        headers: { Accept: "application/json", "Content-Type": image.type },
        body: image,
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
  previewInvitation: (input: AcceptInvitationRequest) => organizations().previewInvitation(input),
  acceptInvitation: (input: AcceptInvitationRequest) => organizations().redeemInvitation(input),
  createCompetitionInvitation: (
    organizationId: string,
    competitionId: string,
    input: CreateCompetitionInvitationRequest,
  ) => organizations().createCompetitionInvitation(organizationId, competitionId, input),
};

export { pathForPostAuthDestination } from "./post-auth-destination-path.ts";
