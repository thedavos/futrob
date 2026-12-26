import type { FixturePlanRepository, FixtureStage } from "@futrob/scheduling";
import type { PgExecutor } from "@/adapters/persistence/pg-transaction.ts";
import { stageKindRowSchema } from "./fixture-plan-rows.ts";

export async function readActiveStageKind(
  executor: PgExecutor,
  input: Parameters<FixturePlanRepository["findActiveStageKind"]>[0],
): Promise<FixtureStage["kind"] | null> {
  const result = await executor.query(
    `SELECT stage.kind
     FROM fixture_stages AS stage
     INNER JOIN fixture_plans AS plan ON plan.id = stage.fixture_plan_id
     WHERE stage.id = $1
       AND plan.organization_id = $2
       AND plan.competition_id = $3
       AND plan.status = 'active'`,
    [input.stageId, input.organizationId, input.competitionId],
  );
  return result.rows[0] ? stageKindRowSchema.parse(result.rows[0]).kind : null;
}
