import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { parseSlot, run } from "./administrative-result.ts";

afterEach(() => vi.unstubAllGlobals());

const BASE = ["--base-url", "https://api.test/api/v1", "--actor", "operator"];

it("reads an administrative score or an associated EA match per slot", () => {
  expect(parseSlot(1, "3-0")).toEqual({
    officialSlot: 1,
    source: "administrative",
    homeGoals: 3,
    awayGoals: 0,
  });
  expect(parseSlot(2, "ea:m-1")).toEqual({
    officialSlot: 2,
    source: "provider",
    providerMatchRef: { providerKey: "ea-clubs", externalId: "m-1" },
  });
  expect(parseSlot(1, "3:0")).toBeNull();
  expect(parseSlot(1, "100-0")).toBeNull();
  expect(parseSlot(1, "ea:")).toBeNull();
});

it.each([
  ["no kind", ["--slot1", "3-0", "--reason", "x", "--expected-version", "1", "--confirm"]],
  ["no slot", ["--kind", "walkover", "--reason", "x", "--expected-version", "1", "--confirm"]],
  [
    "no confirmation",
    ["--kind", "walkover", "--slot1", "3-0", "--reason", "x", "--expected-version", "1"],
  ],
  [
    "an origin without its id",
    [
      ...["--kind", "walkover", "--slot1", "3-0", "--reason", "x", "--expected-version", "1"],
      ...["--confirm", "--origin-type", "sanction"],
    ],
  ],
])("refuses %s before calling the API", async (_case, flags) => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const outcome = await Effect.runPromiseExit(run(["org-1", "encounter-1", ...flags, ...BASE]));
  expect(outcome._tag).toBe("Failure");
  expect(fetch).not.toHaveBeenCalled();
});

it("sends a walkover backed by a reschedule as the trusted CLI actor", async () => {
  const sent: { url: string; actor: string | null; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      sent.push({
        url: String(url),
        actor: new Headers(init.headers).get("X-Futrob-Actor-Id"),
        body: JSON.parse(String(init.body)),
      });
      return Response.json(
        {
          code: "results.selection_version_conflict",
          messageKey: "errors.results.selection_version_conflict",
        },
        { status: 409 },
      );
    }),
  );
  const outcome = await Effect.runPromiseExit(
    run([
      "org-1",
      "encounter-1",
      ...["--kind", "walkover", "--winner", "team-home", "--slot1", "3-0"],
      ...["--reason", "No se presentó", "--expected-version", "2", "--command-key", "key-1"],
      ...["--confirm", "--origin-type", "schedule_change_request", "--origin-id", "request-1"],
      ...BASE,
    ]),
  );
  expect(sent).toEqual([
    {
      url: "https://api.test/api/v1/organizations/org-1/encounters/encounter-1/official-selection/administrative-result",
      actor: "operator",
      body: {
        expectedVersion: 2,
        commandKey: "key-1",
        kind: "walkover",
        winningTeamId: "team-home",
        slots: [{ officialSlot: 1, source: "administrative", homeGoals: 3, awayGoals: 0 }],
        reason: "No se presentó",
        confirmed: true,
        acknowledgeIntegrityFlags: false,
        origin: { type: "schedule_change_request", id: "request-1" },
      },
    },
  ]);
  // A refused command fails the CLI with the API code instead of printing a result.
  expect(outcome._tag).toBe("Failure");
});
