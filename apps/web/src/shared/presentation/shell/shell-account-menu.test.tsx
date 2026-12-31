// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createAuthClient } from "better-auth/react";
import { cleanStores } from "nanostores";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useRouterState,
} from "@tanstack/react-router";
import { SidebarProvider, TooltipProvider } from "@futrob/ui";
import { PlayerProfilePage } from "@/modules/identity/presentation/account/player-profile-page.tsx";
import { playerGameAccountFixture } from "@/modules/teams/presentation/player-story-fixtures.ts";
import { PresentationTestProvider } from "@/shared/presentation/presentation-test-provider.tsx";
import { QueryTestProvider } from "@/shared/presentation/query/query-test-utils.tsx";
import {
  DEFAULT_SIDEBAR_LAYOUT,
  useActorPreferencesQuery,
} from "@/modules/identity/presentation/identity-queries.ts";
import { ShellAccountDialogsProvider } from "@/shared/presentation/shell/shell-account-dialogs.tsx";
import { MobileNav } from "./mobile-navigation.tsx";
import { DesktopSidebar } from "./shell-sidebar-nav.tsx";
import { buildWorkspaceSelectorModel } from "./workspace-selector-model.ts";

const { isSuperuser } = vi.hoisted(() => ({
  isSuperuser: vi.fn(() => ({ allowed: false })),
}));

let sessionName = "Alex";
let signOutStatus: number;
let failSessionRefresh = false;
let auth: ReturnType<typeof createAuthClient>;
vi.mock("@/modules/identity/auth-client.ts", () => ({
  get authClient() {
    return auth;
  },
}));
vi.mock("@/modules/teams/presentation/player-queries.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/modules/teams/presentation/player-queries.ts")>()),
  useMyPlayerProfileQuery: () => ({
    isPending: false,
    isError: false,
    data: { gameAccounts: [playerGameAccountFixture()] },
    refetch: async () => undefined,
  }),
}));
vi.mock("@/shared/presentation/permissions/index.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/presentation/permissions/index.ts")>()),
  useIsSuperuser: () => isSuperuser(),
}));
vi.mock("@/modules/notifications/presentation/shell-pending-queue.tsx", () => ({
  ShellPendingQueue: () => null,
  useShellPendingQueue: () => ({ state: { status: "success", activities: [] } }),
  PendingQueueGroup: () => null,
}));

/** jsdom lacks matchMedia: one switchable `(min-width: 48rem)` answer for every query. */
const viewport = {
  wide: false,
  listeners: new Set<() => void>(),
  cross(wide: boolean) {
    viewport.wide = wide;
    for (const listener of viewport.listeners) listener();
    window.dispatchEvent(new Event("resize"));
  },
};

beforeEach(() => {
  sessionName = "Alex";
  failSessionRefresh = false;
  signOutStatus = 200;
  auth = createAuthClient({
    baseURL: "http://localhost/api/auth",
    sessionOptions: { refetchOnWindowFocus: false },
    fetchOptions: {
      customFetchImpl: async (url, init) => {
        if (String(url).endsWith("/update-user")) {
          sessionName = JSON.parse(String(init?.body)).name;
          return Response.json({ status: true });
        }
        if (String(url).endsWith("/sign-out")) {
          return Response.json({ success: signOutStatus === 200 }, { status: signOutStatus });
        }
        if (failSessionRefresh) return Response.json({ code: "offline" }, { status: 503 });
        return Response.json({
          session: { id: "session-1" },
          user: { id: "user-1", name: sessionName, email: "alex@example.test" },
        });
      },
    },
  });
  isSuperuser.mockReturnValue({ allowed: false });
  vi.stubGlobal("PointerEvent", MouseEvent);
  viewport.wide = false;
  viewport.listeners.clear();
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      get matches() {
        return viewport.wide;
      },
      addEventListener: (_: string, listener: () => void) => viewport.listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => viewport.listeners.delete(listener),
    })),
  );
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  savedLayout = "navigation";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown, init: RequestInit = {}) => {
      if (String(url) === "/api/v1/identity/preferences") {
        if (init.method === "PUT") savedLayout = JSON.parse(String(init.body)).sidebarLayout;
        return Response.json({ sidebarLayout: savedLayout });
      }
      return Response.json({ code: "test.unrouted" }, { status: 500 });
    }),
  );
});

