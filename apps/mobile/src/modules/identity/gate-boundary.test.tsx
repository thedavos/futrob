import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { createMobileQueryClient } from "@/modules/query/create-query-client";
import { useAssociateClub, usePlayerProfile } from "@/modules/player-space/player-space-data";
import { SessionQueryClientProvider } from "@/modules/query/session-query-client-provider";
import { mockAppState } from "../../../test/app-state";
import { profile } from "@/modules/player-home/player-home.fixtures";
import { currentLocation, setTestScreenFocused } from "../../../test/expo-router";
import { apiError, installFakeApi, type FakeRoute } from "../../../test/fake-api";
import { cleanupApp } from "../../../test/render-app";
import { GateBoundary } from "./gate-boundary";
import { clearPendingInvitation, savePendingInvitation } from "./onboarding-draft";
import { clearSession, saveSession } from "./session-store";
import { useSessionGateQuery } from "./use-session-gate-query";

import * as SplashScreen from "expo-splash-screen";
import RootLayout from "../../../app/_layout";

vi.mock("expo-font", () => ({ useFonts: () => [false, new Error("Font unavailable")] }));
vi.mock("expo-splash-screen", () => ({
  preventAutoHideAsync: async () => {},
  hideAsync: vi.fn(async () => {}),
}));
vi.mock("expo-status-bar", () => ({ StatusBar: () => null }));

it("releases the native splash when the bundled font fails", () => {
  render(<RootLayout />);
  expect(SplashScreen.hideAsync).toHaveBeenCalled();
});

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

beforeEach(() =>
  saveSession({ token: "token-ana", user: { id: "ana", name: "Ana", email: "a@x.mx" } }),
);

afterEach(async () => {
  vi.useRealTimers();
  cleanupApp();
  await clearPendingInvitation();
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

/** Leaves a "ready" answer read at 12:00:00 in the cache; `show` mounts another gate on it. */
async function readyGate() {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-01T12:00:00.000Z") });
  const appStateChanged = mockAppState();
  const routes: Record<string, FakeRoute> = {
    "/organizations/post-auth-destination": () =>
      Response.json({ destination: { kind: "personal" }, memberships: [] }),
    "/identity/onboarding": () =>
      Response.json({
        completed: true,
        completedAt: "2026-09-01T00:00:00.000Z",
        version: 1,
        path: "player",
        currentStep: null,
      }),
  };
  const api = installFakeApi(routes);
  const client = createMobileQueryClient();
  const show = (mode: "ready" | "deletion-scheduled") =>
    render(
      <SessionQueryClientProvider client={client}>
        <SafeAreaProvider initialMetrics={metrics}>
          <GateBoundary mode={mode}>
            <Text>{mode}</Text>
          </GateBoundary>
        </SafeAreaProvider>
      </SessionQueryClientProvider>,
    );
  const settled = () => waitFor(() => expect(client.isFetching()).toBe(0));
  const first = show("ready");
  expect(await screen.findByText("ready")).toBeTruthy();
  await settled();
  expect(api.requests).toHaveLength(1);
  const returnToScreen = async () => {
    act(() => setTestScreenFocused(false));
    act(() => setTestScreenFocused(true));
    await settled();
  };
  return { api, appStateChanged, client, first, returnToScreen, routes, settled, show };
}

it("returning to a screen reuses a ready answer for 30 s, then reads it again once", async () => {
  const { api, client, returnToScreen } = await readyGate();

  vi.setSystemTime(new Date("2026-10-01T12:00:29.000Z"));
  await returnToScreen();
  expect(api.requests).toHaveLength(1);

  vi.setSystemTime(new Date("2026-10-01T12:00:31.000Z"));
  await returnToScreen();
  expect(api.requests).toHaveLength(2);
  client.clear();
});

it("returning to a screen reads an invalidated ready answer again", async () => {
  const { api, client, returnToScreen } = await readyGate();
  await client.invalidateQueries({ refetchType: "none" });

  await returnToScreen();

  expect(api.requests).toHaveLength(2);
  client.clear();
});

it("returning to the foreground reads a fresh ready answer again", async () => {
  const { api, appStateChanged, client, settled } = await readyGate();

  act(() => appStateChanged("background"));
  act(() => appStateChanged("active"));
  await settled();

  expect(api.requests).toHaveLength(2);
  client.clear();
});

it("a session revoked elsewhere goes to login on the first return after 30 s", async () => {
  const { client, returnToScreen, routes } = await readyGate();
  routes["/identity/onboarding"] = () => apiError(401);

  vi.setSystemTime(new Date("2026-10-01T12:00:31.000Z"));
  await returnToScreen();

  await waitFor(() => expect(currentLocation()?.pathname).toBe("/(auth)/login"));
  expect(screen.queryByText("ready")).toBeNull();
  client.clear();
});

it("the scheduled deletion screen reads again although a fresh ready answer is cached", async () => {
  const { api, client, first, routes, show } = await readyGate();
  routes["/identity/account/deletion"] = () =>
    Response.json({
      deletion: {
        status: "scheduled",
        requestedAt: "2026-10-01T12:00:00.000Z",
        scheduledFor: "2026-10-31T12:00:00.000Z",
      },
      blockers: [],
    });
  first.unmount();

  show("deletion-scheduled");

  expect(await screen.findByText("deletion-scheduled")).toBeTruthy();
  expect(api.requests).toHaveLength(2);
  client.clear();
});

it("resumes a pending organization or competition invitation link after login (#565)", async () => {
  await savePendingInvitation("org-staff-after-login");
  installFakeApi({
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
        <GateBoundary mode="ready">
          <Text>player-home</Text>
        </GateBoundary>
      </SafeAreaProvider>
    </SessionQueryClientProvider>,
  );

  await waitFor(() =>
    expect(currentLocation()?.pathname).toBe("/invitations/accept/org-staff-after-login"),
  );
  expect(screen.queryByText("player-home")).toBeNull();

  // Once redemption clears SecureStore, returning to a ready GateBoundary re-reads fresh and does not loop back.
  await clearPendingInvitation();
  act(() => setTestScreenFocused(false));
  act(() => setTestScreenFocused(true));

  expect(await screen.findByText("player-home")).toBeTruthy();
  client.clear();
});
