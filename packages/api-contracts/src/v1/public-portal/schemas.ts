import { z } from "zod";
import {
  competitionCoverPresetSchema,
  competitionFormatSchema,
  competitionPlatformSchema,
  competitionRegionSchema,
} from "../competitions/schemas.ts";
import { rankingKindSchema } from "../statistics/schemas.ts";

/**
 * Anonymous, cacheable reads of a published competition (ADR-0024).
 *
 * Every object is strict: an unexpected key fails the response parse in the API (a 500
 * instead of a leak) and fails `parse` in the SDK. These shapes are the allowlist, so
 * adding a field here is the only way for new data to reach a spectator.
 */
export const publicCompetitionKeySchema = z.string().min(1).max(128);

/** The organization part of a public URL (ADR-0024); format checks stay in the domain. */
export const publicOrganizationSlugSchema = z.string().min(1).max(64);

/**
 * Opaque, competition-scoped reference of a team on the public portal (#368). It is not the
 * team id: the same team has a different reference in another competition.
 */
export const publicTeamRefSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

/**
 * Opt-in response fields as a comma-separated list (`include=tables,deductions`). Older clients
 * validate responses strictly, so a field they do not know is only sent when asked for.
 */
function includeListSchema<const T extends readonly [string, ...string[]]>(values: T) {
  const token = values.join("|");
  return z
    .string()
    .regex(new RegExp(`^(${token})(,(${token}))*$`))
    .optional();
}

/** The opt-ins a request named; an absent `include` names none. */
export function publicIncludes(include: string | undefined): ReadonlySet<string> {
  return new Set(include ? include.split(",") : []);
}

export const publicCompetitionStatusSchema = z.enum(["published", "paused", "finished"]);
export type PublicCompetitionStatusDto = z.infer<typeof publicCompetitionStatusSchema>;

const calendarDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const publicCompetitionProgressSchema = z.strictObject({
  official: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  percent: z.number().int().min(0).max(100),
  completed: z.boolean(),
});
export type PublicCompetitionProgressDto = z.infer<typeof publicCompetitionProgressSchema>;

export const publicCompetitionSchema = z.strictObject({
  name: z.string(),
  status: publicCompetitionStatusSchema,
  format: competitionFormatSchema,
  platform: competitionPlatformSchema,
  gameEdition: z.string(),
  region: competitionRegionSchema,
  timeZone: z.string(),
  startsOn: calendarDateSchema.nullable(),
  endsOn: calendarDateSchema.nullable(),
  approvedTeamCount: z.number().int().nonnegative(),
  coverPreset: competitionCoverPresetSchema.nullable(),
  /**
   * Sent only with `include=cover`: absolute URL of the uploaded cover on the public media route
   * (by organization slug and competition key), or null when the cover is a preset.
   */
  coverImageUrl: z.string().url().nullable().optional(),
  /**
   * Sent only with `include=progress`: match progress summary for the portal hero, or null when
   * no paired fixture encounters exist yet.
   */
  progress: publicCompetitionProgressSchema.nullable().optional(),
  /**
   * Sent only with `include=champion`: champion team name when the competition is finished and
   * has a resolved winner, or null otherwise.
   */
  championName: z.string().min(1).nullable().optional(),
});
export type PublicCompetitionDto = z.infer<typeof publicCompetitionSchema>;

/** `include=cover,progress,champion` adds `coverImageUrl`, `progress`, and `championName`. */
export const getPublicCompetitionQuerySchema = z.object({
  include: includeListSchema(["cover", "progress", "champion"]),
});
export type GetPublicCompetitionQuery = z.infer<typeof getPublicCompetitionQuerySchema>;

export const getPublicCompetitionResponseSchema = z.strictObject({
  competition: publicCompetitionSchema,
});
export type GetPublicCompetitionResponse = z.infer<typeof getPublicCompetitionResponseSchema>;

