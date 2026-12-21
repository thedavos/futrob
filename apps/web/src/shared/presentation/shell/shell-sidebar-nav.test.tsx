// @vitest-environment jsdom
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { COMPETITION_PERMISSION } from "@futrob/competitions";
import { ORGANIZATION_PERMISSION } from "@futrob/organizations";
import {
  MobilePageMenu,
  ShellActionBarHost,
  ShellActionBarPortal,
  ShellActionBarProvider,
} from "./shell-action-bar.tsx";
import { SidebarProvider, TooltipProvider } from "@futrob/ui";
import type { ComponentProps } from "react";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { SidebarLayoutDto } from "@futrob/api-contracts";
import { PresentationTestProvider } from "@/shared/presentation/presentation-test-provider.tsx";
import { QueryTestProvider } from "@/shared/presentation/query/query-test-utils.tsx";
import { useActorPreferencesQuery } from "@/modules/identity/presentation/identity-queries.ts";
import { ShellAccountDialogsProvider } from "./shell-account-dialogs.tsx";
import { MobileNav } from "./mobile-navigation.tsx";
import { DesktopSidebar } from "./shell-sidebar-nav.tsx";
import { buildWorkspaceSelectorModel } from "./workspace-selector-model.ts";

vi.mock("@/modules/identity/auth-client.ts", () => ({
  authClient: {
    useSession: () => ({ data: { user: { name: "Alex", email: "alex@example.test" } } }),
    changePassword: vi.fn(),
    signOut: vi.fn(),
  },
}));

beforeEach(() => {
  vi.stubGlobal("PointerEvent", MouseEvent);
  // The settings dialog reads its layout from matchMedia, which jsdom lacks.
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches: true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })),
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ items: [], activities: [] })),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Mirrors the shell: both surfaces stay mounted and follow the account's stored layout. */
function AccountLayoutShell(props: Omit<ComponentProps<typeof DesktopSidebar>, "sidebarLayout">) {
  const preferences = useActorPreferencesQuery();
  const sidebarLayout = preferences.data?.sidebarLayout ?? "navigation";
  return (
    <>
      <DesktopSidebar {...props} sidebarLayout={sidebarLayout} />
      <MobileNav
        {...props}
        sidebarLayout={sidebarLayout}
        onSwitch={() => undefined}
        onSearch={() => undefined}
      />
    </>
  );
}

function renderSidebar(
  sidebarLayout: SidebarLayoutDto | "account",
  pathname = "/player",
  overrides: Partial<
    Pick<ComponentProps<typeof DesktopSidebar>, "selection" | "allowedPermissions" | "navPending">
  > = {},
) {
  const model = buildWorkspaceSelectorModel({
    memberships: [],
    competitions: [],
    associatedClubs: [],
  });
  const sidebarProps = {
    allowedPermissions: new Set<string>(),
    model,
    onRequestAddClub: () => undefined,
    onSelect: () => undefined,
    pathname,
    selection: { kind: "personal" },
    ...overrides,
  } as const;
  const root = createRootRoute({
    component: () => (
      <SidebarProvider>
        <ShellAccountDialogsProvider>
          {sidebarLayout === "account" ? (
            <AccountLayoutShell {...sidebarProps} />
          ) : (
            <DesktopSidebar {...sidebarProps} sidebarLayout={sidebarLayout} />
          )}
        </ShellAccountDialogsProvider>
      </SidebarProvider>
    ),
  });
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: [pathname] }),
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
}

