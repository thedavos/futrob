import { z } from "zod";
import {
  getPublicCalendarQuerySchema,
  getPublicResultGraphicQuerySchema,
  getPublicPortraitGraphicQuerySchema,
  getPublicCompetitionQuerySchema,
  getPublicStandingsQuerySchema,
  getPublicTeamsQuerySchema,
  publicCompetitionKeySchema,
  publicOrganizationSlugSchema,
  publicRankingKindSchema,
  publicTeamRefSchema,
  publicTableRefSchema,
  publicFixtureRefSchema,
  publicResultRefSchema,
} from "@futrob/api-contracts";
import {
  GetPublicBracketResponse,
  GetPublicCalendarResponse,
  GetPublicFixtureResponse,
  GetPublicResultResponse,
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
  query: z.object({ include: z.literal("graphics").optional() }),
  tags: ["public-portal"],
  summary: "Read the complete public cover of a published competition in one request",
  description:
    `${CACHE_NOTE} Enforces the publication gate once and returns the hero summary ` +
    "(`coverImageUrl`, `progress`, `championName`), official standings (with tables, deductions " +
    "and team refs), calendar entries with administrative origin, and bounded individual leaders " +
    "(`scorer`, `assister`, `rating`). Use `include=graphics` for the optional champion graphic on a finished listed competition. This opt-in read uses no-store.",
  public: true,
  params: publicKeyParams,
  success: {
    status: 200,
    description: "Allowlisted composite cover payload",
    schema: GetPublicCoverResponse,
  },
  errors: [400, 404],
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
    "`team_refs` adds `teamRef` to every row, `rows` included (#368). With tables and deductions, graphics includes a stable tableRef even when sharing is disabled and opts into versioned five-row pages of complete, listed official tables and no-store. Adding crests includes ordered public crest URLs only inside an eligible graphic.",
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
  description: `${CACHE_NOTE} With \`include=origin\`, each entry also says whether an organizer recorded its official result administratively (manual result, walkover or administrative defeat); never its reason, author or matches. Adding \`share\` to the comma-separated include list requires a listed competition, adds resultRef to official entries only and overrides caching with no-store. With graphics, fixtures or share, roundRef identifies a fixture round independently of its display number and stageKind names the stage. The graphics option keeps direct calendar access, uses no-store and adds resultRef only when graphics are enabled for a listed competition. The fixtures option also uses no-store and adds fixtureRef for a future, paired encounter without a result in a listed competition in play, only when graphics are enabled. An optional roundRef selects one listed round with a graphicVersions map keyed by eligible result and fixture references. This distribution read requires enabled graphics, uses no-store and omits private revisions.`,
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

export const getPublicResultRoute = defineRoute({
  method: "get",
  path: `${BASE}/results/{resultRef}`,
  operationId: "getPublicResult",
  query: z.object({ include: z.literal("social").optional() }),
  tags: ["public-portal"],
  summary: "Read a shareable official result",
  description:
    "Anonymous, no-store. Requires a listed, published, paused or finished competition and a current approved result in its active fixture. The link survives corrections. The opaque version tracks changes to the projection. With include=social, socialPreview is true only when social images are enabled.",
  public: true,
  params: publicKeyParams.extend({ resultRef: publicResultRefSchema }),
  success: {
    status: 200,
    description: "Public teams and official scores in fixture order",
    schema: GetPublicResultResponse,
  },
  errors: [400, 404],
  errorDescriptions: { 404: "No result available for public sharing at this address" },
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

export const getPublicResultGraphicRoute = defineRoute({
  method: "get",
  path: `${BASE}/results/{resultRef}/graphic`,
  operationId: "getPublicResultGraphic",
  summary: "Read the current official result as a PNG",
  description:
    "Anonymous and no-store. Use the version from getPublicResult as v. Stale versions, unavailable results and disabled graphics return the same 404.",
  tags: ["public-portal"],
  public: true,
  params: publicKeyParams.extend({ resultRef: publicResultRefSchema }),
  query: getPublicResultGraphicQuerySchema,
  success: {
    status: 200,
    description: "1080 × 1350 feed, 1080 × 1920 story or 1200 × 630 social card",
    mediaType: "image/png",
    schema: z.string().meta({ format: "binary" }),
  },
  errors: [400, 404, 429, 503],
});

export const getPublicFixtureRoute = defineRoute({
  method: "get",
  path: `${BASE}/fixtures/{fixtureRef}`,
  operationId: "getPublicFixture",
  tags: ["public-portal"],
  public: true,
  summary: "Read an upcoming fixture for a share graphic",
  description:
    "Anonymous and no-store. Only for listed competitions in play with graphics enabled. The link opens the current calendar. Kickoff uses the competition time zone.",
  params: publicKeyParams.extend({ fixtureRef: publicFixtureRefSchema }),
  success: {
    status: 200,
    description: "Public kickoff and both named sides",
    schema: GetPublicFixtureResponse,
  },
  errors: [400, 404],
});
const portraitPng = {
  status: 200,
  description: "1080 × 1350 feed or 1080 × 1920 story",
  mediaType: "image/png",
  schema: z.string().meta({ format: "binary" }),
} as const;

export const getPublicFixtureGraphicRoute = defineRoute({
  method: "get",
  path: `${BASE}/fixtures/{fixtureRef}/graphic`,
  operationId: "getPublicFixtureGraphic",
  summary: "Read the upcoming fixture as a PNG",
  description:
    "Anonymous and no-store. Use the version from getPublicFixture as v. Stale versions, unavailable fixtures and disabled graphics return the same 404.",
  tags: ["public-portal"],
  public: true,
  params: publicKeyParams.extend({ fixtureRef: publicFixtureRefSchema }),
  query: getPublicPortraitGraphicQuerySchema,
  success: portraitPng,
  errors: [400, 404, 429, 503],
});
export const getPublicStandingsGraphicRoute = defineRoute({
  method: "get",
  path: `${BASE}/standings/{tableRef}/graphic`,
  operationId: "getPublicStandingsGraphic",
  summary: "Read an official standings page as a PNG",
  description:
    "Anonymous and no-store. Use one page version from getPublicStandings (include=tables,deductions,graphics) as v. Stale versions, unavailable tables and disabled graphics return the same 404.",
  tags: ["public-portal"],
  public: true,
  params: publicKeyParams.extend({ tableRef: publicTableRefSchema }),
  query: getPublicPortraitGraphicQuerySchema,
  success: portraitPng,
  errors: [400, 404, 429, 503],
});
export const getPublicChampionGraphicRoute = defineRoute({
  method: "get",
  path: `${BASE}/champions/{championRef}/graphic`,
  operationId: "getPublicChampionGraphic",
  summary: "Read the official champion as a PNG",
  description:
    "Anonymous and no-store. Use championGraphic.version from getPublicCover (include=graphics) as v. Stale versions, unavailable champions and disabled graphics return the same 404.",
  tags: ["public-portal"],
  public: true,
  params: publicKeyParams.extend({ championRef: publicTeamRefSchema }),
  query: getPublicPortraitGraphicQuerySchema,
  success: portraitPng,
  errors: [400, 404, 429, 503],
});
