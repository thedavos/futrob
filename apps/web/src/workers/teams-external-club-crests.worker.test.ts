import { describe, expect, it } from "vite-plus/test";
import { runExternalClubCrestChecks } from "./teams-external-club-crests.worker.ts";

describe("Cron external club crest checks", () => {
  it("calls the Teams crest runner with service auth and no caller actor or clock", async () => {
    const sent: Array<{ url: string; init: RequestInit | undefined }> = [];
    await runExternalClubCrestChecks({
      apiBaseUrl: "https://api.futrob.test/api/v1/",
      internalJobSecret: "crest-secret",
      fetcher: async (url, init) => {
        sent.push({ url: String(url), init });
        return Response.json({
          checked: 1,
          verified: 1,
          withoutCrest: 0,
          unavailable: 0,
          discarded: 0,
        });
      },
    });
    expect(sent).toEqual([
      {
        url: "https://api.futrob.test/api/v1/internal/teams/external-club-crests/run",
        init: {
          method: "POST",
          headers: { Authorization: "Bearer crest-secret" },
          signal: expect.any(AbortSignal),
        },
      },
    ]);
  });

  it.each([401, 500])("surfaces HTTP %i to the Cron error boundary", async (status) => {
    await expect(
      runExternalClubCrestChecks({
        apiBaseUrl: "https://api.futrob.test/api/v1",
        internalJobSecret: "crest-secret",
        fetcher: async () => new Response(null, { status }),
      }),
    ).rejects.toThrow(`External club crest checks returned ${status}`);
  });
});