/** The layout the API answers with; a PUT changes it, as the account preference would. */
let savedLayout = "navigation";
afterEach(() => {
  cleanup();
  // Better Auth exposes atoms through a non-enumerable proxy. Dispose the session before jsdom closes.
  cleanStores(auth.$store.atoms.session);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const model = buildWorkspaceSelectorModel({
  memberships: [],
  competitions: [],
  associatedClubs: [],
});

function Shell() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  // As in the real shell: saving a layout in Account moves the account menu while it is open.
  const sidebarLayout = useActorPreferencesQuery().data?.sidebarLayout ?? DEFAULT_SIDEBAR_LAYOUT;
  return (
    <SidebarProvider>
      <ShellAccountDialogsProvider>
        {/* The shell keeps the desktop sidebar mounted on mobile and hides it with CSS. */}
        <DesktopSidebar
          allowedPermissions={new Set()}
          model={model}
          onRequestAddClub={() => undefined}
          onSelect={() => undefined}
          pathname={pathname}
          selection={{ kind: "personal" }}
          sidebarLayout={sidebarLayout}
        />
        <MobileNav
          allowedPermissions={new Set()}
          menuOnly
          onSwitch={() => undefined}
          onSearch={() => undefined}
          pathname={pathname}
          selection={{ kind: "personal" }}
          sidebarLayout={sidebarLayout}
        />
        <Outlet />
      </ShellAccountDialogsProvider>
    </SidebarProvider>
  );
}

function renderMobileShell(initialEntry = "/player") {
  const root = createRootRoute({ component: Shell });
  const home = createRoute({
    getParentRoute: () => root,
    path: "/player",
    component: () => <h1>Inicio</h1>,
  });
  const profile = createRoute({
    getParentRoute: () => root,
    path: "/player/profile",
    component: PlayerProfilePage,
  });
  const gameAccounts = createRoute({
    getParentRoute: () => root,
    path: "/player/game-accounts",
    component: () => <h1>Datos de juego</h1>,
  });
  const login = createRoute({
    getParentRoute: () => root,
    path: "/login",
    component: () => <h1>Entrar</h1>,
  });
  const matches = createRoute({
    getParentRoute: () => root,
    path: "/player/matches",
    component: () => <h1>Mis partidos</h1>,
  });
  const providerHealth = createRoute({
    getParentRoute: () => root,
    path: "/admin/provider-health",
    component: () => <h1>Salud del proveedor</h1>,
  });
  const billingAdmin = createRoute({
    getParentRoute: () => root,
    path: "/admin/billing",
    component: () => <h1>Planes y solicitudes</h1>,
  });
  const router = createRouter({
    routeTree: root.addChildren([
      home,
      profile,
      gameAccounts,
      login,
      matches,
      providerHealth,
      billingAdmin,
    ]),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
  });
  render(
    <PresentationTestProvider initialLocale="es">
      <QueryTestProvider>
        <TooltipProvider>
          <RouterProvider router={router} />
        </TooltipProvider>
      </QueryTestProvider>
    </PresentationTestProvider>,
  );
  return router;
}

async function openAccountMenu() {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "Abrir navegación" }));
  const sheet = await screen.findByRole("dialog", { name: "Navegación" });
  await user.click(within(sheet).getByRole("button", { name: "Abrir menú de cuenta" }));
  return user;
}

