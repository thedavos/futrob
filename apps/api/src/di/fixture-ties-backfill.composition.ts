/**
 * The `fixture-ties:backfill` script (#357): which competitions it reconciles. Each one then runs
 * through `modules.fixtureTieCommands.backfill`, in one transaction under the competition lock.
 */
export {
  listFixtureTieBackfillCompetitions,
  type FixtureTieBackfillCompetition,
} from "@/adapters/scheduling/fixture-ties-backfill.query.ts";
