// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createContext, use, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { EffectiveAccessDto, ProviderHealthResponse } from "@futrob/api-contracts";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import { PrivateContentGate } from "@/modules/identity/presentation/private-content-gate.tsx";
import { PresentationTestProvider } from "@/shared/presentation/presentation-test-provider.tsx";
import { purgeCachedIdentity } from "@/shared/presentation/query/identity-change.ts";
import { invalidateEffectiveAccessQueries } from "@/shared/presentation/query/invalidate-effective-access.ts";
import { Route as AppRoute } from "../_app.tsx";
import { Route as AdminRoute } from "./admin.tsx";
import { Route as BillingRoute } from "./admin/billing.tsx";
import { Route as DisputesRoute } from "./admin/billing_.disputes.tsx";
import { Route as AdminIndexRoute } from "./admin/index.tsx";
import { Route as ProviderHealthRoute } from "./admin/provider-health.tsx";

type SessionValue = { data: { actorId: string; user: { id: string } } | null; isPending: boolean };
const Session = createContext<SessionValue>({ data: null, isPending: false });
vi.mock("@/modules/identity/auth-client.ts", () => ({
  authClient: { useSession: () => use(Session) },
}));

const ACCESS_PATH = "/api/v1/authorization/effective-access";
const SCREENS = [
  { path: "/admin/billing", title: "Planes y solicitudes" },
  { path: "/admin/billing/disputes", title: "Disputas y reembolsos" },
  { path: "/admin/provider-health", title: "Salud del proveedor EA" },
];
const DENIED = "No tienes acceso a este panel";
const CHECK_FAILED = "No pudimos comprobar tus permisos para ver este panel.";

const health: ProviderHealthResponse = {
  providerKey: "ea-clubs",
  status: "degraded",
  circuitState: "half_open",
  observedAt: "2026-10-28T12:00:00.000Z",
  windowStartedAt: "2026-10-28T11:00:00.000Z",
  sampleSize: 10,
  lastSuccessfulAt: "2026-10-28T11:59:00.000Z",
  lastFailureAt: "2026-10-28T11:58:00.000Z",
  averageLatencyMs: 250,
  successCount: 8,
  failureCount: 2,
  cache: { hits: 3, misses: 1, stale: 0 },
};

function access(actorId: string, allowed: boolean): EffectiveAccessDto {
  return {
    actorId,
    scope: {},
    roles: [],
    permissions: [
      {
        permission: ORGANIZATION_PERMISSION.superusersManage,
        allowed,
        decidedAt: "platform",
      },
    ],
  };
}

let answerAccess: () => Response | Promise<Response>;
let requests: string[];
let denyDisputes = false;

const superuser = () => Response.json(access("actor-ana", true));
const member = () => Response.json(access("actor-bruno", false));
const refused = (status: number) => () =>
  Response.json({ code: "authorization.refused", messageKey: "x" }, { status });

