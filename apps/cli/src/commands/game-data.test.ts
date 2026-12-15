import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { syncJobEnqueue } from "./game-data.ts";
import { clubLink } from "./teams.ts";

afterEach(() => vi.unstubAllGlobals());

const options = ["--actor", "operator", "--base-url", "https://api.test/api/v1"];

it.each([
  { flags: [], expected: "fc27" },
  { flags: ["--edition", "fc26"], expected: "fc26" },
])("sends $expected when scheduling a sync and linking a club", async ({ flags, expected }) => {
  const bodies: unknown[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url, init) => {
      const body = JSON.parse(init.body);
      bodies.push(body);
      if (body.externalClubName) return Response.json({ teamId: "team", ...body });
      return Response.json({
        id: "job",
        organizationId: "org",
        providerKey: "ea-clubs",
        status: "queued",
        attempt: 0,
        maxAttempts: 3,
        requestId: "req",
        availableAt: null,
        leaseExpiresAt: null,
        updatedAt: "2026-12-01T00:00:00.000Z",
      });
    }),
  );

  await Effect.runPromise(syncJobEnqueue(["org", "10754", ...options, ...flags]));
  await Effect.runPromise(clubLink(["org", "comp", "team", "10754", "Fera", ...options, ...flags]));
  expect(bodies).toMatchObject([
    { externalClubId: "10754", gameEdition: expected },
    { externalClubId: "10754", gameEdition: expected },
  ]);
});
