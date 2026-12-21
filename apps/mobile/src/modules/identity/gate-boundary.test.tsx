import { act, render, screen, waitFor } from "@testing-library/react";
import { Text } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { createMobileQueryClient } from "@/modules/query/create-query-client";
import { SessionQueryClientProvider } from "@/modules/query/session-query-client-provider";
import { mockAppState } from "../../../test/app-state";
import { installFakeApi } from "../../../test/fake-api";
import { cleanupApp } from "../../../test/render-app";
import { GateBoundary } from "./gate-boundary";
import { clearSession, saveSession } from "./session-store";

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
