import {
  accountDeletionStatusSchema,
  getMeBootstrapResponseSchema,
  initiatePublicAccountDeletionResponseSchema,
  runAccountDeletionResponseSchema,
  actorPreferencesSchema,
  onboardingStatusSchema,
  completeOrganizationOnboardingResponseSchema,
  completeInvitationOnboardingResponseSchema,
  inspectCompetitionInvitationResponseSchema,
  completePlayerOnboardingResponseSchema,
} from "@futrob/api-contracts";
import { namedSchema } from "@/http/openapi/named-schema.ts";

export const ActorPreferences = namedSchema("ActorPreferences", actorPreferencesSchema);
export const OnboardingStatus = namedSchema("OnboardingStatus", onboardingStatusSchema);
export const CompleteOrganizationOnboardingResponse = namedSchema(
  "CompleteOrganizationOnboardingResponse",
  completeOrganizationOnboardingResponseSchema,
);
export const CompleteInvitationOnboardingResponse = namedSchema(
  "CompleteInvitationOnboardingResponse",
  completeInvitationOnboardingResponseSchema,
);
export const InspectCompetitionInvitationResponse = namedSchema(
  "InspectCompetitionInvitationResponse",
  inspectCompetitionInvitationResponseSchema,
);
export const CompletePlayerOnboardingResponse = namedSchema(
  "CompletePlayerOnboardingResponse",
  completePlayerOnboardingResponseSchema,
);
export const AccountDeletionStatus = namedSchema(
  "AccountDeletionStatus",
  accountDeletionStatusSchema,
);
export const InitiatePublicAccountDeletionResponse = namedSchema(
  "InitiatePublicAccountDeletionResponse",
  initiatePublicAccountDeletionResponseSchema,
);
export const RunAccountDeletionResponse = namedSchema(
  "RunAccountDeletionResponse",
  runAccountDeletionResponseSchema,
);
export const GetMeBootstrapResponse = namedSchema(
  "GetMeBootstrapResponse",
  getMeBootstrapResponseSchema,
);
