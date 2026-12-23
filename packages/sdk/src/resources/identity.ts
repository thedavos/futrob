import {
  cancelAccountDeletionResponseSchema,
  confirmPublicAccountDeletionRequestSchema,
  confirmPublicAccountDeletionResponseSchema,
  getAccountDeletionResponseSchema,
  initiatePublicAccountDeletionRequestSchema,
  initiatePublicAccountDeletionResponseSchema,
  requestAccountDeletionRequestSchema,
  requestAccountDeletionResponseSchema,
  type CancelAccountDeletionResponse,
  type ConfirmPublicAccountDeletionRequest,
  type ConfirmPublicAccountDeletionResponse,
  type GetAccountDeletionResponse,
  type InitiatePublicAccountDeletionRequest,
  type InitiatePublicAccountDeletionResponse,
  type RequestAccountDeletionRequest,
  type RequestAccountDeletionResponse,
  completeInvitationOnboardingRequestSchema,
  completeInvitationOnboardingResponseSchema,
  inspectCompetitionInvitationRequestSchema,
  inspectCompetitionInvitationResponseSchema,
  completeOrganizationOnboardingRequestSchema,
  completeOrganizationOnboardingResponseSchema,
  completePlayerOnboardingRequestSchema,
  completePlayerOnboardingResponseSchema,
  getActorPreferencesResponseSchema,
  getMeBootstrapResponseSchema,
  getOnboardingStatusResponseSchema,
  saveActorPreferencesRequestSchema,
  saveActorPreferencesResponseSchema,
  saveOnboardingProgressRequestSchema,
  saveOnboardingProgressResponseSchema,
  type CompleteInvitationOnboardingRequest,
  type CompleteInvitationOnboardingResponse,
  type InspectCompetitionInvitationRequest,
  type InspectCompetitionInvitationResponse,
  type CompleteOrganizationOnboardingRequest,
  type CompleteOrganizationOnboardingResponse,
  type CompletePlayerOnboardingRequest,
  type CompletePlayerOnboardingResponse,
  type GetActorPreferencesResponse,
  type GetMeBootstrapResponse,
  type GetOnboardingStatusResponse,
  type PermissionDto,
  type SaveActorPreferencesRequest,
  type SaveActorPreferencesResponse,
  type SaveOnboardingProgressRequest,
  type SaveOnboardingProgressResponse,
} from "@futrob/api-contracts";
import type { HttpClient, RequestOptions } from "../http.ts";