export const publicStandingRowSchema = z.strictObject({
  position: z.number().int().positive(),
  teamName: z.string(),
  played: z.number().int().nonnegative(),
  wins: z.number().int().nonnegative(),
  draws: z.number().int().nonnegative(),
  losses: z.number().int().nonnegative(),
  goalsFor: z.number().int().nonnegative(),
  goalsAgainst: z.number().int().nonnegative(),
  goalDifference: z.number().int(),
  points: z.number().int(),
  /** Latest official results, oldest first. */
  form: z.array(z.enum(["win", "draw", "loss"])).max(5),
  /** Swiss only. `points` already include the rests. */
  buchholz: z.number().int().optional(),
  byes: z.number().int().nonnegative().optional(),
  withdrawn: z.boolean().optional(),
  /** Sent with `include=deductions`: points active sanctions took away, already out of `points`. */
  pointsDeducted: z.number().int().nonnegative().optional(),
  /** Sent with `include=team_refs`: the team's public reference for its portal page. */
  teamRef: publicTeamRefSchema.optional(),
});
export type PublicStandingRowDto = z.infer<typeof publicStandingRowSchema>;

/** One table: a league or Swiss stage, or one group (#359). No stage or group id is published. */
export const STANDINGS_GRAPHIC_PAGE_SIZE = 5;
export const publicTableRefSchema = z.string().regex(/^[A-Za-z0-9_-]{22}$/);
const resultVersionSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const publicStandingTableSchema = z.strictObject({
  /** Direct navigation target independent of graphic eligibility. */
  tableRef: publicTableRefSchema.optional(),
  /** Only on eligible tables when graphics are requested. Each version addresses one page in order. */
  graphic: z
    .strictObject({
      ref: publicTableRefSchema,
      /** Only with explicit crest opt-in. Same row order as the versioned table. */
      crestUrls: z.array(z.string().url().nullable()).optional(),
      competitionName: z.string(),
      url: z.string().url(),
      versions: z.array(resultVersionSchema).min(1),
    })
    .optional(),
  /** Null on a table stored before standings were split by stage. */
  stageKind: z.enum(["league", "groups", "swiss"]).nullable(),
  /** "A", "B"… for a group; null for any other table. */
  groupLabel: z.string().min(1).nullable(),
  /** Places that reach the next stage; null when this table has no qualifying cut. */
  qualifyingSpots: z.number().int().positive().nullable(),
  rows: z.array(publicStandingRowSchema),
});
export type PublicStandingTableDto = z.infer<typeof publicStandingTableSchema>;

/**
 * `include=tables` asks for one table per stage and group (#359); `deductions` and `team_refs`
 * add `pointsDeducted` and `teamRef` to every row (#368). Without them the response keeps the
 * shape older clients validate strictly: no `tables` key, the first table in `rows`.
 */
export const getPublicStandingsQuerySchema = z.object({
  include: includeListSchema(["tables", "deductions", "team_refs", "graphics", "crests"]),
});
export type GetPublicStandingsQuery = z.infer<typeof getPublicStandingsQuerySchema>;

export const publicStandingsSchema = z.strictObject({
  /**
   * In stage order, then group order. Knockout and playoffs results are in no table. Sent only
   * with `include=tables`; defaults to none so a reader also works without it.
   */
  tables: z.array(publicStandingTableSchema).default([]),
  /** @deprecated Rows of the first table only; read `tables`. Kept for older clients. */
  rows: z.array(publicStandingRowSchema),
  /** Null unless the competition plays a Swiss fixture and has a table. */
  swiss: z
    .strictObject({
      roundsTotal: z.number().int().nonnegative(),
      roundsCompleted: z.number().int().nonnegative(),
      currentRound: z.number().int().positive().nullable(),
      isFinal: z.boolean(),
    })
    .nullable(),
  /** @deprecated Qualifying spots of the first table; read `tables[].qualifyingSpots`. */
  qualifyingSpots: z.number().int().positive().nullable().default(null),
  /** Null until the first approved result is projected. */
  updatedAt: z.string().datetime().nullable(),
});