describe("account menu in mobile navigation", () => {
  it.each([200, 503])(
    "leaves for login only when the server ended the session (%i)",
    async (status) => {
      signOutStatus = status;
      const router = renderMobileShell();
      const user = await openAccountMenu();
      await user.click(await screen.findByRole("menuitem", { name: "Cerrar sesión" }));

      if (status === 200) {
        await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
        return;
      }
      expect(await screen.findByRole("alert")).toHaveTextContent(/No pudimos cerrar la sesión/);
      expect(router.state.location.pathname).toBe("/player");
    },
  );

  it("opens Account on Profile over the navigation sheet, keeping the URL and its filters", async () => {
    const router = renderMobileShell("/player/matches?tab=all");
    const user = await openAccountMenu();
    await user.click(await screen.findByRole("menuitem", { name: "Perfil" }));
    const dialog = await screen.findByRole("dialog", { name: "Cuenta" });
    expect(within(dialog).getByRole("tab", { name: "Perfil" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(router.state.location.pathname).toBe("/player/matches");
    expect(router.state.location.searchStr).toBe("?tab=all");
    expect(within(dialog).getByRole("heading", { name: "Alex" })).toBeVisible();
    expect(within(dialog).getByText("davos282")).toBeVisible();
    // One popup for both presentations: the breakpoint is CSS, not a component swap.
    expect(dialog).toHaveAttribute("data-slot", "adaptive-dialog-content");
  });

  it("closes Profile with Escape and returns focus to the account menu in the sheet", async () => {
    renderMobileShell();
    const user = await openAccountMenu();
    await user.click(await screen.findByRole("menuitem", { name: "Perfil" }));
    await screen.findByRole("dialog", { name: "Cuenta" });
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Cuenta" })).not.toBeInTheDocument(),
    );
    const sheet = await screen.findByRole("dialog", { name: "Navegación" });
    await waitFor(() =>
      expect(within(sheet).getByRole("button", { name: "Abrir menú de cuenta" })).toHaveFocus(),
    );
  });

  it("keeps the typed name and focus when the viewport crosses md", async () => {
    renderMobileShell();
    const user = await openAccountMenu();
    await user.click(await screen.findByRole("menuitem", { name: "Perfil" }));
    const dialog = await screen.findByRole("dialog", { name: "Cuenta" });
    await user.click(within(dialog).getByRole("button", { name: "Editar nombre" }));
    const name = within(dialog).getByRole("textbox", { name: "Nombre visible" });
    await user.clear(name);
    await user.type(name, "Alex Ruiz");

    act(() => viewport.cross(true));
    expect(screen.getByRole("dialog", { name: "Cuenta" })).toBe(dialog);
    expect(within(dialog).getByRole("textbox", { name: "Nombre visible" })).toBe(name);
    expect(name).toHaveValue("Alex Ruiz");
    expect(name).toHaveFocus();

    act(() => viewport.cross(false));
    expect(name).toHaveValue("Alex Ruiz");
    expect(name).toHaveFocus();
  });

  it.each([
    { draft: undefined, offline: false, expected: "Lucía Díaz", initials: "LD" },
    { draft: "Alex ", offline: false, expected: "Lucía Díaz", initials: "LD" },
    { draft: "Mi borrador", offline: false, expected: "Mi borrador", initials: "MB" },
    { draft: undefined, offline: true, expected: "Lucía Díaz", initials: "LD" },
  ])(
    "syncs a saved name across editors (draft: $draft, session refresh fails: $offline)",
    async ({ draft, offline, expected, initials }) => {
      renderMobileShell("/player/profile");
      fireEvent.click(await screen.findByRole("button", { name: "Editar nombre" }));
      const pageName = await screen.findByLabelText("Nombre visible");
      if (draft) fireEvent.change(pageName, { target: { value: draft } });
      const user = await openAccountMenu();
      await user.click(await screen.findByRole("menuitem", { name: "Perfil" }));
      const dialog = await screen.findByRole("dialog", { name: "Cuenta" });
      await user.click(within(dialog).getByRole("button", { name: "Editar nombre" }));
      const editor = within(dialog).getByLabelText("Nombre visible");
      fireEvent.change(editor, { target: { value: "Lucía Díaz" } });
      failSessionRefresh = offline;
      const save = within(dialog).getByRole("button", { name: "Guardar" });
      await user.click(save);
      await screen.findByText(/Perfil guardado/);
      expect(sessionName).toBe("Lucía Díaz");
      expect(within(dialog).getByRole("heading", { name: "Lucía Díaz" })).toBeVisible();
      const dialogIdentity = within(dialog).getByRole("region", { name: "Identidad visible" });
      expect(within(dialogIdentity).getByText("LD")).toBeInTheDocument();
      expect(save).not.toBeInTheDocument();
      await user.keyboard("{Escape}");
      await waitFor(() => expect(dialog).not.toBeInTheDocument());
      // The navigation sheet still covers the underlying page after Cuenta closes.
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("dialog", { name: "Navegación" })).toBeNull());
      expect(pageName).toHaveValue(expected);
      const identity = screen.getByRole("region", { name: "Identidad visible" });
      expect(within(identity).getByText(initials)).toBeInTheDocument();
    },
  );

  it("leaves Account, its draft and the mobile sheet open for modified shortcuts", async () => {
    const router = renderMobileShell();
    const user = await openAccountMenu();
    const sheet = screen.getByRole("dialog", { name: "Navegación", hidden: true });
    await user.click(await screen.findByRole("menuitem", { name: "Perfil" }));
    const dialog = await screen.findByRole("dialog", { name: "Cuenta" });
    await user.click(within(dialog).getByRole("button", { name: "Editar nombre" }));
    const name = within(dialog).getByLabelText("Nombre visible");
    fireEvent.change(name, { target: { value: "Mi borrador" } });
    const link = within(dialog).getByRole("link", { name: "Gestionar datos de juego" });
    for (const modifier of ["ctrlKey", "metaKey", "shiftKey", "altKey"]) {
      // Observe the click after the router, then suppress jsdom's unsupported navigation.
      let prevented = false;
      window.addEventListener(
        "click",
        (event) => {
          prevented = event.defaultPrevented;
          event.preventDefault();
        },
        { once: true },
      );
      fireEvent.click(link, { [modifier]: true });
      expect(prevented).toBe(false);
      expect(screen.queryByRole("alertdialog")).toBeNull();
    }
    expect(name).toHaveValue("Mi borrador");
    expect(dialog).toBeInTheDocument();
    expect(sheet).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/player");
  });

  it("closes Profile and the navigation sheet when following a shortcut", async () => {
    const router = renderMobileShell();
    const user = await openAccountMenu();
    await user.click(await screen.findByRole("menuitem", { name: "Perfil" }));
    const dialog = await screen.findByRole("dialog", { name: "Cuenta" });
    await user.click(within(dialog).getByRole("link", { name: "Gestionar datos de juego" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/player/game-accounts"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByRole("heading", { name: "Datos de juego" })).toBeVisible();
  });

  it("still serves /player/profile as a direct page with the same content", async () => {
    renderMobileShell("/player/profile");
    expect(await screen.findByRole("heading", { name: "Mi perfil", level: 1 })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Alex" })).toBeVisible();
    expect(screen.getByText("davos282")).toBeVisible();
    expect(screen.getByRole("link", { name: "Ver mis estadísticas" })).toHaveAttribute(
      "href",
      "/player/statistics",
    );
    expect(screen.queryByRole("dialog", { name: "Cuenta" })).not.toBeInTheDocument();
  });

  it("preserves navigation and restores account focus after closing settings", async () => {
    const router = renderMobileShell();
    const user = await openAccountMenu();
    await user.click(await screen.findByRole("menuitem", { name: "Configuración" }));
    const dialog = await screen.findByRole("dialog", { name: "Cuenta" });
    expect(within(dialog).getByRole("tab", { name: "Preferencias" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(router.state.location.pathname).toBe("/player");
    await user.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    const sheet = await screen.findByRole("dialog", { name: "Navegación" });
    expect(sheet).toBeVisible();
    await waitFor(() =>
      expect(within(sheet).getByRole("button", { name: "Abrir menú de cuenta" })).toHaveFocus(),
    );
  });

  it("returns focus to the mobile account menu after changing the sidebar layout", async () => {
    renderMobileShell();
    const user = await openAccountMenu();
    const before = within(await screen.findByRole("dialog", { name: "Navegación" })).getByRole(
      "button",
      { name: "Abrir menú de cuenta" },
    );
    await user.click(await screen.findByRole("menuitem", { name: "Configuración" }));
    const dialog = await screen.findByRole("dialog", { name: "Cuenta" });
    const pending = within(dialog).getByRole("radio", { name: "Con pendientes" });
    await waitFor(() => expect(pending).not.toHaveAttribute("data-disabled"));

    await user.click(pending);
    expect(await within(dialog).findByText("Guardado.")).toBeVisible();
    // The account menu stays in the footer for either layout.
    expect(before).toBeInTheDocument();
    expect(pending).toBeChecked();
    expect(pending).toHaveFocus();

    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Cuenta" })).not.toBeInTheDocument(),
    );
    const sheet = await screen.findByRole("dialog", { name: "Navegación" });
    await waitFor(() =>
      expect(within(sheet).getByRole("button", { name: "Abrir menú de cuenta" })).toHaveFocus(),
    );
  });

  it("closes the navigation sheet after following a navigation link", async () => {
    const router = renderMobileShell();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Abrir navegación" }));
    const sheet = await screen.findByRole("dialog", { name: "Navegación" });

    await user.click(within(sheet).getByRole("link", { name: "Mis partidos" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/player/matches"));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Navegación" })).not.toBeInTheDocument(),
    );
    expect(await screen.findByRole("heading", { name: "Mis partidos" })).toBeVisible();
  });

  it.each([
    ["/admin/provider-health", "Salud del proveedor"],
    ["/admin/billing", "Planes y solicitudes"],
  ])("closes the navigation sheet when a superuser opens %s", async (path, name) => {
    isSuperuser.mockReturnValue({ allowed: true });
    const router = renderMobileShell();
    const user = await openAccountMenu();

    await user.click(await screen.findByRole("menuitem", { name }));

    await waitFor(() => expect(router.state.location.pathname).toBe(path));
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Navegación" })).not.toBeInTheDocument(),
    );
    expect(await screen.findByRole("heading", { name })).toBeVisible();
  });
});
