import { defineRoute, PLAN_GATED_DESCRIPTION } from "@/http/openapi/define-route.ts";
import {
  AccountDeletionStatus,
  ActorPreferences,
  GetMeBootstrapResponse,
  InitiatePublicAccountDeletionResponse,
  RunAccountDeletionResponse,
  CompleteInvitationOnboardingResponse,
  CompleteOrganizationOnboardingResponse,
  CompletePlayerOnboardingResponse,
  InspectCompetitionInvitationResponse,
  OnboardingStatus,
} from "@/http/openapi/components.ts";
import {
  completeInvitationOnboardingRequestSchema,
  completeOrganizationOnboardingRequestSchema,
  completePlayerOnboardingRequestSchema,
  confirmPublicAccountDeletionRequestSchema,
  getMeBootstrapQuerySchema,
  initiatePublicAccountDeletionRequestSchema,
  inspectCompetitionInvitationRequestSchema,
  requestAccountDeletionRequestSchema,
  saveActorPreferencesRequestSchema,
  saveOnboardingProgressRequestSchema,
} from "@futrob/api-contracts";

export const getMeBootstrapRoute = defineRoute({
  method: "get",
  path: "/me/bootstrap",
  operationId: "getMeBootstrap",
  tags: ["identity"],
  summary: "Bootstrap the authenticated shell in one request",
  description:
    "Returns account deletion state, onboarding status, UI preferences, post-auth destination, " +
    "organization memberships, accessible competitions, staff/organizer organization competitions, " +
    "player profile, player teams, and optional initial effective access for a requested scope.",
  query: getMeBootstrapQuerySchema,
  success: {
    status: 200,
    description: "Composite authenticated shell payload",
    schema: GetMeBootstrapResponse,
  },
  errors: [400, 401, 404],
  errorDescriptions: { 404: "The account was deleted (`identity.account_deleted`)" },
});

export const getActorPreferencesRoute = defineRoute({
  method: "get",
  path: "/identity/preferences",
  operationId: "getActorPreferences",
  tags: ["identity"],
  summary: "Get the authenticated actor interface preferences",
  success: { status: 200, description: "Current preferences", schema: ActorPreferences },
  errors: [401],
});

export const saveActorPreferencesRoute = defineRoute({
  method: "put",
  path: "/identity/preferences",
  operationId: "saveActorPreferences",
  tags: ["identity"],
  summary: "Replace the authenticated actor interface preferences",
  body: saveActorPreferencesRequestSchema,
  success: { status: 200, description: "Saved preferences", schema: ActorPreferences },
  errors: [400, 401],
});

export const getOnboardingStatusRoute = defineRoute({
  method: "get",
  path: "/identity/onboarding",
  operationId: "getOnboardingStatus",
  tags: ["onboarding"],
  summary: "Get the authenticated actor onboarding state",
  success: { status: 200, description: "Current onboarding state", schema: OnboardingStatus },
  errors: [401],
});

export const saveOnboardingProgressRoute = defineRoute({
  method: "patch",
  path: "/identity/onboarding",
  operationId: "saveOnboardingProgress",
  tags: ["onboarding"],
  summary: "Persist the current onboarding path and step without draft data",
  body: saveOnboardingProgressRequestSchema,
  success: { status: 200, description: "Saved onboarding state", schema: OnboardingStatus },
  errors: [400, 401],
});

export const completeOrganizationOnboardingRoute = defineRoute({
  method: "post",
  path: "/identity/onboarding/organization",
  operationId: "completeOrganizationOnboarding",
  tags: ["onboarding"],
  summary: "Create an organization and complete the organization onboarding path",
  body: completeOrganizationOnboardingRequestSchema,
  success: {
    status: 200,
    description: "Completed organization onboarding",
    schema: CompleteOrganizationOnboardingResponse,
  },
  errors: [400, 401, 402, 409],
  errorDescriptions: { 402: PLAN_GATED_DESCRIPTION },
});

export const completeInvitationOnboardingRoute = defineRoute({
  method: "post",
  path: "/identity/onboarding/invitation",
  operationId: "completeInvitationOnboarding",
  tags: ["onboarding"],
  summary: "Accept an invitation and complete the invitation onboarding path",
  body: completeInvitationOnboardingRequestSchema,
  success: {
    status: 200,
    description: "Completed invitation onboarding",
    schema: CompleteInvitationOnboardingResponse,
  },
  errors: [400, 401, 402, 404, 409, 429],
  errorDescriptions: { 402: PLAN_GATED_DESCRIPTION },
});

export const inspectCompetitionInvitationRoute = defineRoute({
  method: "post",
  path: "/identity/onboarding/invitation/preview",
  operationId: "inspectCompetitionInvitation",
  tags: ["onboarding"],
  summary: "Inspect a competition invitation without consuming it",
  body: inspectCompetitionInvitationRequestSchema,
  success: {
    status: 200,
    description: "Sanitized competition invitation preview",
    schema: InspectCompetitionInvitationResponse,
  },
  errors: [400, 401, 404, 409, 429],
});

