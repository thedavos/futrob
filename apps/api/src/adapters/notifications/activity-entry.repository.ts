import {
  ACTIVITY_KIND,
  ACTIVITY_OUTCOME,
  ACTIVITY_SOURCE,
  ACTIVITY_STATUS,
  type ActivityEntry,
  type ActivityEntryRepository,
  type ActivityQuery,
  type CloseActivityCommand,
  type CloseResourceActivityCommand,
  type RecordedActivityReader,
  type RecordedSourcesQuery,
} from "@futrob/notifications";
import { Panic, asActorId, asCompetitionId, asOrganizationId } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { z } from "zod";
import {
  pgNullableTextSchema,
  pgTextSchema,
  pgTimestampSchema,
} from "@/adapters/persistence/pg-scalar.ts";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

const COLUMNS = `id, organization_id, competition_id, audience, audience_id, kind, status,
  requires_action, resource_type, resource_id, subject, actor_id, closed_by_actor_id,
  opened_at, closed_at, expires_at, last_event_at, source_name, source_id`;

// The domain's closed vocabularies, so a widened one always reads back.
const subjectSchema = z
  .object({
    competitionName: z.string().nullish(),
    encounterLabel: z.string().nullish(),
    teamName: z.string().nullish(),
    outcome: z.enum(ACTIVITY_OUTCOME).nullish(),
  })
  .transform((subject) => ({
    competitionName: subject.competitionName ?? null,
    encounterLabel: subject.encounterLabel ?? null,
    teamName: subject.teamName ?? null,
    outcome: subject.outcome ?? null,
  }));

const nullableTimestampSchema = z.union([z.null(), pgTimestampSchema]);

const activityRowSchema = z.object({
  id: pgTextSchema,
  organization_id: pgTextSchema,
  competition_id: pgNullableTextSchema,
  audience: z.enum(["organization", "team", "actor"]),
  audience_id: pgTextSchema,
  kind: z.enum(ACTIVITY_KIND),
  status: z.enum(["open", "closed"]),
  requires_action: z.boolean(),
  resource_type: z.enum(["encounter", "roster_invitation", "competition", "entry_invitation"]),
  resource_id: pgTextSchema,
  subject: subjectSchema,
  actor_id: pgTextSchema,
  closed_by_actor_id: pgNullableTextSchema,
  opened_at: pgTimestampSchema,
  closed_at: nullableTimestampSchema,
  expires_at: nullableTimestampSchema,
  last_event_at: pgTimestampSchema,
  source_name: z.enum(ACTIVITY_SOURCE),
  source_id: pgTextSchema,
});

const sourceIdRowSchema = z.object({ source_id: pgTextSchema });

type ActivityRow = z.infer<typeof activityRowSchema>;
type QueryValue = string | number | boolean | Date | readonly string[];

function toEntry(parsed: ActivityRow): ActivityEntry {
  return {
    id: parsed.id,
    organizationId: asOrganizationId(parsed.organization_id),
    competitionId: parsed.competition_id ? asCompetitionId(parsed.competition_id) : null,
    audience: parsed.audience,
    audienceId: parsed.audience_id,
    kind: parsed.kind,
    status: parsed.status,
    requiresAction: parsed.requires_action,
    resourceType: parsed.resource_type,
    resourceId: parsed.resource_id,
    subject: parsed.subject,
    actorId: asActorId(parsed.actor_id),
    closedByActorId: parsed.closed_by_actor_id ? asActorId(parsed.closed_by_actor_id) : null,
    openedAt: parsed.opened_at,
    closedAt: parsed.closed_at,
    expiresAt: parsed.expires_at,
    lastEventAt: parsed.last_event_at,
    sourceName: parsed.source_name,
    sourceId: parsed.source_id,
  };
}

/** The unique key `insertIfAbsent` deduplicates on. */
function activityKey(entry: ActivityEntry): string {
  return JSON.stringify([entry.sourceName, entry.sourceId, entry.audience, entry.audienceId]);
}