export const getPublicStandingsResponseSchema = z.strictObject({
  standings: publicStandingsSchema,
});
export type GetPublicStandingsResponse = z.infer<typeof getPublicStandingsResponseSchema>;

export const publicEncounterStatusSchema = z.enum(["scheduled", "awaiting_result", "official"]);
export type PublicEncounterStatusDto = z.infer<typeof publicEncounterStatusSchema>;

/** Goals of one approved official match, home-oriented. Nothing else of the result. */
export const publicMatchScoreSchema = z.strictObject({
  homeGoals: z.number().int().nonnegative(),
  awayGoals: z.number().int().nonnegative(),
});
export type PublicMatchScoreDto = z.infer<typeof publicMatchScoreSchema>;

/** Official matches in slot order; null until the Encounter has an approved result. */
const publicScoreSchema = z.array(publicMatchScoreSchema).min(1).max(2).nullable();

/** How an organizer officialized an Encounter without the teams' EA matches (#356). */
export const publicResultOriginSchema = z.enum([
  "manual_result",
  "walkover",
  "administrative_defeat",
]);
export type PublicResultOriginDto = z.infer<typeof publicResultOriginSchema>;

export const publicResultRefSchema = z.string().regex(/^[A-Za-z0-9_-]{22}$/);
export const publicFixtureRefSchema = publicResultRefSchema;
export const publicRoundRefSchema = publicResultRefSchema;

/**
 * `origin` adds administrative attribution (#356). `share` requires a listed competition
 * and adds references to eligible scores. `graphics` keeps direct calendar access and
 * requests references only when graphics are enabled and the competition is listed.
 * `fixtures` opts in separately to upcoming matchups in competitions in play.
 */
export const getPublicCalendarQuerySchema = z.object({
  /** One listed round with current versions for ZIP verification. */
  roundRef: publicRoundRefSchema.optional(),
  include: includeListSchema(["origin", "share", "graphics", "fixtures"]),
});
export type GetPublicCalendarQuery = z.infer<typeof getPublicCalendarQuerySchema>;

export const publicCalendarEntrySchema = z.strictObject({
  /** Fixture round identity scoped to the competition. Numbers repeat across stages. */
  roundRef: publicRoundRefSchema.optional(),
  stageKind: z.enum(["league", "groups", "knockout", "playoffs", "swiss"]).optional(),
  /** Only requested with fixtures, for an eligible upcoming matchup. */
  fixtureRef: publicFixtureRefSchema.optional(),
  /** Only on a share-eligible official result requested with share or graphics. */
  resultRef: publicResultRefSchema.optional(),
  roundNumber: z.number().int().positive(),
  scheduledStartAt: z.string().datetime(),
  homeTeamName: z.string(),
  awayTeamName: z.string(),
  status: publicEncounterStatusSchema,
  score: publicScoreSchema,
  /**
   * Sent only with `include=origin`: set when the official result was recorded
   * administratively, null otherwise. Never its reason, author or matches.
   */
  resultOrigin: publicResultOriginSchema.nullable().optional(),
});
export type PublicCalendarEntryDto = z.infer<typeof publicCalendarEntrySchema>;

const resultTeamSchema = z.strictObject({
  name: z.string(),
  crestUrl: z.string().url().nullable(),
});
export const RESULT_GRAPHIC_DIMENSIONS = {
  feed: { width: 1080, height: 1350 },
  story: { width: 1080, height: 1920 },
  social: { width: 1200, height: 630 },
} as const;
export const RESULT_GRAPHIC_MAX_BYTES = 4 * 1024 * 1024;
export const getPublicPortraitGraphicQuerySchema = z.strictObject({
  format: z.enum(["feed", "story"]),
  locale: z.enum(["es", "en"]),
  v: resultVersionSchema,
});
export type GetPublicPortraitGraphicQuery = z.infer<typeof getPublicPortraitGraphicQuerySchema>;
/** Only an official score has a landscape link card. */
export const getPublicResultGraphicQuerySchema = getPublicPortraitGraphicQuerySchema.extend({
  format: z.enum(["feed", "story", "social"]),
});
export type GetPublicResultGraphicQuery = z.infer<typeof getPublicResultGraphicQuerySchema>;

