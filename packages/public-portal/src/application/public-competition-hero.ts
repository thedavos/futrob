import type { CompetitionFormat } from "@futrob/competitions";
import type { TeamId } from "@futrob/shared-kernel";
import type {
  PublicBracket,
  PublicBracketEncounter,
  PublicBracketEncounterStatus,
  PublicBracketSide,
  PublicCalendarEntry,
  PublicCompetitionProgress,
  PublicStandingRow,
  PublicStandings,
  PublicStandingTable,
} from "../domain/entities/public-competition.ts";
import type { PublicCompetitionStatus } from "../domain/policies/public-visibility.ts";
import type {
  PublicBracketSource,
  PublicBracketSourceEncounter,
  PublicBracketSourceSide,
} from "../domain/ports/public-bracket-reader.port.ts";
import type { PublicStandingsSource } from "../domain/ports/public-standings-reader.port.ts";
import type { PublicTeamIdentity } from "../domain/ports/public-team-directory.port.ts";
import { toPublicScore } from "./public-score.ts";
import { toPublicStandingRow } from "./public-standing-row.ts";

export function hasBracketFormat(format: CompetitionFormat): boolean {
  return format === "knockout" || format === "league-playoffs" || format === "groups-knockout";
}

export function computePublicCompetitionProgress(
  entries: readonly Pick<PublicCalendarEntry, "status">[],
  status: PublicCompetitionStatus,
): PublicCompetitionProgress | null {
  if (entries.length === 0) return null;
  let official = 0;
  for (const entry of entries) {
    if (entry.status === "official") official += 1;
  }
  const total = entries.length;
  return {
    official,
    total,
    percent: Math.round((official / total) * 100),
    completed: status === "finished",
  };
}

export function computePublicBracketChampionName(bracket: PublicBracket | null): string | null {
  const lastStage = bracket?.stages.at(-1);
  if (!lastStage) return null;
  const nonEmptyRounds = lastStage.rounds.filter((round) => round.encounters.length > 0);
  const lastRound = nonEmptyRounds.at(-1);
  if (!lastRound || lastRound.encounters.length !== 1) return null;
  const finalEncounter = lastRound.encounters[0];
  if (!finalEncounter) return null;
  const winnerSide =
    finalEncounter.home.kind === "team" && finalEncounter.away.kind === "bye"
      ? "home"
      : finalEncounter.away.kind === "team" && finalEncounter.home.kind === "bye"
        ? "away"
        : finalEncounter.status === "official"
          ? finalEncounter.winner
          : null;
  if (!winnerSide) return null;
  const winner = finalEncounter[winnerSide];
  return winner.kind === "team" ? winner.name : null;
}

export function computePublicStandingsChampionName(standings: PublicStandings): string | null {
  return standings.tables[0]?.rows[0]?.teamName ?? null;
}

export function projectPublicStandings(
  snapshot: PublicStandingsSource | null,
  teams: ReadonlyMap<TeamId, PublicTeamIdentity>,
): PublicStandings {
  if (!snapshot) return { tables: [], swiss: null, updatedAt: null };
  return {
    tables: snapshot.tables.map((table): PublicStandingTable => ({
      stageKind: table.stageKind,
      groupLabel: table.groupLabel,
      qualifyingSpots: table.qualifyingSpots,
      rows: table.rows.flatMap((row): PublicStandingRow[] => {
        const team = teams.get(row.teamId);
        return team === undefined ? [] : [toPublicStandingRow(row, team)];
      }),
    })),
    swiss: snapshot.swiss,
    updatedAt: snapshot.updatedAt,
  };
}

export function bracketTeamIds(source: PublicBracketSource | null): TeamId[] {
  if (!source) return [];
  return source.stages.flatMap((stage) =>
    stage.rounds.flatMap((round) =>
      round.encounters.flatMap((encounter) =>
        [encounter.home, encounter.away].flatMap((side) =>
          side.kind === "team" ? [side.teamId] : [],
        ),
      ),
    ),
  );
}

export function projectPublicBracket(
  source: PublicBracketSource | null,
  teams: ReadonlyMap<TeamId, PublicTeamIdentity>,
  now: Date,
): PublicBracket | null {
  if (!source || source.stages.length === 0) return null;
  const side = (value: PublicBracketSourceSide): PublicBracketSide => toPublicSide(value, teams);
  return {
    timeZone: source.timeZone,
    stages: source.stages.map((stage) => ({
      kind: stage.kind,
      rounds: [...stage.rounds]
        .sort((a, b) => a.number - b.number)
        .map((round) => ({
          number: round.number,
          scheduledStartAt: round.scheduledStartAt,
          encounters: [...round.encounters]
            .sort((a, b) => a.order - b.order)
            .map((encounter): PublicBracketEncounter => ({
              order: encounter.order,
              scheduledStartAt: encounter.scheduledStartAt,
              officialMatchCount: encounter.officialMatchCount,
              home: side(encounter.home),
              away: side(encounter.away),
              status: bracketStatusOf(encounter, now),
              score: encounter.officialScore ? toPublicScore(encounter.officialScore) : null,
              winner: encounter.officialScore ? encounter.winner : null,
            })),
        })),
    })),
  };
}

function bracketStatusOf(
  encounter: PublicBracketSourceEncounter,
  now: Date,
): PublicBracketEncounterStatus {
  if (encounter.officialScore) return "official";
  if (encounter.closedWithoutResult) return "closed";
  return encounter.scheduledStartAt.getTime() <= now.getTime() ? "awaiting_result" : "scheduled";
}

function toPublicSide(
  side: PublicBracketSourceSide,
  teams: ReadonlyMap<TeamId, PublicTeamIdentity>,
): PublicBracketSide {
  switch (side.kind) {
    case "team": {
      const team = teams.get(side.teamId);
      return team === undefined ? { kind: "pending" } : { kind: "team", name: team.name };
    }
    case "bye":
      return { kind: "bye" };
    case "winner":
      return side.from
        ? { kind: "winner", roundNumber: side.from.roundNumber, order: side.from.order }
        : { kind: "pending" };
    case "group_rank": {
      const group = groupLabel(side.groupId);
      return group === null ? { kind: "pending" } : { kind: "group_rank", group, rank: side.rank };
    }
    case "stage_rank":
      return { kind: "stage_rank", rank: side.rank };
    default: {
      const exhaustive: never = side;
      return exhaustive;
    }
  }
}

function groupLabel(groupId: string): string | null {
  const index = /^group-(\d+)$/.exec(groupId)?.[1];
  const number = index ? Number(index) : Number.NaN;
  return number >= 1 && number <= 26 ? String.fromCodePoint(64 + number) : null;
}
