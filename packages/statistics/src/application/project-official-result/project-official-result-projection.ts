import {
  isAdministrativeSlot,
  type EncounterIdentityReaderPort,
  type EncounterIdentity,
  type OfficialResult,
  type ProviderOfficialResultSlot,
} from "@futrob/results";
import { assertNever, Panic, type TeamId } from "@futrob/shared-kernel";
import type { PlayerMatchContribution } from "../../domain/entities/player-match-contribution.ts";
import type {
  StandingResolutionMode,
  TeamMatchContribution,
  TeamMatchSide,
} from "../../domain/entities/team-match-contribution.ts";
import type { CompetitionMatchRulesReaderPort } from "../../domain/ports/competition-match-rules-reader.port.ts";
import type { PlayerIdentityResolverPort } from "../../domain/ports/player-identity-resolver.port.ts";
import { DEFAULT_COMPETITION_MATCH_POINTS } from "../../domain/policies/build-competition-standings.ts";

export interface OfficialResultProjectionDependencies {
  readonly encounterReader?: EncounterIdentityReaderPort;
  readonly identities: PlayerIdentityResolverPort;
  readonly matchRules: CompetitionMatchRulesReaderPort;
}

export interface OfficialResultContributions {
  readonly players: PlayerMatchContribution[];
  readonly teams: TeamMatchContribution[];
}

/**
 * Contributions implied by one official result. Writes nothing, so callers decide
 * whether to refresh aggregates per result or once per competition.
 */
export async function projectOfficialResultContributions(
  deps: OfficialResultProjectionDependencies,
  officialResult: OfficialResult,
  frozenResolutionMode: StandingResolutionMode | undefined,
): Promise<OfficialResultContributions> {
  switch (officialResult.status) {
    case "approved": {
      const encounter = (await deps.encounterReader?.getById(officialResult.encounterId)) ?? null;
      const resolutionMode =
        frozenResolutionMode ??
        (
          (await deps.matchRules.getPointsRules({
            competitionId: officialResult.competitionId,
            stageId: encounter?.stageId,
          })) ?? DEFAULT_COMPETITION_MATCH_POINTS
        ).resolutionMode;
      return {
        players: await buildPlayerContributions(deps.identities, officialResult, encounter),
        teams: buildTeamContributions(officialResult, encounter, resolutionMode),
      };
    }
    case "voided":
      return { players: [], teams: [] };
    default:
      return assertNever(officialResult.status, "Unsupported official result status");
  }
}

function isManualSlot(slot: ProviderOfficialResultSlot): boolean {
  return slot.providerMatchRef.providerKey === "manual";
}

function mapExternalClubToTeam(
  externalClubId: string,
  slot: ProviderOfficialResultSlot,
  encounter: EncounterIdentity | null,
): TeamId | null {
  // Provider sides can reverse between legs. Only legacy slots lack both frozen team IDs.
  // An explicit null means the club was unmatched at approval, even if it was linked later.
  const teams = slot.homeTeamId === undefined && slot.awayTeamId === undefined ? encounter : slot;
  if (externalClubId === slot.homeExternalClubId) return teams?.homeTeamId ?? null;
  if (externalClubId === slot.awayExternalClubId) return teams?.awayTeamId ?? null;
  return null;
}

export function playerContributionId(input: {
  readonly officialResultId: string;
  readonly revision: number;
  readonly officialSlot: 1 | 2;
  readonly externalPlayerId: string;
}): string {
  return [
    input.officialResultId,
    input.revision,
    input.officialSlot,
    encodeURIComponent(input.externalPlayerId),
  ].join(":");
}

export function teamContributionId(input: {
  readonly officialResultId: string;
  readonly revision: number;
  readonly officialSlot: 1 | 2;
  readonly side: TeamMatchSide;
  readonly resolutionMode: TeamMatchContribution["resolutionMode"];
}): string {
  return [
    input.officialResultId,
    input.revision,
    input.officialSlot,
    input.side,
    input.resolutionMode,
  ].join(":");
}

