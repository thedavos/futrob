import {
  AdvancementNotReversible,
  FixtureSourceNotFound,
  type ReconcileCompetitionFixtureError,
} from "@futrob/scheduling";
import {
  asCompetitionId,
  asEncounterId,
  asOrganizationId,
  err,
  ok,
  type Result,
  type TransactionPort,
} from "@futrob/shared-kernel";
import { describe, expect, it } from "vite-plus/test";
import { createCompetitionTableRefresh } from "./competition-table-refresh.ts";

const scope = {
  organizationId: asOrganizationId("org-1"),
  competitionId: asCompetitionId("competition-1"),
};

/** The backfill step over fakes that record every step and how the transaction ends. */
function setup(reconciled: Result<unknown, ReconcileCompetitionFixtureError>) {
  const steps: string[] = [];
  const transaction: TransactionPort = {
    runInTransaction: async (run) => {
      steps.push("begin");
      try {
        const value = await run();
        steps.push("commit");
        return value;
      } catch (error) {
        steps.push("rollback");
        throw error;
      }
    },
  };
  const refresh = createCompetitionTableRefresh({
    transaction,
    competitionLock: {
      runExclusive: async (competitionId, operation) => {
        steps.push(`lock:${competitionId}`);
        return operation();
      },
    },
    rebuild: {
      execute: async () => {
        steps.push("rebuild");
        return ok(undefined);
      },
    },
    reconcile: {
      execute: async () => {
        steps.push("reconcile");
        return reconciled;
      },
    },
  });
  return { refresh, steps };
}

describe("competition table refresh for the standings backfill (#359)", () => {
  it("rebuilds the tables and moves the qualifiers under the lock, in one transaction", async () => {
    const { refresh, steps } = setup(ok(undefined));

    expect((await refresh.execute(scope)).isOk()).toBe(true);
    expect(steps).toEqual(["begin", "lock:competition-1", "rebuild", "reconcile", "commit"]);
  });

  it("leaves a competition whose qualifier already plays on untouched and reports it", async () => {
    const { refresh, steps } = setup(
      err(
        new AdvancementNotReversible({
          code: "scheduling.advancement_not_reversible",
          message: "The qualifier already plays on",
          encounterId: asEncounterId("semifinal-1"),
        }),
      ),
    );

    const result = await refresh.execute(scope);

    expect(result.isErr() && result.error.code).toBe("scheduling.advancement_not_reversible");
    expect(steps.at(-1)).toBe("rollback");
  });

  it("throws, rolling back, when the fixture cannot be read", async () => {
    const { refresh, steps } = setup(
      err(
        new FixtureSourceNotFound({
          code: "scheduling.fixture_source_not_found",
          message: "missing",
          competitionId: scope.competitionId,
        }),
      ),
    );

    await expect(refresh.execute(scope)).rejects.toThrow("scheduling.fixture_source_not_found");
    expect(steps.at(-1)).toBe("rollback");
  });
});
