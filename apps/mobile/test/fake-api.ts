import {
  accountDeletionStatusSchema,
  encounterViewReadSchema,
  getMyPlayerProfileResponseSchema,
  getMyTeamsResponseSchema,
  listAccessibleCompetitionsResponseSchema,
  listEncounterCandidatesReadSchema,
  listMyMembershipsResponseSchema,
  listScheduleChangeRequestsResponseSchema,
  onboardingStatusSchema,
  resolvePostAuthDestinationResponseSchema,
} from "@futrob/api-contracts";
import { requestUrl } from "@futrob/sdk/testing";
import { vi } from "vite-plus/test";
import type { z } from "zod";

export type FakeRoute = (url: URL, init?: RequestInit) => Response | Promise<Response>;

/**
 * Serves `/api/v1` paths from `routes` through the global `fetch` the app client uses.
 * Requests settle as aborted when the caller's signal aborts, like a real transport.
 * When a test mocks the legacy shell endpoints without defining `/me/bootstrap`, synthesizes
 * the `/me/bootstrap` payload from those mocked routes so existing test fixtures keep working.
 */
export function installFakeApi(routes: Record<string, FakeRoute>) {
  const requests: { path: string; signal: AbortSignal | undefined }[] = [];
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(requestUrl(input));
    const path = url.pathname.replace(/^\/api\/v1/, "");
    const signal = init?.signal ?? undefined;
    requests.push({ path, signal });
    const route =
      routes[path] ??
      (path === "/me/bootstrap" ? synthesizeBootstrapRoute(routes) : undefined) ??
      synthesizeMatchCenterRoute(path, routes);
    if (!route) return Promise.reject(new Error(`Unexpected API request ${path}`));
    return new Promise<Response>((resolve, reject) => {
      const abort = () => reject(new DOMException("The operation was aborted.", "AbortError"));
      if (signal?.aborted) return abort();
      signal?.addEventListener("abort", abort, { once: true });
      Promise.resolve(route(url, init)).then(resolve, reject);
    });
  });
  return { routes, requests };
}

type RouteReadResult<T> =
  | { readonly ok: true; readonly data: T | null }
  | { readonly ok: false; readonly response: Response };

async function readTypedRoute<S extends z.ZodType>(
  routes: Record<string, FakeRoute>,
  routePath: string,
  origin: string,
  init: RequestInit | undefined,
  schema: S,
): Promise<RouteReadResult<z.infer<S>>> {
  const handler = routes[routePath];
  if (!handler) return { ok: true, data: null };
  const response = await handler(new URL(routePath, origin), init);
  if (!response.ok) return { ok: false, response };
  const raw: unknown = await response.json();
  return { ok: true, data: schema.parse(raw) };
}

