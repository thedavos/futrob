export { createFutrobClient, type CreateFutrobClientOptions, type FutrobClient } from "./client.ts";
export {
  FutrobApiError,
  FutrobRequestTimeoutError,
  parseApiErrorBody,
  parseRetryAfterSeconds,
} from "./errors.ts";
export {
  HttpClient,
  type HttpClientOptions,
  type HttpRequestInput,
  type RequestOptions,
} from "./http.ts";
export {
  createMemoryConditionalReadStore,
  type ConditionalReadEntry,
  type ConditionalReadStore,
  type ConditionalReadsOptions,
} from "./conditional-reads.ts";
export { httpResponseBodySchema, type HttpResponseBody } from "./wire-body.ts";
export { buildRosterInvitationShareUrl } from "./roster-invitation-share-url.ts";
export {
  entryInvitationDisplayStatus,
  type EntryInvitationDisplayStatus,
} from "./entry-invitation-status.ts";
export { buildEntryInvitationShareUrl, buildWhatsAppShareUrl } from "./entry-invitation-share.ts";

export type { ActivitiesResource, ListActivitiesInput } from "./resources/activities.ts";
export type { EmailResource } from "./resources/email.ts";
export type { AuthorizationResource } from "./resources/authorization.ts";
export {
  isPlanGatedErrorCode,
  PLAN_GATED_ERROR_CODES,
  type BillingResource,
  type PlanGatedErrorCode,
} from "./resources/billing.ts";
export type { CompetitionsResource } from "./resources/competitions.ts";
export type {
  EntryInvitationsResource,
  EntryInvitationTarget,
} from "./resources/entry-invitations.ts";
export type { EncountersResource, ScheduleChangeProposalTarget } from "./resources/encounters.ts";
export type { GameDataResource } from "./resources/game-data.ts";
export type { IdentityResource } from "./resources/identity.ts";
export type { MetaResource } from "./resources/meta.ts";
export type { OrganizationsResource } from "./resources/organizations.ts";
export type { PlayersResource } from "./resources/players.ts";
export type { PublicCompetitionRef, PublicPortalResource } from "./resources/public-portal.ts";
export type { ResultsResource } from "./resources/results.ts";
export type { RosterInvitationsResource } from "./resources/roster-invitations.ts";
export type { RostersResource } from "./resources/rosters.ts";
export type { SanctionsResource } from "./resources/sanctions.ts";
export type { AuditResource } from "./resources/audit.ts";
export type { StatisticsResource, GetMyRecentMatchInput } from "./resources/statistics.ts";
export type { TeamsResource } from "./resources/teams.ts";
export type { TeamExternalClubsResource } from "./resources/external-clubs.ts";
export * from "./account/index.ts";
export * from "./workspace/index.ts";
export * from "./match-center/index.ts";
export * from "./competition/index.ts";
export * from "./player/index.ts";
export * from "./scheduling/index.ts";
export * from "./team/index.ts";
export * from "./activity/index.ts";
