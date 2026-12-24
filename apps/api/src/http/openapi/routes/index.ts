import * as authorization from "@/http/openapi/routes/authorization.ts";
import * as audit from "@/http/openapi/routes/audit.ts";
import * as billing from "@/http/openapi/routes/billing.ts";
import * as competitions from "@/http/openapi/routes/competitions.ts";
import * as entryInvitations from "@/http/openapi/routes/entry-invitations.ts";
import * as encounters from "@/http/openapi/routes/encounters.ts";
import * as fixtures from "@/http/openapi/routes/fixtures.ts";
import * as gameData from "@/http/openapi/routes/game-data.ts";
import * as identity from "@/http/openapi/routes/identity.ts";
import * as meta from "@/http/openapi/routes/meta.ts";
import * as notifications from "@/http/openapi/routes/notifications.ts";
import * as organizations from "@/http/openapi/routes/organizations.ts";
import * as playerInsights from "@/http/openapi/routes/player-insights.ts";
import * as players from "@/http/openapi/routes/players.ts";
import * as publicPortal from "@/http/openapi/routes/public-portal.ts";
import * as rateLimits from "@/http/openapi/routes/rate-limits.ts";
import * as results from "@/http/openapi/routes/results.ts";
import * as sanctions from "@/http/openapi/routes/sanctions.ts";
import * as statistics from "@/http/openapi/routes/statistics.ts";
import * as teams from "@/http/openapi/routes/teams.ts";

export * from "@/http/openapi/routes/authorization.ts";
export * from "@/http/openapi/routes/audit.ts";
export * from "@/http/openapi/routes/billing.ts";
export * from "@/http/openapi/routes/competitions.ts";
export * from "@/http/openapi/routes/encounters.ts";
export * from "@/http/openapi/routes/entry-invitations.ts";
export * from "@/http/openapi/routes/fixtures.ts";
export * from "@/http/openapi/routes/game-data.ts";
export * from "@/http/openapi/routes/identity.ts";
export * from "@/http/openapi/routes/meta.ts";
export * from "@/http/openapi/routes/notifications.ts";
export * from "@/http/openapi/routes/organizations.ts";
export * from "@/http/openapi/routes/player-insights.ts";
export * from "@/http/openapi/routes/players.ts";
export * from "@/http/openapi/routes/public-portal.ts";
export * from "@/http/openapi/routes/rate-limits.ts";
export * from "@/http/openapi/routes/results.ts";
export * from "@/http/openapi/routes/sanctions.ts";
export * from "@/http/openapi/routes/statistics.ts";
export * from "@/http/openapi/routes/teams.ts";

export const openApiRoutes = [
  ...Object.values(audit),
  ...Object.values(results),
  ...Object.values(meta),
  ...Object.values(gameData),
  ...Object.values(players),
  ...Object.values(playerInsights),
  ...Object.values(identity),
  ...Object.values(organizations),
  ...Object.values(competitions),
  ...Object.values(entryInvitations),
  ...Object.values(sanctions),
  ...Object.values(fixtures),
  ...Object.values(statistics),
  ...Object.values(notifications),
  ...Object.values(teams),
  ...Object.values(publicPortal),
  ...Object.values(encounters),
  ...Object.values(authorization),
  ...Object.values(billing),
  ...Object.values(rateLimits),
] as const;
