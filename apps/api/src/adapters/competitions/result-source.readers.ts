import type {
  CompetitionRef,
  CompetitionRepository,
  CompetitionResultSource,
  CompetitionResultSourceReader,
} from "@futrob/competitions";
import { COMPETITION_RESULT_SOURCES } from "@futrob/competitions";
import { asCompetitionId, type CompetitionId } from "@futrob/shared-kernel";
import type { Pool } from "pg";
import { z } from "zod";
import { pgTextSchema } from "@/adapters/persistence/pg-scalar.ts";
import { getPgExecutor } from "@/adapters/persistence/pg-transaction.ts";

const rowSchema = z.object({
  id: pgTextSchema,
  result_source: z.enum(COMPETITION_RESULT_SOURCES),
});

export class PostgresCompetitionResultSourceReader implements CompetitionResultSourceReader {
  constructor(private readonly pool: Pool) {}

  async findResultSources(
    refs: readonly CompetitionRef[],
  ): Promise<ReadonlyMap<CompetitionId, CompetitionResultSource>> {
    if (refs.length === 0) return new Map();
    const result = await getPgExecutor(this.pool).query(
      `SELECT competition.id, competition.result_source
       FROM competitions AS competition
       INNER JOIN (
         SELECT DISTINCT organization_id, competition_id
         FROM unnest($1::text[], $2::text[]) AS input(organization_id, competition_id)
       ) AS ref
         ON ref.organization_id = competition.organization_id
        AND ref.competition_id = competition.id`,
      [refs.map((ref) => ref.organizationId), refs.map((ref) => ref.competitionId)],
    );
    return new Map(
      result.rows.map((row) => {
        const parsed = rowSchema.parse(row);
        return [asCompetitionId(parsed.id), parsed.result_source] as const;
      }),
    );
  }
}

/** For compositions without Postgres. */
export class RepositoryCompetitionResultSourceReader implements CompetitionResultSourceReader {
  constructor(private readonly competitions: Pick<CompetitionRepository, "findById">) {}

  async findResultSources(
    refs: readonly CompetitionRef[],
  ): Promise<ReadonlyMap<CompetitionId, CompetitionResultSource>> {
    const sources = new Map<CompetitionId, CompetitionResultSource>();
    for (const ref of refs) {
      const draft = await this.competitions.findById(ref.organizationId, ref.competitionId);
      if (draft) sources.set(ref.competitionId, draft.competition.resultSource);
    }
    return sources;
  }
}