beforeEach(() => {
  answerAccess = superuser;
  requests = [];
  denyDisputes = false;
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const { pathname } = new URL(
      input instanceof Request ? input.url : String(input),
      "https://web.test",
    );
    requests.push(pathname);
    if (pathname === ACCESS_PATH) return answerAccess();
    if (pathname === "/api/v1/billing/plan-requests") {
      return Response.json({
        requests: [
          {
            organizationId: "org-9",
            organizationName: "Liga Norte",
            planKey: "pro",
            requestedAt: "2026-11-09T10:00:00.000Z",
          },
        ],
      });
    }
    if (pathname.startsWith("/api/v1/billing/disputes")) {
      if (denyDisputes) return refused(403)();
      return Response.json({ kind: "list", more: false, cases: [] });
    }
    if (pathname === "/api/v1/game-data/providers/ea-clubs/health") return Response.json(health);
    return refused(404)();
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const privateReads = () => requests.filter((path) => path !== ACCESS_PATH);
const accessChecks = () => requests.filter((path) => path === ACCESS_PATH).length;

const ana: SessionValue = {
  data: { actorId: "actor-ana", user: { id: "user-ana" } },
  isPending: false,
};
const bruno: SessionValue = {
  data: { actorId: "actor-bruno", user: { id: "user-bruno" } },
  isPending: false,
};

/** The real `/admin` routes under a stand-in `_app` that keeps the real session gate. */
function open(
  path: string,
  { session = ana, app = SessionGate }: { session?: SessionValue; app?: () => ReactNode } = {},
) {
  const root = createRootRoute({ notFoundComponent: () => <h1>No encontramos esta página</h1> });
  const appRoute = createRoute({ getParentRoute: () => root, id: "_app", component: app });
  const admin = createRoute({
    getParentRoute: () => appRoute,
    path: "/admin",
    component: AdminRoute.options.component,
  });
  const index = createRoute({ getParentRoute: () => admin, path: "/" });
  Object.assign(index.options, { beforeLoad: AdminIndexRoute.options.beforeLoad });
  const screens = [
    index,
    createRoute({
      getParentRoute: () => admin,
      path: "billing",
      validateSearch: BillingRoute.options.validateSearch,
      component: BillingRoute.options.component,
    }),
    createRoute({
      getParentRoute: () => admin,
      path: "billing/disputes",
      component: DisputesRoute.options.component,
    }),
    createRoute({
      getParentRoute: () => admin,
      path: "provider-health",
      component: ProviderHealthRoute.options.component,
    }),
  ];
  const player = createRoute({
    getParentRoute: () => appRoute,
    path: "player",
    component: () => <h1>Inicio</h1>,
  });
  const login = createRoute({
    getParentRoute: () => root,
    path: "login",
    component: () => <h1>Inicia sesión</h1>,
  });
  const router = createRouter({
    routeTree: root.addChildren([
      appRoute.addChildren([admin.addChildren(screens), player]),
      login,
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
  });
  const tree = (value: SessionValue) => (
    <Session value={value}>
      <QueryClientProvider client={client}>
        <PresentationTestProvider initialLocale="es">
          <RouterProvider router={router} />
        </PresentationTestProvider>
      </QueryClientProvider>
    </Session>
  );
  const view = render(tree(session));
  return { client, router, changeSession: (next: SessionValue) => view.rerender(tree(next)) };
}

function SessionGate() {
  return (
    <PrivateContentGate>
      <Outlet />
    </PrivateContentGate>
  );
}

function deferredAccess() {
  let answer!: (response: Response) => void;
  const pending = new Promise<Response>((resolve) => {
    answer = resolve;
  });
  answerAccess = () => pending;
  return answer;
}

describe.each(SCREENS)("direct access to $path", ({ path, title }) => {
  it("mounts the screen and reads its data only once access is confirmed", async () => {
    const answer = deferredAccess();
    open(path);

    expect(await screen.findByText("Comprobando permisos…")).toBeInTheDocument();
    expect(screen.queryByRole("heading")).toBeNull();
    expect(privateReads()).toEqual([]);

    answer(superuser());
    expect(await screen.findByRole("heading", { level: 1, name: title })).toBeVisible();
    expect(screen.queryByText("Comprobando permisos…")).toBeNull();
    await waitFor(() => expect(privateReads()).toHaveLength(1));
    expect(accessChecks()).toBe(1);
  });

  it("denies a member with a safe exit and reads nothing", async () => {
    answerAccess = member;
    const { router } = open(path);

    expect(await screen.findByRole("heading", { name: DENIED })).toBeVisible();
    expect(screen.queryByRole("heading", { name: title })).toBeNull();
    expect(privateReads()).toEqual([]);

    await userEvent.click(screen.getByRole("link", { name: "Volver al espacio personal" }));
    expect(await screen.findByRole("heading", { name: "Inicio" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/player");
  });

  it.each([401, 403, 500])("fails closed on a %i access check and recovers", async (status) => {
    answerAccess = refused(status);
    open(path);

    expect(await screen.findByText(CHECK_FAILED)).toBeVisible();
    expect(screen.queryByRole("heading", { name: title })).toBeNull();
    expect(privateReads()).toEqual([]);

    answerAccess = superuser;
    await userEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("heading", { level: 1, name: title })).toBeVisible();
  });

  it("sends an anonymous visitor to login without checking access", async () => {
    const component = AppRoute.options.component;
    if (!component) throw new Error("_app has no component");
    const App = component;
    const { router } = open(`${path}?tab=player-plus`, {
      session: { data: null, isPending: false },
      app: () => <App />,
    });

    expect(await screen.findByRole("heading", { name: "Inicia sesión" })).toBeVisible();
    expect(router.state.location.search).toEqual({ redirectTo: `${path}?tab=player-plus` });
    expect(requests).toEqual([]);
  });
});

describe("moving around administration", () => {
  it("checks access once across its screens", async () => {
    const { router } = open("/admin/billing");
    await userEvent.click(await screen.findByRole("link", { name: "Disputas y reembolsos" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Disputas y reembolsos" }),
    ).toBeVisible();
    await userEvent.click(screen.getByRole("link", { name: "Planes y solicitudes" }));
    expect(await screen.findByText("Liga Norte")).toBeVisible();
    await router.navigate({ href: "/admin/provider-health" });
    expect(await screen.findByText("Degradado")).toBeVisible();
    expect(accessChecks()).toBe(1);
  });

  it("preloads a screen without reading anything", async () => {
    const { router } = open("/player");
    await screen.findByRole("heading", { name: "Inicio" });
    for (const { path } of SCREENS) {
      const matches = await router.preloadRoute({ to: path });
      expect(matches?.at(-1)?.pathname).toBe(path);
    }
    expect(requests).toEqual([]);
  });

  it("unmounts the screen when access is revoked", async () => {
    const { client } = open("/admin/billing");
    expect(await screen.findByText("Liga Norte")).toBeVisible();

    answerAccess = member;
    await invalidateEffectiveAccessQueries(client);
    expect(await screen.findByRole("heading", { name: DENIED })).toBeVisible();
    expect(screen.queryByText("Liga Norte")).toBeNull();
  });

  it("closes the registration form if the disputes API denies a subsequent read", async () => {
    const { client } = open("/admin/billing/disputes");
    await screen.findByText("Sin disputas registradas.");
    await userEvent.click(screen.getByRole("button", { name: "Registrar caso" }));
    denyDisputes = true;
    await client.invalidateQueries();
    expect(await screen.findByRole("heading", { name: DENIED })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Revisar registro" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Registrar caso" })).toBeNull();
  });
  it.each(SCREENS)(
    "does not repeat a privileged read on $path while switching actors",
    async ({ path }) => {
      const { client } = open(path);
      await waitFor(() => expect(privateReads()).toHaveLength(1));
      const answer = deferredAccess();
      purgeCachedIdentity(client);
      await screen.findByText("Comprobando permisos…");
      answer(member());
      await screen.findByRole("heading", { name: DENIED });
      expect(privateReads()).toHaveLength(1);
    },
  );
  it("resumes a privileged read only after confirming the new superuser", async () => {
    const { client } = open("/admin/billing");
    await screen.findByText("Liga Norte");
    const answer = deferredAccess();
    purgeCachedIdentity(client);
    await screen.findByText("Comprobando permisos…");
    expect(privateReads()).toHaveLength(1);
    answer(Response.json(access("actor-other", true)));
    await screen.findByText("Liga Norte");
    expect(privateReads()).toHaveLength(2);
  });
  it("shows nothing of the previous actor after the session changes", async () => {
    const { changeSession } = open("/admin/billing");
    expect(await screen.findByText("Liga Norte")).toBeVisible();

    const answer = deferredAccess();
    changeSession(bruno);
    expect(await screen.findByText("Comprobando permisos…")).toBeInTheDocument();
    expect(screen.queryByText("Liga Norte")).toBeNull();

    answer(member());
    expect(await screen.findByRole("heading", { name: DENIED })).toBeVisible();
    expect(screen.queryByText("Liga Norte")).toBeNull();
  });

  it.each(["/admin", "/admin/unknown"])("keeps %s as a missing page", async (path) => {
    open(path);
    expect(
      await screen.findByRole("heading", { name: "No encontramos esta página" }),
    ).toBeVisible();
    expect(requests).toEqual([]);
  });
});

it("keeps every /admin route inside the guarded layout", () => {
  const routeTree = readFileSync(join(import.meta.dirname, "../../routeTree.gen.ts"), "utf8");
  const parents = new Map(
    [...routeTree.matchAll(/fullPath: '(\/admin[/\w-]*)'[^}]*?parentRoute: typeof (\w+)/g)].map(
      ([, path, parent]) => [path, parent],
    ),
  );
  expect(parents.get("/admin")).toBe("AppRoute");
  parents.delete("/admin");
  expect([...parents.keys()]).toEqual(expect.arrayContaining(SCREENS.map(({ path }) => path)));
  expect([...parents.values()].every((parent) => parent?.startsWith("AppAdmin"))).toBe(true);
});