export function createIdentityResource(http: HttpClient) {
  return {
    async getBootstrap(
      input: {
        readonly organizationId?: string;
        readonly competitionId?: string;
        readonly teamId?: string;
        readonly permissions?: readonly PermissionDto[];
      } = {},
      options: RequestOptions = {},
    ): Promise<GetMeBootstrapResponse> {
      const query = new URLSearchParams();
      if (input.organizationId) query.set("organizationId", input.organizationId);
      if (input.competitionId) query.set("competitionId", input.competitionId);
      if (input.teamId) query.set("teamId", input.teamId);
      if (input.permissions?.length) query.set("permissions", input.permissions.join(","));
      const suffix = query.size > 0 ? `?${query.toString()}` : "";
      return http.request({
        path: `/me/bootstrap${suffix}`,
        method: "GET",
        options,
        parse: (data) => getMeBootstrapResponseSchema.parse(data),
      });
    },

    async getAccountDeletion(options: RequestOptions = {}): Promise<GetAccountDeletionResponse> {
      return http.request({
        path: "/identity/account/deletion",
        method: "GET",
        options,
        parse: (data) => getAccountDeletionResponseSchema.parse(data),
      });
    },

    /** Schedules deletion and signs the account out of every session, this one included. */
    async requestAccountDeletion(
      input: RequestAccountDeletionRequest,
      options: RequestOptions = {},
    ): Promise<RequestAccountDeletionResponse> {
      const body = requestAccountDeletionRequestSchema.parse(input);
      return http.request({
        path: "/identity/account/deletion",
        method: "POST",
        body,
        options,
        parse: (data) => requestAccountDeletionResponseSchema.parse(data),
      });
    },

    async cancelAccountDeletion(
      options: RequestOptions = {},
    ): Promise<CancelAccountDeletionResponse> {
      return http.request({
        path: "/identity/account/deletion",
        method: "DELETE",
        options,
        parse: (data) => cancelAccountDeletionResponseSchema.parse(data),
      });
    },

    /** Starts signed-out account deletion with uniform anti-enumeration response. */
    async initiatePublicAccountDeletion(
      input: InitiatePublicAccountDeletionRequest,
      options: RequestOptions = {},
    ): Promise<InitiatePublicAccountDeletionResponse> {
      const body = initiatePublicAccountDeletionRequestSchema.parse(input);
      return http.request({
        path: "/public/account-deletion",
        method: "POST",
        body,
        options,
        parse: (data) => initiatePublicAccountDeletionResponseSchema.parse(data),
      });
    },

    /** Verifies the emailed one-time token and schedules deletion through ADR-0030. */
    async confirmPublicAccountDeletion(
      input: ConfirmPublicAccountDeletionRequest,
      options: RequestOptions = {},
    ): Promise<ConfirmPublicAccountDeletionResponse> {
      const body = confirmPublicAccountDeletionRequestSchema.parse(input);
      return http.request({
        path: "/public/account-deletion/confirm",
        method: "POST",
        body,
        options,
        parse: (data) => confirmPublicAccountDeletionResponseSchema.parse(data),
      });
    },

    async getActorPreferences(options: RequestOptions = {}): Promise<GetActorPreferencesResponse> {
      return http.request({
        path: "/identity/preferences",
        method: "GET",
        options,
        parse: (data) => getActorPreferencesResponseSchema.parse(data),
      });
    },

    async saveActorPreferences(
      input: SaveActorPreferencesRequest,
      options: RequestOptions = {},
    ): Promise<SaveActorPreferencesResponse> {
      const body = saveActorPreferencesRequestSchema.parse(input);
      return http.request({
        path: "/identity/preferences",
        method: "PUT",
        body,
        options,
        parse: (data) => saveActorPreferencesResponseSchema.parse(data),
      });
    },

    async getOnboardingStatus(options: RequestOptions = {}): Promise<GetOnboardingStatusResponse> {
      return http.request({
        path: "/identity/onboarding",
        method: "GET",
        options,
        parse: (data) => getOnboardingStatusResponseSchema.parse(data),
      });
    },

    async saveOnboardingProgress(
      input: SaveOnboardingProgressRequest,
      options: RequestOptions = {},
    ): Promise<SaveOnboardingProgressResponse> {
      const body = saveOnboardingProgressRequestSchema.parse(input);
      return http.request({
        path: "/identity/onboarding",
        method: "PATCH",
        body,
        options,
        parse: (data) => saveOnboardingProgressResponseSchema.parse(data),
      });
    },

    async completeOrganizationOnboarding(
      input: CompleteOrganizationOnboardingRequest,
      options: RequestOptions = {},
    ): Promise<CompleteOrganizationOnboardingResponse> {
      const body = completeOrganizationOnboardingRequestSchema.parse(input);
      return http.request({
        path: "/identity/onboarding/organization",
        method: "POST",
        body,
        options,
        parse: (data) => completeOrganizationOnboardingResponseSchema.parse(data),
      });
    },

    async completeInvitationOnboarding(
      input: CompleteInvitationOnboardingRequest,
      options: RequestOptions = {},
    ): Promise<CompleteInvitationOnboardingResponse> {
      const body = completeInvitationOnboardingRequestSchema.parse(input);
      return http.request({
        path: "/identity/onboarding/invitation",
        method: "POST",
        body,
        options,
        parse: (data) => completeInvitationOnboardingResponseSchema.parse(data),
      });
    },

    async inspectCompetitionInvitation(
      input: InspectCompetitionInvitationRequest,
      options: RequestOptions = {},
    ): Promise<InspectCompetitionInvitationResponse> {
      const body = inspectCompetitionInvitationRequestSchema.parse(input);
      return http.request({
        path: "/identity/onboarding/invitation/preview",
        method: "POST",
        body,
        options,
        parse: (data) => inspectCompetitionInvitationResponseSchema.parse(data),
      });
    },

    async completePlayerOnboarding(
      input: CompletePlayerOnboardingRequest,
      options: RequestOptions = {},
    ): Promise<CompletePlayerOnboardingResponse> {
      const body = completePlayerOnboardingRequestSchema.parse(input);
      return http.request({
        path: "/identity/onboarding/player",
        method: "POST",
        body,
        options,
        parse: (data) => completePlayerOnboardingResponseSchema.parse(data),
      });
    },
  };
}

export type IdentityResource = ReturnType<typeof createIdentityResource>;
