import { createServer } from "node:http";
import { describe, expect, it, onTestFinished, vi } from "vite-plus/test";
import { createFutrobClient } from "@futrob/sdk";
import { asActorId } from "@futrob/shared-kernel";
import { requestIdSchema } from "@futrob/api-contracts";
import { AuthUnauthenticatedError } from "@/context/auth.ts";
import { getWorkerBindings } from "@/modules/identity/server/worker-bindings.ts";
import { apiErrorResponse } from "@/shared/infrastructure/http/api-response.ts";
import {
  handleGetMyPlayerCard,
  handleGetMyPlayerInsights,
  handleGetMyTeammateComparison,
  type PlayerInsightsBffDeps,
} from "./-insights.handler.ts";

vi.mock("@/modules/identity/server/worker-bindings.ts", () => ({ getWorkerBindings: vi.fn() }));

const PERIOD = "from=2026-08-01T00%3A00%3A00.000Z&to=2026-09-01T00%3A00%3A00.000Z";
const QUERY = `externalClubId=10754&${PERIOD}`;
const BASE = "https://app.futrob.test/api/v1/players/me/insights";
const requestId = requestIdSchema.parse("11111111-1111-4111-8111-111111111111");

/** A real SDK client over a product API that answers `reply`, behind the authenticated session. */
function setup(reply: () => Response, limited?: Response) {
  const upstream: string[] = [];
  const policies: string[] = [];
  const actors: string[] = [];
  const seen: { authenticated: Request[] } = { authenticated: [] };
  const deps: PlayerInsightsBffDeps = {
    authenticate: async (request) => {
      seen.authenticated.push(request);
      return {
        actorId: asActorId("actor-1"),
        requestId,
        client: createFutrobClient({
          baseUrl: "https://api.futrob.test/api/v1",
          fetchImpl: async (input) => {
            upstream.push(input instanceof Request ? input.url : String(input));
            return reply();
          },
        }),
      };
    },
    enforce: async (input) => {
      policies.push(input.policy);
      actors.push(input.actorId);
      return limited;
    },
  };
  return { deps, upstream, policies, actors, seen };
}

const routes = [
  {
    name: "insights",
    path: "",
    upstream: "/insights",
    call: (request: Request, deps?: PlayerInsightsBffDeps) =>
      handleGetMyPlayerInsights(request, deps),
  },
  {
    name: "card",
    path: "/card",
    upstream: "/insights/card",
    call: (request: Request, deps?: PlayerInsightsBffDeps) => handleGetMyPlayerCard(request, deps),
  },
  {
    name: "teammate comparison",
    path: "/teammates/ea%2F7",
    upstream: "/insights/teammates/ea%2F7",
    call: (request: Request, deps?: PlayerInsightsBffDeps) =>
      handleGetMyTeammateComparison(request, { teammateId: "ea/7" }, deps),
  },
] as const;

describe.each(routes)("Player Plus BFF: $name", ({ path, upstream, call }) => {
  it("reads as the session actor, under its own rate limit, with the club and period", async () => {
    const t = setup(() => Response.json({ status: "needs_game_account" }));
    const request = new Request(`${BASE}${path}?${QUERY}`);
    const response = await call(request, t.deps);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "needs_game_account" });
    expect(t.seen.authenticated).toEqual([request]);
    expect(t.actors).toEqual(["actor-1"]);
    expect(t.policies).toEqual(["player-insights"]);
    expect(t.upstream).toEqual([`https://api.futrob.test/api/v1/players/me${upstream}?${QUERY}`]);
  });

  it.each([
    [402, "analytics.player_insights_not_in_plan"],
    [403, "analytics.player_club_forbidden"],
  ])("passes a %i through with its code", async (status, code) => {
    const t = setup(() => Response.json({ code, messageKey: `errors.${code}` }, { status }));
    const response = await call(new Request(`${BASE}${path}?${QUERY}`), t.deps);
    expect(response.status).toBe(status);
    expect(await response.json()).toMatchObject({ code });
  });

  it.each([
    ["without a club", PERIOD],
    ["with only one end of the period", "externalClubId=10754&from=2026-08-01T00%3A00%3A00.000Z"],
  ])("rejects a request %s before authenticating", async (_name, query) => {
    const t = setup(() => Response.json({}));
    const response = await call(new Request(`${BASE}${path}?${query}`), t.deps);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "api.validation_error" });
    expect(t.seen.authenticated).toHaveLength(0);
    expect(t.upstream).toHaveLength(0);
  });

  it("does not reach the product API when the limit is spent or there is no session", async () => {
    const limited = setup(
      () => Response.json({}),
      apiErrorResponse(429, {
        code: "api.rate_limited",
        messageKey: "errors.api.rate_limited",
        retryAfterSeconds: 9,
      }),
    );
    const refused = await call(new Request(`${BASE}${path}?${QUERY}`), limited.deps);
    expect(refused.status).toBe(429);
    expect(limited.upstream).toHaveLength(0);

    const signedOut = setup(() => Response.json({}));
    const response = await call(new Request(`${BASE}${path}?${QUERY}`), {
      ...signedOut.deps,
      authenticate: () => Promise.reject(new AuthUnauthenticatedError()),
    });
    expect(response.status).toBe(401);
    expect(signedOut.policies).toHaveLength(0);
  });
});

