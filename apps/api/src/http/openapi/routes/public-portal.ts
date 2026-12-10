import { z } from "zod";
import {
  getPublicCalendarQuerySchema,
  getPublicCompetitionQuerySchema,
  getPublicStandingsQuerySchema,
  getPublicTeamsQuerySchema,
  publicCompetitionKeySchema,
  publicOrganizationSlugSchema,
  publicRankingKindSchema,
  publicTeamRefSchema,
} from "@futrob/api-contracts";
import {
  GetPublicBracketResponse,
  GetPublicCalendarResponse,
  GetPublicCompetitionResponse,
  GetPublicCoverResponse,
  GetPublicOrganizationResponse,
  GetPublicRankingResponse,
  GetPublicRulesResponse,
  GetPublicStandingsResponse,
  GetPublicTeamResponse,
  GetPublicTeamsResponse,
  ListPublicCompetitionsResponse,
  ResolvePublicMediaResponse,
} from "@/http/openapi/components.ts";
import { defineRoute } from "@/http/openapi/define-route.ts";

const publicKeyParams = z.object({
  organizationSlug: publicOrganizationSlugSchema,
  competitionKey: publicCompetitionKeySchema,
});

const CACHE_NOTE =
  "Anonymous and shareable: no session or service credentials are read. Successful responses send `Cache-Control: public, max-age=0, s-maxage=30, stale-while-revalidate=60`; errors are `no-store`.";

const NOT_PUBLISHED =
  "The organization or competition is unknown, the competition belongs to another organization, or it is not published";

const BASE = "/public/organizations/{organizationSlug}/competitions/{competitionKey}";

export const getPublicCompetitionRoute = defineRoute({
  method: "get",
  path: BASE,
  operationId: "getPublicCompetition",
  tags: ["public-portal"],
  summary: "Read the sanitized portada of a published competition",
  description:
    `${CACHE_NOTE} \`include\` is a comma-separated list of opt-in fields (\`cover\`, \`progress\`, ` +
    "`champion`). With `cover`, `coverImageUrl` is the absolute URL of the uploaded cover on " +
    "the web's public media route (never the storage key), or null for a preset; with `progress`, " +
    "`progress` carries the hero match progress summary; with `champion`, `championName` carries " +
    "the finished competition's champion name (or null). Unrequested fields are omitted so older " +
    "strict clients remain compatible.",
  public: true,
  params: publicKeyParams,
  query: getPublicCompetitionQuerySchema,
  success: {
    status: 200,
    description: "Allowlisted portada fields",
    schema: GetPublicCompetitionResponse,
  },
  errors: [400, 404],
  errorDescriptions: { 404: NOT_PUBLISHED },
});

export const getPublicCoverRoute = defineRoute({
  method: "get",
  path: `${BASE}/cover`,
  operationId: "getPublicCover",
  tags: ["public-portal"],
  summary: "Read the complete public cover of a published competition in one request",
  description:
    `${CACHE_NOTE} Enforces the publication gate once and returns the hero summary ` +
    "(`coverImageUrl`, `progress`, `championName`), official standings (with tables, deductions " +
    "and team refs), calendar entries with administrative origin, and bounded individual leaders " +
    "(`scorer`, `assister`, `rating`).",
  public: true,
  params: publicKeyParams,
  success: {
    status: 200,
    description: "Allowlisted composite cover payload",
    schema: GetPublicCoverResponse,
  },
  errors: [404],
  errorDescriptions: { 404: NOT_PUBLISHED },
});

export const getPublicStandingsRoute = defineRoute({
  method: "get",
  path: `${BASE}/standings`,
  operationId: "getPublicStandings",
  tags: ["public-portal"],
  summary: "Read the official table of a published competition",
  description:
    `${CACHE_NOTE} \`include\` is a comma-separated list. \`tables\` adds one table per ` +
    "league, group or Swiss stage; without it the response omits `tables` and `rows` is the " +
    "first table, the shape older clients accept (#359). `deductions` adds `pointsDeducted` " +
    "(points active sanctions took away, already out of `points`; never the sanction) and " +
    "`team_refs` adds `teamRef` to every row, `rows` included (#368).",
  public: true,
  params: publicKeyParams,
  query: getPublicStandingsQuerySchema,
  success: {
    status: 200,
    description: "Table rows with team names; empty before the first approved result",
    schema: GetPublicStandingsResponse,
  },
  errors: [404],
  errorDescriptions: { 404: NOT_PUBLISHED },
});

export const getPublicCalendarRoute = defineRoute({
  method: "get",
  path: `${BASE}/calendar`,
  operationId: "getPublicCalendar",
  tags: ["public-portal"],
  summary: "Read the calendar and official scores of a published competition",
  description: `${CACHE_NOTE} With \`include=origin\`, each entry also says whether an organizer recorded its official result administratively (manual result, walkover or administrative defeat); never its reason, author or matches.`,
  public: true,
  params: publicKeyParams,
  query: getPublicCalendarQuerySchema,
  success: {
    status: 200,
    description:
      "Encounters with both teams known, earliest first, with the approved goals per match",
    schema: GetPublicCalendarResponse,
  },
  errors: [404],
  errorDescriptions: { 404: NOT_PUBLISHED },
});

export const getPublicTeamsRoute = defineRoute({
  method: "get",
  path: `${BASE}/teams`,
  operationId: "getPublicTeams",
  tags: ["public-portal"],
  summary: "List the approved teams of a published competition",
  description: `${CACHE_NOTE} With \`include=refs\`, each team carries \`ref\`, the opaque competition-scoped reference of its public page.`,
  public: true,
  params: publicKeyParams,
  query: getPublicTeamsQuerySchema,
  success: {
    status: 200,
    description: "Team names, alphabetical",
    schema: GetPublicTeamsResponse,
  },
  errors: [404],
  errorDescriptions: { 404: NOT_PUBLISHED },
});

