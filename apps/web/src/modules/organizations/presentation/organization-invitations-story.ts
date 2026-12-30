import type {
  AcceptInvitationRequest,
  CreateInvitationRequest,
  CreateInvitationResponse,
  CreateOrganizationInvitationRequest,
  PreviewInvitationResponse,
  RedeemInvitationResponse,
} from "@futrob/api-contracts";
import { futrobApiError } from "@futrob/sdk/testing";

export type OrganizationsInvitationStoryState =
  | "success"
  | "pending"
  | "expired"
  | "notFound"
  | "rateLimited"
  | "error";

const hang = <T>(): Promise<T> => new Promise(() => undefined);

const ACCEPTED_INVITATION: RedeemInvitationResponse = {
  organizationId: "org-story",
  organizationName: "Liga Story",
  role: "member",
  competitionId: "competition-story",
  competitionName: "Copa Story",
  competitionRole: "player",
  destination: {
    kind: "competition",
    organizationId: "org-story",
    competitionId: "competition-story",
  },
};

const PREVIEWED_INVITATION: PreviewInvitationResponse = {
  kind: "competition",
  organizationId: "org-story",
  organizationName: "Liga Story",
  competitionId: "competition-story",
  competitionName: "Copa Story",
  competitionRole: "player",
  expiresAt: "2026-12-31T00:00:00.000Z",
};

function invitationError(code: string, status = 400, retryAfterSeconds?: number) {
  return futrobApiError(status, code, {
    requestId: "2170e2f6-a47e-4338-83c3-27c054630810",
    retryAfterSeconds,
  });
}

export function previewStoryInvitation(
  _input: AcceptInvitationRequest,
): Promise<PreviewInvitationResponse> {
  return Promise.resolve(PREVIEWED_INVITATION);
}

export function acceptStoryInvitation(
  scenario: OrganizationsInvitationStoryState,
): Promise<RedeemInvitationResponse> {
  switch (scenario) {
    case "pending":
      return hang();
    case "expired":
      return Promise.reject(invitationError("organizations.invitation_expired"));
    case "notFound":
      return Promise.reject(invitationError("organizations.invitation_not_found"));
    case "rateLimited":
      return Promise.reject(invitationError("api.rate_limited", 429, 12));
    case "error":
      return Promise.reject(invitationError("organizations.client_error", 503));
    case "success":
      return Promise.resolve(ACCEPTED_INVITATION);
    default: {
      const _exhaustive: never = scenario;
      return _exhaustive;
    }
  }
}

export function createStoryOrganizationInvitation(
  scenario: "success" | "pending" | "error",
  _input: CreateOrganizationInvitationRequest,
): Promise<CreateInvitationResponse> {
  switch (scenario) {
    case "pending":
      return hang();
    case "error":
      return Promise.reject(invitationError("organizations.client_error", 503));
    case "success":
      return Promise.resolve({
        invitationId: "3f6b2a1c-9d4e-4c7a-8b21-5e0d7a2c9f41",
        competitionId: null,
        token: "organization-story-token",
        expiresAt: "2026-10-30T00:00:00.000Z",
        redeemPolicy: "single",
        maxRedemptions: 1,
      });
  }
}

export function createStoryCompetitionInvitation(
  _input: CreateInvitationRequest,
): Promise<CreateInvitationResponse> {
  return Promise.resolve({
    invitationId: "invitation-story",
    competitionId: "competition-story",
    token: "story-token",
    expiresAt: "2026-09-15T00:00:00.000Z",
    redeemPolicy: "single",
    maxRedemptions: 1,
  });
}
