// @vitest-environment jsdom

import type { ReactNode } from "react";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { FutrobApiError } from "@futrob/sdk";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { GetMyPlayerCardResponse, GetMyPlayerInsightsResponse } from "@futrob/api-contracts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import {
  createTestQueryClient,
  QueryTestProvider,
} from "@/shared/presentation/query/query-test-utils.tsx";
import { SessionActorContext } from "@/shared/presentation/query/session-actor.ts";
import { insightsFixture } from "./player-insights.fixtures.ts";
import {
  insightsRefusal,
  usePlayerCardQuery,
  usePlayerInsightsQuery,
  usePlayerInsightsScope,
  useProtectedInsightsCache,
} from "./player-insights-queries.ts";

const getMyPlayerInsights = vi.fn<(query: unknown) => Promise<GetMyPlayerInsightsResponse>>();
const getMyPlayerCard = vi.fn<() => Promise<GetMyPlayerCardResponse>>();
vi.mock("@/modules/statistics/presentation/statistics-browser-client.ts", () => ({
  statisticsBrowserClient: {
    getMyPlayerInsights: (query: unknown) => getMyPlayerInsights(query),
    getMyPlayerCard: () => getMyPlayerCard(),
  },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const PERIOD = {
  externalClubId: "10754",
  from: "2026-08-01T00:00:00.000Z",
  to: "2026-09-01T00:00:00.000Z",
};
const PROFILE = { ...PERIOD };
const freeKey = queryKeys.gameData.meGameProfile(PROFILE);
const premiumKey = queryKeys.gameData.meGameProfile({ ...PROFILE, includeInsights: "true" });
const KEY_SCOPE = {
  actorId: "actor-1",
  account: "account-1",
  externalClubId: PERIOD.externalClubId,
  from: PERIOD.from,
  to: PERIOD.to,
  hasPlayerPlusAccess: true,
};

function setup() {
  const client = createTestQueryClient();
  client.setDefaultOptions({ queries: { retry: false, gcTime: Infinity } });
  const wrapper =
    (actorId: string) =>
    ({ children }: { readonly children: ReactNode }) => (
      <SessionActorContext value={actorId}>
        <QueryTestProvider client={client}>{children}</QueryTestProvider>
      </SessionActorContext>
    );
  return { client, wrapper };
}

type Input = Parameters<typeof usePlayerInsightsScope>[0];
const input: Input = { period: PERIOD, account: "account-1", active: true, ready: true };
const useRead = (value: Input) => usePlayerInsightsQuery(usePlayerInsightsScope(value));

describe("Player Plus insights queries", () => {
  it("isolates the answer by actor, account, club, period and access", () => {
    const keys = [
      KEY_SCOPE,
      { ...KEY_SCOPE, actorId: "actor-2" },
      { ...KEY_SCOPE, account: "account-2" },
      { ...KEY_SCOPE, externalClubId: "44001" },
      { ...KEY_SCOPE, from: "2026-08-02T00:00:00.000Z" },
      { ...KEY_SCOPE, to: "2026-09-02T00:00:00.000Z" },
      { ...KEY_SCOPE, hasPlayerPlusAccess: false },
    ].map((scope) => JSON.stringify(queryKeys.playerInsights.report(scope)));
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("asks for the selected club and period only with access and a settled profile", async () => {
    getMyPlayerInsights.mockResolvedValue(insightsFixture());
    const { wrapper } = setup();
    const { result, rerender } = renderHook(useRead, {
      wrapper: wrapper("actor-1"),
      initialProps: { ...input, active: false },
    });
    rerender({ ...input, ready: false });
    rerender({ ...input, period: { from: PERIOD.from, to: PERIOD.to } });
    expect(getMyPlayerInsights).not.toHaveBeenCalled();
    rerender(input);
    await waitFor(() => expect(result.current.data?.status).toBe("ready"));
    expect(getMyPlayerInsights.mock.calls).toEqual([[PERIOD]]);
  });

  it.each([
    [402, "analytics.player_insights_not_in_plan", true],
    [403, "analytics.player_club_forbidden", false],
  ])(
    "drops every protected answer on a %i and keeps the free profile",
    async (status, code, recheck) => {
      const { client, wrapper } = setup();
      client.setQueryData(freeKey, "free");
      client.setQueryData(premiumKey, "premium");
      client.setQueryData(queryKeys.playerInsights.card(KEY_SCOPE), "card");
      client.setQueryData(queryKeys.playerInsights.report(KEY_SCOPE), insightsFixture());
      client.setQueryData(queryKeys.billing.playerPlan(), { active: true });
      await client.invalidateQueries({ queryKey: queryKeys.playerInsights.report(KEY_SCOPE) });
      getMyPlayerInsights.mockRejectedValue(
        new FutrobApiError({ status, body: { code, messageKey: `errors.${code}` } }),
      );
      const { result } = renderHook(useRead, { wrapper: wrapper("actor-1"), initialProps: input });
      await waitFor(() => expect(result.current.isError).toBe(true));

      expect(result.current.data).toBeUndefined();
      expect(client.getQueryData(queryKeys.playerInsights.card(KEY_SCOPE))).toBeUndefined();
      expect(client.getQueryData(premiumKey)).toBeUndefined();
      expect(client.getQueryData(freeKey)).toBe("free");
      expect(client.getQueryState(queryKeys.billing.playerPlan())?.isInvalidated).toBe(recheck);
    },
  );

  it("takes a refused card off the report on screen without asking for it again", async () => {
    const { wrapper } = setup();
    getMyPlayerInsights.mockResolvedValue(insightsFixture());
    getMyPlayerCard.mockRejectedValue(
      new FutrobApiError({
        status: 403,
        body: { code: "analytics.player_club_forbidden", messageKey: "x" },
      }),
    );
    const { result, rerender } = renderHook(
      (cardReady: boolean) => {
        const scope = usePlayerInsightsScope(input);
        return {
          report: usePlayerInsightsQuery(scope),
          card: usePlayerCardQuery({ ...scope, ready: cardReady }),
        };
      },
      { wrapper: wrapper("actor-1"), initialProps: false },
    );
    await waitFor(() => expect(result.current.report.data?.status).toBe("ready"));
    rerender(true);
    await waitFor(() => expect(result.current.card.isError).toBe(true));
    expect(result.current.report.data).toBeUndefined();
    expect(insightsRefusal(result.current.report.error)).toBe("club_forbidden");
    expect(getMyPlayerInsights).toHaveBeenCalledTimes(1);
  });

  it("keeps the last answer when a refresh fails for another reason", async () => {
    const { client, wrapper } = setup();
    client.setQueryData(queryKeys.playerInsights.report(KEY_SCOPE), insightsFixture());
    await client.invalidateQueries({ queryKey: queryKeys.playerInsights.report(KEY_SCOPE) });
    getMyPlayerInsights.mockRejectedValue(
      new FutrobApiError({ status: 503, body: { code: "x", messageKey: "x" } }),
    );
    const { result } = renderHook(useRead, { wrapper: wrapper("actor-1"), initialProps: input });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data?.status).toBe("ready");
  });

  it("clears the cache when access is lost, but not while the plan is unknown", () => {
    const { client, wrapper } = setup();
    const key = queryKeys.playerInsights.report(KEY_SCOPE);
    for (const seeded of [key, premiumKey, freeKey]) client.setQueryData(seeded, "kept");
    const { rerender } = renderHook(
      (access: "granted" | "denied" | "unknown") => useProtectedInsightsCache(access, "account-1"),
      { wrapper: wrapper("actor-1"), initialProps: "granted" },
    );
    rerender("unknown");
    expect(client.getQueryData(key)).toBe("kept");
    rerender("denied");
    expect(client.getQueryData(key)).toBeUndefined();
    expect(client.getQueryData(premiumKey)).toBeUndefined();
    expect(client.getQueryData(freeKey)).toBe("kept");
  });

  it.each([
    ["actor", "actor-2", "account-1"],
    ["linked account", "actor-1", "account-2"],
  ])("drops the previous analysis after a change of %s", (_name, actorId, account) => {
    const { client, wrapper } = setup();
    const previous = queryKeys.playerInsights.report(KEY_SCOPE);
    const own = queryKeys.playerInsights.report({ ...KEY_SCOPE, actorId, account });
    client.setQueryData(previous, "previous");
    client.setQueryData(own, "own");
    renderHook(() => useProtectedInsightsCache("granted", account), { wrapper: wrapper(actorId) });
    expect(client.getQueryData(previous)).toBeUndefined();
    expect(client.getQueryData(own)).toBe("own");
  });
});