export const getPublicRulesRoute = defineRoute({
  method: "get",
  path: `${BASE}/rules`,
  operationId: "getPublicRules",
  tags: ["public-portal"],
  summary: "Read the public rules of a published competition",
  description: CACHE_NOTE,
  public: true,
  params: publicKeyParams,
  success: {
    status: 200,
    description: "Format, team range and per-stage scoring; no approval workflow settings",
    schema: GetPublicRulesResponse,
  },
  errors: [404],
  errorDescriptions: { 404: NOT_PUBLISHED },
});

export const getPublicBracketRoute = defineRoute({
  method: "get",
  path: `${BASE}/bracket`,
  operationId: "getPublicBracket",
  tags: ["public-portal"],
  summary: "Read the elimination bracket of a published competition",
  description: CACHE_NOTE,
  public: true,
  params: publicKeyParams,
  success: {
    status: 200,
    description: "Knockout and playoff stages; null without a fixture or an elimination stage",
    schema: GetPublicBracketResponse,
  },
  errors: [404],
  errorDescriptions: { 404: NOT_PUBLISHED },
});

export const getPublicRankingRoute = defineRoute({
  method: "get",
  path: `${BASE}/rankings/{kind}`,
  operationId: "getPublicRanking",
  tags: ["public-portal"],
  summary: "Read one official player ranking of a published competition",
  description: CACHE_NOTE,
  public: true,
  params: publicKeyParams.extend({ kind: publicRankingKindSchema }),
  success: {
    status: 200,
    description: "Players by their roster game account; empty before the first projection",
    schema: GetPublicRankingResponse,
  },
  errors: [400, 404],
  errorDescriptions: { 400: "Unknown ranking kind", 404: NOT_PUBLISHED },
});

export const listPublicCompetitionsRoute = defineRoute({
  method: "get",
  path: "/public/competitions",
  operationId: "listPublicCompetitions",
  tags: ["public-portal"],
  summary: "List every published competition by its public address",
  description: `Sitemap source: published, paused and finished competitions of every organization, newest first, with their public address and last update only. ${CACHE_NOTE}`,
  public: true,
  success: {
    status: 200,
    description: "Public addresses, no names or internal ids",
    schema: ListPublicCompetitionsResponse,
  },
});

export const getPublicTeamRoute = defineRoute({
  method: "get",
  path: `${BASE}/teams/{teamRef}`,
  operationId: "getPublicTeam",
  tags: ["public-portal"],
  summary: "Read the public page of one team of a published competition",
  description:
    `${CACHE_NOTE} \`teamRef\` is the opaque reference from the teams list or a table row; it ` +
    "is scoped to the competition and is not the team id. The page has the crest, the game " +
    "accounts the roster declared, approved results and official table rows only.",
  public: true,
  params: publicKeyParams.extend({ teamRef: publicTeamRefSchema }),
  success: {
    status: 200,
    description: "Allowlisted team page",
    schema: GetPublicTeamResponse,
  },
  errors: [400, 404],
  errorDescriptions: {
    400: "Malformed team reference",
    404: `${NOT_PUBLISHED}; or \`public_portal.team_not_found\` when the reference names no team of the competition`,
  },
});

export const getPublicOrganizationRoute = defineRoute({
  method: "get",
  path: "/public/organizations/{organizationSlug}",
  operationId: "getPublicOrganization",
  tags: ["public-portal"],
  summary: "Read the public page of an organization",
  description:
    `${CACHE_NOTE} Name, logo URL on the web's public media route, and the organization's ` +
    "published, paused or finished competitions listed in Explore, newest update first. " +
    "Unlisted competitions stay reachable by their own link but are not listed.",
  public: true,
  params: z.object({ organizationSlug: publicOrganizationSlugSchema }),
  success: {
    status: 200,
    description: "Allowlisted organization page",
    schema: GetPublicOrganizationResponse,
  },
  errors: [404],
  errorDescriptions: {
    404: "`public_portal.organization_not_found`: the slug is unknown or the organization has no public competition",
  },
});

const MEDIA_NOTE =
  "Service-only, authenticated with the BFF service secret. Answers the storage key the web's " +
  "public media route streams. The key holds the organization id, so it must never reach a " +
  "browser or a public response.";

export const resolvePublicOrganizationLogoRoute = defineRoute({
  method: "get",
  path: "/internal/public-media/organizations/{organizationSlug}/logo",
  operationId: "resolvePublicOrganizationLogo",
  tags: ["public-portal"],
  summary: "Resolve the uploaded logo of a public organization to its storage key",
  description: MEDIA_NOTE,
  params: z.object({ organizationSlug: publicOrganizationSlugSchema }),
  success: { status: 200, description: "Storage key", schema: ResolvePublicMediaResponse },
  errors: [401, 404],
  errorDescriptions: {
    404: "`public_portal.media_not_found`: a monogram, an unknown slug, or an organization without a public competition",
  },
});

export const resolvePublicCompetitionCoverRoute = defineRoute({
  method: "get",
  path: "/internal/public-media/organizations/{organizationSlug}/competitions/{competitionKey}/cover",
  operationId: "resolvePublicCompetitionCover",
  tags: ["public-portal"],
  summary: "Resolve the uploaded cover of a published competition to its storage key",
  description: MEDIA_NOTE,
  params: publicKeyParams,
  success: { status: 200, description: "Storage key", schema: ResolvePublicMediaResponse },
  errors: [401, 404],
  errorDescriptions: {
    404: "`public_portal.media_not_found`: a preset cover, or a competition the portal does not show",
  },
});
