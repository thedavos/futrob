import type {
  FixturePlan,
  ResolveFixtureTieError,
  ResolveFixtureTieInput,
} from "@futrob/scheduling";
import { err, type Result, type TransactionPort } from "@futrob/shared-kernel";
import type { SchedulingModule } from "./scheduling.module.ts";
import type { StatisticsModule } from "./statistics.module.ts";

export interface FixtureTieCommands {
  readonly resolve: {
    execute(input: ResolveFixtureTieInput): Promise<Result<FixturePlan, ResolveFixtureTieError>>;
  };
}

/** Carries an expected failure out of the transaction, which commits when its callback returns. */
class RollbackWithFailure extends Error {
  constructor(readonly failure: ResolveFixtureTieError) {
    super("Fixture tie decision rolled back");
  }
}

/**
 * The organizer's tie decision (#357) in the shape of an approval's advance: transaction, then
 * the competition lock, so it reads the same complete results and deductions that approvals and
 * rebuilds write under that lock. The use case locks each scheduled destination in id order while
 * it checks and writes it. Any failure rolls back, since a cascade can fail after a first write.
 */
export function createFixtureTieCommands(deps: {
  readonly scheduling: Pick<SchedulingModule, "resolveFixtureTie">;
  readonly statistics: Pick<StatisticsModule, "ports">;
  readonly transaction: TransactionPort;
}): FixtureTieCommands {
  return {
    resolve: {
      async execute(input) {
        try {
          return await deps.transaction.runInTransaction(() =>
            deps.statistics.ports.teamPerformanceLock.runExclusive(
              input.competitionId,
              async () => {
                const outcome = await deps.scheduling.resolveFixtureTie.execute(input);
                if (outcome.isErr()) throw new RollbackWithFailure(outcome.error);
                return outcome;
              },
            ),
          );
        } catch (error) {
          if (error instanceof RollbackWithFailure) return err(error.failure);
          throw error;
        }
      },
    },
  };
}
