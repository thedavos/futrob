import type {
  CompetitionCoverPreset,
  CompetitionFormat,
  CompetitionPlatform,
  CompetitionRegion,
  ResolutionMode,
} from "@futrob/competitions";
import type { RankingKind } from "@futrob/statistics";
import type { PublicCompetitionStatus } from "../policies/public-visibility.ts";

/**
 * An uploaded image a spectator may load through the public media route. Its storage key names
 * the organization, so only a version derived from it leaves the domain, to bust caches when the
 * upload changes.
 */
export interface PublicImage {
  readonly version: string;
}

export interface PublicCompetitionProgress {
  readonly official: number;
  readonly total: number;
  readonly percent: number;
  readonly completed: boolean;
}

/**
 * Portada projection. Every field is on an explicit allowlist: adding a field to a source
 * type never reaches a spectator without editing `toPublicCompetition`.
 */
export interface PublicCompetition {
  readonly name: string;
  readonly status: PublicCompetitionStatus;
  readonly format: CompetitionFormat;
  readonly platform: CompetitionPlatform;
  readonly gameEdition: string;
  readonly region: CompetitionRegion;
  readonly timeZone: string;
  readonly startsOn: string | null;
  readonly endsOn: string | null;
  readonly approvedTeamCount: number;
  /** Built-in illustration; null when the cover is an upload. */
  readonly coverPreset: CompetitionCoverPreset | null;
  /** Uploaded cover, served by the public media route; null when the cover is a preset. */
  readonly coverImage: PublicImage | null;
  /** Populated only when requested via `include=progress`. */
  readonly progress?: PublicCompetitionProgress | null;
  /** Populated only when requested via `include=champion`. */
  readonly championName?: string | null;
  /** Distribution metadata. Only the graphic adapter consumes the source revision. */
  readonly championShare?: {
    readonly ref: string;
    readonly name: string;
    readonly crestUrl: string | null;
    readonly revision: string;
  };
}

export interface PublicCover {
  readonly competition: PublicCompetition & {
    readonly progress: PublicCompetitionProgress | null;
    readonly championName: string | null;
  };
  readonly standings: PublicStandings;
  readonly calendar: PublicCalendar;
  readonly rankings: {
    readonly scorer: PublicRanking;
    readonly assister: PublicRanking;
    readonly rating: PublicRanking;
  };
}

export type PublicStandingFormResult = "win" | "draw" | "loss";

export interface PublicStandingRow {
  readonly position: number;
  readonly teamName: string;
  /** Opaque, competition-scoped reference of the team's public page. */
  readonly teamRef: string;
  readonly played: number;
  readonly wins: number;
  readonly draws: number;
  readonly losses: number;
  readonly goalsFor: number;
  readonly goalsAgainst: number;
  readonly goalDifference: number;
  /** Net of `pointsDeducted`. */
  readonly points: number;
  /** Points active sanctions took away; never why. */
  readonly pointsDeducted: number;
  /** Latest official results, oldest first. */
  readonly form: readonly PublicStandingFormResult[];
  /** Swiss only: tie-break, rests and withdrawal. `points` already include the rests. */
  readonly buchholz?: number;
  readonly byes?: number;
  readonly withdrawn?: boolean;
}

export interface PublicSwissProgress {
  readonly roundsTotal: number;
  readonly roundsCompleted: number;
  readonly currentRound: number | null;
  readonly isFinal: boolean;
}

export type PublicStandingStageKind = "league" | "groups" | "swiss";

/** One table: a league or Swiss stage, or one group. No stage or group id is published. */
export interface PublicStandingTable {
  /** Stable navigation target even when distribution is disabled. */
  readonly tableRef?: string;
  readonly share?: {
    readonly ref: string;
    readonly competitionName: string;
    /** Only for image versioning and rendering, in the same order as the rows. */
    readonly crestUrls: readonly (string | null)[];
  };
  /** Null on a table stored before standings were split by stage (#359). */
  readonly stageKind: PublicStandingStageKind | null;
  /** "A", "B"… for a group; null for any other table. */
  readonly groupLabel: string | null;
  /** Places that reach the next stage; null when this table has no qualifying cut. */
  readonly qualifyingSpots: number | null;
  readonly rows: readonly PublicStandingRow[];
}

