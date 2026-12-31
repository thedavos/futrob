import type { FutrobApiError } from "@futrob/sdk";
import { futrobApiError } from "@futrob/sdk/testing";
import type {
  AccessGrantDto,
  AuthorizationScopeDto,
  ChangeOrganizationRoleRequest,
  ListMemberAccessGrantsResponse,
  OrganizationRoleAssignmentDto,
  AcceptInvitationRequest,
  CreateInvitationRequest,
  CreateOrganizationInvitationRequest,
  CreateOrganizationRequest,
  CreateOrganizationResponse,
  ListMyMembershipsResponse,
  ListOrganizationInvitationsQuery,
  ListOrganizationInvitationsResponse,
  ListOrganizationMembersResponse,
  OrganizationInvitationDto,
  OrganizationNameAvailabilityRequest,
  OrganizationNameAvailabilityResponse,
  OrganizationProfileDto,
  OrganizationSlugAvailabilityRequest,
  OrganizationSlugAvailabilityResponse,
  ResolvePostAuthDestinationResponse,
  SetOrganizationLogoRequest,
  UpdateOrganizationProfileRequest,
  UpsertAccessGrantRequest,
} from "@futrob/api-contracts";
import * as grantStory from "./organization-grants-story.ts";
import * as invitationStory from "./organization-invitations-story.ts";
export type { OrganizationsInvitationStoryState } from "./organization-invitations-story.ts";

/** Storybook-only client. Production code keeps `organizations-browser-client.ts`. */

export type OrganizationsCreateStoryState =
  | "success"
  | "nameTaken"
  | "nameTakenOnCreate"
  | "checkFailed"
  | "pending"
  | "error";

export type OrganizationsSlugStoryState = "free" | "taken" | "invalid" | "failed";

export type OrganizationsProfileStoryState =
  | "success"
  | "slugConflict"
  | "pending"
  | "error"
  | "forbidden";

export type OrganizationsLogoStoryState = "success" | "uploadFailed" | "pending";

export const STORY_ORGANIZATION_PROFILE: OrganizationProfileDto = {
  organizationId: "org-story",
  name: "Liga Story",
  slug: "liga-story",
  timeZone: "America/Lima",
  logo: { kind: "monogram" },
};

export type OrganizationsStoryState = {
  readonly createInvitation: "success" | "pending" | "error";
  readonly slugCheck: OrganizationsSlugStoryState;
  readonly profile: OrganizationProfileDto;
  readonly profileLoad: "success" | "pending" | "error";
  readonly profileSave: OrganizationsProfileStoryState;
  readonly logo: OrganizationsLogoStoryState;
  readonly acceptInvitation: invitationStory.OrganizationsInvitationStoryState;
  readonly createOrganization: OrganizationsCreateStoryState;
  readonly members: ListOrganizationMembersResponse["members"];
  readonly membershipsLoad: "success" | "pending" | "error" | "forbidden";
  readonly memberships: ListMyMembershipsResponse;
  readonly changeRole: "success" | "pending" | "lastOrganizer";
  readonly grants: ListMemberAccessGrantsResponse["grants"];
  readonly grantsLoad: "success" | "pending" | "error";
  readonly grantWrite: grantStory.GrantWriteStory;
  readonly invitations: readonly OrganizationInvitationDto[];
  readonly revokeInvitation: "success" | "pending" | "alreadyDecided";
};

const hang = <T>(): Promise<T> => new Promise(() => undefined);

const DEFAULT_STATE: OrganizationsStoryState = {
  createInvitation: "success",
  slugCheck: "free",
  profile: STORY_ORGANIZATION_PROFILE,
  profileLoad: "success",
  profileSave: "success",
  logo: "success",
  acceptInvitation: "success",
  createOrganization: "success",
  members: [],
  membershipsLoad: "success",
  memberships: { memberships: [] },
  changeRole: "success",
  grants: [],
  grantsLoad: "success",
  grantWrite: "success",
  invitations: [],
  revokeInvitation: "success",
};

let state = DEFAULT_STATE;

export function configureOrganizationsStory(next: Partial<OrganizationsStoryState>): void {
  state = { ...DEFAULT_STATE, ...next };
}

