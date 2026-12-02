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

export interface CompetitionTableRefreshSteps<Rebuilt = unknown> {
  readonly rebuild: {
    execute(scope: CompetitionScope): Promise<Result<Rebuilt, { readonly code: string }>>;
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
export async function rebuildTablesAndQualifiers<Rebuilt>(
  steps: CompetitionTableRefreshSteps<Rebuilt>,
  scope: CompetitionScope,
): Promise<Result<Rebuilt, CompetitionTableRefreshError>> {
  const rebuilt = await steps.rebuild.execute(scope);
  if (rebuilt.isErr()) throw new Panic(`Standings rebuild failed: ${rebuilt.error.code}`);
  const reconciled = await steps.reconcile.execute(scope);
  if (reconciled.isOk()) return ok(rebuilt.value);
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
 * competition lock. Used by the superuser statistics rebuild and the `standings:rebuild`
 * backfill, so no rebuild leaves the bracket behind its table: a competition whose bracket would
 * have to move a qualifier that already plays on is rolled back untouched and reported.
 */
export function createCompetitionTableRefresh<Rebuilt>(
  deps: CompetitionTableRefreshSteps<Rebuilt> & {
    readonly transaction: TransactionPort;
    readonly competitionLock: CompetitionLock;
  },
) {
  return {
    execute: (scope: CompetitionScope) =>
      runAtomically<Rebuilt, CompetitionTableRefreshError>(deps.transaction, () =>
        deps.competitionLock.runExclusive(scope.competitionId, () =>
          rebuildTablesAndQualifiers(deps, scope),
        ),
      ),
  };
}

export interface CompetitionTableRefresh<Rebuilt> {
  execute(scope: CompetitionScope): Promise<Result<Rebuilt, CompetitionTableRefreshError>>;
}
