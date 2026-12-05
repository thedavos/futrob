import {
  defaultSwissRounds,
  maxSwissRounds,
  type CompetitionFormatDto,
  type GenerateCompetitionFixtureRequest,
} from "@futrob/api-contracts";
import { resolutionInstant } from "./schedule-resolution-time.ts";

export const DEFAULT_ROUND_INTERVAL_DAYS = 7;
const DEFAULT_GROUP_COUNT = 2;
const DEFAULT_QUALIFIERS_PER_GROUP = 2;
const DEFAULT_PLAYOFF_TEAMS = 4;

export type FixtureGenerateValues = {
  /** `datetime-local` wall time, read in the competition time zone. */
  readonly startsAt: string;
  readonly intervalDays: string;
  readonly homeAndAway: boolean;
  readonly groupCount: string;
  readonly qualifiersPerGroup: string;
  readonly playoffTeams: string;
  readonly rounds: string;
};

export type FixtureGenerateField = keyof FixtureGenerateValues;

export type FixtureGenerateContext = {
  readonly format: CompetitionFormatDto;
  readonly timeZone: string;
  /** Approved Teams, the same set the server seeds the fixture with. */
  readonly teamCount: number;
  /**
   * 1 for the first calendar; the next version replaces the current one. A fixed version is what
   * makes a double click idempotent: the same values replay the stored plan, and different ones
   * answer `scheduling.fixture_generation_conflict` instead of replacing it.
   */
  readonly generationVersion: number;
};

export type FixtureGenerateValidation =
  | { readonly ok: true; readonly request: GenerateCompetitionFixtureRequest }
  | { readonly ok: false; readonly invalid: readonly FixtureGenerateField[] };

/** Only round-robin stages play return legs; a knockout's legs come from its rules. */
export function fixtureGenerateFields(
  format: CompetitionFormatDto,
): readonly FixtureGenerateField[] {
  switch (format) {
    case "league":
      return ["startsAt", "intervalDays", "homeAndAway"];
    case "knockout":
      return ["startsAt", "intervalDays"];
    case "groups-knockout":
      return ["startsAt", "intervalDays", "homeAndAway", "groupCount", "qualifiersPerGroup"];
    case "league-playoffs":
      return ["startsAt", "intervalDays", "homeAndAway", "playoffTeams"];
    case "swiss":
      return ["startsAt", "intervalDays", "rounds"];
  }
}

export function fixtureGenerateDefaults(context: FixtureGenerateContext): FixtureGenerateValues {
  return {
    startsAt: "",
    intervalDays: String(DEFAULT_ROUND_INTERVAL_DAYS),
    homeAndAway: false,
    groupCount: String(DEFAULT_GROUP_COUNT),
    qualifiersPerGroup: String(
      Math.max(
        1,
        Math.min(
          DEFAULT_QUALIFIERS_PER_GROUP,
          maxQualifiers(context.teamCount, DEFAULT_GROUP_COUNT),
        ),
      ),
    ),
    playoffTeams: String(Math.min(DEFAULT_PLAYOFF_TEAMS, context.teamCount)),
    rounds: String(defaultSwissRounds(context.teamCount)),
  };
}

/** The same bounds the server checks, so a form the server would refuse never leaves. */
export function fixtureGenerateBounds(teamCount: number, groupCount: number) {
  return {
    maxGroups: Math.floor(teamCount / 2),
    maxQualifiers: maxQualifiers(teamCount, groupCount),
    maxPlayoffTeams: teamCount,
    maxRounds: maxSwissRounds(teamCount),
  };
}

export function validateFixtureGenerate(
  values: FixtureGenerateValues,
  context: FixtureGenerateContext,
  now: Date,
): FixtureGenerateValidation {
  const fields = new Set(fixtureGenerateFields(context.format));
  const invalid: FixtureGenerateField[] = [];
  const check = <T>(field: FixtureGenerateField, value: T | null): T | null => {
    if (fields.has(field) && value === null) invalid.push(field);
    return value;
  };

  const instant = resolutionInstant(values.startsAt, context.timeZone);
  const startsAt = check("startsAt", instant && new Date(instant) > now ? instant : null);
  const roundIntervalDays = check(
    "intervalDays",
    wholeNumberIn(values.intervalDays, 1, Number.MAX_SAFE_INTEGER),
  );
  const groupCount = check(
    "groupCount",
    wholeNumberIn(values.groupCount, 2, Math.floor(context.teamCount / 2)),
  );
  const qualifiersPerGroup =
    groupCount === null
      ? null
      : check(
          "qualifiersPerGroup",
          wholeNumberIn(values.qualifiersPerGroup, 1, maxQualifiers(context.teamCount, groupCount)),
        );
  const playoffTeams = check(
    "playoffTeams",
    wholeNumberIn(values.playoffTeams, 2, context.teamCount),
  );
  const rounds = check(
    "rounds",
    wholeNumberIn(values.rounds, 1, maxSwissRounds(context.teamCount)),
  );
  if (invalid.length > 0 || startsAt === null || roundIntervalDays === null) {
    return { ok: false, invalid };
  }

  const request: GenerateCompetitionFixtureRequest = {
    generationVersion: context.generationVersion,
    startsAt,
    roundIntervalDays,
    homeAndAway: fields.has("homeAndAway") && values.homeAndAway,
  };
  if (fields.has("groupCount") && groupCount !== null && qualifiersPerGroup !== null) {
    request.groups = { count: groupCount, qualifiersPerGroup };
  }
  if (fields.has("playoffTeams") && playoffTeams !== null) {
    request.playoffs = { teamCount: playoffTeams };
  }
  if (fields.has("rounds") && rounds !== null) request.swiss = { rounds };
  return { ok: true, request };
}

function maxQualifiers(teamCount: number, groupCount: number): number {
  return groupCount > 0 ? Math.floor(teamCount / groupCount) : 0;
}

function wholeNumberIn(value: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(value.trim())) return null;
  const parsed = Number(value.trim());
  return parsed >= min && parsed <= max ? parsed : null;
}
