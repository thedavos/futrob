import { postInternalJob, type InternalJobDeps } from "./internal-job.ts";
/**
 * Wakes the API's email outbox runner (ADR-0031). The API answers 503 while no provider is
 * configured: queued email waits as pending, so that is not a Cron failure.
 */
export async function dispatchDueEmails(deps: InternalJobDeps): Promise<void> {
  const response = await postInternalJob(deps, "/internal/notifications/email-dispatch/run");
  if (response.status === 503) return;
  if (!response.ok) throw new Error(`Email dispatch returned ${response.status}`);
}
