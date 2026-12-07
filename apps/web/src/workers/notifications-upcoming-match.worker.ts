/** Wakes the API runner that reminds participants of OfficialMatches about to start. */
export async function remindUpcomingMatches(deps: {
  readonly fetcher: typeof fetch;
  readonly apiBaseUrl: string;
  readonly internalJobSecret: string;
}): Promise<void> {
  const response = await deps.fetcher(
    `${deps.apiBaseUrl.replace(/\/$/, "")}/internal/notifications/upcoming-matches/run`,
    { method: "POST", headers: { Authorization: `Bearer ${deps.internalJobSecret}` } },
  );
  if (!response.ok) throw new Error(`Upcoming match reminders returned ${response.status}`);
}
