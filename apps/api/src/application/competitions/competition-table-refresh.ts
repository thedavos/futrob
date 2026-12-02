import type {
  AdvancementNotReversible,
  FixtureSourceNotFound,
  FixtureUpdateConflict,
} from "@futrob/scheduling";
import {
  err,
  ok,
  Panic,
  type CompetitionId,
  type OrganizationId,
  type Result,
  type TransactionPort,
} from "@futrob/shared-kernel";
import { runAtomically } from "@/application/notifications/run-atomically.ts";

export interface CompetitionScope {
  readonly organizationId: OrganizationId;
  readonly competitionId: CompetitionId;
}

/** Why the qualifiers cannot follow the table: one of them already plays on (#359). */
export type CompetitionTableRefreshError = AdvancementNotReversible | FixtureUpdateConflict;

export interface CompetitionTableRefreshSteps {
  readonly rebuild: {
    execute(scope: CompetitionScope): Promise<Result<unknown, { readonly code: string }>>;
  };
  readonly reconcile: {
    execute(
      scope: CompetitionScope,
    ): Promise<
      Result<unknown, FixtureSourceNotFound | AdvancementNotReversible | FixtureUpdateConflict>
    >;
  };
}

/**
 * Rebuilds the official tables, then moves the qualifiers of the bracket to match them
 * (ADR-0016, ADR-0028). Runs inside the caller's transaction and competition lock: a refusal is
 * returned so the caller rolls everything back; any other failure throws.
 */
export async function rebuildTablesAndQualifiers(
  steps: CompetitionTableRefreshSteps,
  scope: CompetitionScope,
): Promise<Result<void, CompetitionTableRefreshError>> {
  const rebuilt = await steps.rebuild.execute(scope);
  if (rebuilt.isErr()) throw new Panic(`Standings rebuild failed: ${rebuilt.error.code}`);
  const reconciled = await steps.reconcile.execute(scope);
  if (reconciled.isOk()) return ok(undefined);
  if (reconciled.error.code === "scheduling.fixture_source_not_found") {
    throw new Panic(`Fixture reconciliation failed: ${reconciled.error.code}`);
  }
  return err(reconciled.error);
}

/** Serializes the writers of one competition's tables and bracket. */
export interface CompetitionLock {
  runExclusive<T>(competitionId: CompetitionId, operation: () => Promise<T>): Promise<T>;
}

/**
 * The tables and qualifiers of one competition, refreshed in one transaction under the
 * competition lock. Used by the `standings:rebuild` backfill: a competition whose bracket
 * would have to move a qualifier that already plays on is rolled back untouched and reported.
 */
export function createCompetitionTableRefresh(
  deps: CompetitionTableRefreshSteps & {
    readonly transaction: TransactionPort;
    readonly competitionLock: CompetitionLock;
  },
) {
  return {
    execute: (scope: CompetitionScope) =>
      runAtomically<void, CompetitionTableRefreshError>(deps.transaction, () =>
        deps.competitionLock.runExclusive(scope.competitionId, () =>
          rebuildTablesAndQualifiers(deps, scope),
        ),
      ),
  };
}

export type CompetitionTableRefresh = ReturnType<typeof createCompetitionTableRefresh>;