export const completePlayerOnboardingRoute = defineRoute({
  method: "post",
  path: "/identity/onboarding/player",
  operationId: "completePlayerOnboarding",
  tags: ["onboarding"],
  summary: "Create a personal profile and complete the player onboarding path",
  body: completePlayerOnboardingRequestSchema,
  success: {
    status: 200,
    description:
      "Completed player onboarding. The optional club association is best-effort: when the game-data provider is unavailable the path still completes and `externalClubAssociation` is `failed`.",
    schema: CompletePlayerOnboardingResponse,
  },
  errors: [400, 401, 404, 409],
  errorDescriptions: { 404: "The provider does not know the requested external club" },
});

export const getAccountDeletionRoute = defineRoute({
  method: "get",
  path: "/identity/account/deletion",
  operationId: "getAccountDeletion",
  tags: ["identity"],
  summary: "Get whether the authenticated account is scheduled for deletion and what blocks it",
  success: {
    status: 200,
    description: "Deletion state and blockers",
    schema: AccountDeletionStatus,
  },
  errors: [401, 404],
  errorDescriptions: { 404: "The account was deleted (`identity.account_deleted`)" },
});

export const requestAccountDeletionRoute = defineRoute({
  method: "post",
  path: "/identity/account/deletion",
  operationId: "requestAccountDeletion",
  tags: ["identity"],
  summary: "Schedule deletion of the authenticated account and sign it out everywhere",
  description:
    "Requires the current password. Deletion runs after the grace period by anonymizing the account (ADR-0030). Repeating the request keeps the original date and signs out again.",
  body: requestAccountDeletionRequestSchema,
  success: { status: 200, description: "Scheduled deletion", schema: AccountDeletionStatus },
  errors: [400, 401, 403, 409],
  errorDescriptions: {
    403: "The password does not match this account (`identity.reauthentication_failed`)",
    409: "The account holds responsibilities listed in `details.blockers` (`identity.account_deletion_blocked`)",
  },
});

export const cancelAccountDeletionRoute = defineRoute({
  method: "delete",
  path: "/identity/account/deletion",
  operationId: "cancelAccountDeletion",
  tags: ["identity"],
  summary: "Cancel a scheduled deletion of the authenticated account",
  description:
    "Leaves the account as it was. Cancelling an account that is not scheduled changes nothing. Once the deletion job has started erasing credentials, the deletion can no longer be cancelled.",
  success: { status: 200, description: "Account is active", schema: AccountDeletionStatus },
  errors: [401, 404, 409],
  errorDescriptions: {
    404: "The account was deleted (`identity.account_deleted`)",
    409: "The deletion already started and will finish (`identity.account_deletion_in_progress`)",
  },
});

export const initiatePublicAccountDeletionRoute = defineRoute({
  method: "post",
  path: "/public/account-deletion",
  operationId: "initiatePublicAccountDeletion",
  tags: ["identity"],
  summary: "Start signed-out account deletion via email ownership verification",
  description:
    "Actor-free BFF route (rate-limited at the web BFF per ADR-0034). Returns a uniform 202 acknowledgement whether or not the email matches an account. Active accounts receive a one-time expiring verification link.",
  body: initiatePublicAccountDeletionRequestSchema,
  success: {
    status: 202,
    description: "Uniform anti-enumeration acknowledgement",
    schema: InitiatePublicAccountDeletionResponse,
  },
  errors: [400, 401, 429, 503],
  errorDescriptions: {
    503: "Email delivery is not configured",
  },
});

export const confirmPublicAccountDeletionRoute = defineRoute({
  method: "post",
  path: "/public/account-deletion/confirm",
  operationId: "confirmPublicAccountDeletion",
  tags: ["identity"],
  summary: "Confirm ownership with the emailed one-time token and schedule account deletion",
  description:
    "Actor-free BFF route. Consumes the one-time token, enforces all ADR-0030 blockers and grace period rules, schedules deletion, and revokes all sessions.",
  body: confirmPublicAccountDeletionRequestSchema,
  success: {
    status: 200,
    description: "Scheduled deletion",
    schema: AccountDeletionStatus,
  },
  errors: [400, 401, 404, 409, 429],
  errorDescriptions: {
    404: "The verification token is invalid/expired (`identity.account_deletion_token_invalid`) or the account was deleted (`identity.account_deleted`)",
    409: "The account holds responsibilities listed in `details.blockers` (`identity.account_deletion_blocked`)",
  },
});

export const runAccountDeletionRoute = defineRoute({
  method: "post",
  path: "/internal/identity/account-deletion/run",
  operationId: "runAccountDeletion",
  tags: ["identity"],
  summary: "Anonymize up to 25 accounts whose deletion grace period has ended",
  description:
    "Service-only Cron target authenticated with the internal bearer secret. Uses the API clock. Each account is anonymized with every context's cleanup in one transaction; accounts with a blocker stay scheduled, and a failed one does not stop the others. Re-running finds no work twice.",
  success: {
    status: 200,
    description:
      "Deleted and postponed accounts in this batch, session revocations still unconfirmed, and erasures to retry",
    schema: RunAccountDeletionResponse,
  },
  errors: [401],
});