it("rejects a blank teammate id", async () => {
  const t = setup(() => Response.json({}));
  const response = await handleGetMyTeammateComparison(
    new Request(`${BASE}/teammates/x?${QUERY}`),
    { teammateId: " " },
    t.deps,
  );
  expect(response.status).toBe(400);
  expect(t.upstream).toHaveLength(0);
});

/** Auth service and product API over HTTP, reached through the BFF's own dependencies. */
async function setupMobileBearer(entitled: boolean) {
  const productCalls: { url: string; authorization: string; actor: string }[] = [];
  const server = createServer((req, res) => {
    const reply = (status: number, body: unknown) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    const authorization = String(req.headers.authorization);
    if (req.url === "/api/auth/get-session") {
      const known =
        authorization === "Bearer mobile-token" &&
        req.headers["x-futrob-proxy-secret"] === "auth-proxy-secret";
      return reply(200, known ? { actorId: "actor-mobile" } : null);
    }
    productCalls.push({
      url: String(req.url),
      authorization,
      actor: String(req.headers["x-futrob-actor-id"]),
    });
    const code = "analytics.player_insights_not_in_plan";
    return entitled
      ? reply(200, { status: "needs_game_account" })
      : reply(402, { code, messageKey: `errors.${code}` });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  onTestFinished(() => new Promise<void>((resolve) => void server.close(() => resolve())));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("Expected a TCP port");
  const origin = `http://127.0.0.1:${address.port}`;
  vi.mocked(getWorkerBindings).mockResolvedValue({
    APP_BASE_URL: "https://app.futrob.test",
    // The rate limiter has its own suite; development skips it.
    ENVIRONMENT: "development",
    INTERNAL_JOB_SECRET: "service-secret",
    FUTROB_API_BASE_URL: `${origin}/v1`,
    FUTROB_AUTH_BASE_URL: origin,
    AUTH_PROXY_SECRET: "auth-proxy-secret",
  });
  return { productCalls };
}

const mobileRequest = (path: string, token: string) =>
  new Request(`${BASE}${path}?${QUERY}`, { headers: { Authorization: `Bearer ${token}` } });

describe.each(routes)("Player Plus BFF with a mobile Bearer: $name", ({ path, upstream, call }) => {
  it("answers an entitled player without letting anyone store it", async () => {
    const { productCalls } = await setupMobileBearer(true);
    const response = await call(mobileRequest(path, "mobile-token"));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "needs_game_account" });
    // The session token stays at the BFF: the product API gets the service secret and the actor.
    expect(productCalls).toEqual([
      {
        url: `/v1/players/me${upstream}?${QUERY}`,
        authorization: "Bearer service-secret",
        actor: "actor-mobile",
      },
    ]);
  });

  it("refuses a player without the plan with a 402", async () => {
    await setupMobileBearer(false);
    const response = await call(mobileRequest(path, "mobile-token"));

    expect(response.status).toBe(402);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({
      code: "analytics.player_insights_not_in_plan",
    });
  });

  it("does not reach the product API with an unknown token", async () => {
    const { productCalls } = await setupMobileBearer(true);
    const response = await call(mobileRequest(path, "expired-token"));
    expect(response.status).toBe(401);
    expect(productCalls).toEqual([]);
  });
});
