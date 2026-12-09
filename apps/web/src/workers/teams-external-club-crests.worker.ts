import { postInternalJob, type InternalJobDeps } from "./internal-job.ts";
/**
 * Cron wake-up for the provider-verified club crests (#399): the API asks EA `/clubs/info` for a
 * small batch of connected clubs still without a crest. The Worker sends no actor or clock.
 */
export async function runExternalClubCrestChecks(deps: InternalJobDeps): Promise<void> {
  const response = await postInternalJob(deps, "/internal/teams/external-club-crests/run");
  if (!response.ok) throw new Error(`External club crest checks returned ${response.status}`);
}