const sharedMatchSchema = z.strictObject({
  version: resultVersionSchema,
  url: z.string().url(),
  competitionName: z.string(),
  stageKind: z.enum(["league", "groups", "knockout", "playoffs", "swiss"]),
  roundNumber: z.number().int().positive(),
  home: resultTeamSchema,
  away: resultTeamSchema,
});
export const getPublicResultResponseSchema = z.strictObject({
  /** Opt-in for SSR. Missing on older APIs and when graphics are disabled. */
  socialPreview: z.literal(true).optional(),
  result: sharedMatchSchema.extend({
    ref: publicResultRefSchema,
    score: publicScoreSchema.unwrap(),
    resultOrigin: publicResultOriginSchema.nullable(),
  }),
});
export type GetPublicResultResponse = z.infer<typeof getPublicResultResponseSchema>;

export const getPublicFixtureResponseSchema = z.strictObject({
  fixture: sharedMatchSchema.extend({
    ref: publicFixtureRefSchema,
    scheduledStartAt: z.string().datetime(),
    timeZone: z.string().min(1),
  }),
});
export type GetPublicFixtureResponse = z.infer<typeof getPublicFixtureResponseSchema>;

export const publicCalendarSchema = z.strictObject({
  timeZone: z.string(),
  entries: z.array(publicCalendarEntrySchema),
});

export const getPublicCalendarResponseSchema = z.strictObject({
  calendar: publicCalendarSchema,
  /** Only for roundRef. Keyed by the eligible result or fixture reference. */
  graphicVersions: z.record(publicResultRefSchema, resultVersionSchema).optional(),
});
export type GetPublicCalendarResponse = z.infer<typeof getPublicCalendarResponseSchema>;

/** `include=refs` adds each team's public reference (#368). */
export const getPublicTeamsQuerySchema = z.object({
  include: includeListSchema(["refs"]),
});
export type GetPublicTeamsQuery = z.infer<typeof getPublicTeamsQuerySchema>;

export const getPublicTeamsResponseSchema = z.strictObject({
  teams: z.array(
    z.strictObject({
      name: z.string(),
      /** Sent only with `include=refs`. */
      ref: publicTeamRefSchema.optional(),
    }),
  ),
});
export type GetPublicTeamsResponse = z.infer<typeof getPublicTeamsResponseSchema>;

/** A standings row of the team, with the table it belongs to. */
export const publicTeamStandingSchema = z.strictObject({
  stageKind: z.enum(["league", "groups", "swiss"]).nullable(),
  groupLabel: z.string().min(1).nullable(),
  row: publicStandingRowSchema,
});
export type PublicTeamStandingDto = z.infer<typeof publicTeamStandingSchema>;

/**
 * Public page of one team inside a published competition (#368, FTR-PUB-001): crest, the game
 * accounts its roster declared, its approved official results and its official table rows.
 * No member contact, actor, dispute, reschedule or provider data.
 */
export const publicTeamProfileSchema = z.strictObject({
  ref: publicTeamRefSchema,
  name: z.string(),
  /** Provider-verified crest of the team's club. Null until the server stores one (ADR-0024). */
  crestUrl: z.string().url().nullable(),
  /** Game accounts declared on the roster, alphabetical; a player without one is left out. */
  roster: z.array(z.strictObject({ playerName: z.string() })),
  /** Approved official results only, earliest first. */
  results: z.array(publicCalendarEntrySchema),
  /** One row per table the team ranks in, in stage then group order. */
  standings: z.array(publicTeamStandingSchema),
});
export type PublicTeamProfileDto = z.infer<typeof publicTeamProfileSchema>;

export const getPublicTeamResponseSchema = z.strictObject({ team: publicTeamProfileSchema });
export type GetPublicTeamResponse = z.infer<typeof getPublicTeamResponseSchema>;

