import { HttpClient, type HttpClientOptions } from "./http.ts";
import { createCompetitionsResource } from "./resources/competitions.ts";
import { createEncountersResource } from "./resources/encounters.ts";
import { createGameDataResource } from "./resources/game-data.ts";
import { createIdentityResource } from "./resources/identity.ts";
import { createMetaResource } from "./resources/meta.ts";
import { createOrganizationsResource } from "./resources/organizations.ts";
import {
  createPublicMediaResource,
  createPublicPortalResource,
} from "./resources/public-portal.ts";
import { createResultsResource } from "./resources/results.ts";
import { createTeamsResource } from "./resources/teams.ts";
import { createAuthorizationResource } from "./resources/authorization.ts";
import { createBillingResource } from "./resources/billing.ts";
import { createStatisticsResource } from "./resources/statistics.ts";
import { createPlayersResource } from "./resources/players.ts";
import { createActivitiesResource } from "./resources/activities.ts";
import { createEntryInvitationsResource } from "./resources/entry-invitations.ts";
import { createEmailResource } from "./resources/email.ts";
import { createSanctionsResource } from "./resources/sanctions.ts";
import { createAuditResource } from "./resources/audit.ts";
import { createRateLimitsResource } from "./resources/rate-limits.ts";

export type CreateFutrobClientOptions = HttpClientOptions;

export function createFutrobClient(options: CreateFutrobClientOptions) {
  const http = new HttpClient(options);

  return {
    meta: createMetaResource(http),
    identity: createIdentityResource(http),
    gameData: createGameDataResource(http),
    organizations: createOrganizationsResource(http),
    competitions: createCompetitionsResource(http),
    teams: createTeamsResource(http),
    encounters: createEncountersResource(http),
    publicPortal: createPublicPortalResource(http),
    publicMedia: createPublicMediaResource(http),
    results: createResultsResource(http),
    authorization: createAuthorizationResource(http),
    billing: createBillingResource(http),
    statistics: createStatisticsResource(http),
    players: createPlayersResource(http),
    activities: createActivitiesResource(http),
    entryInvitations: createEntryInvitationsResource(http),
    email: createEmailResource(http),
    sanctions: createSanctionsResource(http),
    audit: createAuditResource(http),
    rateLimits: createRateLimitsResource(http),
  };
}

export type FutrobClient = ReturnType<typeof createFutrobClient>;
