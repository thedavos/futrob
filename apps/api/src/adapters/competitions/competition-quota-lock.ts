import type { CompetitionQuotaLockPort } from "@futrob/competitions";
import type { OrganizationId } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

/** Process-local queue per organization; the API without `DATABASE_URL` runs one process. */
export class InMemoryCompetitionQuotaLock implements CompetitionQuotaLockPort {
  private readonly tails = new Map<OrganizationId, Promise<void>>();

  async runExclusive<T>(organizationId: OrganizationId, operation: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(organizationId) ?? Promise.resolve();
    let release!: () => void;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => hold);
    this.tails.set(organizationId, tail);
    await previous;
    try {
      return await operation();
    } finally {
      release();
      if (this.tails.get(organizationId) === tail) this.tails.delete(organizationId);
    }
  }
}

/** Transaction-scoped advisory lock: callers run it inside `TransactionPort.runInTransaction`. */
export class PostgresCompetitionQuotaLock implements CompetitionQuotaLockPort {
  constructor(private readonly pool: Pool) {}

  async runExclusive<T>(organizationId: OrganizationId, operation: () => Promise<T>): Promise<T> {
    await getPgExecutor(this.pool).query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
      `competitions:active-quota:${organizationId}`,
    ]);
    return operation();
  }
}
