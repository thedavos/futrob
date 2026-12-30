// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { futrobApiError } from "@futrob/sdk/testing";
import { PresentationTestProvider } from "@/shared/presentation/presentation-test-provider.tsx";
import { OrganizationHomePage } from "./organization-home-page.tsx";

const mocks = vi.hoisted(() => ({
  allowedPermissions: new Set<string>(),
  getProfile: vi.fn(),
  listCompetitions: vi.fn(),
}));

vi.mock("@/shared/presentation/permissions/index.ts", () => ({
  useCapabilities: (
    _scope: unknown,
    map: Readonly<Record<string, string>>,
  ): Record<string, boolean> => {
    const flags: Record<string, boolean> = { loading: false, unavailable: false };
    for (const [key, permission] of Object.entries(map)) {
      flags[key] = mocks.allowedPermissions.has(permission);
    }
    return flags;
  },
}));

vi.mock("./organizations-browser-client.ts", async (orig) => {
  const actual = await orig<typeof import("./organizations-browser-client.ts")>();
  return {
    ...actual,
    organizationsBrowserClient: {
      ...actual.organizationsBrowserClient,
      getProfile: (...args: unknown[]) => mocks.getProfile(...args),
    },
  };
});

vi.mock("@/modules/competitions/presentation/competitions-browser-client.ts", async (orig) => {
  const actual =
    await orig<
      typeof import("@/modules/competitions/presentation/competitions-browser-client.ts")
    >();
  return {
    ...actual,
    listOrganizationCompetitions: (...args: unknown[]) => mocks.listCompetitions(...args),
    listOrganizationTeams: vi.fn(async () => ({ teams: [] })),
  };
});

afterEach(() => {
  cleanup();
  mocks.allowedPermissions.clear();
  mocks.getProfile.mockReset();
  mocks.listCompetitions.mockReset();
});

function renderHome(organizationId = "org-1") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const rootRoute = createRootRoute({ component: Outlet });
  const homeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/orgs/$orgId",
    component: () => <OrganizationHomePage organizationId={organizationId} />,
  });
  const playerCompetitionsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/player/competitions",
    component: () => <p>Mis competiciones</p>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([homeRoute, playerCompetitionsRoute]),
    history: createMemoryHistory({ initialEntries: [`/orgs/${organizationId}`] }),
  });
  render(
    <QueryClientProvider client={queryClient}>
      <PresentationTestProvider initialLocale="es">
        <RouterProvider router={router} />
      </PresentationTestProvider>
    </QueryClientProvider>,
  );
}

describe("OrganizationHomePage (#565)", () => {
  it("does not request organization competitions or show a connection error for a confirmed member without competitions.read", async () => {
    mocks.allowedPermissions.add(ORGANIZATION_PERMISSION.read);
    mocks.getProfile.mockResolvedValue({
      organizationId: "org-1",
      name: "Liga Miembros",
      slug: "liga-miembros",
      timeZone: "UTC",
      logo: { kind: "monogram" },
    });

    renderHome("org-1");

    expect(await screen.findByRole("heading", { name: "Liga Miembros" })).toBeTruthy();
    expect(await screen.findByText("Ya eres miembro de esta organización")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ir a Mis competiciones" })).toHaveAttribute(
      "href",
      "/player/competitions",
    );
    expect(screen.queryByText(/No se pudieron cargar las competiciones/)).toBeNull();
    expect(mocks.listCompetitions).not.toHaveBeenCalled();
  });

  it("never claims membership when organization access is denied or profile fails with 403/404", async () => {
    mocks.getProfile.mockRejectedValue(futrobApiError(403, "authorization.forbidden"));

    renderHome("org-1");

    expect(await screen.findByText("No se pudo cargar el nombre de la organización.")).toBeTruthy();
    expect(screen.queryByText("Ya eres miembro de esta organización")).toBeNull();
    expect(mocks.listCompetitions).not.toHaveBeenCalled();
  });

  it("loads organization competitions normally for staff with competitions.read", async () => {
    mocks.allowedPermissions.add(ORGANIZATION_PERMISSION.read);
    mocks.allowedPermissions.add(COMPETITION_PERMISSION.read);
    mocks.getProfile.mockResolvedValue({
      organizationId: "org-1",
      name: "Liga Staff",
      slug: "liga-staff",
      timeZone: "UTC",
      logo: { kind: "monogram" },
    });
    mocks.listCompetitions.mockResolvedValue({
      competitions: [],
      organizationTeamsCount: 0,
    });

    renderHome("org-1");

    expect(await screen.findByRole("heading", { name: "Liga Staff" })).toBeTruthy();
    await waitFor(() => expect(mocks.listCompetitions).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Tu organización empieza aquí")).toBeTruthy();
  });
});