export const publicStageRulesSchema = z.strictObject({
  stage: z.enum(["regular", "knockout"]),
  winPoints: z.number(),
  drawPoints: z.number(),
  lossPoints: z.number(),
  officialMatchesPerEncounter: z.union([z.literal(1), z.literal(2)]),
  resolutionMode: z.enum(["independent_matches", "aggregate_score"]),
  rescheduling: z.discriminatedUnion("allowed", [
    z.strictObject({ allowed: z.literal(false) }),
    z.strictObject({
      allowed: z.literal(true),
      /** Null means no limit. */
      maxPerTeam: z.number().int().nonnegative().nullable(),
      minimumNoticeHours: z.number().int().nonnegative(),
    }),
  ]),
});
export type PublicStageRulesDto = z.infer<typeof publicStageRulesSchema>;

export const getPublicRulesResponseSchema = z.strictObject({
  rules: z.strictObject({
    format: competitionFormatSchema,
    /** Null only when the competition has no stored rules. */
    teams: z
      .strictObject({
        min: z.number().int().positive(),
        max: z.number().int().positive().nullable(),
      })
      .nullable(),
    stages: z.array(publicStageRulesSchema),
    /** Null means the platform default roster size. */
    maxRosterSize: z.number().int().positive().nullable(),
  }),
});
export type GetPublicRulesResponse = z.infer<typeof getPublicRulesResponseSchema>;

/** Who fills a bracket side, by public name or position; never an internal id. */
export const publicBracketSideSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("team"), name: z.string() }),
  z.strictObject({ kind: z.literal("bye") }),
  z.strictObject({
    kind: z.literal("winner"),
    roundNumber: z.number().int().positive(),
    order: z.number().int().positive(),
  }),
  z.strictObject({
    kind: z.literal("group_rank"),
    group: z.string().regex(/^[A-Z]$/),
    rank: z.number().int().positive(),
  }),
  z.strictObject({ kind: z.literal("stage_rank"), rank: z.number().int().positive() }),
  z.strictObject({ kind: z.literal("pending") }),
]);
export type PublicBracketSideDto = z.infer<typeof publicBracketSideSchema>;

export const publicBracketEncounterSchema = z.strictObject({
  order: z.number().int().positive(),
  scheduledStartAt: z.string().datetime(),
  officialMatchCount: z.union([z.literal(1), z.literal(2)]),
  home: publicBracketSideSchema,
  away: publicBracketSideSchema,
  status: z.enum(["scheduled", "awaiting_result", "official", "closed"]),
  score: publicScoreSchema,
  /**
   * Side the official result sends through under the series rules; null while pending or tied.
   * Defaults to null so a reader keeps working against an API that predates the field.
   */
  winner: z.enum(["home", "away"]).nullable().default(null),
});
export type PublicBracketEncounterDto = z.infer<typeof publicBracketEncounterSchema>;

export const publicBracketStageSchema = z.strictObject({
  kind: z.enum(["knockout", "playoffs"]),
  rounds: z.array(
    z.strictObject({
      number: z.number().int().positive(),
      scheduledStartAt: z.string().datetime(),
      encounters: z.array(publicBracketEncounterSchema),
    }),
  ),
});
export type PublicBracketStageDto = z.infer<typeof publicBracketStageSchema>;

export const getPublicBracketResponseSchema = z.strictObject({
  /** Null without a fixture or when the format has no elimination stage. */
  bracket: z
    .strictObject({
      timeZone: z.string(),
      stages: z.array(publicBracketStageSchema),
    })
    .nullable(),
});
export type GetPublicBracketResponse = z.infer<typeof getPublicBracketResponseSchema>;

export const publicRankingKindSchema = rankingKindSchema;
export type PublicRankingKindDto = z.infer<typeof publicRankingKindSchema>;