export class PostgresActivityEntryRepository
  implements ActivityEntryRepository, RecordedActivityReader
{
  constructor(private readonly pool: Pool) {}

  async insertIfAbsent(entries: readonly ActivityEntry[]): Promise<readonly ActivityEntry[]> {
    if (entries.length === 0) return [];
    const executor = getPgExecutor(this.pool);
    // Every audience in one statement (#403); a row whose key already exists keeps the
    // stored one, read back in a second statement only when there is any.
    const inserted = await executor.query(
      `INSERT INTO activity_entries (${COLUMNS})
       SELECT id, organization_id, competition_id, audience, audience_id, kind, status,
              requires_action, resource_type, resource_id, subject::jsonb, actor_id,
              closed_by_actor_id, opened_at, closed_at, expires_at, last_event_at, source_name,
              source_id
       FROM UNNEST(
         $1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[],
         $8::boolean[], $9::text[], $10::text[], $11::text[], $12::text[], $13::text[],
         $14::timestamptz[], $15::timestamptz[], $16::timestamptz[], $17::timestamptz[],
         $18::text[], $19::text[]
       ) AS input(
         id, organization_id, competition_id, audience, audience_id, kind, status,
         requires_action, resource_type, resource_id, subject, actor_id, closed_by_actor_id,
         opened_at, closed_at, expires_at, last_event_at, source_name, source_id
       )
       ON CONFLICT (source_name, source_id, audience, audience_id) DO NOTHING
       RETURNING ${COLUMNS}`,
      [
        entries.map((entry) => entry.id),
        entries.map((entry) => entry.organizationId),
        entries.map((entry) => entry.competitionId),
        entries.map((entry) => entry.audience),
        entries.map((entry) => entry.audienceId),
        entries.map((entry) => entry.kind),
        entries.map((entry) => entry.status),
        entries.map((entry) => entry.requiresAction),
        entries.map((entry) => entry.resourceType),
        entries.map((entry) => entry.resourceId),
        entries.map((entry) => JSON.stringify(entry.subject)),
        entries.map((entry) => entry.actorId),
        entries.map((entry) => entry.closedByActorId),
        entries.map((entry) => entry.openedAt.toISOString()),
        entries.map((entry) => entry.closedAt?.toISOString() ?? null),
        entries.map((entry) => entry.expiresAt?.toISOString() ?? null),
        entries.map((entry) => entry.lastEventAt.toISOString()),
        entries.map((entry) => entry.sourceName),
        entries.map((entry) => entry.sourceId),
      ],
    );
    const stored = new Map<string, ActivityEntry>();
    for (const row of inserted.rows) {
      const entry = toEntry(activityRowSchema.parse(row));
      stored.set(activityKey(entry), entry);
    }
    const missing = entries.filter((entry) => !stored.has(activityKey(entry)));
    if (missing.length > 0) {
      const existing = await executor.query(
        `SELECT ${COLUMNS} FROM activity_entries
         WHERE (source_name, source_id, audience, audience_id) IN (
           SELECT * FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[])
         )`,
        [
          missing.map((entry) => entry.sourceName),
          missing.map((entry) => entry.sourceId),
          missing.map((entry) => entry.audience),
          missing.map((entry) => entry.audienceId),
        ],
      );
      for (const row of existing.rows) {
        const entry = toEntry(activityRowSchema.parse(row));
        stored.set(activityKey(entry), entry);
      }
    }
    return entries.map((entry) => {
      const found = stored.get(activityKey(entry));
      if (!found)
        throw new Panic(`Activity entry ${entry.sourceId} was neither inserted nor found`);
      return found;
    });
  }

  async findRecordedSourceIds(query: RecordedSourcesQuery): Promise<ReadonlySet<string>> {
    // Without audiences no row can group, yet nobody is left to tell.
    if (query.audiences.length === 0) return new Set(query.sourceIds);
    // The unique key allows one row per source and audience, so the count is of audiences.
    const result = await getPgExecutor(this.pool).query(
      `SELECT source_id FROM activity_entries
       WHERE source_name = $1 AND source_id = ANY($2::text[])
         AND organization_id = $5
         AND (audience, audience_id) IN (SELECT * FROM UNNEST($3::text[], $4::text[]))
       GROUP BY source_id
       HAVING COUNT(*) = cardinality($3::text[])`,
      [
        query.sourceName,
        query.sourceIds,
        query.audiences.map((ref) => ref.audience),
        query.audiences.map((ref) => ref.audienceId),
        query.organizationId,
      ],
    );
    return new Set(result.rows.map((row) => sourceIdRowSchema.parse(row).source_id));
  }

  async close(command: CloseActivityCommand): Promise<number> {
    const result = await getPgExecutor(this.pool).query(
      `UPDATE activity_entries
       SET status = 'closed', closed_at = $3, last_event_at = $3, closed_by_actor_id = $4
       WHERE source_name = $1 AND source_id = $2 AND status = 'open'
         AND ($5::text IS NULL OR (audience = $5 AND audience_id = $6))`,
      [
        command.source.name,
        command.source.id,
        command.closedAt,
        command.closedByActorId,
        command.audience?.audience ?? null,
        command.audience?.audienceId ?? null,
      ],
    );
    return result.rowCount ?? 0;
  }

  async closeByResource(command: CloseResourceActivityCommand): Promise<number> {
    const result = await getPgExecutor(this.pool).query(
      `UPDATE activity_entries
       SET status = 'closed', closed_at = $5, last_event_at = $5, closed_by_actor_id = $6
       WHERE organization_id = $1 AND kind = $2 AND resource_type = $3 AND resource_id = $4
         AND status = 'open'`,
      [
        command.organizationId,
        command.kind,
        command.resource.type,
        command.resource.id,
        command.closedAt,
        command.closedByActorId,
      ],
    );
    return result.rowCount ?? 0;
  }

  async list(query: ActivityQuery): Promise<readonly ActivityEntry[]> {
    const params: QueryValue[] = [
      query.audiences.map((ref) => ref.audience),
      query.audiences.map((ref) => ref.audienceId),
      query.audiences.map((ref) => ref.competitionId ?? ""),
    ];
    // An empty competition means the audience is not narrowed to one competition.
    const where = [
      `EXISTS (
         SELECT 1 FROM unnest($1::text[], $2::text[], $3::text[])
           AS scope (audience, audience_id, competition_id)
         WHERE scope.audience = activity_entries.audience
           AND scope.audience_id = activity_entries.audience_id
           AND (scope.competition_id = '' OR scope.competition_id = activity_entries.competition_id)
       )`,
    ];
    const bind = (value: QueryValue) => {
      params.push(value);
      return `$${params.length}`;
    };
    if (query.organizationId !== undefined) {
      where.push(`organization_id = ${bind(query.organizationId)}`);
    }
    if (query.competitionId !== undefined) {
      where.push(`competition_id = ${bind(query.competitionId)}`);
    }
    if (query.status !== undefined) where.push(`status = ${bind(query.status)}`);
    if (query.requiresAction !== undefined) {
      where.push(`requires_action = ${bind(query.requiresAction)}`);
    }
    if (query.status === ACTIVITY_STATUS.open) {
      where.push(`(expires_at IS NULL OR expires_at > ${bind(query.now)})`);
    }
    if (query.after) {
      where.push(
        `(last_event_at, id COLLATE "C") < (${bind(query.after.lastEventAt)}::timestamptz, ${bind(query.after.id)}::text COLLATE "C")`,
      );
    }
    const result = await getPgExecutor(this.pool).query(
      `SELECT ${COLUMNS} FROM activity_entries
       WHERE ${where.join(" AND ")}
       ORDER BY last_event_at DESC, id COLLATE "C" DESC
       LIMIT ${bind(query.limit)}`,
      params,
    );
    return result.rows.map((row) => toEntry(activityRowSchema.parse(row)));
  }
}