export function rollUpSlotPlayers(
  players: OfficialResult["slots"][number]["players"],
): Pick<
  TeamMatchContribution,
  | "minutesPlayed"
  | "goals"
  | "assists"
  | "shots"
  | "passAttempts"
  | "passesMade"
  | "tackleAttempts"
  | "tacklesMade"
  | "saves"
  | "yellowCards"
  | "redCards"
  | "isMvp"
  | "rating"
> {
  if (players.length === 0) {
    return {
      minutesPlayed: null,
      goals: null,
      assists: null,
      shots: null,
      passAttempts: null,
      passesMade: null,
      tackleAttempts: null,
      tacklesMade: null,
      saves: null,
      yellowCards: null,
      redCards: null,
      isMvp: null,
      rating: null,
    };
  }

  return {
    // Team time on pitch is the match duration: the longest any player was on,
    // not the sum of player minutes (which would inflate team per-90 rates).
    minutesPlayed: maxNullable(players.map((player) => player.minutesPlayed)),
    // Strict sums: if any player row lacks a metric, the team total for that
    // metric stays unknown so aggregation marks it partial instead of treating
    // missing data as zero.
    goals: strictSumNullable(players.map((player) => player.goals)),
    assists: strictSumNullable(players.map((player) => player.assists)),
    shots: strictSumNullable(players.map((player) => player.shots)),
    passAttempts: strictSumNullable(players.map((player) => player.passAttempts)),
    passesMade: strictSumNullable(players.map((player) => player.passesMade)),
    tackleAttempts: strictSumNullable(players.map((player) => player.tackleAttempts)),
    tacklesMade: strictSumNullable(players.map((player) => player.tacklesMade)),
    saves: strictSumNullable(players.map((player) => player.saves)),
    yellowCards: strictSumNullable(players.map((player) => player.yellowCards)),
    redCards: strictSumNullable(players.map((player) => player.redCards)),
    isMvp: players.some((player) => player.isMvp === true)
      ? true
      : players.every((player) => player.isMvp === false)
        ? false
        : null,
    // Same invariant as the sums: a partially-rated lineup leaves the team
    // rating unknown instead of averaging over whoever happened to report.
    rating: players.some((player) => player.rating === null)
      ? null
      : averageNullable(players.map((player) => player.rating)),
  };
}

function maxNullable(values: readonly (number | null)[]): number | null {
  const present = values.filter((value): value is number => value !== null);
  return present.length === 0 ? null : Math.max(...present);
}

function strictSumNullable(values: readonly (number | null)[]): number | null {
  if (values.some((value) => value === null)) return null;
  return values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
}

function averageNullable(values: readonly (number | null)[]): number | null {
  const present = values.filter((value): value is number => value !== null);
  if (present.length === 0) return null;
  return present.reduce((sum, value) => sum + value, 0) / present.length;
}

