import type { ScheduleChangeRequest } from "@futrob/scheduling";
import type { OrganizationId } from "@futrob/shared-kernel";
import type { PgExecutor } from "@/adapters/persistence/pg-transaction.ts";
import { readScheduleChangeActionsByRequests } from "./schedule-change-actions.ts";
import {
  applicationRowSchema,
  applicationSlotRowSchema,
  decisionRowSchema,
  proposalRowSchema,
  rehydrateApplication,
  rehydrateRequest,
  requestRowSchema,
} from "./schedule-change-request-rows.ts";

/**
 * Loads matching schedule change requests and all five child relations in 6 SELECTs
 * inside the caller's `REPEATABLE READ` snapshot (or 1 SELECT when no rows match).
 */
export async function readScheduleChangeRequestsBatch(
  executor: PgExecutor,
  organizationId: OrganizationId,
  sql: string,
  values: string[],
): Promise<readonly ScheduleChangeRequest[]> {
  const result = await executor.query(sql, values);
  const requestRows = result.rows.map((row) => requestRowSchema.parse(row));
  if (requestRows.length === 0) return [];

  const requestIds = requestRows.map((row) => row.id);
  const proposalsResult = await executor.query(
    `SELECT id, request_id, organization_id, proposed_start_at, proposed_by_actor_id,
            proposed_by_team_id, reason, created_at, proposal_order, response_deadline
     FROM schedule_change_proposals
     WHERE organization_id = $1 AND request_id = ANY($2::text[])
     ORDER BY request_id ASC, proposal_order ASC, created_at ASC`,
    [organizationId, requestIds],
  );
  const decisionsResult = await executor.query(
    `SELECT id, request_id, proposal_id, request_version, kind, authority, team_id, actor_id,
            reason, created_at
     FROM schedule_change_decisions
     WHERE organization_id = $1 AND request_id = ANY($2::text[])
     ORDER BY request_id ASC, request_version ASC, created_at ASC, id ASC`,
    [organizationId, requestIds],
  );
  const applicationsResult = await executor.query(
    `SELECT id, request_id, proposal_id, request_version, applied_by_actor_id,
            previous_encounter_start_at, applied_encounter_start_at, applied_at
     FROM schedule_change_applications
     WHERE organization_id = $1 AND request_id = ANY($2::text[])`,
    [organizationId, requestIds],
  );
  const slotsResult = await executor.query(
    `SELECT application_id, slot, previous_start_at, applied_start_at
     FROM schedule_change_application_slots
     WHERE request_id = ANY($1::text[])
     ORDER BY request_id ASC, slot ASC`,
    [requestIds],
  );
  const actionsByRequest = await readScheduleChangeActionsByRequests(
    executor,
    organizationId,
    requestIds,
  );

  const proposalsByRequest = groupByKey(
    proposalsResult.rows.map((proposal) => proposalRowSchema.parse(proposal)),
    (proposal) => proposal.request_id,
  );
  const decisionsByRequest = groupByKey(
    decisionsResult.rows.map((decision) => decisionRowSchema.parse(decision)),
    (decision) => decision.request_id,
  );
  const applicationByRequest = new Map(
    applicationsResult.rows
      .map((application) => applicationRowSchema.parse(application))
      .map((application) => [application.request_id, application]),
  );
  const slotsByApplication = groupByKey(
    slotsResult.rows.map((slot) => applicationSlotRowSchema.parse(slot)),
    (slot) => slot.application_id,
  );

  return requestRows.map((row) => {
    const application = applicationByRequest.get(row.id);
    return rehydrateRequest(
      row,
      proposalsByRequest.get(row.id) ?? [],
      decisionsByRequest.get(row.id) ?? [],
      application
        ? rehydrateApplication(application, slotsByApplication.get(application.id) ?? [])
        : null,
      actionsByRequest.get(row.id) ?? [],
    );
  });
}

function groupByKey<T>(rows: readonly T[], keyOf: (row: T) => string): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const list = grouped.get(key) ?? [];
    list.push(row);
    grouped.set(key, list);
  }
  return grouped;
}
