import type {
  FixtureEncounterReschedule,
  FixtureEncounterRescheduleLogPort,
} from "@futrob/scheduling";
import { Panic } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

export class InMemoryFixtureEncounterRescheduleLog implements FixtureEncounterRescheduleLogPort {
  readonly rows: FixtureEncounterReschedule[] = [];

  async record(reschedule: FixtureEncounterReschedule): Promise<void> {
    if (
      this.rows.some(
        (row) =>
          row.organizationId === reschedule.organizationId &&
          row.competitionId === reschedule.competitionId &&
          row.requestId === reschedule.requestId,
      )
    ) {
      // Mirrors the UNIQUE (organization_id, competition_id, request_id) constraint.
      throw new Panic("A fixture edit request records its reschedule at most once");
    }
    this.rows.push(reschedule);
  }
}

export class PostgresFixtureEncounterRescheduleLog implements FixtureEncounterRescheduleLogPort {
  constructor(private readonly pool: Pool) {}

  async record(reschedule: FixtureEncounterReschedule): Promise<void> {
    await getPgExecutor(this.pool).query(
      `INSERT INTO fixture_encounter_reschedules (
         id, organization_id, competition_id, fixture_plan_id, encounter_id, request_id,
         applied_by_actor_id, previous_start_at, applied_start_at, applied_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        reschedule.id,
        reschedule.organizationId,
        reschedule.competitionId,
        reschedule.fixturePlanId,
        reschedule.encounterId,
        reschedule.requestId,
        reschedule.appliedBy,
        reschedule.previousStartAt.toISOString(),
        reschedule.appliedStartAt.toISOString(),
        reschedule.appliedAt.toISOString(),
      ],
    );
  }
}
