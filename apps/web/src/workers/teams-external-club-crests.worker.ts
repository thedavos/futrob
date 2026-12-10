/**
 * Cron wake-up for the provider-verified club crests (#399): the API asks EA `/clubs/info` for a
 * small batch of connected clubs still without a crest. The Worker sends no actor or clock.
 */
export async function runExternalClubCrestChecks(deps: {
  readonly fetcher: typeof fetch;
  readonly apiBaseUrl: string;
  readonly internalJobSecret: string;
}): Promise<void> {
  const response = await deps.fetcher(
    `${deps.apiBaseUrl.replace(/\/$/, "")}/internal/teams/external-club-crests/run`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${deps.internalJobSecret}` },
    },
  );
  if (!response.ok) throw new Error(`External club crest checks returned ${response.status}`);
}
