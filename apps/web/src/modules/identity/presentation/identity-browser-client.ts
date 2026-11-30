import type {
  CompleteInvitationOnboardingRequest,
  CompleteOrganizationOnboardingRequest,
  CompletePlayerOnboardingRequest,
  InspectCompetitionInvitationRequest,
  OrganizationNameAvailabilityRequest,
  RequestAccountDeletionRequest,
  SaveActorPreferencesRequest,
  SaveOnboardingProgressRequest,
} from "@futrob/api-contracts";
import { browserSdkClient } from "@/shared/infrastructure/http/browser-sdk-client.ts";

/**
 * Identity, onboarding and account reads and writes through the shared browser SDK (web BFF).
 * Errors arrive as `FutrobApiError`. Kept as a seam so screens and tests swap it in one place.
 */
export const identityBrowserClient = {
  getAccountDeletion: () => browserSdkClient().identity.getAccountDeletion(),
  requestAccountDeletion: (input: RequestAccountDeletionRequest) =>
    browserSdkClient().identity.requestAccountDeletion(input),
  cancelAccountDeletion: () => browserSdkClient().identity.cancelAccountDeletion(),
  checkOrganizationName: (input: OrganizationNameAvailabilityRequest) =>
    browserSdkClient().organizations.checkNameAvailability(input),
  getActorPreferences: () => browserSdkClient().identity.getActorPreferences(),
  saveActorPreferences: (input: SaveActorPreferencesRequest) =>
    browserSdkClient().identity.saveActorPreferences(input),
  getOnboardingStatus: () => browserSdkClient().identity.getOnboardingStatus(),
  saveOnboardingProgress: (input: SaveOnboardingProgressRequest) =>
    browserSdkClient().identity.saveOnboardingProgress(input),
  completeOrganizationOnboarding: (input: CompleteOrganizationOnboardingRequest) =>
    browserSdkClient().identity.completeOrganizationOnboarding(input),
  completeInvitationOnboarding: (input: CompleteInvitationOnboardingRequest) =>
    browserSdkClient().identity.completeInvitationOnboarding(input),
  inspectCompetitionInvitation: (input: InspectCompetitionInvitationRequest) =>
    browserSdkClient().identity.inspectCompetitionInvitation(input),
  completePlayerOnboarding: (input: CompletePlayerOnboardingRequest) =>
    browserSdkClient().identity.completePlayerOnboarding(input),
};