function invitationError(code: string, status = 400, retryAfterSeconds?: number): FutrobApiError {
  return futrobApiError(status, code, {
    requestId: "2170e2f6-a47e-4338-83c3-27c054630810",
    retryAfterSeconds: retryAfterSeconds,
  });
}

export const organizationsBrowserClient = {
  async listMembers(_organizationId: string): Promise<ListOrganizationMembersResponse> {
    return { members: state.members };
  },
  changeMemberRole(
    organizationId: string,
    actorId: string,
    input: ChangeOrganizationRoleRequest,
  ): Promise<OrganizationRoleAssignmentDto> {
    if (state.changeRole === "pending") return hang();
    if (state.changeRole === "lastOrganizer")
      return Promise.reject(invitationError("authorization.last_organizer", 409));
    state = {
      ...state,
      members: state.members.map((member) =>
        member.actorId === actorId ? { ...member, role: input.role } : member,
      ),
    };
    return Promise.resolve({
      organizationId,
      actorId,
      role: input.role,
      createdAt: "2026-08-01T12:00:00.000Z",
    });
  },
  listMemberGrants(
    _organizationId: string,
    _actorId: string,
  ): Promise<ListMemberAccessGrantsResponse> {
    if (state.grantsLoad === "pending") return hang();
    if (state.grantsLoad === "error") return Promise.reject(grantStory.loadFailure());
    return Promise.resolve({ grants: state.grants });
  },
  upsertGrant(input: UpsertAccessGrantRequest): Promise<AccessGrantDto> {
    if (state.grantWrite === "pending") return hang();
    if (state.grantWrite !== "success")
      return Promise.reject(grantStory.writeFailure(state.grantWrite));
    const grant = grantStory.grant(input, `grant-${state.grants.length + 1}`);
    state = { ...state, grants: [...state.grants, grant] };
    return Promise.resolve(grant);
  },
  revokeGrant(grantId: string, _scope: AuthorizationScopeDto): Promise<void> {
    if (state.grantWrite === "pending") return hang();
    if (state.grantWrite === "forbidden")
      return Promise.reject(grantStory.writeFailure("forbidden"));
    state = { ...state, grants: state.grants.filter((grant) => grant.id !== grantId) };
    return Promise.resolve();
  },
  listInvitations(
    _organizationId: string,
    query: ListOrganizationInvitationsQuery,
  ): Promise<ListOrganizationInvitationsResponse> {
    return Promise.resolve({
      invitations: state.invitations.filter((invitation) => invitation.status === query.status),
      nextCursor: null,
    });
  },
  revokeInvitation(_organizationId: string, invitationId: string): Promise<void> {
    switch (state.revokeInvitation) {
      case "pending":
        return hang();
      case "alreadyDecided":
        return Promise.reject(invitationError("organizations.invitation_already_decided", 409));
      case "success":
        state = {
          ...state,
          invitations: state.invitations.map((invitation) =>
            invitation.id === invitationId && invitation.status === "pending"
              ? { ...invitation, status: "revoked" }
              : invitation,
          ),
        };
        return Promise.resolve();
      default: {
        const _exhaustive: never = state.revokeInvitation;
        return _exhaustive;
      }
    }
  },
  listMine(): Promise<ListMyMembershipsResponse> {
    if (state.membershipsLoad === "pending") return hang();
    if (state.membershipsLoad === "error")
      return Promise.reject(new Error("Could not load memberships"));
    if (state.membershipsLoad === "forbidden")
      return Promise.reject(futrobApiError(403, "authorization.forbidden"));
    return Promise.resolve(state.memberships);
  },

  resolvePostAuthDestination(): Promise<ResolvePostAuthDestinationResponse> {
    return Promise.resolve({ destination: { kind: "onboarding" }, memberships: [] });
  },

  checkNameAvailability(
    _input: OrganizationNameAvailabilityRequest,
  ): Promise<OrganizationNameAvailabilityResponse> {
    switch (state.createOrganization) {
      case "nameTaken":
        return Promise.resolve({ available: false });
      case "checkFailed":
        return Promise.reject(invitationError("organizations.client_error", 503));
      case "success":
      case "nameTakenOnCreate":
      case "pending":
      case "error":
        return Promise.resolve({ available: true });
      default: {
        const _exhaustive: never = state.createOrganization;
        return _exhaustive;
      }
    }
  },

  create(input: CreateOrganizationRequest): Promise<CreateOrganizationResponse> {
    switch (state.createOrganization) {
      case "pending":
        return hang();
      case "nameTakenOnCreate":
        return Promise.reject(invitationError("organizations.name_conflict", 409));
      case "error":
        return Promise.reject(invitationError("organizations.client_error", 503));
      case "success":
      case "nameTaken":
      case "checkFailed":
        return Promise.resolve({
          organizationId: "org-story",
          name: input.name,
          slug: input.slug ?? "org-story",
          timeZone: input.timeZone,
          logo: { kind: "monogram" },
          role: "organizer",
        });
      default: {
        const _exhaustive: never = state.createOrganization;
        return _exhaustive;
      }
    }
  },

  checkSlugAvailability(
    input: OrganizationSlugAvailabilityRequest,
  ): Promise<OrganizationSlugAvailabilityResponse> {
    switch (state.slugCheck) {
      case "free":
        return Promise.resolve({ available: true });
      case "taken":
        // Only the plain slug is taken; the suggested `-2` variant is free.
        return Promise.resolve(
          input.slug.endsWith("-2")
            ? { available: true }
            : { available: false, reason: "taken", suggestion: `${input.slug}-2` },
        );
      case "invalid":
        return Promise.resolve({ available: false, reason: "invalid", suggestion: "liga-story" });
      case "failed":
        return Promise.reject(invitationError("organizations.client_error", 503));
      default: {
        const _exhaustive: never = state.slugCheck;
        return _exhaustive;
      }
    }
  },

  getProfile(_organizationId: string): Promise<OrganizationProfileDto> {
    switch (state.profileLoad) {
      case "pending":
        return hang();
      case "error":
        return Promise.reject(invitationError("organizations.client_error", 503));
      case "success":
        return Promise.resolve(state.profile);
      default: {
        const _exhaustive: never = state.profileLoad;
        return _exhaustive;
      }
    }
  },

  updateProfile(
    _organizationId: string,
    input: UpdateOrganizationProfileRequest,
  ): Promise<OrganizationProfileDto> {
    switch (state.profileSave) {
      case "pending":
        return hang();
      case "slugConflict":
        return Promise.reject(invitationError("organizations.slug_conflict", 409));
      case "forbidden":
        return Promise.reject(invitationError("organizations.forbidden", 403));
      case "error":
        return Promise.reject(invitationError("organizations.client_error", 503));
      case "success": {
        const current = state.profile;
        state = {
          ...state,
          profile: {
            ...current,
            name: input.name ?? current.name,
            slug: input.slug ?? current.slug,
            timeZone: input.timeZone ?? current.timeZone,
          },
        };
        return Promise.resolve(state.profile);
      }
      default: {
        const _exhaustive: never = state.profileSave;
        return _exhaustive;
      }
    }
  },

  setLogo(
    _organizationId: string,
    input: SetOrganizationLogoRequest,
  ): Promise<OrganizationProfileDto> {
    state = { ...state, profile: { ...state.profile, logo: input.logo } };
    return Promise.resolve(state.profile);
  },

  uploadLogo(
    organizationId: string,
    uploadKey: string,
    _file: File,
  ): Promise<{ readonly key: string }> {
    switch (state.logo) {
      case "pending":
        return hang();
      case "uploadFailed":
        return Promise.reject(invitationError("media.unsupported_type", 415));
      case "success":
        return Promise.resolve({ key: `organization-logos/${organizationId}/${uploadKey}.png` });
      default: {
        const _exhaustive: never = state.logo;
        return _exhaustive;
      }
    }
  },

  previewInvitation: (input: AcceptInvitationRequest) =>
    invitationStory.previewStoryInvitation(input),

  acceptInvitation: (_input: AcceptInvitationRequest) =>
    invitationStory.acceptStoryInvitation(state.acceptInvitation),

  createOrganizationInvitation: (
    _organizationId: string,
    input: CreateOrganizationInvitationRequest,
  ) => invitationStory.createStoryOrganizationInvitation(state.createInvitation, input),

  createCompetitionInvitation: (
    _organizationId: string,
    _competitionId: string,
    input: CreateInvitationRequest,
  ) => invitationStory.createStoryCompetitionInvitation(input),
};
