import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { createMobileQueryClient } from "@/modules/query/create-query-client";
import { useAssociateClub, usePlayerProfile } from "@/modules/player-space/player-space-data";
import { SessionQueryClientProvider } from "@/modules/query/session-query-client-provider";
import { mockAppState } from "../../../test/app-state";
import { profile } from "@/modules/player-home/player-home.fixtures";
import { installFakeApi } from "../../../test/fake-api";
import { cleanupApp } from "../../../test/render-app";
import { GateBoundary } from "./gate-boundary";
import { clearSession, saveSession } from "./session-store";
import { useSessionGateQuery } from "./use-session-gate-query";

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

beforeEach(() =>
  saveSession({ token: "token-ana", user: { id: "ana", name: "Ana", email: "a@x.mx" } }),
);

afterEach(async () => {
  cleanupApp();
  await clearSession();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("retained screens share one bootstrap when the app returns to the foreground", async () => {
  const appStateChanged = mockAppState();
  const api = installFakeApi({
    "/identity/onboarding": () =>
      Response.json({
        completed: true,
        completedAt: "2026-09-01T00:00:00.000Z",
        version: 1,
        path: "player",
        currentStep: null,
      }),
  });
  const client = createMobileQueryClient();
  render(
    <SessionQueryClientProvider client={client}>
      <SafeAreaProvider initialMetrics={metrics}>
        {["tabs", "team", "rules"].map((name) => (
          <GateBoundary key={name} mode="ready">
            <Text>{name}</Text>
          </GateBoundary>
        ))}
      </SafeAreaProvider>
    </SessionQueryClientProvider>,
  );
  expect(await screen.findByText("rules")).toBeTruthy();
  await waitFor(() => expect(client.isFetching()).toBe(0));
  const before = api.requests.length;

  act(() => appStateChanged("background"));
  act(() => appStateChanged("active"));
  await waitFor(() => expect(client.isFetching()).toBe(0));

  expect(api.requests.slice(before).map((request) => request.path)).toEqual(["/me/bootstrap"]);
  client.clear();
});

it("a bootstrap that left before a club was associated does not hide it", async () => {
  const club = { ...profile.externalClubs[0]!, externalClubId: "22110" };
  const complete = { ...profile, externalClubs: [...profile.externalClubs, club] };
  const onboarding = {
    completed: true,
    completedAt: "2026-09-01T00:00:00.000Z",
    version: 1,
    path: "player",
    currentStep: null,
  };
  const bootstrap = {
    deletion: { deletion: { status: "active" }, blockers: [] },
    onboarding,
    preferences: { sidebarLayout: "navigation" },
    postAuthDestination: { kind: "personal" },
    memberships: [],
    accessibleCompetitions: [],
    organizationCompetitions: [],
    player: profile,
    teams: { teams: [], activeRosterMembershipId: null },
  };
  const lateBootstrap = Promise.withResolvers<Response>();
  let bootstraps = 0;
  installFakeApi({
    "/me/bootstrap": () => {
      bootstraps += 1;
      return bootstraps === 1 ? Response.json(bootstrap) : lateBootstrap.promise;
    },
    "/players/me": () => Response.json(complete),
    "/players/me/external-club": () =>
      Response.json({ profile: profile.profile, externalClub: club }),
  });
  const client = createMobileQueryClient();
  const { result } = renderHook(
    () => {
      const gate = useSessionGateQuery();
      return { gate, associate: useAssociateClub() };
    },
    {
      wrapper: ({ children }) => (
        <SessionQueryClientProvider client={client}>{children}</SessionQueryClientProvider>
      ),
    },
  );
  await waitFor(() => expect(result.current.gate.isSuccess).toBe(true));
  const seen = renderHook(() => usePlayerProfile(), {
    wrapper: ({ children }) => (
      <SessionQueryClientProvider client={client}>{children}</SessionQueryClientProvider>
    ),
  });
  expect(seen.result.current.data).toEqual(profile);

  act(() => void result.current.gate.refetch());
  await waitFor(() => expect(bootstraps).toBe(2));
  await act(() =>
    result.current.associate.mutateAsync({
      providerKey: "ea-clubs",
      externalClubId: club.externalClubId,
      platform: club.platform,
      gameEdition: club.gameEdition,
      name: "Cuervos FC",
      imageUrl: null,
    }),
  );
  lateBootstrap.resolve(Response.json(bootstrap));
  await waitFor(() => expect(client.isFetching()).toBe(0));

  expect(seen.result.current.data).toEqual(complete);
  client.clear();
});
