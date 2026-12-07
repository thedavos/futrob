import type { EncounterId, OrganizationId } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { z } from "zod";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";
import type { CandidateAnnouncements } from "@/application/notifications/ea-candidates-activity.ts";

type Input = Parameters<CandidateAnnouncements["markAnnounced"]>[0];

export class InMemoryCandidateAnnouncements implements CandidateAnnouncements {
  private readonly announced = new Set<string>();

  async markAnnounced(input: Input): Promise<readonly string[]> {
    const fresh: string[] = [];
    for (const associationId of new Set(input.associationIds)) {
      const key = keyOf(input.organizationId, input.encounterId, associationId);
      if (this.announced.has(key)) continue;
      this.announced.add(key);
      fresh.push(associationId);
    }
    return fresh;
  }
}

function keyOf(organizationId: OrganizationId, encounterId: EncounterId, associationId: string) {
  return JSON.stringify([organizationId, encounterId, associationId]);
}

const announcedRowSchema = z.object({ association_id: z.string() });

/** Joins the caller's transaction, so a rolled back notice leaves its candidates untold. */
export class PostgresCandidateAnnouncements implements CandidateAnnouncements {
  constructor(private readonly pool: Pool) {}

  async markAnnounced(input: Input): Promise<readonly string[]> {
    if (input.associationIds.length === 0) return [];
    const result = await getPgExecutor(this.pool).query(
      `INSERT INTO ea_candidate_announcements (
         organization_id, encounter_id, association_id, announced_at
       )
       SELECT $1, $2, association_id, $4
       FROM unnest($3::text[]) AS association_id
       ON CONFLICT DO NOTHING
       RETURNING association_id`,
      [
        input.organizationId,
        input.encounterId,
        [...new Set(input.associationIds)],
        input.at.toISOString(),
      ],
    );
    return result.rows.map((row) => announcedRowSchema.parse(row).association_id);
  }
}
