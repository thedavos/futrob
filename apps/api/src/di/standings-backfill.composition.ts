/**
 * The `standings:rebuild` backfill (#359): which competitions it refreshes. Each one is then
 * refreshed through `modules.sanctions.refreshTables`, tables and bracket in one transaction.
 */
export {
  listStandingsBackfillCompetitions,
  type StandingsBackfillCompetition,
} from "@/adapters/statistics/standings-backfill.query.ts";
