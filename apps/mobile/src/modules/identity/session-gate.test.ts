import type { GetMeBootstrapResponse } from "@futrob/api-contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  ACCOUNT_DELETION_SCHEDULED_ROUTE,
  LOGIN_ROUTE,
  resolveSessionGate,
} from "./session-gate.ts";
import {
  resetSessionCredentialStore,
  saveSession,
  setSessionCredentialStore,
} from "./session-store.ts";

function memoryCredentialStore() {
  const records = new Map<string, string>();
  return {
    setItemAsync: async (key: string, value: string) => {
      records.set(key, value);
    },
    getItemAsync: async (key: string) => records.get(key) ?? null,
    deleteItemAsync: async (key: string) => {
      records.delete(key);
    },
  };
}

function bootstrapPayload(overrides: Partial<GetMeBootstrapResponse> = {}): GetMeBootstrapResponse {
  return {
    deletion: { deletion: { status: "active" }, blockers: [] },
    onboarding: {
      completed: true,
      completedAt: "2026-01-01T00:00:00.000Z",
      version: 1,
      path: "player",
      currentStep: null,
    },
    preferences: { sidebarLayout: "navigation" },
    postAuthDestination: { kind: "personal" },
    memberships: [],
    accessibleCompetitions: [],
    organizationCompetitions: [],
    player: { profile: null, gameAccounts: [], externalClubs: [] },
    teams: { teams: [], activeRosterMembershipId: null },
    ...overrides,
  };
}

describe("session gate", () => {
  const fetchMock = vi.fn<(input: RequestInfo | URL) => Promise<Response>>();
  beforeEach(() => {
    setSessionCredentialStore(memoryCredentialStore());
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    resetSessionCredentialStore();
    vi.unstubAllGlobals();
  });

  it("missing session routes to login without product calls", async () => {
    expect(await resolveSessionGate()).toEqual({ kind: "login", route: LOGIN_ROUTE });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("unreadable session store fails closed", async () => {
    setSessionCredentialStore({
      setItemAsync: async () => undefined,
      getItemAsync: async () => {
        throw new Error("secure store locked");
      },
      deleteItemAsync: async () => undefined,
    });
    expect(await resolveSessionGate()).toEqual({ kind: "error", retryAfterSeconds: undefined });
  });

  it("incomplete actor resumes the persisted step in one bootstrap call", async () => {
    await saveSession({
      token: "bearer-token-1",
      user: { id: "user-1", name: "Ana", email: "ana@club.mx" },
    });
    fetchMock.mockResolvedValueOnce(
      Response.json(
        bootstrapPayload({
          onboarding: {
            completed: false,
            completedAt: null,
            version: null,
            path: "player",
            currentStep: "club",
          },
          postAuthDestination: { kind: "onboarding" },
        }),
      ),
    );
    expect(await resolveSessionGate()).toMatchObject({
      kind: "onboarding",
      route: "/(onboarding)/club",
    });
    expect(fetchMock.mock.calls.map(([input]) => new URL(String(input)).pathname)).toEqual([
      "/api/v1/me/bootstrap",
    ]);
  });

  it("completed actor resolves onboarding, deletion and destination in one bootstrap call", async () => {
    await saveSession({
      token: "bearer-token-1",
      user: { id: "user-1", name: "Ana", email: "ana@club.mx" },
    });
    fetchMock.mockResolvedValueOnce(
      Response.json(
        bootstrapPayload({
          postAuthDestination: { kind: "organization", organizationId: "org-1" },
          memberships: [
            {
              organizationId: "org-1",
              organizationName: "Club",
              organizationSlug: "club",
              organizationLogo: { kind: "monogram" },
              role: "organizer",
            },
          ],
        }),
      ),
    );
    expect(await resolveSessionGate()).toMatchObject({ kind: "ready", route: "/orgs/org-1" });
    expect(fetchMock.mock.calls.map(([input]) => new URL(String(input)).pathname)).toEqual([
      "/api/v1/me/bootstrap",
    ]);
  });

  it("403 during bootstrap never opens a protected destination", async () => {
    await saveSession({
      token: "bearer-token-1",
      user: { id: "user-1", name: "Ana", email: "ana@club.mx" },
    });
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ code: "api.forbidden", messageKey: "errors.api.forbidden" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(await resolveSessionGate()).toMatchObject({ kind: "error" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("a step outside the persisted path falls back to welcome", async () => {
    await saveSession({
      token: "bearer-token-1",
      user: { id: "user-1", name: "Ana", email: "ana@club.mx" },
    });
    fetchMock.mockResolvedValueOnce(
      Response.json(
        bootstrapPayload({
          onboarding: {
            completed: false,
            completedAt: null,
            version: null,
            path: "organization",
            currentStep: "club",
          },
          postAuthDestination: { kind: "onboarding" },
        }),
      ),
    );
    expect(await resolveSessionGate()).toMatchObject({
      kind: "onboarding",
      route: "/(onboarding)/welcome",
    });
  });

  it("a scheduled deletion shows only its date and the way to cancel", async () => {
    await saveSession({
      token: "bearer-token-1",
      user: { id: "user-1", name: "Ana", email: "ana@club.mx" },
    });
    fetchMock.mockResolvedValueOnce(
      Response.json(
        bootstrapPayload({
          deletion: {
            deletion: {
              status: "scheduled",
              requestedAt: "2026-11-10T09:00:00.000Z",
              scheduledFor: "2026-12-10T09:00:00.000Z",
            },
            blockers: [],
          },
        }),
      ),
    );
    expect(await resolveSessionGate()).toEqual({
      kind: "deletion-scheduled",
      route: ACCOUNT_DELETION_SCHEDULED_ROUTE,
      scheduledFor: new Date("2026-12-10T09:00:00.000Z"),
    });
    expect(fetchMock.mock.calls.map(([input]) => new URL(String(input)).pathname)).toEqual([
      "/api/v1/me/bootstrap",
    ]);
  });
});
