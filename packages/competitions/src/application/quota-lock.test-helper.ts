import type { OrganizationId, TransactionPort } from "@futrob/shared-kernel";
import type { CompetitionQuotaLockPort } from "../domain/ports/competition-lifecycle.ports.ts";

export const inlineTransaction: TransactionPort = {
  runInTransaction: (operation) => operation(),
};

/** Queues operations per organization, like the Postgres advisory lock does across requests. */
export function serialQuotaLock(): CompetitionQuotaLockPort {
  const tails = new Map<OrganizationId, Promise<unknown>>();
  return {
    async runExclusive(organizationId, operation) {
      const previous = tails.get(organizationId) ?? Promise.resolve();
      const run = previous.then(operation, operation);
      tails.set(
        organizationId,
        run.catch(() => undefined),
      );
      return run;
    },
  };
}
