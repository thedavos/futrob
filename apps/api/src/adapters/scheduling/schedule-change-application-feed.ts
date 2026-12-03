import type {
  AppliedScheduleChange,
  FixtureEncounterReschedule,
  ScheduleChangeApplicationFeedPort,
  ScheduleChangeRequest,
  ScheduleChangeSource,
} from "@futrob/scheduling";
import { asEncounterId, asOrganizationId, compareTime } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { z } from "zod";
import { pgTextSchema, pgTimestampSchema } from "@/adapters/persistence/pg-scalar.ts";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

const appliedScheduleChangeRowSchema = z.object({
  source: z.enum(["negotiated", "fixture_edit"]),
  id: pgTextSchema,
  request_id: pgTextSchema,
  organization_id: pgTextSchema,
  encounter_id: pgTextSchema,
  applied_at: pgTimestampSchema,
});

type ListInput = Parameters<ScheduleChangeApplicationFeedPort["listUnacknowledged"]>[0];
type AcknowledgeInput = Parameters<ScheduleChangeApplicationFeedPort["acknowledge"]>[0];

export class InMemoryScheduleChangeApplicationFeed implements ScheduleChangeApplicationFeedPort {
  readonly acknowledgements = new Map<string, Date>();

  constructor(
    private readonly requests: { readonly rows: ReadonlyMap<string, ScheduleChangeRequest> },
    private readonly reschedules: { readonly rows: readonly FixtureEncounterReschedule[] } = {
      rows: [],
    },
  ) {}

  async listUnacknowledged(input: ListInput): Promise<readonly AppliedScheduleChange[]> {
    const negotiated = [...this.requests.rows.values()].flatMap(
      (request): AppliedScheduleChange[] =>
        request.application
          ? [
              {
                source: "negotiated",
                applicationId: request.application.id,
                requestId: request.id,
                organizationId: request.organizationId,
                encounterId: request.encounterId,
                appliedAt: request.application.appliedAt,
              },
            ]
          : [],
    );
    const fixtureEdits = this.reschedules.rows.map((reschedule): AppliedScheduleChange => ({
      source: "fixture_edit",
      applicationId: reschedule.id,
      requestId: reschedule.requestId,
      organizationId: reschedule.organizationId,
      encounterId: reschedule.encounterId,
      appliedAt: reschedule.appliedAt,
    }));
    return [...negotiated, ...fixtureEdits]
      .filter(
        (change) =>
          !this.acknowledgements.has(
            acknowledgementKey(input.consumer, change.source, change.applicationId),
          ),
      )
      .sort(oldestFirst)
      .slice(0, input.limit);
  }

  async acknowledge(input: AcknowledgeInput): Promise<void> {
    const key = acknowledgementKey(input.consumer, input.source, input.applicationId);
    if (!this.acknowledgements.has(key)) this.acknowledgements.set(key, input.acknowledgedAt);
  }
}

export class PostgresScheduleChangeApplicationFeed implements ScheduleChangeApplicationFeedPort {
  constructor(private readonly pool: Pool) {}

  async listUnacknowledged(input: ListInput): Promise<readonly AppliedScheduleChange[]> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT source, id, request_id, organization_id, encounter_id, applied_at
       FROM (
         SELECT 'negotiated' AS source, application.id, application.request_id,
                application.organization_id, request.encounter_id, application.applied_at
         FROM schedule_change_applications AS application
         JOIN schedule_change_requests AS request
           ON request.id = application.request_id
          AND request.organization_id = application.organization_id
         WHERE NOT EXISTS (
           SELECT 1 FROM schedule_change_application_acknowledgements AS acknowledgement
           WHERE acknowledgement.consumer = $1
             AND acknowledgement.application_id = application.id
         )
         UNION ALL
         SELECT 'fixture_edit' AS source, reschedule.id, reschedule.request_id,
                reschedule.organization_id, reschedule.encounter_id, reschedule.applied_at
         FROM fixture_encounter_reschedules AS reschedule
         WHERE NOT EXISTS (
           SELECT 1 FROM fixture_encounter_reschedule_acknowledgements AS acknowledgement
           WHERE acknowledgement.consumer = $1
             AND acknowledgement.reschedule_id = reschedule.id
         )
       ) AS pending
       ORDER BY applied_at ASC, source ASC, id ASC
       LIMIT $2`,
      [input.consumer, input.limit],
    );
    return result.rows.map((row) => {
      const parsed = appliedScheduleChangeRowSchema.parse(row);
      return {
        source: parsed.source,
        applicationId: parsed.id,
        requestId: parsed.request_id,
        organizationId: asOrganizationId(parsed.organization_id),
        encounterId: asEncounterId(parsed.encounter_id),
        appliedAt: parsed.applied_at,
      };
    });
  }

  /**
   * A change whose Encounter was removed after it was listed is gone with it (ON DELETE
   * CASCADE); acknowledging it is then a no-op instead of a foreign key violation.
   */
  async acknowledge(input: AcknowledgeInput): Promise<void> {
    const sql =
      input.source === "negotiated"
        ? `INSERT INTO schedule_change_application_acknowledgements (
             consumer, application_id, acknowledged_at
           )
           SELECT $1, $2, $3
           WHERE EXISTS (SELECT 1 FROM schedule_change_applications WHERE id = $2)
           ON CONFLICT (consumer, application_id) DO NOTHING`
        : `INSERT INTO fixture_encounter_reschedule_acknowledgements (
             consumer, reschedule_id, acknowledged_at
           )
           SELECT $1, $2, $3
           WHERE EXISTS (SELECT 1 FROM fixture_encounter_reschedules WHERE id = $2)
           ON CONFLICT (consumer, reschedule_id) DO NOTHING`;
    await getPgExecutor(this.pool).query(sql, [
      input.consumer,
      input.applicationId,
      input.acknowledgedAt.toISOString(),
    ]);
  }
}

function oldestFirst(left: AppliedScheduleChange, right: AppliedScheduleChange): number {
  const time = compareTime(left.appliedAt, right.appliedAt);
  if (time !== 0) return time;
  if (left.source !== right.source) return left.source < right.source ? -1 : 1;
  return left.applicationId < right.applicationId ? -1 : 1;
}

function acknowledgementKey(
  consumer: string,
  source: ScheduleChangeSource,
  applicationId: string,
): string {
  return `${consumer}\u0000${source}\u0000${applicationId}`;
}
