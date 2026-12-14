import { err, ok, type Result } from "@futrob/shared-kernel";
import type {
  PublicStandingRow,
  PublicStandings,
  PublicStandingTable,
} from "../../domain/entities/public-competition.ts";
import type { PublicCompetitionNotFound } from "../../domain/errors/public-portal.errors.ts";
import type { PublicCompetitionKey } from "../../domain/public-competition-key.ts";
import type { PublicStandingsReaderPort } from "../../domain/ports/public-standings-reader.port.ts";
import type { PublicTeamDirectoryPort } from "../../domain/ports/public-team-directory.port.ts";
import type { PublishedCompetitionReaderPort } from "../../domain/ports/published-competition-reader.port.ts";
import {
  isListedForSharing,
  resolvePublishedCompetition,
} from "../resolve-published-competition.ts";
import { toPublicStandingRow } from "../public-standing-row.ts";

export interface GetPublicStandingsDependencies {
  readonly competitions: PublishedCompetitionReaderPort;
  readonly standings: PublicStandingsReaderPort;
  readonly teams: PublicTeamDirectoryPort;
}

export class GetPublicStandingsUseCase {
  constructor(private readonly deps: GetPublicStandingsDependencies) {}

  /**
   * Official tables of a published competition, one per league or Swiss stage and one per
   * group (#359). Before any approved result there is no table, not an error. A row whose team
   * name cannot be resolved is left out rather than labelled with an internal id.
   */
  async execute(input: {
    readonly key: PublicCompetitionKey;
    readonly graphics?: boolean;
  }): Promise<Result<PublicStandings, PublicCompetitionNotFound>> {
    const resolved = await resolvePublishedCompetition(this.deps.competitions, input.key);
    if (!resolved.isOk()) return err(resolved.error);
    const { scope } = resolved.value;
    const sharing = input.graphics && isListedForSharing(resolved.value);

    const snapshot = await this.deps.standings.read(scope);
    if (!snapshot) return ok({ tables: [], swiss: null, updatedAt: null });

    const teams = await this.deps.teams.identitiesOf(
      scope,
      snapshot.tables.flatMap((table) => table.rows.map((row) => row.teamId)),
      sharing ? { crests: true } : undefined,
    );
    return ok({
      tables: snapshot.tables.map((table): PublicStandingTable => {
        const rows = table.rows.flatMap((row): PublicStandingRow[] => {
          const team = teams.get(row.teamId);
          return team === undefined ? [] : [toPublicStandingRow(row, team)];
        });
        const result = {
          ...(table.ref && { tableRef: table.ref }),
          stageKind: table.stageKind,
          groupLabel: table.groupLabel,
          qualifyingSpots: table.qualifyingSpots,
          rows,
        };
        // A partial table, an empty group or a Swiss bye alone is not a shareable ranking.
        if (
          !sharing ||
          !table.ref ||
          rows.length !== table.rows.length ||
          !rows.some((row) => row.played > 0)
        )
          return result;
        return {
          ...result,
          share: {
            ref: table.ref,
            competitionName: resolved.value.name,
            crestUrls: table.rows.map((row) => teams.get(row.teamId)?.crestUrl ?? null),
          },
        };
      }),
      swiss: snapshot.swiss,
      updatedAt: snapshot.updatedAt,
    });
  }
}
