import type {
  FixturePlan,
  ReconcileCompetitionFixtureError,
  ReconcileCompetitionFixtureInput,
  ReconcileCompetitionFixtureOutput,
  ResolveFixtureTieError,
  ResolveFixtureTieInput,
} from "@futrob/scheduling";
import { err, type CompetitionId, type Result, type TransactionPort } from "@futrob/shared-kernel";
import type { SchedulingModule } from "./scheduling.module.ts";
import type { StatisticsModule } from "./statistics.module.ts";

export interface FixtureTieCommands {
  readonly resolve: {
    execute(input: ResolveFixtureTieInput): Promise<Result<FixturePlan, ResolveFixtureTieError>>;
  };
  /**
   * The `fixture-ties:backfill` step (#357): reconciles one competition's bracket so a tie
   * approved before tie decisions existed shows its candidates and can be resolved.
   */
  readonly backfill: {
    execute(
      input: ReconcileCompetitionFixtureInput,
    ): Promise<Result<ReconcileCompetitionFixtureOutput, ReconcileCompetitionFixtureError>>;
  };
}

/** Carries an expected failure out of the transaction, which commits when its callback returns. */
class RollbackWithFailure<Failure> extends Error {
  constructor(readonly failure: Failure) {
    super("Fixture tie command rolled back");
  }
}

/**
 * Tie commands (#357) in the shape of an approval's advance: transaction, then the competition
 * lock, so they read the same complete results and deductions that approvals and rebuilds write
 * under that lock. The use cases lock each scheduled destination in id order while they check
 * and write it. Any failure rolls back, since a cascade can fail after a first write.
 */
export function createFixtureTieCommands(deps: {
  readonly scheduling: Pick<SchedulingModule, "resolveFixtureTie" | "reconcileCompetitionFixture">;
  readonly statistics: Pick<StatisticsModule, "ports">;
  readonly transaction: TransactionPort;
  /** For the backfill, whose statements may outlast the interactive budget. */
  readonly rebuildTransaction: TransactionPort;
}): FixtureTieCommands {
  async function atomically<Value, Failure>(
    transaction: TransactionPort,
    competitionId: CompetitionId,
    run: () => Promise<Result<Value, Failure>>,
  ): Promise<Result<Value, Failure>> {
    try {
      return await transaction.runInTransaction(() =>
        deps.statistics.ports.teamPerformanceLock.runExclusive(competitionId, async () => {
          const outcome = await run();
          if (outcome.isErr()) throw new RollbackWithFailure(outcome.error);
          return outcome;
        }),
      );
    } catch (error) {
      if (error instanceof RollbackWithFailure) {
        // SAFETY: only this call's callback throws it, always wrapping its own Failure.
        return err(error.failure as Failure);
      }
      throw error;
    }
  }

  return {
    resolve: {
      execute: (input) =>
        atomically(deps.transaction, input.competitionId, () =>
          deps.scheduling.resolveFixtureTie.execute(input),
        ),
    },
    backfill: {
      execute: (input) =>
        atomically(deps.rebuildTransaction, input.competitionId, () =>
          deps.scheduling.reconcileCompetitionFixture.execute(input),
        ),
    },
  };
}
