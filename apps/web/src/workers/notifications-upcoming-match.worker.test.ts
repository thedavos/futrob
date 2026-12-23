import { describe, expect, it } from "vite-plus/test";
import { remindUpcomingMatches } from "./notifications-upcoming-match.worker.ts";

describe("Cron upcoming match reminders", () => {
  it("calls the durable API runner using only service auth", async () => {
    const sent: Array<{ url: string; init: RequestInit | undefined }> = [];
    await remindUpcomingMatches({
      apiBaseUrl: "https://api.futrob.test/api/v1/",
      internalJobSecret: "reminder-secret",
      fetcher: async (url, init) => {
        sent.push({ url: String(url), init });
        return Response.json({ reminded: 1 });
      },
    });
    expect(sent).toEqual([
      {
        url: "https://api.futrob.test/api/v1/internal/notifications/upcoming-matches/run",
        init: {
          method: "POST",
          headers: { Authorization: "Bearer reminder-secret" },
          signal: expect.any(AbortSignal),
        },
      },
    ]);
  });

  it.each([401, 503])("surfaces HTTP %i for the Cron error boundary", async (status) => {
    await expect(
      remindUpcomingMatches({
        apiBaseUrl: "https://api.futrob.test/api/v1",
        internalJobSecret: "reminder-secret",
        fetcher: async () => new Response(null, { status }),
      }),
    ).rejects.toThrow(`Upcoming match reminders returned ${status}`);
  });
});