describe("shell sidebar layouts", () => {
  it.each([
    ["/player/profile", null],
    ["/player", "Inicio"],
    ["/player/matches/ea/123", "Mis partidos"],
  ])("marks only the current sidebar link on %s", async (pathname, expected) => {
    renderSidebar("navigation", pathname);
    const sidebar = await screen.findByRole("complementary", { name: "Navegación principal" });
    const links = within(sidebar).queryAllByRole("link", { current: "page" });
    expect(links.map((link) => link.textContent)).toEqual(expected ? [expected] : []);
  });

  it("navigation layout puts the workspace first, nav items next and the account last", async () => {
    renderSidebar("navigation");

    const sidebar = await screen.findByRole("complementary", { name: "Navegación principal" });

    const order = [/Añadir club/, /Inicio/, /Alex/].map((name) =>
      (sidebar.textContent ?? "").search(name),
    );
    expect(order.every((index) => index >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(within(sidebar).queryByText("Pendientes")).toBeNull();
    expect(within(sidebar).getByRole("button", { name: "Colapsar barra lateral" })).toBeVisible();
  });

  it("keeps the current destination and accessible link names when collapsing a group", async () => {
    const user = userEvent.setup();
    renderSidebar("navigation", "/player/matches/ea/123");
    const bar = within(await screen.findByRole("complementary"));
    const game = within(bar.getByRole("list", { name: "Mi juego" }));
    expect(game.getByRole("link", { name: "Mis partidos", current: "page" })).toBeVisible();
    expect(bar.getByRole("list", { name: "Comunidad" })).toBeVisible();
    await user.click(bar.getByRole("button", { name: "Colapsar barra lateral" }));
    expect(bar.queryByText("Mi juego")).toBeNull();
    expect(bar.getByRole("link", { name: "Mis partidos", current: "page" })).toBeVisible();
    expect(bar.getByRole("link", { name: "Mis estadísticas" })).toBeVisible();
    await user.click(bar.getByRole("button", { name: "Expandir barra lateral" }));
    expect(bar.getByRole("list", { name: "Mi juego" })).toBeVisible();
  });

  it("omits empty team groups when the competition has no team permissions", async () => {
    renderSidebar("navigation", "/player/competitions/c1", {
      selection: {
        kind: "competition",
        organizationId: null,
        competitionId: "c1",
        label: "Liga Norte",
      },
    });
    const bar = within(await screen.findByRole("complementary"));
    expect(bar.getByRole("list", { name: "Competición" })).toBeVisible();
    expect(bar.queryByRole("list", { name: "Equipo" })).toBeNull();
    expect(bar.queryByRole("link", { name: "Plantilla" })).toBeNull();
    expect(bar.getByRole("button", { name: "Liga Norte" })).toBeVisible();
  });

  it("does not show a group or a destination before access is known", async () => {
    renderSidebar("navigation", "/player", { navPending: true });
    const bar = within(await screen.findByRole("complementary"));
    expect(bar.getByRole("list", { name: "Cargando navegación" })).toBeVisible();
    expect(bar.queryByRole("link")).toBeNull();
    expect(bar.queryByText("General")).toBeNull();
  });

  it("pending queue layout puts the account first, the queue next and nav items last", async () => {
    renderSidebar("pending-queue");

    const sidebar = await screen.findByRole("complementary", { name: "Navegación principal" });

    expect(within(sidebar).queryByText("Mi juego")).toBeNull();
    const order = [/Alex/, /Pendientes/, /Inicio/].map((name) =>
      (sidebar.textContent ?? "").search(name),
    );
    expect(order.every((index) => index >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it.each([
    // `hidden`: the open Configuración modal makes the surfaces behind it inert.
    [
      "sidebar",
      () => screen.getByRole("complementary", { name: "Navegación principal", hidden: true }),
    ],
    ["navigation sheet", () => screen.getByRole("dialog", { name: "Navegación", hidden: true })],
  ])(
    "keeps Configuración open across a layout save from the %s and returns focus to its account menu",
    async (surface, container) => {
      let stored: SidebarLayoutDto = "navigation";
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: unknown, init: RequestInit = {}) => {
          if (!String(url).includes("/identity/preferences"))
            return Response.json({ items: [], activities: [] });
          if (init.method === "PUT") stored = "pending-queue";
          return Response.json({ sidebarLayout: stored });
        }),
      );
      renderSidebar("account");
      const user = userEvent.setup();

      const openNavigation = await screen.findByRole("button", { name: "Más" });
      if (surface === "navigation sheet") await user.click(openNavigation);
      await user.click(
        await within(container()).findByRole("button", { name: "Abrir menú de cuenta" }),
      );
      await user.click(await screen.findByRole("menuitem", { name: "Configuración" }));
      const layout = await screen.findByRole("radiogroup", { name: "Barra lateral" });
      const pendingQueue = within(layout).getByRole("radio", { name: "Con pendientes" });
      await waitFor(() => expect(pendingQueue).toBeEnabled());
      await user.click(pendingQueue);

      expect(await screen.findByText("Guardado.")).toBeVisible();
      const settings = screen.getByRole("dialog", { name: "Cuenta" });
      expect(settings).toBeVisible();
      expect(within(container()).getByText("Pendientes")).toBeInTheDocument();

      await user.click(within(settings).getByRole("button", { name: "Cerrar" }));
      await waitFor(() =>
        expect(
          within(container()).getByRole("button", { name: "Abrir menú de cuenta", hidden: true }),
        ).toHaveFocus(),
      );
    },
  );
});

describe("mobile workspace navigation", () => {
  it("keeps the current nested match in the bar and secondary destinations in More", async () => {
    const user = userEvent.setup();
    renderSidebar("account", "/player/matches/ea/123");
    const bar = within(await screen.findByRole("navigation", { name: "Navegación principal" }));
    expect(bar.getAllByRole("link").map((link) => link.textContent)).toEqual([
      "Inicio",
      "Partidos",
      "Estadísticas",
      "Torneos",
    ]);
    expect(bar.getByRole("link", { current: "page" })).toHaveTextContent("Partidos");
    const more = bar.getByRole("button", { name: "Más" });
    await user.click(more);
    const shortcuts = within(await screen.findByRole("navigation", { name: "Accesos rápidos" }));
    expect(shortcuts.getByRole("link", { name: "Invitaciones" })).toHaveAttribute(
      "href",
      "/invitations",
    );
    expect(shortcuts.queryByRole("link", { name: "Mis partidos" })).toBeNull();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(more).toHaveFocus());
  });

  it("does not offer restricted organization links in the bar or shortcuts", async () => {
    renderSidebar("account", "/orgs/o1", {
      selection: { kind: "organization", organizationId: "o1" },
      allowedPermissions: new Set([ORGANIZATION_PERMISSION.read, COMPETITION_PERMISSION.read]),
    });
    const bar = within(await screen.findByRole("navigation", { name: "Navegación principal" }));
    expect(bar.getAllByRole("link").map((link) => link.textContent)).toEqual(["Inicio", "Torneos"]);
    await userEvent.setup().click(bar.getByRole("button", { name: "Más" }));
    const panel = within(await screen.findByRole("dialog", { name: "Navegación" }));
    expect(panel.queryByRole("link", { name: "Actividad" })).toBeNull();
    expect(panel.queryByRole("link", { name: "Equipos" })).toBeNull();
    expect(panel.getByRole("button", { name: "Cambiar de espacio" })).toBeVisible();
  });

  it.each([
    { operator: true, labels: ["Resumen", "Calendario", "Tabla", "Cruces"] },
    { operator: false, labels: ["Resumen", "Partidos", "Estadísticas"] },
  ])(
    "uses the permitted competition destinations for operator=$operator",
    async ({ operator, labels }) => {
      renderSidebar("account", "/orgs/o1/competitions/c1", {
        selection: {
          kind: "competition",
          competitionId: "c1",
          organizationId: operator ? "o1" : null,
        },
        allowedPermissions: new Set(
          operator ? [COMPETITION_PERMISSION.update, COMPETITION_PERMISSION.read] : [],
        ),
      });
      const bar = within(await screen.findByRole("navigation", { name: "Navegación principal" }));
      expect(bar.getAllByRole("link").map((link) => link.textContent)).toEqual(labels);
    },
  );
  it("restores the bar after a page releases its actions", () => {
    function Page({ editing }: { readonly editing: boolean }) {
      return (
        <ShellActionBarProvider>
          <MobilePageMenu>Menú de edición</MobilePageMenu>
          {editing ? <ShellActionBarPortal end={<button type="button">Guardar</button>} /> : null}
          <ShellActionBarHost mobileNavigation={<nav aria-label="Destinos" />} />
        </ShellActionBarProvider>
      );
    }
    const view = render(<Page editing={false} />);
    expect(screen.getByRole("navigation")).toBeVisible();
    view.rerender(<Page editing />);
    expect(screen.queryByRole("navigation")).toBeNull();
    expect(screen.getByText("Menú de edición")).toBeVisible();
    expect(screen.getByRole("button", { name: "Guardar" })).toBeVisible();
    view.rerender(<Page editing={false} />);
    expect(screen.getByRole("navigation")).toBeVisible();
    expect(screen.queryByText("Menú de edición")).toBeNull();
  });
});