export const publicRankingSchema = z.strictObject({
  kind: publicRankingKindSchema,
  rows: z.array(
    z.strictObject({
      position: z.number().int().positive(),
      /** The game account the player declared on the Team roster. */
      playerName: z.string(),
      teamName: z.string().nullable(),
      value: z.number(),
      matchesPlayed: z.number().int().nonnegative(),
    }),
  ),
  /** Null until the first approved result is projected. */
  updatedAt: z.string().datetime().nullable(),
});

export const getPublicRankingResponseSchema = z.strictObject({
  ranking: publicRankingSchema,
});
export type GetPublicRankingResponse = z.infer<typeof getPublicRankingResponseSchema>;

/**
 * Composite read for the public competition cover page (ADR-0024, #406).
 * Carries the hero summary (`coverImageUrl`, `progress`, `championName`), official standings,
 * calendar entries with administrative origin, and bounded leaders (`scorer`, `assister`, `rating`).
 */
export const getPublicCoverResponseSchema = z.strictObject({
  /** Present only on eligible finished covers requested with include=graphics. */
  championGraphic: z
    .strictObject({
      ref: publicTeamRefSchema,
      url: z.string().url(),
      version: resultVersionSchema,
      competitionName: z.string().min(1),
      champion: resultTeamSchema,
    })
    .optional(),
  competition: publicCompetitionSchema,
  standings: publicStandingsSchema,
  calendar: publicCalendarSchema,
  rankings: z.strictObject({
    scorer: publicRankingSchema,
    assister: publicRankingSchema,
    rating: publicRankingSchema,
  }),
});
export type GetPublicCoverResponse = z.infer<typeof getPublicCoverResponseSchema>;

/** A published competition as crawlers see it (sitemap): its public address and freshness only. */
export const publicCompetitionListingSchema = z.strictObject({
  organizationSlug: publicOrganizationSlugSchema,
  competitionKey: publicCompetitionKeySchema,
  updatedAt: z.string().datetime(),
});
export type PublicCompetitionListingDto = z.infer<typeof publicCompetitionListingSchema>;

export const listPublicCompetitionsResponseSchema = z.strictObject({
  competitions: z.array(publicCompetitionListingSchema),
});
export type ListPublicCompetitionsResponse = z.infer<typeof listPublicCompetitionsResponseSchema>;

/** A competition listed on its organization's public page: published and `listed` only. */
export const publicOrganizationCompetitionSchema = z.strictObject({
  competitionKey: publicCompetitionKeySchema,
  name: z.string(),
  status: publicCompetitionStatusSchema,
  format: competitionFormatSchema,
  startsOn: calendarDateSchema.nullable(),
  endsOn: calendarDateSchema.nullable(),
  coverPreset: competitionCoverPresetSchema.nullable(),
  coverImageUrl: z.string().url().nullable(),
});
export type PublicOrganizationCompetitionDto = z.infer<typeof publicOrganizationCompetitionSchema>;

/**
 * Public page of an organization (#368): `/{organizationSlug}`. Unlisted competitions stay
 * reachable by their own link but are never listed here; drafts never are.
 */
export const getPublicOrganizationResponseSchema = z.strictObject({
  organization: z.strictObject({
    slug: publicOrganizationSlugSchema,
    name: z.string(),
    /** Absolute URL of the uploaded logo on the public media route; null for the monogram. */
    logoUrl: z.string().url().nullable(),
  }),
  /** Newest update first. */
  competitions: z.array(publicOrganizationCompetitionSchema),
});
export type GetPublicOrganizationResponse = z.infer<typeof getPublicOrganizationResponseSchema>;

/**
 * Service-only (#368): the R2 key of an image the public media route may stream, and the version
 * its public URL carries (`?v=`). The key holds the organization id, so it never leaves the web
 * Worker; the version lets the route refuse the URL of a replaced image.
 */
export const resolvePublicMediaResponseSchema = z.strictObject({
  key: z.string().min(1),
  version: z.string().min(1),
});
export type ResolvePublicMediaResponse = z.infer<typeof resolvePublicMediaResponseSchema>;
