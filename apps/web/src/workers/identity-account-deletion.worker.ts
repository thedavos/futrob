import { runAccountDeletionResponseSchema } from "@futrob/api-contracts";

/** Wakes the product API to anonymize accounts whose deletion grace period ended (ADR-0030). */
export async function runDueAccountDeletions(deps: {
  readonly fetcher: typeof fetch;
  readonly apiBaseUrl: string;
  readonly internalJobSecret: string;
}): Promise<void> {
  const response = await deps.fetcher(
    `${deps.apiBaseUrl.replace(/\/$/, "")}/internal/identity/account-deletion/run`,
    { method: "POST", headers: { Authorization: `Bearer ${deps.internalJobSecret}` } },
  );
  if (!response.ok) throw new Error(`Account deletion run returned ${response.status}`);
  // The run still deletes every other account; rejecting afterwards only reports the partial
  // failure to the Cron error boundary, so a persistent auth outage does not look healthy.
  const result = runAccountDeletionResponseSchema.safeParse(
    await response.json().catch(() => null),
  );
  if (!result.success) throw new Error("Account deletion run returned an unexpected body");
  if (result.data.revocationsFailed > 0) {
    throw new Error(
      `Account deletion run left ${result.data.revocationsFailed} session revocations unconfirmed`,
    );
  }
}
