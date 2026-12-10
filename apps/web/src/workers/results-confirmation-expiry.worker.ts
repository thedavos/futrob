import { postInternalJob, type InternalJobDeps } from "./internal-job.ts";
export async function recoverConfirmationExpiry(deps: InternalJobDeps): Promise<void> {
  const response = await postInternalJob(deps, "/internal/results/confirmation-expiry/run");
  if (!response.ok) throw new Error(`Confirmation expiry recovery returned ${response.status}`);
}