async function buildPlayerContributions(
  identities: PlayerIdentityResolverPort,
  officialResult: OfficialResult,
  encounter: EncounterIdentity | null,
): Promise<PlayerMatchContribution[]> {
  const lines = officialResult.slots.flatMap((slot) =>
    // An administrative slot has no player lines (#356).
    isAdministrativeSlot(slot)
      ? []
      : slot.players.map((player) => ({
          slot,
          player,
          teamId: mapExternalClubToTeam(player.externalClubId, slot, encounter),
        })),
  );
  // A manual line was checked against the roster when captured: it already names the profile.
  const providerLines = lines.filter(({ slot }) => !isManualSlot(slot));
  // Every player of every slot in one call: the resolver batches its reads (#403).
  const resolutions = await identities.resolveMany(
    providerLines.map(({ slot, player, teamId }) => ({
      externalPlayerId: player.externalPlayerId,
      displayName: player.displayName,
      platform: slot.platform,
      gameEdition: slot.gameEdition,
      organizationId: officialResult.organizationId,
      competitionId: officialResult.competitionId,
      teamId: teamId ?? undefined,
    })),
  );
  const resolutionByLine = new Map(
    providerLines.map((line, index) => [line, resolutions[index]] as const),
  );
  return lines.map((line): PlayerMatchContribution => {
    const { slot, player, teamId } = line;
    const isManual = isManualSlot(slot);
    const resolution = isManual
      ? ({
          status: "matched",
          playerProfileId: player.externalPlayerId,
          gameAccountId: null,
        } as const)
      : resolutionByLine.get(line);
    if (!resolution) throw new Panic("Identity resolver answered fewer players than asked");
    return {
      id: playerContributionId({
        officialResultId: officialResult.id,
        revision: officialResult.revision,
        officialSlot: slot.officialSlot,
        externalPlayerId: player.externalPlayerId,
      }),
      officialResultId: officialResult.id,
      revision: officialResult.revision,
      encounterId: officialResult.encounterId,
      competitionId: officialResult.competitionId,
      organizationId: officialResult.organizationId,
      officialSlot: slot.officialSlot,
      playerProfileId: resolution.status === "matched" ? resolution.playerProfileId : null,
      gameAccountId: resolution.status === "matched" ? resolution.gameAccountId : null,
      teamId,
      correlationStatus: resolution.status,
      source: isManual ? "manual" : "provider",
      externalPlayerId: player.externalPlayerId,
      displayName: player.displayName,
      externalClubId: player.externalClubId,
      platform: slot.platform,
      gameEdition: slot.gameEdition,
      position: player.position,
      minutesPlayed: player.minutesPlayed,
      goals: player.goals,
      assists: player.assists,
      shots: player.shots,
      passAttempts: player.passAttempts,
      passesMade: player.passesMade,
      tackleAttempts: player.tackleAttempts,
      tacklesMade: player.tacklesMade,
      saves: player.saves,
      yellowCards: player.yellowCards,
      redCards: player.redCards,
      isMvp: player.isMvp,
      rating: player.rating,
    };
  });
}

function buildTeamContributions(
  officialResult: OfficialResult,
  encounter: EncounterIdentity | null,
  resolutionMode: StandingResolutionMode,
): TeamMatchContribution[] {
  const contributions: TeamMatchContribution[] = [];
  for (const slot of officialResult.slots) {
    for (const side of ["home", "away"] as const) {
      const goalsFor = side === "home" ? slot.homeGoals : slot.awayGoals;
      const goalsAgainst = side === "home" ? slot.awayGoals : slot.homeGoals;
      const id = teamContributionId({
        officialResultId: officialResult.id,
        revision: officialResult.revision,
        officialSlot: slot.officialSlot,
        side,
        resolutionMode,
      });
      const common = {
        id,
        officialResultId: officialResult.id,
        revision: officialResult.revision,
        encounterId: officialResult.encounterId,
        competitionId: officialResult.competitionId,
        organizationId: officialResult.organizationId,
        officialSlot: slot.officialSlot,
        resolutionMode,
        side,
        goalsFor,
        goalsAgainst,
      };
      if (isAdministrativeSlot(slot)) {
        // An administrative slot already names the Encounter's Teams and has no metrics (#356).
        contributions.push({
          ...common,
          source: "administrative",
          teamId: side === "home" ? slot.homeTeamId : slot.awayTeamId,
          correlationStatus: "matched",
          externalClubId: null,
          platform: null,
          gameEdition: null,
          ...rollUpSlotPlayers([]),
        });
        continue;
      }
      const externalClubId = side === "home" ? slot.homeExternalClubId : slot.awayExternalClubId;
      const teamId = mapExternalClubToTeam(externalClubId, slot, encounter);
      const rolled = rollUpSlotPlayers(
        slot.players.filter((player) => player.externalClubId === externalClubId),
      );
      contributions.push({
        ...common,
        source: "provider",
        teamId,
        correlationStatus: teamId === null ? "unmatched" : "matched",
        externalClubId,
        platform: slot.platform,
        gameEdition: slot.gameEdition,
        ...rolled,
        // Nobody has to record every scorer by hand, so the official score is the Team's goals.
        ...(isManualSlot(slot) && { goals: goalsFor }),
      });
    }
  }
  return contributions;
}