export interface PublicStandings {
  /** In stage order, then group order. Knockout and playoffs results are in no table. */
  readonly tables: readonly PublicStandingTable[];
  /** Null unless the competition plays a Swiss fixture and has a table. */
  readonly swiss: PublicSwissProgress | null;
  /** Null until the first approved result is projected. */
  readonly updatedAt: Date | null;
}

export type PublicEncounterStatus = "scheduled" | "awaiting_result" | "official";

/**
 * Goals of one approved official match, oriented to the Encounter's home side. It is the only
 * part of an OfficialResult a spectator sees: no slots, provider refs, clubs or player lines.
 */
export interface PublicMatchScore {
  readonly homeGoals: number;
  readonly awayGoals: number;
}

/** How an organizer officialized an Encounter without the teams' EA matches (#356). */
export type PublicResultOrigin = "manual_result" | "walkover" | "administrative_defeat";

export interface PublicResult {
  readonly ref: string;
  /** Version input only. Never expose the source revision on the wire. */
  readonly revision: number;
  readonly competitionName: string;
  readonly stageKind: PublicStandingStageKind | PublicBracketStageKind;
  readonly roundNumber: number;
  readonly home: { readonly name: string; readonly crestUrl: string | null };
  readonly away: { readonly name: string; readonly crestUrl: string | null };
  readonly score: readonly PublicMatchScore[];
  readonly resultOrigin: PublicResultOrigin | null;
}

export interface PublicFixture extends Omit<PublicResult, "revision" | "score" | "resultOrigin"> {
  readonly scheduledStartAt: Date;
  readonly timeZone: string;
}

export interface PublicCalendarEntry {
  readonly roundRef?: string;
  readonly stageKind?: PublicStandingStageKind | PublicBracketStageKind;
  readonly fixtureRef?: string;
  readonly resultRef?: string;
  readonly roundNumber: number;
  readonly scheduledStartAt: Date;
  readonly homeTeamName: string;
  readonly awayTeamName: string;
  readonly status: PublicEncounterStatus;
  /** Official matches in slot order; null until the Encounter has an approved result. */
  readonly score: readonly PublicMatchScore[] | null;
  /**
   * Set only when the official result was recorded administratively; null for one from the
   * teams' EA matches or while not official. Never its reason, author or matches.
   */
  readonly resultOrigin: PublicResultOrigin | null;
}

export interface PublicCalendar {
  readonly timeZone: string;
  readonly entries: readonly PublicCalendarEntry[];
}

export interface PublicTeam {
  readonly name: string;
  /** Opaque, competition-scoped reference of the team's public page. Never the team id. */
  readonly ref: string;
}

export interface PublicTeams {
  /** Approved participants, alphabetical. */
  readonly teams: readonly PublicTeam[];
}

/** A row of one table the team ranks in, with the table it belongs to. */
export interface PublicTeamStanding {
  readonly stageKind: PublicStandingStageKind | null;
  readonly groupLabel: string | null;
  readonly row: PublicStandingRow;
}

/**
 * Public page of one team inside a published competition (FTR-PUB-001): the game accounts
 * its roster declared, its approved results and its official table rows. Nothing about members,
 * disputes, reschedules or provider matches.
 */
export interface PublicTeamProfile {
  readonly ref: string;
  readonly name: string;
  /**
   * The connected club's crest, only when the server read it from the provider (EA
   * `/clubs/info`); null otherwise, and the page shows the initials avatar. A crest URL a
   * player sent when linking a club is never published, even on EA's CDN (ADR-0024).
   */
  readonly crestUrl: string | null;
  /** Alphabetical; a roster player without a declared game account is left out. */
  readonly roster: readonly { readonly playerName: string }[];
  /** Official results only, earliest first. */
  readonly results: readonly PublicCalendarEntry[];
  /** In stage order, then group order. */
  readonly standings: readonly PublicTeamStanding[];
}

