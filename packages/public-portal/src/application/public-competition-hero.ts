import type { CompetitionFormat } from "@futrob/competitions";
import type { TeamId } from "@futrob/shared-kernel";
import type {
  PublicCalendarEntry,
  PublicCompetitionProgress,
  PublicStandingRow,
  PublicStandings,
  PublicStandingTable,
} from "../domain/entities/public-competition.ts";
import type { PublicCompetitionStatus } from "../domain/policies/public-visibility.ts";
import type { PublicBracketSource } from "../domain/ports/public-bracket-reader.port.ts";
import type { PublicStandingsSource } from "../domain/ports/public-standings-reader.port.ts";
import type { PublicTeamIdentity } from "../domain/ports/public-team-directory.port.ts";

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
