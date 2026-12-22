import {
  ImposeSanctionUseCase,
  ListCompetitionSanctionsUseCase,
  ListTeamSanctionsUseCase,
  RevokeSanctionUseCase,
  SANCTION_TYPE,
} from "@futrob/competitions";
import type { RebuildCompetitionStatisticsOutput } from "@futrob/statistics";
import {
  err,
  ok,
  type AuthorizationPort,
  type ClockPort,
  type IdGeneratorPort,
  type TransactionPort,
} from "@futrob/shared-kernel";
import { TEAM_PERMISSION } from "@futrob/teams";
import {
  createCompetitionTableRefresh,
  rebuildTablesAndQualifiers,
  type CompetitionTableRefresh,
} from "@/application/competitions/competition-table-refresh.ts";
import { RosterAndEncounterSanctionTargetReader } from "@/adapters/competitions/sanction-target.reader.ts";
import {
  createSanctionCommands,
  SanctionActivity,
  type SanctionCommands,
  type SanctionTableEffect,
} from "@/application/notifications/sanction-activity.ts";
import type { CompetitionsModule } from "./competitions.module.ts";
import type { ActivityWriter } from "./notifications.module.ts";
import type { SchedulingModule } from "./scheduling.module.ts";
import type { StatisticsModule } from "./statistics.module.ts";
import type { TeamsModule } from "./teams.module.ts";

/** Statistics reads active deductions through this bridge (ADR-0028). */
export { SanctionPointDeductionReader } from "@/adapters/statistics/sanction-point-deduction.reader.ts";

export interface SanctionsComposition {
  /**
   * Impose and revoke with their table rebuild, bracket reconciliation and activity in one
   * transaction under the competition lock. 409 `scheduling.advancement_not_reversible` when a
   * qualifier it would move already has a selection or official result.
   */
  readonly commands: SanctionCommands;
  /**
   * Rebuilds the tables of one competition and moves its qualifiers to match the active
   * deductions, atomically under the competition lock. For the `standings:rebuild` backfill;
   * a refusal leaves the competition untouched.
   */
  readonly refreshTables: CompetitionTableRefresh<RebuildCompetitionStatisticsOutput>;
  readonly listByCompetition: ListCompetitionSanctionsUseCase;
  readonly listByTeam: ListTeamSanctionsUseCase;
}

/** Competition sanctions (ADR-0028): competitions + teams/scheduling targets + statistics. */
export function createSanctions(
  ports: {
    readonly authorization: AuthorizationPort;
    readonly transaction: TransactionPort;
    /** For the full rebuild, whose statements may outlast the interactive budget. */
    readonly rebuildTransaction: TransactionPort;
    readonly clock: ClockPort;
    readonly ids: IdGeneratorPort;
  },
  modules: {
    readonly writer: ActivityWriter;
    readonly competitions: CompetitionsModule;
    readonly teams: TeamsModule;
    readonly scheduling: Pick<SchedulingModule, "encounters" | "reconcileCompetitionFixture">;
    readonly statistics: Pick<StatisticsModule, "useCases" | "ports">;
  },
): SanctionsComposition {
  const input = { ...ports, ...modules };
  const sanctions = input.competitions.sanctionRepository;
  const competitions = input.competitions.repository;
  const reconcile = input.scheduling.reconcileCompetitionFixture;
  // A deduction changes no match: recompute the tables from the projected contributions,
  // without re-projecting players or results (#403).
  const deductionSteps = {
    rebuild: input.statistics.useCases.refreshCompetitionStandings,
    reconcile,
  };
  const table: SanctionTableEffect = {
    async apply(sanction) {
      if (sanction.type !== SANCTION_TYPE.pointsDeduction) return ok(undefined);
      // The qualifiers follow the new table in the same transaction (#359, ADR-0016).
      const refreshed = await rebuildTablesAndQualifiers(deductionSteps, {
        organizationId: sanction.organizationId,
        competitionId: sanction.competitionId,
      });
      return refreshed.isOk() ? ok(undefined) : err(refreshed.error);
    },
  };
  return {
    commands: createSanctionCommands({
      transaction: input.transaction,
      competitionLock: input.statistics.ports.teamPerformanceLock,
      table,
      activity: new SanctionActivity({
        writer: input.writer,
        readers: { competitions, teams: input.teams.repositories.teams },
        profiles: input.teams.repositories.profiles,
      }),
      impose: new ImposeSanctionUseCase({
        authorization: input.authorization,
        competitions,
        entries: input.competitions.entryRepository,
        targets: new RosterAndEncounterSanctionTargetReader({
          rosters: input.teams.repositories.rosters,
          encounters: input.scheduling.encounters,
        }),
        sanctions,
        clock: input.clock,
        ids: input.ids,
      }),
      revoke: new RevokeSanctionUseCase({
        authorization: input.authorization,
        competitions,
        sanctions,
        clock: input.clock,
      }),
    }),
    refreshTables: createCompetitionTableRefresh({
      rebuild: input.statistics.useCases.rebuildCompetitionStatistics,
      reconcile,
      transaction: input.rebuildTransaction,
      competitionLock: input.statistics.ports.teamPerformanceLock,
    }),
    listByCompetition: new ListCompetitionSanctionsUseCase({
      authorization: input.authorization,
      competitions,
      sanctions,
    }),
    listByTeam: new ListTeamSanctionsUseCase({
      authorization: input.authorization,
      sanctions,
      teamReadPermission: TEAM_PERMISSION.read,
    }),
  };
}
