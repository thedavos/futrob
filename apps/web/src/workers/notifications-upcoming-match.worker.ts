import { postInternalJob, type InternalJobDeps } from "./internal-job.ts";
/** Wakes the API runner that reminds participants of OfficialMatches about to start. */
export async function remindUpcomingMatches(deps: InternalJobDeps): Promise<void> {
  const response = await postInternalJob(deps, "/internal/notifications/upcoming-matches/run");
  if (!response.ok) throw new Error(`Upcoming match reminders returned ${response.status}`);
}
