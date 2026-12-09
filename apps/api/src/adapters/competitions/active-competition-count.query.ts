import {
  ACTIVE_COMPETITION_STATUSES,
  isActiveCompetitionStatus,
  type CompetitionRepository,
} from "@futrob/competitions";
import type { OrganizationId } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { z } from "zod";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

/** Competitions that count against an organization's plan limit. */
export interface ActiveCompetitionCount {
  countActive(organizationId: OrganizationId): Promise<number>;
}

const countRowSchema = z.object({ count: z.number().int().nonnegative() });

/** Counts in Postgres with the statuses the plan limit uses, without loading the rows. */
export class PostgresActiveCompetitionCount implements ActiveCompetitionCount {
  constructor(private readonly pool: Pool) {}

  async countActive(organizationId: OrganizationId): Promise<number> {
    const result = await getPgExecutor(this.pool).query(
      `SELECT COUNT(*)::int AS count
       FROM competitions
       WHERE organization_id = $1 AND status = ANY($2::text[])`,
      [organizationId, [...ACTIVE_COMPETITION_STATUSES]],
    );
    return countRowSchema.parse(result.rows[0]).count;
  }
}

/** For the in-memory API, which has no SQL to count with. */
export class RepositoryActiveCompetitionCount implements ActiveCompetitionCount {
  constructor(private readonly competitions: Pick<CompetitionRepository, "listByOrganization">) {}

  async countActive(organizationId: OrganizationId): Promise<number> {
    const competitions = await this.competitions.listByOrganization(organizationId);
    return competitions.filter((competition) => isActiveCompetitionStatus(competition.status))
      .length;
  }
}