function synthesizeBootstrapRoute(routes: Record<string, FakeRoute>): FakeRoute | undefined {
  if (!routes["/identity/onboarding"] && !routes["/organizations/mine"]) return undefined;
  return async (url, init) => {
    const onboardingRes = await readTypedRoute(
      routes,
      "/identity/onboarding",
      url.origin,
      init,
      onboardingStatusSchema,
    );
    if (!onboardingRes.ok) return onboardingRes.response;
    const deletionRes = await readTypedRoute(
      routes,
      "/identity/account/deletion",
      url.origin,
      init,
      accountDeletionStatusSchema,
    );
    if (!deletionRes.ok) return deletionRes.response;
    const destinationRes = await readTypedRoute(
      routes,
      "/organizations/post-auth-destination",
      url.origin,
      init,
      resolvePostAuthDestinationResponseSchema,
    );
    if (!destinationRes.ok) return destinationRes.response;

    const optionalRead = async <S extends z.ZodType>(
      routePath: string,
      schema: S,
    ): Promise<RouteReadResult<z.infer<S>>> => {
      const res = await readTypedRoute(routes, routePath, url.origin, init, schema);
      if (!res.ok) {
        if (res.response.status === 401) return res;
        return { ok: true, data: null };
      }
      return res;
    };

    const orgsRes = await optionalRead("/organizations/mine", listMyMembershipsResponseSchema);
    if (!orgsRes.ok) return orgsRes.response;
    const compsRes = await optionalRead(
      "/competitions/mine",
      listAccessibleCompetitionsResponseSchema,
    );
    if (!compsRes.ok) return compsRes.response;
    const playerRes = await optionalRead("/players/me", getMyPlayerProfileResponseSchema);
    if (!playerRes.ok) return playerRes.response;
    const teamsRes = await optionalRead("/players/me/teams", getMyTeamsResponseSchema);
    if (!teamsRes.ok) return teamsRes.response;

    const onboarding = onboardingRes.data ?? {
      completed: true,
      completedAt: "2026-09-01T00:00:00.000Z",
      version: 1,
      path: "player" as const,
      currentStep: null,
    };
    const deletion = deletionRes.data ?? { deletion: { status: "active" as const }, blockers: [] };
    const memberships = orgsRes.data?.memberships ?? destinationRes.data?.memberships ?? [];
    const postAuthDestination =
      destinationRes.data?.destination ??
      (onboarding.completed ? { kind: "personal" as const } : { kind: "onboarding" as const });
    const accessibleCompetitions = compsRes.data?.competitions ?? [];
    const player = playerRes.data ?? { profile: null, gameAccounts: [], externalClubs: [] };
    const teams = teamsRes.data ?? { teams: [], activeRosterMembershipId: null };

    return Response.json({
      deletion,
      onboarding,
      preferences: { sidebarLayout: "navigation" },
      postAuthDestination,
      memberships,
      accessibleCompetitions,
      organizationCompetitions: [],
      player,
      teams,
    });
  };
}

function synthesizeMatchCenterRoute(
  path: string,
  routes: Record<string, FakeRoute>,
): FakeRoute | undefined {
  const match = /^\/organizations\/([^/]+)\/encounters\/([^/]+)\/match-center$/.exec(path);
  if (!match) return undefined;
  const [, orgId, encounterId] = match;
  const viewPath = `/organizations/${orgId}/encounters/${encounterId}`;
  if (!routes[viewPath]) return undefined;
  const candidatesPath = `/encounters/${encounterId}/candidates`;
  const schedulePath = `/encounters/${encounterId}/schedule-change-requests`;
  return async (url, init) => {
    const viewRes = await readTypedRoute(
      routes,
      viewPath,
      url.origin,
      init,
      encounterViewReadSchema,
    );
    if (!viewRes.ok) return viewRes.response;
    const candidatesRes = await readTypedRoute(
      routes,
      candidatesPath,
      url.origin,
      init,
      listEncounterCandidatesReadSchema,
    );
    const scheduleRes = await readTypedRoute(
      routes,
      schedulePath,
      url.origin,
      init,
      listScheduleChangeRequestsResponseSchema,
    );
    return Response.json({
      encounter: viewRes.data,
      candidates:
        candidatesRes.ok && candidatesRes.data
          ? { status: "ready", data: candidatesRes.data }
          : { status: "forbidden" },
      scheduleChanges:
        scheduleRes.ok && scheduleRes.data
          ? { status: "ready", data: scheduleRes.data }
          : { status: "forbidden" },
      providerSync: null,
      access: {
        homeCanPropose: false,
        awayCanPropose: false,
        canApproveResults: false,
      },
      teamSelections: {
        home: { status: "not_applicable" },
        away: { status: "not_applicable" },
      },
      operatorSelection: { status: "not_applicable" },
    });
  };
}

export function apiError(status: number): Response {
  return Response.json(
    {
      code: status === 401 ? "auth.unauthorized" : "api.unavailable",
      messageKey: status === 401 ? "errors.auth.unauthorized" : "errors.api.unavailable",
      requestId: "8ef98de4-a8ab-4e88-a864-b36857421667",
    },
    { status },
  );
}
