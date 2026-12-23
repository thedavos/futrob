import { postInternalJob, type InternalJobDeps } from "./internal-job.ts";
export async function recoverScheduleChangeExpiry(deps: InternalJobDeps): Promise<void> {
  const response = await postInternalJob(deps, "/internal/scheduling/reschedule-expiry/run");
  if (!response.ok) throw new Error(`Schedule change expiry recovery returned ${response.status}`);
}