/** Who fills one side of a bracket Encounter, without a single internal id. */
export type PublicBracketSide =
  | { readonly kind: "team"; readonly name: string }
  | { readonly kind: "bye" }
  /** The winner of the Encounter at this round number and 1-based order of the same bracket. */
  | { readonly kind: "winner"; readonly roundNumber: number; readonly order: number }
  | { readonly kind: "group_rank"; readonly group: string; readonly rank: number }
  | { readonly kind: "stage_rank"; readonly rank: number }
  /** Not decided yet, or not traceable without exposing an internal reference. */
  | { readonly kind: "pending" };

/** A bracket Encounter also shows when the organizer closed it without a result. */
export type PublicBracketEncounterStatus = PublicEncounterStatus | "closed";

export type PublicBracketWinnerSide = "home" | "away";

export interface PublicBracketEncounter {
  readonly order: number;
  readonly scheduledStartAt: Date;
  readonly officialMatchCount: 1 | 2;
  readonly home: PublicBracketSide;
  readonly away: PublicBracketSide;
  readonly status: PublicBracketEncounterStatus;
  readonly score: readonly PublicMatchScore[] | null;
  /** The side the official result sends through under the series rules; null while undecided. */
  readonly winner: PublicBracketWinnerSide | null;
}

export interface PublicBracketRound {
  readonly number: number;
  readonly scheduledStartAt: Date;
  readonly encounters: readonly PublicBracketEncounter[];
}

export type PublicBracketStageKind = "knockout" | "playoffs";

export interface PublicBracketStage {
  readonly kind: PublicBracketStageKind;
  readonly rounds: readonly PublicBracketRound[];
}

export interface PublicBracket {
  readonly timeZone: string;
  readonly stages: readonly PublicBracketStage[];
}

export type PublicRankingKind = RankingKind;

export interface PublicRankingRow {
  readonly position: number;
  /** The game account name the player declared on the Team roster. */
  readonly playerName: string;
  readonly teamName: string | null;
  readonly value: number;
  readonly matchesPlayed: number;
}

export interface PublicRanking {
  readonly kind: PublicRankingKind;
  readonly rows: readonly PublicRankingRow[];
  /** Null until the first approved result is projected. */
  readonly updatedAt: Date | null;
}

export type PublicReschedulingRules =
  | { readonly allowed: false }
  | {
      readonly allowed: true;
      /** Null means no limit. */
      readonly maxPerTeam: number | null;
      readonly minimumNoticeHours: number;
    };

export interface PublicStageRules {
  readonly stage: "regular" | "knockout";
  readonly winPoints: number;
  readonly drawPoints: number;
  readonly lossPoints: number;
  readonly officialMatchesPerEncounter: 1 | 2;
  readonly resolutionMode: ResolutionMode;
  readonly rescheduling: PublicReschedulingRules;
}

export interface PublicRules {
  readonly format: CompetitionFormat;
  /** Null only when the competition has no stored rules. */
  readonly teams: { readonly min: number; readonly max: number | null } | null;
  /** Regular stage first; only the stages the published rules define. */
  readonly stages: readonly PublicStageRules[];
  /** Null means the platform default roster size. */
  readonly maxRosterSize: number | null;
}

/** A competition a spectator may open, as a crawler sees it: its public address and freshness. */
export interface PublicCompetitionListing {
  readonly organizationSlug: string;
  readonly competitionKey: string;
  readonly updatedAt: Date;
}

/** A competition on its organization's public page: visible and listed only. */
export interface PublicOrganizationCompetition {
  readonly competitionKey: string;
  readonly name: string;
  readonly status: PublicCompetitionStatus;
  readonly format: CompetitionFormat;
  readonly startsOn: string | null;
  readonly endsOn: string | null;
  readonly coverPreset: CompetitionCoverPreset | null;
  readonly coverImage: PublicImage | null;
}

/** Public page of an organization that published at least one competition. */
export interface PublicOrganization {
  readonly slug: string;
  readonly name: string;
  /** Uploaded logo; null for the monogram. */
  readonly logo: PublicImage | null;
  /** Newest update first. */
  readonly competitions: readonly PublicOrganizationCompetition[];
}
