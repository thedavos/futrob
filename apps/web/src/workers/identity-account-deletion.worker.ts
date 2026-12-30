import { postInternalJob, type InternalJobDeps } from "./internal-job.ts";
import { runAccountDeletionResponseSchema } from "@futrob/api-contracts";

/**
 * An API deployed before the failure counts existed still answers `{ deleted, postponed }`:
 * the Worker may ship first or the API may roll back, and that run is healthy.
 */
const runResultSchema = runAccountDeletionResponseSchema.partial({
  revocationsFailed: true,
  erasuresFailed: true,
});

/** Wakes the product API to anonymize accounts whose deletion grace period ended (ADR-0030). */
export async function runDueAccountDeletions(deps: InternalJobDeps): Promise<void> {
  const response = await postInternalJob(deps, "/internal/identity/account-deletion/run");
  if (!response.ok) throw new Error(`Account deletion run returned ${response.status}`);
  // The run still deletes every other account; rejecting afterwards only reports the partial
  // failure to the Cron error boundary, so a persistent auth outage does not look healthy.
  const result = runResultSchema.safeParse(await response.json().catch(() => null));
  if (!result.success) throw new Error("Account deletion run returned an unexpected body");
  const { revocationsFailed = 0, erasuresFailed = 0 } = result.data;
  if (revocationsFailed > 0 || erasuresFailed > 0) {
    throw new Error(
      `Account deletion run left ${revocationsFailed} session revocations unconfirmed and ${erasuresFailed} accounts to erase`,
    );
  }
}
