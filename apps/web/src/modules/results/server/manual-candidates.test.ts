import { createServer } from "node:http";
import { expect, it, vi, describe, onTestFinished } from "vite-plus/test";
import { getWorkerBindings } from "@/modules/identity/server/worker-bindings.ts";
import { captureManualCandidates, listManualCandidates } from "./manual-candidates.ts";

vi.mock("@/modules/identity/server/worker-bindings.ts", () => ({ getWorkerBindings: vi.fn() }));

const scope = { organizationId: "org-1", encounterId: "enc-1" };
const PATH = "/organizations/org-1/encounters/enc-1/manual-candidates";
const requestId = "93dde399-c036-4fca-a479-73c4f3f093a0";

const candidate = {
  reference: { providerKey: "manual", externalId: "capture-1" },
  officialSlot: 1,
  home: { teamId: "home", name: "Cuervos", goals: 2 },
  away: { teamId: "away", name: "Maderas", goals: 1 },
  players: [
    {
      playerProfileId: "p-1",
      teamId: "home",
      goals: 2,
      assists: 0,
      yellowCards: 0,
      redCards: 0,
    },
  ],
  occurredAt: "2026-10-06T20:00:00.000Z",
  capturedByActorId: "captain-home",
  capturedByTeamId: "home",
  capturedAt: "2026-10-06T21:00:00.000Z",
};
const listing = {
  encounterId: "enc-1",
  playerStatsEnabled: true,
  slots: [{ officialSlot: 1, scheduledStartAt: "2026-10-06T20:00:00.000Z" }],
  home: {
    teamId: "home",
    name: "Cuervos",
    roster: [{ playerProfileId: "p-1", displayName: "Nueve" }],
  },
  away: { teamId: "away", name: "Maderas", roster: [] },
  candidates: [candidate],
};
const capture = {
  actingTeamId: "home",
  slots: [{ officialSlot: 1, homeGoals: 2, awayGoals: 1, players: candidate.players }],
};

/** apps/auth and the product API over HTTP, reached through the BFF's own dependencies. */
async function setup(failure?: { readonly status: number; readonly code: string }) {
  const upstream: { method: string; url: string; auth: string; actor: string; body: unknown }[] =
    [];
  const server = createServer(async (req, res) => {
    const reply = (status: number, body: unknown) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (req.url === "/api/auth/get-session") {
      const trusted = req.headers["x-futrob-proxy-secret"] === "auth-proxy-secret";
      const actorId =
        req.headers.cookie === "session=web"
          ? "actor-web"
          : req.headers.authorization === "Bearer mobile-token"
            ? "actor-mobile"
            : null;
      return reply(200, trusted && actorId ? { actorId } : null);
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const text = Buffer.concat(chunks).toString();
    upstream.push({
      method: String(req.method),
      url: String(req.url),
      auth: String(req.headers.authorization),
      actor: String(req.headers["x-futrob-actor-id"]),
      body: text ? JSON.parse(text) : null,
    });
    if (failure) {
      return reply(failure.status, {
        code: failure.code,
        messageKey: `errors.${failure.code}`,
        internal: "private",
      });
    }
    return reply(200, req.method === "GET" ? listing : { candidates: [candidate] });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  onTestFinished(() => new Promise<void>((resolve) => void server.close(() => resolve())));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("Expected a TCP port");
  const origin = `http://127.0.0.1:${address.port}`;
  vi.mocked(getWorkerBindings).mockResolvedValue({
    APP_BASE_URL: "https://web.example",
    INTERNAL_JOB_SECRET: "service-secret",
    FUTROB_API_BASE_URL: `${origin}/v1`,
    FUTROB_AUTH_BASE_URL: origin,
    AUTH_PROXY_SECRET: "auth-proxy-secret",
  });
  return upstream;
}

const WEB = { Cookie: "session=web" };
const MOBILE = { Authorization: "Bearer mobile-token" };

function incoming(credential: Record<string, string>, body?: string) {
  return new Request(`https://web.example/api/v1${PATH}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...credential,
      "X-Request-Id": requestId,
      "X-Futrob-Actor-Id": "forged",
      ...(body !== undefined && { "Content-Type": "application/json" }),
    },
    body,
  });
}

describe.each([
  { name: "web session", credential: WEB, actor: "actor-web" },
  { name: "mobile Bearer", credential: MOBILE, actor: "actor-mobile" },
])("manual candidates BFF with a $name", ({ credential, actor }) => {
  it("lists slots, rosters and candidates as that actor", async () => {
    const upstream = await setup();
    const response = await listManualCandidates(incoming(credential), scope);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(listing);
    // The caller's credential stays at the BFF: the API gets the service secret and the actor.
    expect(upstream).toEqual([
      { method: "GET", url: `/v1${PATH}`, auth: "Bearer service-secret", actor, body: null },
    ]);
  });

  it("captures the typed result as that actor", async () => {
    const upstream = await setup();
    const response = await captureManualCandidates(
      incoming(credential, JSON.stringify({ ...capture, actorId: "forged" })),
      scope,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ candidates: [candidate] });
    expect(upstream).toEqual([
      { method: "POST", url: `/v1${PATH}`, auth: "Bearer service-secret", actor, body: capture },
    ]);
  });
});

const REFUSED: Record<string, string>[] = [{}, { Authorization: "Bearer expired" }];

it.each(REFUSED)(
  "refuses a caller without a valid session before reaching the API",
  async (credential) => {
    const upstream = await setup();
    const responses = [
      await listManualCandidates(incoming(credential), scope),
      await captureManualCandidates(incoming(credential, JSON.stringify(capture)), scope),
    ];

    expect(responses.map((response) => response.status)).toEqual([401, 401]);
    expect(upstream).toEqual([]);
  },
);

it.each([
  ["malformed JSON", "{"],
  ["no slots", JSON.stringify({ slots: [] })],
  ["a negative score", JSON.stringify({ slots: [{ ...capture.slots[0], homeGoals: -1 }] })],
  ["a third slot", JSON.stringify({ slots: [{ ...capture.slots[0], officialSlot: 3 }] })],
])("answers 400 to %s without calling the API", async (_, body) => {
  const upstream = await setup();
  const response = await captureManualCandidates(incoming(WEB, body), scope);

  expect(response.status).toBe(400);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toMatchObject({ code: "api.validation_error" });
  expect(upstream).toEqual([]);
});

it.each([
  { status: 400, code: "game_data.manual_capture_invalid_totals" },
  { status: 403, code: "game_data.manual_capture_forbidden" },
  { status: 404, code: "game_data.manual_capture_encounter_not_found" },
  { status: 409, code: "game_data.manual_capture_slot_not_started" },
  { status: 429, code: "api.rate_limited" },
  { status: 503, code: "results.candidate_data_unavailable" },
])("passes the API's $status $code on without its internals", async (failure) => {
  await setup(failure);
  const response = await captureManualCandidates(incoming(WEB, JSON.stringify(capture)), scope);

  expect(response.status).toBe(failure.status);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({
    code: failure.code,
    messageKey: `errors.${failure.code}`,
    requestId,
  });
});
