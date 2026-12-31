// @vitest-environment jsdom

import type { PropsWithChildren } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vite-plus/test";
import {
  playerExternalClubFixture,
  playerGameAccountFixture,
  playerProfileFixture,
} from "@/modules/teams/presentation/player-story-fixtures.ts";
import { queryKeys } from "@/shared/presentation/query/query-keys.ts";
import { usePlayerHome } from "./use-player-home.ts";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("reads the summary again when the EA identifier changes, before the last one goes stale", async () => {
  const profileReads: string[] = [];
  const profile = (identifier: string) =>
    playerProfileFixture({
      gameAccounts: [playerGameAccountFixture({ identifier })],
      externalClubs: [playerExternalClubFixture()],
    });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input);
      if (path.includes("game-profile")) profileReads.push(path);
      return Response.json({ code: "test.unrouted" }, { status: 500 });
    }),
  );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
  });
  client.setQueryData(queryKeys.players.me(), profile("davso282"));
  renderHook(() => usePlayerHome("10754", true), {
    wrapper: ({ children }: PropsWithChildren) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  await waitFor(() => expect(profileReads).toHaveLength(1));

  act(() => {
    client.setQueryData(queryKeys.players.me(), profile("davos282"));
  });

  await waitFor(() => expect(profileReads).toHaveLength(2));
});
